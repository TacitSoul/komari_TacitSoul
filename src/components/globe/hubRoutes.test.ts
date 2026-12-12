import { afterEach, describe, expect, it, vi } from 'vitest';
import { anglesFor, screenRadius, type ScreenPoint } from './cobeProjection';
import { drawHubRoutes, prepareHubRoutes, projectHubRoute, traceVisibleRoute } from './hubRoutes';

class RecordingPath {
  ops: Array<[string, number, number]> = [];
  moveTo(x: number, y: number) { this.ops.push(['move', x, y]); }
  lineTo(x: number, y: number) { this.ops.push(['line', x, y]); }
}
const point = (x: number, visible = true): ScreenPoint => ({ x, y: 1, z: visible ? 1 : -1, visible });
const routes = prepareHubRoutes([
  { id: 'BR', startLat: -14, startLng: -52, endLat: 40, endLng: -98 },
  { id: 'CA', startLat: 52, startLng: -100, endLat: 40, endLng: -98 },
]);
const view = { phi: 0, theta: 0.15, size: 366, scale: 1 };
const palette = { arcBase: 'rgba(29, 111, 209, 0.6)', arcGuide: 'rgba(29, 111, 209, 0.38)', arcPulse: '#1d6fd1' };

function render(motion = false, now = 500, arcCasing?: string) {
  vi.stubGlobal('Path2D', RecordingPath);
  const strokes: Array<{ color: string; width: number; alpha: number; ops: RecordingPath['ops'] }> = [];
  let current = new RecordingPath();
  const ctx = {
    strokeStyle: '', lineWidth: 0, globalAlpha: 1,
    save: vi.fn(), restore: vi.fn(), setLineDash: vi.fn(),
    beginPath() { current = new RecordingPath(); },
    moveTo(x: number, y: number) { current.moveTo(x, y); },
    lineTo(x: number, y: number) { current.lineTo(x, y); },
    stroke(path = current) { strokes.push({ color: this.strokeStyle, width: this.lineWidth, alpha: this.globalAlpha, ops: path.ops }); },
  };
  drawHubRoutes(ctx as unknown as CanvasRenderingContext2D, routes, view, { ...palette, arcCasing }, motion, now);
  expect(ctx.save).toHaveBeenCalledOnce();
  expect(ctx.restore).toHaveBeenCalledOnce();
  if (arcCasing) expect(ctx.setLineDash.mock.calls).toEqual([[[5, 5]], [[]], [[5, 5]], [[]]]);
  else expect(ctx.setLineDash).not.toHaveBeenCalled();
  return strokes;
}
afterEach(() => vi.unstubAllGlobals());

describe('hub route strokes', () => {
  it('lifts long routes above the rim and clips only the occluded portion at the horizon', () => {
    const camera = { ...anglesFor(25, 54), size: 600, scale: 1 };
    const [route] = prepareHubRoutes([
      { id: 'US', startLat: 39.5, startLng: -98.35, endLat: 35, endLng: 105 },
    ]);
    const coords = projectHubRoute(route.points, camera);
    const radius = screenRadius(camera);
    const distance = ({ x, y }: ScreenPoint) => Math.hypot(x - 300, y - 300);
    expect(coords[0].visible).toBe(false);
    expect(coords.at(-1)?.visible).toBe(true);
    const first = coords.find(point => point.visible)!;
    expect(distance(first)).toBeCloseTo(radius, 6);
    expect(coords.some(p => p.visible && p.z < 0 && distance(p) > radius + 1)).toBe(true);
    expect(Math.max(...coords.map(distance))).toBeGreaterThan(radius * 1.1);
    const reversed = projectHubRoute([...route.points].reverse(), camera);
    expect(reversed.reverse()).toEqual(coords);
  });

  it('keeps the same raised path with and without the Island casing', () => {
    const plain = render();
    const island = render(false, 0, '#956336');
    expect(island.filter(stroke => stroke.width === 2.2).map(stroke => stroke.ops))
      .toEqual(plain.map(stroke => stroke.ops));
    for (const { points } of routes) {
      expect(Math.hypot(...points[0])).toBeCloseTo(1, 6);
      expect(Math.hypot(...points[points.length - 1])).toBeCloseTo(1, 6);
      expect(Math.hypot(...points[Math.floor(points.length / 2)])).toBeGreaterThan(1.04);
    }
  });

  it('starts a new subpath after an occluded point', () => {
    const path = new RecordingPath();
    expect(traceVisibleRoute(path, [point(0), point(1), point(2, false), point(3), point(4)])).toBe(true);
    expect(path.ops).toEqual([['move', 0, 1], ['line', 1, 1], ['move', 3, 1], ['line', 4, 1]]);
    expect(traceVisibleRoute(new RecordingPath(), [point(1), point(2, false)])).toBe(false);
  });

  it('draws one thin, higher-opacity static guide per visible route without a casing', () => {
    const strokes = render();
    expect(strokes.map(({ color, width, alpha }) => [color, width, alpha])).toEqual([
      [palette.arcBase, 1.4, 1], [palette.arcBase, 1.4, 1],
    ]);
    expect(strokes.every(stroke => stroke.ops.some(([op]) => op === 'line'))).toBe(true);
  });

  it('keeps a distinct Island course visible with motion disabled', () => {
    const strokes = render(false, 0, '#956336');
    expect(strokes.map(({ color, width }) => [color, width])).toEqual([
      ['#956336', 3], [palette.arcBase, 2.2], ['#956336', 3], [palette.arcBase, 2.2],
    ]);
  });

  it('keeps the original base and repeating travel window with a fading tail', () => {
    const at = (time: number) => render(true, time).filter(({ color }) => color === palette.arcPulse);
    const a = at(500);
    const b = at(1000);
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBeGreaterThan(0);
    expect(a.every(({ width }) => width === 2.4)).toBe(true);
    expect(a.some(({ alpha }) => alpha === 0.2)).toBe(true);
    expect(a.some(({ alpha }) => alpha > 0.6)).toBe(true);
    expect(a.map(({ ops }) => ops)).not.toEqual(b.map(({ ops }) => ops));
    expect(at(2700).map(({ ops }) => ops)).toEqual(a.map(({ ops }) => ops));
    expect(render(true).filter(({ width }) => width === 1.4)).toEqual([
      expect.objectContaining({ color: palette.arcGuide, width: 1.4, alpha: 1 }),
      expect.objectContaining({ color: palette.arcGuide, width: 1.4, alpha: 1 }),
    ]);
  });
});
