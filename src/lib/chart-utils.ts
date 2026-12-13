/**
 * Shared chart constants, types, and data transformation utilities
 * Used by metric chart components (`src/components/metric-charts/`) and consumers
 */

import type { NodeStats } from '@/services/api';
import { readConnectionCounts } from '@/lib/komari-rpc-normalizers';
import { LIVE_LINE_GAP_MS, readMetric, readWireRate, reportedNumber } from './liveTelemetry';
import { resourceUsage } from './resourceUsage';

/** Each request gets a predicate invalidated by a newer request or effect cleanup. */
export function createChartRequestGuard() {
  let generation = 0;
  return {
    start() {
      const request = ++generation;
      return () => request === generation;
    },
    invalidate() { generation++; },
  };
}

/** Chart rows use epoch milliseconds so spacing reflects elapsed time. */
export type ChartDataRow = { time: number; [key: string]: number | null };

/**
 * Metric / ping series colors — `--chart-1`…`--chart-9` in `index.css` (per theme).
 * Order: CPU, load, RAM, disk, TCP, UDP, net in, net out, swap; ping lines cycle the same tokens.
 */
export const chartColors = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
  "var(--chart-7)",
  "var(--chart-8)",
  "var(--chart-9)",
] as const;

/** Keep the palette stable; make the next occurrence of each color distinguishable. */
export function pingSeriesStyle(index: number) {
  const repeat = Math.floor(index / chartColors.length);
  return {
    color: chartColors[index % chartColors.length],
    strokeDasharray: repeat === 0 ? undefined : repeat === 1 ? '6 3' : repeat === 2 ? '2 3' : `${repeat + 4} 3 2 3`,
  };
}

export interface LoadRecord {
  time: string;
  cpu: number | null;
  ram: number | null;
  ram_total: number | null;
  swap: number | null;
  swap_total: number | null;
  disk: number | null;
  disk_total: number | null;
  load: number | null;
  process: number | null;
  /** Wire total (TCP + UDP), including records converted from live stats. */
  connections: number | null;
  connections_udp: number | null;
  net_in: number | null;
  net_out: number | null;
}

export interface PingRecord {
  client: string;
  task_id: number;
  time: string;
  value: number;
}

export interface TaskInfo {
  id: number;
  name: string;
  interval: number;
  type?: string;
  loss?: number;
  avg?: number;
  latest?: number;
  max?: number;
  min?: number;
  p50?: number;
  p99?: number;
  p99_p50_ratio?: number;
  total?: number;
}

export interface ChartDataPoint {
  time: number;
  cpu: number | null;
  ram: number | null;
  swap: number | null;
  disk: number | null;
  load: number | null;
  process: number | null;
  connections: number | null;
  connections_udp: number | null;
  network_in: number | null;
  network_out: number | null;
}

/** Convert nested NodeStats (WS / recent API) into flat LoadRecord for charts */
export function nodeStatsToLoadRecord(stats: NodeStats): LoadRecord {
  const tcp = readMetric(stats, 'tcp');
  const udp = readMetric(stats, 'udp');
  return {
    time: stats.updated_at,
    cpu: readMetric(stats, 'cpu'),
    ram: readMetric(stats, 'ramUsed'),
    ram_total: readMetric(stats, 'ramTotal'),
    swap: readMetric(stats, 'swapUsed'),
    swap_total: readMetric(stats, 'swapTotal'),
    disk: readMetric(stats, 'diskUsed'),
    disk_total: readMetric(stats, 'diskTotal'),
    load: readMetric(stats, 'load1'),
    process: readMetric(stats, 'process'),
    connections: tcp === null || udp === null ? null : tcp + udp,
    connections_udp: udp,
    net_in: readWireRate(stats, 'down'),
    net_out: readWireRate(stats, 'up'),
  };
}

export function nodeStatsToLoadRecords(statsList: NodeStats[]): LoadRecord[] {
  return statsList
    .map(nodeStatsToLoadRecord)
    .sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());
}

/** Keep live records on timestamp collisions with an older history snapshot. */
export function mergeLoadRecords(history: LoadRecord[], live: LoadRecord[], maxPoints: number): LoadRecord[] {
  const records = new Map<number, LoadRecord>();
  for (const record of [...history, ...live]) {
    const time = Date.parse(record.time);
    if (Number.isFinite(time)) records.set(time, record);
  }
  return [...records.entries()]
    .sort(([a], [b]) => a - b)
    .slice(-maxPoints)
    .map(([, record]) => record);
}

