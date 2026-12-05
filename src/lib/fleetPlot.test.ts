import { expect, it } from 'vitest';
import { fleetPlotCeiling, fleetPlotRuns } from './fleetPlot';

const MiB = 1024 ** 2;

it('scales both lines against their maximum, not a stacked total, and rescales when one is hidden', () => {
  const points = [{ time: 0, up: 14 * MiB, down: 19 * MiB }, { time: 1, up: 2 * MiB, down: 0 }];
  expect(fleetPlotCeiling(points, ['up', 'down'])).toBe(20 * MiB);
  expect(fleetPlotCeiling(points.slice(1).map(p => ({ ...p, down: 35 * MiB })), ['up'])).toBe(2 * MiB);
  expect(fleetPlotCeiling(points.slice(1).map(p => ({ ...p, down: 35 * MiB })), ['up', 'down'])).toBe(50 * MiB);
});

it('preserves actual zero and breaks only the series with a missing point', () => {
  const points = [{ time: 0, up: 0, down: 1 }, { time: 1, up: null, down: 4 }, { time: 2, up: 8, down: null }];
  expect(fleetPlotRuns(points, 'up')).toEqual([[{ index: 0, value: 0 }], [{ index: 2, value: 8 }]]);
  expect(fleetPlotRuns(points, 'down')).toEqual([[{ index: 0, value: 1 }, { index: 1, value: 4 }]]);
});