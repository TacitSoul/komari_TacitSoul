import type { RateChartPoint } from './fleetRateDay';
import { niceRateCeiling } from './rateScale';

export const RATE_DIRECTIONS = ['up', 'down'] as const;
export type RateDirection = typeof RATE_DIRECTIONS[number];

/** Use one linear scale based only on what is drawn, never the sum of the two rates. */
export function fleetPlotCeiling(points: readonly RateChartPoint[], visible: readonly RateDirection[]) {
  return niceRateCeiling(points.reduce((max, point) => visible.reduce((n, d) => Math.max(n, point[d] ?? 0), max), 0));
}

/** Split the coloured lines independently; a measured zero is still a point. */
export function fleetPlotRuns(points: readonly RateChartPoint[], direction: RateDirection) {
  const runs: { index: number; value: number }[][] = [];
  let run: (typeof runs)[number] | undefined;
  points.forEach((point, index) => {
    const value = point[direction];
    if (value === null) { run = undefined; return; }
    if (!run) { run = []; runs.push(run); }
    run.push({ index, value });
  });
  return runs;
}