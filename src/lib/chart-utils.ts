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

/** A single row of chart data — `time` is always present, other keys are numeric task/metric values */
export type ChartDataRow = { time: string; [key: string]: string | number | null };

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
  time: string;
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

/** Missing fields are gaps, including in otherwise valid live snapshots. */
export function transformLoadRecords(records: LoadRecord[], breakLiveGaps = false): ChartDataPoint[] {
  const data = records.flatMap((r): ChartDataPoint[] => {
    const at = Date.parse(r?.time ?? '');
    if (!Number.isFinite(at)) return [];
    const connections = readConnectionCounts(r.connections, r.connections_udp);
    return [{
      time: new Date(at).toISOString(),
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
    }];
  });
  if (!breakLiveGaps) return data;
  return data.flatMap((row, i) => {
    const prev = Date.parse(data[i - 1]?.time ?? '');
    if (!(Date.parse(row.time) - prev > LIVE_LINE_GAP_MS)) return [row];
    return [{ time: new Date(prev + LIVE_LINE_GAP_MS).toISOString(), cpu: null, ram: null, swap: null, disk: null,
      load: null, process: null, connections: null, connections_udp: null, network_in: null, network_out: null }, row];
  });
}

/** Format tooltip label with date + time */
export function labelFormatter(value: number | string): string {
  return new Date(value).toLocaleString([], {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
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

  const grouped: Record<number, ChartDataRow> = {};
  const anchors: number[] = [];

  for (const rec of records) {
    const ts = new Date(rec.time).getTime();
    let anchor: number | null = null;
    for (const a of anchors) {
      if (Math.abs(a - ts) <= toleranceMs) { anchor = a; break; }
    }
    const use = anchor ?? ts;
    if (!grouped[use]) {
      grouped[use] = { time: new Date(use).toISOString() };
      if (anchor === null) anchors.push(use);
    }
    grouped[use][rec.task_id] = rec.value < 0 ? null : rec.value;
    grouped[use][`__lost:${rec.task_id}`] = rec.value < 0 ? 1 : 0;
  }

  const merged = Object.values(grouped).sort(
    (a: ChartDataRow, b: ChartDataRow) => new Date(a.time as string).getTime() - new Date(b.time as string).getTime(),
  );

  // Clip to the last `hours` window with one extra leading point
  if (merged.length === 0) return [];
  const lastTs = new Date(merged[merged.length - 1].time).getTime();
  const fromTs = lastTs - hours * 3600_000;
  let startIdx = 0;
  for (let i = 0; i < merged.length; i++) {
    if (new Date(merged[i].time).getTime() >= fromTs) {
      startIdx = Math.max(0, i - 1);
      break;
    }
  }
  return merged.slice(startIdx);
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
  const timestamps = data.map(d => new Date(d.time).getTime());
  const gaps: number[] = [];
  for (let i = 1; i < timestamps.length; i++) gaps.push(timestamps[i] - timestamps[i - 1]);
  gaps.sort((a, b) => a - b);
  const medianGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 60_000;
  const maxGapMs = Math.min(maxCapMs, Math.max(minCapMs, medianGap * maxGapMultiplier));

  const result = data.map(d => ({ ...d }));

  for (const key of taskKeys) {
    let lastValidIdx: number | null = null;
    for (let i = 0; i < result.length; i++) {
      if (result[i][`__lost:${key}`]) {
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