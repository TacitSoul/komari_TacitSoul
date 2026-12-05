import { describe, expect, it } from 'vitest';
import { alignFleetRateDay, RATE_BUCKET_MS, rateDayBounds } from './fleetRateDay';

const bounds = rateDayBounds(Date.parse('2026-12-04T08:53:25Z'));
const point = (index: number, value: number | null, count = 1) => ({
  time: new Date(bounds.start + index * RATE_BUCKET_MS).toISOString(), value, count,
});
const series = (metric_key: string, entity_id: string, ...points: ReturnType<typeof point>[]) => ({
  interval_seconds: 300, metric_key, entity_id, points,
});

describe('24-hour fleet rate', () => {
  it('uses 288 completed 5-minute buckets (including real zero, not missing data)', () => {
    expect(bounds.end).toBe(Date.parse('2026-12-04T08:50:00Z'));
    const day = alignFleetRateDay({ series: [
      series('net.out.rate', 'a', point(0, 7), point(1, 0), point(2, null), point(288, 999)),
      series('net.in.rate', 'a', point(0, 50), point(1, 0, 0), point(287, 40)),
      series('net.out.rate', 'b', point(0, 11), point(0, 13)),
      series('net.out.rate', 'unauthorized', point(0, 900)),
    ] }, ['a', 'b'], bounds);
    expect(day.points).toHaveLength(288);
    expect(day.points[0]).toMatchObject({ time: bounds.start, up: 20, down: 50, upNodes: 2, downNodes: 1 });
    expect(day.points[1]).toMatchObject({ up: 0, down: null, upNodes: 1, downNodes: 0 });
    expect(day.points[2]).toMatchObject({ up: null, down: null, upNodes: 0, downNodes: 0 });
    expect(day.points.at(-1)).toMatchObject({ time: bounds.end - RATE_BUCKET_MS, up: null, down: 40 });
    expect(day.hasData).toBe(true);
  });

  it('does not present malformed data or unexpected interval as a successful empty chart', () => {
    expect(() => alignFleetRateDay(null, ['a'], bounds)).toThrow();
    expect(() => alignFleetRateDay({ series: [{ ...series('net.out.rate', 'a', point(0, 11)), interval_seconds: 600 }] }, ['a'], bounds)).toThrow();
    expect(() => alignFleetRateDay({ series: [{ ...series('net.out.rate', 'a'), points: 'broken' }] }, ['a'], bounds)).toThrow('Invalid network metric points');
    expect(() => alignFleetRateDay({ series: [{ ...series('net.out.rate', 'a'), points: [{ time: 'bad-date', value: 0 }] }] }, ['a'], bounds)).toThrow('Invalid network metric sample');
    expect(alignFleetRateDay({ series: [series('net.in.rate', 'a')] }, ['a'], bounds).hasData).toBe(false);
    expect(alignFleetRateDay({ series: [] }, ['a'], bounds).hasData).toBe(false);
  });
});