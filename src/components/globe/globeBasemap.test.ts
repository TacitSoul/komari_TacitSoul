import { beforeEach, describe, expect, it, vi } from 'vitest';
import createGlobe, { type COBEOptions } from 'cobe';
import { createGlobeBasemap } from './globeBasemap';

vi.mock('cobe', () => ({ default: vi.fn() }));
const options: Omit<COBEOptions, 'context'> = {
  width: 250, height: 250, phi: 0, theta: 0, diffuse: 1.2, dark: 0, devicePixelRatio: 1,
  mapSamples: 8000, mapBrightness: 8, baseColor: [0.9, 0.9, 0.92], markerColor: [0.3, 0.4, 0.8], glowColor: [0.88, 0.88, 0.92],
};
const element = (getContext: ReturnType<typeof vi.fn>) => ({ getContext }) as unknown as HTMLCanvasElement;

describe('globe 3D basemap availability', () => {
  beforeEach(() => { vi.mocked(createGlobe).mockReset(); });

  it('passes identical context options to the preflight and the real renderer', () => {
    const globe = { update: vi.fn(), destroy: vi.fn() };
    vi.mocked(createGlobe).mockReturnValue(globe);
    const getContext = vi.fn().mockReturnValue({ isContextLost: () => false });
    const canvas = element(getContext);
    expect(createGlobeBasemap(canvas, options)).toBe(globe);
    expect(getContext).toHaveBeenCalledOnce();
    const attrs = getContext.mock.calls[0][1];
    expect(attrs).toMatchObject({ alpha: true, antialias: false, depth: false });
    expect(createGlobe).toHaveBeenCalledWith(canvas, { ...options, context: attrs });
  });

  it('tries WebGL 1 if WebGL 2 is unavailable', () => {
    const globe = { update: vi.fn(), destroy: vi.fn() };
    vi.mocked(createGlobe).mockReturnValue(globe);
    const getContext = vi.fn().mockReturnValueOnce(null).mockReturnValueOnce({ isContextLost: () => false });
    expect(createGlobeBasemap(element(getContext), options)).toBe(globe);
    expect(getContext.mock.calls.map(call => call[0])).toEqual(['webgl2', 'webgl']);
  });

  it('reports the missing renderer when both contexts fail or a context is already lost', () => {
    expect(createGlobeBasemap(element(vi.fn().mockReturnValue(null)), options)).toBeNull();
    expect(createGlobeBasemap(element(vi.fn().mockReturnValue({ isContextLost: () => true })), options)).toBeNull();
    expect(createGlobe).not.toHaveBeenCalled();
  });
});