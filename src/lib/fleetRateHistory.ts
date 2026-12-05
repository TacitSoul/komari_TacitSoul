import { useSyncExternalStore } from 'react';
import { LIVE_LINE_GAP_MS } from './liveTelemetry';

/**
 * Rolling fleet-wide bandwidth samples for the cluster panel charts.
 *
 * Fed by the app from live polls only (never from the offline cache), so every point is a real
 * reading. Nothing is back-filled: the chart starts with the first sample and grows to MAX points.
 */
export interface FleetRatePoint {
  time: number;
  up: number | null;
  down: number | null;
}

export const FLEET_RATE_MAX_POINTS = 16;
/** Two pushes closer than this are the same tick (e.g. a node-list refresh right after a poll). */
const SAME_TICK_MS = 1_000;

let points: FleetRatePoint[] = [];
const listeners = new Set<() => void>();

export function pushFleetRate(up: number | null, down: number | null, time = Date.now()) {
  const sample: FleetRatePoint = {
    time,
    up: up !== null && Number.isFinite(up) && up >= 0 ? up : null,
    down: down !== null && Number.isFinite(down) && down >= 0 ? down : null,
  };
  const last = points[points.length - 1];
  if (last && time < last.time) return;
  if (last && time - last.time < SAME_TICK_MS) {
    if (last.up === sample.up && last.down === sample.down) return;
    points = [...points.slice(0, -1), sample];
  } else {
    const gap = last && time - last.time > LIVE_LINE_GAP_MS ? [{ time: last.time + LIVE_LINE_GAP_MS, up: null, down: null }] : [];
    points = [...points, ...gap, sample].slice(-FLEET_RATE_MAX_POINTS);
  }
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => points;

export function useFleetRateHistory(): FleetRatePoint[] {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function resetFleetRateHistory() {
  if (!points.length) return;
  points = [];
  for (const listener of [...listeners]) listener();
}

export const getFleetRateHistory = getSnapshot;