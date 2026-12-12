import type { EarthArc } from '@/components/earth/earthRegions';
import { arcPoints, projectVector, screenRadius, type CobeView, type ScreenPoint, type Vec3 } from './cobeProjection';

const ARC_PERIOD_MS = 2200;
const ARC_WIDTH = 1.4;
const PULSE_WIDTH = 2.4;

interface HubRoute {
  points: readonly Vec3[];
}

export interface HubRoutePalette {
  arcBase: string;
  arcGuide: string;
  arcPulse: string;
  /** Narrow contrasting edge for the Island chart's pale gold course. */
  arcCasing?: string;
}

/** Great-circle sampling is independent of the camera; rebuild only when the roster changes. */
export function prepareHubRoutes(arcs: readonly EarthArc[]): HubRoute[] {
  return arcs.map(({ startLat, startLng, endLat, endLng }) => ({
    points: arcPoints({ lat: startLat, lng: startLng }, { lat: endLat, lng: endLng }).points,
  }));
}

/** Walk from the hidden sample toward the visible one. The segment first
 * becomes visible at the disc's edge or as it crosses the front plane. */
function horizonPoint(hidden: ScreenPoint, visible: ScreenPoint, view: CobeView): ScreenPoint {
  const dx = visible.x - hidden.x, dy = visible.y - hidden.y;
  const x = hidden.x - view.size / 2, y = hidden.y - view.size / 2;
  const length2 = dx * dx + dy * dy;
  const dot = x * dx + y * dy;
  const inside = Math.max(0, screenRadius(view) ** 2 - x * x - y * y);
  const rim = length2 ? (Math.sqrt(dot * dot + length2 * inside) - dot) / length2 : 1;
  const front = visible.z >= 0 ? -hidden.z / (visible.z - hidden.z) : 1;
  const t = Math.min(rim, front);
  return {
    x: hidden.x + t * dx, y: hidden.y + t * dy,
    z: hidden.z + t * (visible.z - hidden.z), visible: true,
  };
}

/** Keep the hidden samples as pen breaks. Interpolate just the boundary
 * crossings so both the guide and the travelling pulse meet the silhouette. */
export function projectHubRoute(points: readonly Vec3[], view: CobeView): ScreenPoint[] {
  const projected: ScreenPoint[] = [];
  let previous: ScreenPoint | undefined;
  for (const point of points) {
    const next = projectVector(point, view);
    if (previous && previous.visible !== next.visible) {
      projected.push(previous.visible ? horizonPoint(next, previous, view) : horizonPoint(previous, next, view));
    }
    projected.push(next);
    previous = next;
  }
  return projected;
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
  animate: boolean,
  now: number,
) {
  if (!routes.length) return;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const [index, { points }] of routes.entries()) {
    const coords = projectHubRoute(points, view);
    const path = new Path2D();
    if (!traceVisibleRoute(path, coords)) continue;
    ctx.globalAlpha = 1;
    if (palette.arcCasing) {
      ctx.strokeStyle = palette.arcCasing;
      ctx.lineWidth = 3;
      ctx.stroke(path);
      ctx.setLineDash([5, 5]);
    }
    ctx.strokeStyle = animate ? palette.arcGuide : palette.arcBase;
    ctx.lineWidth = palette.arcCasing ? 2.2 : ARC_WIDTH;
    ctx.stroke(path);
    if (palette.arcCasing) ctx.setLineDash([]);
    if (!animate) continue;

    ctx.strokeStyle = palette.arcPulse;
    ctx.lineWidth = PULSE_WIDTH;
    // The original travelling window, stagger and period.
    const phase = ((now / ARC_PERIOD_MS + index * 0.37) % 1) * 1.3 - 0.3;
    const n = coords.length - 1;
    const head = Math.floor(Math.min(1, phase + 0.3) * n);
    const tail = Math.max(0, Math.floor(phase * n));
    for (let i = tail; i < head; i += 1) {
      const a = coords[i];
      const b = coords[i + 1];
      if (!a.visible || !b.visible) continue;
      const fade = (i - tail) / Math.max(1, head - tail);
      ctx.globalAlpha = 0.2 + 0.8 * fade;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  ctx.restore();
}
