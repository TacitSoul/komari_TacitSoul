import { reportedNumber } from "@/lib/liveTelemetry";
import type { LoadRecord } from "@/matrix/types/komari";

export const TRAFFIC_UP_METRIC = "traffic.up";
export const TRAFFIC_DOWN_METRIC = "traffic.down";
export const RATE_UP_METRIC = "net.out.rate";
export const RATE_DOWN_METRIC = "net.in.rate";

export const TODAY_TRAFFIC_METRIC_KEYS = [
  TRAFFIC_UP_METRIC,
  TRAFFIC_DOWN_METRIC,
  RATE_UP_METRIC,
  RATE_DOWN_METRIC,
] as const;

export const TODAY_TRAFFIC_AGGREGATION = {
  [TRAFFIC_UP_METRIC]: "sum",
  [TRAFFIC_DOWN_METRIC]: "sum",
  [RATE_UP_METRIC]: "max",
  [RATE_DOWN_METRIC]: "max",
} as const;

export interface TrafficMetricSeries {
  metricKey: string;
  client: string;
  intervalSeconds?: number;
  points: Array<{ time: string; value: number | null; count: number }>;
}

export interface TodayTrafficStat {
  uuid: string;
  trafficUp: number | null;
  trafficDown: number | null;
  peakUp: number | null;
  peakUpAt: number | null;
  peakDown: number | null;
  peakDownAt: number | null;
  sampleCount: number;
  hasSamples: boolean;
}

export interface TodayTrafficSample {
  timeMs: number;
  up: number | null;
  down: number | null;
}

function emptyStat(uuid: string): TodayTrafficStat {
  return { uuid, trafficUp: null, trafficDown: null, peakUp: null, peakUpAt: null,
    peakDown: null, peakDownAt: null, sampleCount: 0, hasSamples: false };
}

function observedPoint(point: TrafficMetricSeries["points"][number]) {
  return Number.isFinite(point.count) && point.count > 0 ? reportedNumber(point.value) : null;
}

function recordPeak(stat: TodayTrafficStat, direction: 'up' | 'down', value: number, timeMs: number) {
  const [peak, at] = direction === 'up' ? ['peakUp', 'peakUpAt'] as const : ['peakDown', 'peakDownAt'] as const;
  const previous = stat[peak];
  if (previous === null || value > previous) {
    stat[peak] = value;
    stat[at] = value > 0 ? timeMs : null;
  }
}

export function summarizeTodayTrafficMetrics(series: TrafficMetricSeries[], uuids: string[]): TodayTrafficStat[] {
  const stats = new Map(uuids.map((uuid) => [uuid, emptyStat(uuid)] as const));
  const sampleTimes = new Map(uuids.map((uuid) => [uuid, new Set<number>()] as const));
  for (const { client, metricKey, points } of series) {
    const stat = stats.get(client);
    if (!stat || !TODAY_TRAFFIC_METRIC_KEYS.some(key => key === metricKey)) continue;
    for (const point of points) {
      const value = observedPoint(point);
      const timeMs = Date.parse(point.time);
      if (value === null || !Number.isFinite(timeMs)) continue;
      sampleTimes.get(client)?.add(timeMs);
      switch (metricKey) {
        case TRAFFIC_UP_METRIC: stat.trafficUp = (stat.trafficUp ?? 0) + value; break;
        case TRAFFIC_DOWN_METRIC: stat.trafficDown = (stat.trafficDown ?? 0) + value; break;
        case RATE_UP_METRIC: recordPeak(stat, 'up', value, timeMs); break;
        case RATE_DOWN_METRIC: recordPeak(stat, 'down', value, timeMs); break;
      }
    }
  }
  for (const [uuid, stat] of stats) {
    stat.sampleCount = sampleTimes.get(uuid)?.size ?? 0;
    stat.hasSamples = stat.sampleCount > 0;
  }
  return [...stats.values()];
}

export function buildTodayTrafficMetricSamples(series: TrafficMetricSeries[], uuid: string): TodayTrafficSample[] {
  const samples = new Map<number, TodayTrafficSample>();
  for (const { client, metricKey, points } of series) {
    if (client !== uuid || (metricKey !== RATE_UP_METRIC && metricKey !== RATE_DOWN_METRIC)) continue;
    for (const point of points) {
      const value = observedPoint(point);
      const timeMs = Date.parse(point.time);
      if (value === null || !Number.isFinite(timeMs)) continue;
      const sample = samples.get(timeMs) ?? { timeMs, up: null, down: null };
      sample[metricKey === RATE_UP_METRIC ? 'up' : 'down'] = value;
      samples.set(timeMs, sample);
    }
  }
  return [...samples.values()].sort((left, right) => right.timeMs - left.timeMs);
}

function recordTimeMs(record: LoadRecord) {
  if (typeof record.time === "number") {
    return record.time > 1_000_000_000_000 ? record.time : record.time * 1000;
  }
  return Date.parse(record.time);
}

function counterDelta(current: number | null, previous: number | null) {
  if (current === null || previous === null) return null;
  return current >= previous ? current - previous : current;
}

export function summarizeTodayTrafficRecords(uuid: string, records: LoadRecord[], startMs: number, endMs: number): TodayTrafficStat {
  const stat = emptyStat(uuid);
  const sorted = records
    .map((record) => ({ record, timeMs: recordTimeMs(record) }))
    .filter(({ timeMs }) => Number.isFinite(timeMs) && timeMs <= endMs)
    .sort((left, right) => left.timeMs - right.timeMs);

  let previous: { time: number; up: number | null; down: number | null } | undefined;
  for (const { record, timeMs } of sorted) {
    const up = reportedNumber(record.net_total_up);
    const down = reportedNumber(record.net_total_down);
    if (timeMs >= startMs) {
      // A missing counter cannot seed a baseline or stand in for a reset to zero.
      // Keep gaps separate instead of bridging across a potentially unobserved reset.
      const du = previous && previous.time < timeMs ? counterDelta(up, previous.up) : null;
      const dd = previous && previous.time < timeMs ? counterDelta(down, previous.down) : null;
      const netOut = reportedNumber(record.net_out);
      const netIn = reportedNumber(record.net_in);
      if (du !== null) stat.trafficUp = (stat.trafficUp ?? 0) + du;
      if (dd !== null) stat.trafficDown = (stat.trafficDown ?? 0) + dd;
      if (netOut !== null) recordPeak(stat, 'up', netOut, timeMs);
      if (netIn !== null) recordPeak(stat, 'down', netIn, timeMs);
      if (du !== null || dd !== null || netOut !== null || netIn !== null) stat.sampleCount++;
    }
    previous = { time: timeMs, up, down };
  }
  stat.hasSamples = stat.sampleCount > 0;
  return stat;
}

export function buildTodayTrafficRecordSamples(records: LoadRecord[], startMs: number, endMs: number): TodayTrafficSample[] {
  return records.flatMap((record) => {
    const timeMs = recordTimeMs(record);
    if (!Number.isFinite(timeMs) || timeMs < startMs || timeMs > endMs) return [];
    const up = reportedNumber(record.net_out);
    const down = reportedNumber(record.net_in);
    return up !== null || down !== null ? [{ timeMs, up, down }] : [];
  }).sort((left, right) => right.timeMs - left.timeMs);
}
