import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScreenPoint } from './cobeProjection';
import { drawHubRoutes, focusedRouteId, prepareHubRoutes, traceVisibleRoute } from './hubRoutes';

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
const palette = { arcBase: '#155daf', arcCasing: '#f5f8fc', arcGuide: '#3a83c7', arcPulse: '#092e63' };

function render(selected: string | null, motion = false, now = 500) {
  vi.stubGlobal('Path2D', RecordingPath);
  const strokes: Array<{ color: string; width: number; alpha: number; ops: RecordingPath['ops'] }> = [];
  let current = new RecordingPath();
  const ctx = {
    strokeStyle: '', lineWidth: 0, globalAlpha: 1,
    save: vi.fn(), restore: vi.fn(),
    beginPath() { current = new RecordingPath(); },
    moveTo(x: number, y: number) { current.moveTo(x, y); },
    lineTo(x: number, y: number) { current.lineTo(x, y); },
    stroke(path = current) { strokes.push({ color: this.strokeStyle, width: this.lineWidth, alpha: this.globalAlpha, ops: path.ops }); },
  };
  drawHubRoutes(ctx as unknown as CanvasRenderingContext2D, routes, view, palette, selected, motion, now);
  expect(ctx.save).toHaveBeenCalledOnce();
  expect(ctx.restore).toHaveBeenCalledOnce();
  return strokes;
}
afterEach(() => vi.unstubAllGlobals());

describe('layered hub routes', () => {
  it('chooses a real spoke and leaves the hub or an unbound region unfiltered', () => {
    expect(focusedRouteId(routes, 'BR')).toBe('BR');
    expect(focusedRouteId(routes, 'US')).toBeNull();
    expect(focusedRouteId(routes, null)).toBeNull();
  });

  it('starts a new subpath after an occluded point', () => {
    const path = new RecordingPath();
    expect(traceVisibleRoute(path, [point(0), point(1), point(2, false), point(3), point(4)])).toBe(true);
    expect(path.ops).toEqual([['move', 0, 1], ['line', 1, 1], ['move', 3, 1], ['line', 4, 1]]);
    expect(traceVisibleRoute(new RecordingPath(), [point(1), point(2, false)])).toBe(false);
  });

  it('lays all isolation strokes first and keeps the selected and quieter lines', () => {
    const strokes = render('BR');
    expect(strokes.map(({ color, width, alpha }) => [color, width, alpha])).toEqual([
      [palette.arcCasing, 3.45, 0.5], [palette.arcCasing, 3.45, 0.93],
      [palette.arcBase, 2.05, 0.58], [palette.arcBase, 2.3, 1],
    ]);
    expect(strokes.every(stroke => stroke.ops.some(([op]) => op === 'line'))).toBe(true);
    expect(render('US').map(({ width, alpha }) => [width, alpha])).toEqual([[3.45, 0.93], [2.05, 1]]);
  });

  it('keeps pulse geometry moving on the same guide and draws no pulses in static mode', () => {
    const at = (time: number) => render(null, true, time).filter(({ color }) => color === palette.arcPulse);
    const a = at(500);
    const b = at(1000);
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBeGreaterThan(0);
    expect(a.every(({ width }) => width === 2.8)).toBe(true);
    expect(a.map(({ ops }) => ops)).not.toEqual(b.map(({ ops }) => ops));
    expect(render(null).some(({ color }) => color === palette.arcPulse)).toBe(false);
  });
});
