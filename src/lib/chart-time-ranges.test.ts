import { expect, it } from 'vitest';
import { buildLoadChartTimeRanges, buildModalHistoryRanges, buildPingChartTimeRanges,
  defaultOfflineLoadTimeRange, defaultPingTimeRange, resolveModalHistoryRange } from './chart-time-ranges';

it('keeps the normal load history presets, including the 4h automatic offline fallback', () => {
  expect(buildLoadChartTimeRanges(24).map(x => x.id)).toEqual(['realtime', 4, 24]);
  expect(defaultOfflineLoadTimeRange(24)).toBe(4);
});

it('presents the actual short retention instead of selecting an unrendered 4h button', () => {
  expect(buildLoadChartTimeRanges(3).map(x => x.id)).toEqual(['realtime', 3]);
  expect(defaultOfflineLoadTimeRange(3)).toBe(3);
  expect(buildPingChartTimeRanges(0.5).map(x => x.id)).toEqual([0.5]);
  expect(defaultPingTimeRange(0.5)).toBe(0.5);
});

it('clamps the former 7d modal choices without losing an explicitly available selection', () => {
  const menu = buildModalHistoryRanges(24);
  expect(menu).toEqual([1, 6, 24]);
  expect(resolveModalHistoryRange(menu, 24)).toBe(24);
  expect(resolveModalHistoryRange(menu, 168)).toBe(6);
  const short = buildModalHistoryRanges(3);
  expect(short).toEqual([1, 3]);
  expect(resolveModalHistoryRange(short)).toBe(3);
  expect(buildModalHistoryRanges(720)).toEqual([1, 6, 24, 168]);
});
