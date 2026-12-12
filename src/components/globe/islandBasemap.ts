import { geoGraticule, geoPath, type GeoProjection } from 'd3-geo';
import { getEarthLand } from '@/components/earth/earthPolygons';
import type { AppliedAppearance } from '@/hooks/useTheme';
import { screenRadius, type CobeView } from './cobeProjection';

const ink = {
  light: {
    sea: '#55b9b8', foam: '#baf1e1', coast: '#ffface', rim: '#ce9b50',
    highland: '#dff0a2', lowland: '#8aca85', grid: 'rgba(37,111,102,.34)',
  },
  dark: {
    sea: '#1d5269', foam: '#387d88', coast: '#ffe2a9', rim: '#b48d58',
    highland: '#96b974', lowland: '#438b69', grid: 'rgba(255,245,208,.31)',
  },
};

function drawRipples(ctx: CanvasRenderingContext2D, size: number) {
  const spacing = Math.max(44, size * .095);
  ctx.strokeStyle = 'rgba(248,255,234,.38)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let row = 0; row < size / spacing; row++) {
    const y = (row + .5) * spacing;
    for (let x = (row % 2) * spacing; x < size; x += 2 * spacing) {
      ctx.moveTo(x - 8, y);
      ctx.quadraticCurveTo(x - 4, y + 4, x, y);
      ctx.quadraticCurveTo(x + 4, y + 4, x + 8, y);
    }
  }
  ctx.stroke();
}

/**
 * Share the overlay's orthographic camera. The canvas lives behind the routes
 * so a pulse or live status update never reprojects a stationary coastline.
 * This layer also works on devices without WebGL.
 */
export function createIslandBasemap(canvas: HTMLCanvasElement, projection: GeoProjection) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const path = geoPath(projection, ctx);
  const grid = geoGraticule().step([30, 30]).precision(5)();
  const land = getEarthLand();
  let previous: (CobeView & { dpr: number; appearance: AppliedAppearance }) | undefined;

  return (view: CobeView, dpr: number, appearance: AppliedAppearance) => {
    const { size, phi, theta, scale } = view;
    if (previous && previous.phi === phi && previous.theta === theta && previous.size === size &&
        previous.scale === scale && previous.dpr === dpr && previous.appearance === appearance) return;
    previous = { ...view, dpr, appearance };

    const pixels = Math.round(size * dpr);
    if (canvas.width !== pixels || canvas.height !== pixels) canvas.width = canvas.height = pixels;
    const palette = ink[appearance];
    const c = size / 2;
    const radius = screenRadius(view);
    const border = Math.max(2, Math.min(5, radius * .014));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(c, c, radius + border, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = palette.rim;
    ctx.stroke();
    ctx.fillStyle = palette.coast;
    ctx.fill();

    const sea = ctx.createRadialGradient(c - radius * .36, c - radius * .44, 0, c, c, radius * 1.06);
    sea.addColorStop(0, palette.foam);
    sea.addColorStop(1, palette.sea);
    ctx.beginPath();
    ctx.arc(c, c, radius, 0, Math.PI * 2);
    ctx.fillStyle = sea;
    ctx.fill();
    ctx.clip();
    drawRipples(ctx, size);

    const grass = ctx.createLinearGradient(c - radius * .5, c - radius, c + radius * .5, c + radius);
    grass.addColorStop(0, palette.highland);
    grass.addColorStop(1, palette.lowland);
    ctx.beginPath();
    path(land);
    ctx.fillStyle = grass;
    ctx.fill();
    ctx.strokeStyle = palette.coast;
    ctx.lineWidth = Math.min(1.45, Math.max(.8, radius / 180));
    ctx.stroke();

    ctx.beginPath();
    path(grid);
    ctx.strokeStyle = palette.grid;
    ctx.setLineDash([1, 5]);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  };
}
