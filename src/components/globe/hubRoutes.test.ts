import { afterEach, describe, expect, it, vi } from 'vitest';
import { anglesFor, projectVector, screenRadius, type ScreenPoint } from './cobeProjection';
import { drawHubRoutes, prepareHubRoutes, traceVisibleRoute } from './hubRoutes';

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
  it('keeps the Island course to a far-side region inside the horizon', () => {
    const camera = { ...anglesFor(35, 105), size: 600, scale: 1 };
    const [route] = prepareHubRoutes([
      { id: 'US', startLat: 39.5, startLng: -98.35, endLat: 35, endLng: 105 },
    ], 'surface');
    const coords = route.points.map(point => projectVector(point, camera));
    expect(coords[0].visible).toBe(false);
    expect(coords.at(-1)?.visible).toBe(true);
    for (const { x, y } of coords) {
      expect(Math.hypot(x - 300, y - 300)).toBeLessThanOrEqual(screenRadius(camera) + 1e-6);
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
