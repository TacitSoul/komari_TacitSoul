import type { EarthRegion } from '@/components/earth/earthRegions';
import type { EarthMarkerStyle } from '@/components/earth/earthPerformance';

interface GlobeCamera {
  phi: number;
  theta: number;
  targetPhi: number | null;
  targetTheta: number | null;
}

/** All maps open at the same angle, independent of the route hub and node data. */
export function createGlobeCamera(): GlobeCamera {
  return { phi: 0, theta: 0.15, targetPhi: null, targetTheta: null };
}

const SPIN_RATE = 0.16; // radians per second

export function advanceGlobeCamera(camera: GlobeCamera, dt: number, spinning: boolean) {
  if (camera.targetPhi !== null && camera.targetTheta !== null) {
    const dPhi = camera.targetPhi - camera.phi;
    const dTheta = camera.targetTheta - camera.theta;
    camera.phi += dPhi * 0.1;
    camera.theta += dTheta * 0.1;
    if (Math.abs(dPhi) < 0.001 && Math.abs(dTheta) < 0.001) {
      camera.targetPhi = null;
      camera.targetTheta = null;
    }
  } else if (spinning) {
    camera.phi += SPIN_RATE * dt;
  }
}

/** Ignore traffic updates, but never reuse a region's old membership or online count. */
export function regionsKey(regions: readonly EarthRegion[]) {
  return JSON.stringify(regions.map((region) => [
    region.code,
    region.status,
    region.online,
    region.nodes.map((node) => [node.uuid, node.status]),
  ]));
}

export function markerClassName(region: EarthRegion, style: EarthMarkerStyle, selected: string | null, hub: string | null) {
  return `dot-marker status-${region.status}${style === 'lite' ? ' is-lite' : ''}${style === 'rich' ? ' is-rich' : ''}${region.code === selected ? ' is-selected' : ''}${region.code === hub ? ' is-hub' : ''}`;
}

export interface RegionCardLayout {
  slotWidth: number;
  slotHeight: number;
  globeSize: number;
  markerWidth: number;
  markerHeight: number;
  cardWidth: number;
  cardHeight: number;
}

/** The host is centred in the slot; selected flags are scaled to 1.5 in CSS. */
export function regionCardPosition(x: number, y: number, layout: RegionCardLayout) {
  const { slotWidth, slotHeight, globeSize, markerWidth, markerHeight, cardWidth, cardHeight } = layout;
  const markerX = (slotWidth - globeSize) / 2 + x;
  const markerY = (slotHeight - globeSize) / 2 + y;
  const halfWidth = markerWidth * 1.5 / 2;
  const halfHeight = markerHeight * 1.5 / 2;
  let left = markerX + halfWidth + 14;
  if (left + cardWidth > slotWidth - 8) left = markerX - halfWidth - cardWidth - 14;
  const top = Math.min(Math.max(8, markerY - halfHeight - 10), Math.max(8, slotHeight - cardHeight - 8));
  return { left: Math.max(8, Math.round(left)), top: Math.round(top) };
}