const gaugePercent = (value: number | null) => value === null ? null : Math.min(value, 100);
const usedPercent = (used: unknown, total: unknown) => {
  const u = reportedNumber(used);
  const t = reportedNumber(total);
  return u === null || t === null ? null : gaugePercent(resourceUsage(u, t));
};
const kibPerSecond = (raw: unknown) => {
  const rate = reportedNumber(raw);
  return rate === null ? null : rate / 1024;
};

// History is downsampled differently for each range. A lower median keeps a
// single interruption from inflating the threshold in a short series.
function historyGapLimit(rows: readonly { time: number }[], fallbackMs = 60_000) {
  const intervals: number[] = [];
  for (let i = 1; i < rows.length; i++) {
    const interval = rows[i].time - rows[i - 1].time;
    if (interval > 0) intervals.push(interval);
  }
  intervals.sort((a, b) => a - b);
  const cadence = intervals.length >= 2 ? intervals[Math.floor((intervals.length - 1) / 2)] : fallbackMs;
  return 3 * cadence;
}

function breakGaps<T extends { time: number }>(rows: T[], limit: number, blank: (time: number) => T) {
  const result: T[] = [];
  for (const row of rows) {
    const prev = result.at(-1);
    if (prev && row.time - prev.time > limit) result.push(blank((prev.time + row.time) / 2));
    result.push(row);
  }
  return result;
}

/** Missing fields are gaps, including in otherwise valid live snapshots. */
export function transformLoadRecords(records: LoadRecord[], realtime = false): ChartDataPoint[] {
  const byTime = new Map<number, ChartDataPoint>();
  for (const r of records) {
    const at = Date.parse(r?.time ?? '');
    if (!Number.isFinite(at)) continue;
    const connections = readConnectionCounts(r.connections, r.connections_udp);
    byTime.set(at, {
      time: at,
      cpu: gaugePercent(reportedNumber(r.cpu)),
      ram: usedPercent(r.ram, r.ram_total),
      swap: usedPercent(r.swap, r.swap_total),
      disk: usedPercent(r.disk, r.disk_total),
      load: reportedNumber(r.load),
      process: reportedNumber(r.process),
      connections: connections.tcp,
      connections_udp: connections.udp,
      network_in: kibPerSecond(r.net_in),
      network_out: kibPerSecond(r.net_out),
    });
  }
  const data = [...byTime.values()].sort((a, b) => a.time - b.time);
  return breakGaps(data, realtime ? LIVE_LINE_GAP_MS : historyGapLimit(data), time => ({
    time, cpu: null, ram: null, swap: null, disk: null, load: null, process: null,
    connections: null, connections_udp: null, network_in: null, network_out: null,
  }));
}

/** Shared chart card CSS class */
export const chartCardClass = "border border-border/50 bg-card/80 backdrop-blur-xl chart-card-hud hud-corners";

/** Shared chart container CSS class */
export const chartContainerClass = "h-[200px] sm:h-[250px] md:h-[280px] w-full !aspect-auto overflow-hidden chart-mobile-optimized";

/** Grid stroke color — theme-aware, using CSS variable */
export const gridStrokeColor = "var(--border)";

/**
 * Process raw ping records into chart-ready data points.
 * - Groups records by time with jitter tolerance
 * - Treats negative values as null (packet loss)
 * - Clips to the specified time window
 */
export function processPingRecords(
  records: PingRecord[],
  tasks: TaskInfo[],
  hours: number,
): ChartDataRow[] {
  if (!records.length) return [];

  // Compute jitter tolerance from task intervals
  const taskIntervals = tasks
    .map(t => t.interval)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  const fallbackIntervalSec = taskIntervals.length ? Math.min(...taskIntervals) : 60;
  const toleranceMs = Math.min(6000, Math.max(800, Math.floor(fallbackIntervalSec * 1000 * 0.25)));

  const samples = records.map(rec => ({ rec, time: Date.parse(rec.time) }))
    .filter(({ rec, time }) => Number.isFinite(time) && Number.isFinite(rec.value))
    .sort((a, b) => a.time - b.time);
  const merged: ChartDataRow[] = [];
  for (const { rec, time } of samples) {
    let row = merged.at(-1);
    if (!row || time - row.time > toleranceMs) {
      row = { time };
      merged.push(row);
    }
    row[rec.task_id] = rec.value < 0 ? null : rec.value;
    row[`__lost:${rec.task_id}`] = rec.value < 0 ? 1 : 0;
  }

  // Clip to the last `hours` window with one extra leading point.
  if (!merged.length) return [];
  const fromTs = merged[merged.length - 1].time - hours * 3600_000;
  const first = merged.findIndex(row => row.time >= fromTs);
  const rows = merged.slice(Math.max(0, first - 1));
  const intervalMs = fallbackIntervalSec * 1000;
  const limit = Math.max(historyGapLimit(rows, intervalMs), 3 * intervalMs);
  return breakGaps(rows, limit, time => ({ time, __gap: 1 }));
}

