import type { EarthArc } from '@/components/earth/earthRegions';
import { arcPoints, projectVector, type CobeView, type ScreenPoint, type Vec3 } from './cobeProjection';

const ARC_PERIOD_MS = 2200;
const CASING_WIDTH = 3.45;
const ARC_WIDTH = 2.05;
const FOCUSED_WIDTH = 2.3;
const PULSE_WIDTH = 2.8;
const MUTED_ALPHA = 0.58;

interface HubRoute {
  id: string;
  points: readonly Vec3[];
}

export interface HubRoutePalette {
  arcBase: string;
  arcGuide: string;
  arcPulse: string;
  arcCasing: string;
}

/** Great-circle sampling is independent of the camera; rebuild only when the roster changes. */
export function prepareHubRoutes(arcs: readonly EarthArc[]): HubRoute[] {
  return arcs.map(({ id, startLat, startLng, endLat, endLng }) => ({
    id,
    points: arcPoints({ lat: startLat, lng: startLng }, { lat: endLat, lng: endLng }).points,
  }));
}

/** The hub or a region without an active spoke must not dim every route. */
export function focusedRouteId(routes: readonly Pick<HubRoute, 'id'>[], selected: string | null): string | null {
  return routes.some(({ id }) => id === selected) ? selected : null;
}

/** Reset the pen at the rear hemisphere; never connect two visible islands across the globe. */
export function traceVisibleRoute(path: Pick<Path2D, 'moveTo' | 'lineTo'>, points: readonly ScreenPoint[]) {
  let pen = false;
  let hasSegment = false;
  for (const point of points) {
    if (!point.visible) {
      pen = false;
    } else if (pen) {
      path.lineTo(point.x, point.y);
      hasSegment = true;
    } else {
      path.moveTo(point.x, point.y);
      pen = true;
    }
  }
  return hasSegment;
}

export function drawHubRoutes(
  ctx: CanvasRenderingContext2D,
  routes: readonly HubRoute[],
  view: CobeView,
  palette: HubRoutePalette,
  selected: string | null,
  animate: boolean,
  now: number,
) {
  if (!routes.length) return;
  const focus = focusedRouteId(routes, selected);
  const mainPath = new Path2D();
  const mutedPath = focus ? new Path2D() : null;
  let mainVisible = false;
  let mutedVisible = false;
  const projected = routes.map(({ id, points }) => {
    const coords = points.map(point => projectVector(point, view));
    const muted = !!mutedPath && id !== focus;
    if (muted && mutedPath) mutedVisible = traceVisibleRoute(mutedPath, coords) || mutedVisible;
    else mainVisible = traceVisibleRoute(mainPath, coords) || mainVisible;
    return { coords, muted };
  });
  if (!mainVisible && !mutedVisible) return;
  // Dragging a selected spoke behind the globe should leave the visible context readable.
  const focusVisible = focus !== null && mainVisible;
  const contextAlpha = focusVisible ? MUTED_ALPHA : 1;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const paint = (path: Path2D, width: number, alpha: number) => {
    ctx.lineWidth = width;
    ctx.globalAlpha = alpha;
    ctx.stroke(path);
  };
  // Lay all casings below all colored cores. Otherwise a neighbouring casing
  // can cut a gap in an earlier route at the hub. No shadow or glow is added.
  ctx.strokeStyle = palette.arcCasing;
  if (mutedVisible && mutedPath) paint(mutedPath, CASING_WIDTH, focusVisible ? 0.5 : 0.93);
  if (mainVisible) paint(mainPath, CASING_WIDTH, 0.93);

  const drawLayer = (path: Path2D, width: number, drawMuted: boolean, opacity: number) => {
    ctx.strokeStyle = animate ? palette.arcGuide : palette.arcBase;
    paint(path, width, opacity);
    if (!animate) return;
    ctx.strokeStyle = palette.arcPulse;
    ctx.lineWidth = PULSE_WIDTH;
    for (const [index, { coords, muted }] of projected.entries()) {
      if (muted !== drawMuted) continue;
      // The same travelling window, stagger and period as the original arcs.
      const phase = ((now / ARC_PERIOD_MS + index * 0.37) % 1) * 1.3 - 0.3;
      const n = coords.length - 1;
      const head = Math.floor(Math.min(1, phase + 0.3) * n);
      const tail = Math.max(0, Math.floor(phase * n));
      for (let i = tail; i < head; i += 1) {
        const a = coords[i];
        const b = coords[i + 1];
        if (!a.visible || !b.visible) continue;
        const fade = (i - tail) / Math.max(1, head - tail);
        ctx.globalAlpha = (0.2 + 0.8 * fade) * opacity;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  };
  if (mutedVisible && mutedPath) drawLayer(mutedPath, ARC_WIDTH, true, contextAlpha);
  if (mainVisible) drawLayer(mainPath, focusVisible ? FOCUSED_WIDTH : ARC_WIDTH, false, 1);
  ctx.restore();
}
