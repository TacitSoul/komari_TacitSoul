import createGlobe, { type COBEOptions } from 'cobe';

const context: WebGLContextAttributes = {
  // Match cobe 2's defaults as well as this theme's overrides on the first getContext call.
  alpha: true,
  stencil: false,
  depth: false,
  preserveDrawingBuffer: false,
  antialias: false,
  powerPreference: 'high-performance',
  desynchronized: true,
};

export function createGlobeBasemap(canvas: HTMLCanvasElement, options: Omit<COBEOptions, 'context'>) {
  try {
    const gl = canvas.getContext('webgl2', context) ?? canvas.getContext('webgl', context);
    // cobe returns a no-op object for missing contexts, which is not a successful map.
    if (!gl || gl.isContextLost()) return null;
    return createGlobe(canvas, { ...options, context });
  } catch {
    return null;
  }
}