/**
 * Linear interpolation for missing timestamps, never explicit packet loss.
 * Only interpolates across gaps shorter than maxGapMs.
 */
export function interpolatePingNulls(
  data: ChartDataRow[],
  taskKeys: string[],
  opts: { maxGapMultiplier?: number; minCapMs?: number; maxCapMs?: number } = {},
): ChartDataRow[] {
  if (!data.length || !taskKeys.length) return data;

  const { maxGapMultiplier = 6, minCapMs = 120_000, maxCapMs = 1_800_000 } = opts;

  // Compute median sample interval
  const timestamps = data.map(d => d.time);
  const gaps: number[] = [];
  for (let i = 1; i < timestamps.length; i++) gaps.push(timestamps[i] - timestamps[i - 1]);
  gaps.sort((a, b) => a - b);
  const medianGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 60_000;
  const maxGapMs = Math.min(maxCapMs, Math.max(minCapMs, medianGap * maxGapMultiplier));

  const result = data.map(d => ({ ...d }));

  for (const key of taskKeys) {
    let lastValidIdx: number | null = null;
    for (let i = 0; i < result.length; i++) {
      if (result[i].__gap || result[i][`__lost:${key}`]) {
        lastValidIdx = null;
        continue;
      }
      const val = result[i][key];
      if (val !== null && val !== undefined) {
        if (lastValidIdx !== null && i - lastValidIdx > 1) {
          const gapMs = timestamps[i] - timestamps[lastValidIdx];
          if (gapMs <= maxGapMs) {
            const startVal = result[lastValidIdx][key] as number;
            const endVal = val as number;
            for (let j = lastValidIdx + 1; j < i; j++) {
              const ratio = (timestamps[j] - timestamps[lastValidIdx]) / gapMs;
              result[j][key] = startVal + (endVal - startVal) * ratio;
            }
          }
        }
        lastValidIdx = i;
      }
    }
  }
  return result;
}

/** Statistics use actual samples in the selected window, not grouped/interpolated rows. */
export function summarizePingRecords(records: PingRecord[], hours: number) {
  const valid = records.filter(r => Number.isFinite(Date.parse(r.time)) && Number.isFinite(r.value));
  const latest = valid.reduce((max, r) => Math.max(max, Date.parse(r.time)), -Infinity);
  const byTask = new Map<number, PingRecord[]>();
  for (const record of valid) {
    if (Date.parse(record.time) < latest - hours * 3600_000) continue;
    const samples = byTask.get(record.task_id) ?? [];
    samples.push(record);
    byTask.set(record.task_id, samples);
  }
  return new Map([...byTask].map(([id, samples]) => {
    samples.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
    const values = samples.filter(r => r.value >= 0).map(r => r.value);
    const sorted = [...values].sort((a, b) => a - b);
    const p50 = sorted.length ? sorted[Math.floor(sorted.length * 0.5)] : null;
    const p99 = sorted.length ? sorted[Math.floor(sorted.length * 0.99)] : null;
    return [id, {
      current: values.length ? values[values.length - 1] : null,
      avg: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
      min: sorted[0] ?? null,
      max: sorted.length ? sorted[sorted.length - 1] : null,
      p50,
      p99,
      loss: ((samples.length - values.length) / samples.length) * 100,
      total: samples.length,
      jitter: p99 !== null && p50 !== null ? (p99 - p50) / Math.max(Math.min(p50, 50), 10) : null,
    }];
  }));
}

/**
 * Apply EWMA (Exponential Weighted Moving Average) smoothing to ping data.
 * @param alpha - Smoothing factor (0 < alpha <= 1). Lower = smoother. Default 0.3.
 */
export function ewmaSmooth(
  data: ChartDataRow[],
  taskKeys: string[],
  alpha: number = 0.3,
): ChartDataRow[] {
  if (!data.length || !taskKeys.length) return data;
  const result = data.map(d => ({ ...d }));

  for (const key of taskKeys) {
    let prev: number | null = null;
    for (let i = 0; i < result.length; i++) {
      const val = result[i][key];
      if (val === null || val === undefined) {
        prev = null; // reset on gap
        continue;
      }
      if (prev === null) {
        prev = val as number;
      } else {
        prev = alpha * (val as number) + (1 - alpha) * prev;
        result[i][key] = Math.round(prev * 100) / 100;
      }
    }
  }
  return result;
}
