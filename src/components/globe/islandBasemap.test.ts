import { geoOrthographic } from 'd3-geo';
import { describe, expect, it, vi } from 'vitest';
import { createIslandBasemap } from './islandBasemap';

describe('Island globe basemap', () => {
  it('paints without WebGL and caches the coastline until motion, a resize or a palette change', () => {
    const gradient = { addColorStop: vi.fn() };
    const ctx = {
      save: vi.fn(), restore: vi.fn(), setTransform: vi.fn(), clearRect: vi.fn(),
      beginPath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, closePath() {},
      arc() {}, clip() {}, stroke() {}, fill() {}, setLineDash() {},
      createRadialGradient: () => gradient, createLinearGradient: () => gradient,
    };
    const getContext = vi.fn(() => ctx);
    const canvas = { getContext, width: 0, height: 0 } as unknown as HTMLCanvasElement;
    const projection = geoOrthographic().scale(160).translate([200, 200]);
    const draw = createIslandBasemap(canvas, projection)!;
    expect(getContext.mock.calls).toEqual([['2d']]);
    const view = { size: 400, phi: 0, theta: 0, scale: 1 };
    draw(view, 2, 'light');
    expect(canvas.width).toBe(800);
    expect(canvas.height).toBe(800);
    draw({ ...view }, 2, 'light');
    expect(ctx.clearRect).toHaveBeenCalledOnce();
    draw(view, 2, 'dark');
    expect(ctx.clearRect).toHaveBeenCalledTimes(2);
    draw(view, 1, 'dark');
    expect(canvas.width).toBe(400);
    projection.rotate([90, 0]);
    draw({ ...view, phi: Math.PI / 2 }, 1, 'dark');
    expect(ctx.clearRect).toHaveBeenCalledTimes(4);
    expect(ctx.restore).toHaveBeenCalledTimes(4);
  });
});
