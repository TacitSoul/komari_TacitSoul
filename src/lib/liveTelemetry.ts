import type { NodeStats, NodeWithStatus } from '@/services/api';
import { resourceUsage } from './resourceUsage';

export const SAMPLE_FRESH_MS = 15_000;
export const LIVE_LINE_GAP_MS = 6_000;
export type SampleState = { at: number; fromCache: boolean; unverifiable?: boolean };
export type NodeSample = SampleState & { online: boolean };
export type NodeLiveState = 'waiting' | 'stale' | 'online' | 'offline';
export type ObservedNodeStatus = 'online' | 'offline' | 'unknown';
type Direction = 'up' | 'down';
type Capacity = 'ram' | 'disk' | 'swap';
type CounterReading = { value: number; at: number };
export type TrafficCounters = Partial<Record<Direction, CounterReading>>;

/** Project once before handing nodes to any renderer. The roster itself is independent of evidence. */
export function projectNodeSample(node: NodeWithStatus, sample: NodeSample | undefined, now: number): NodeWithStatus {
  const phase = sample ? samplePhase(sample, now) : 'waiting';
  const liveState = phase === 'fresh' && sample ? (sample.online ? 'online' : 'offline') : phase === 'stale' ? 'stale' : 'waiting';
  const status = liveState === 'online' || liveState === 'offline' ? liveState : 'unknown';
  const stats = status === 'online' ? node.stats : undefined;
  return node.status === status && node.liveState === liveState && node.stats === stats ? node : { ...node, status, liveState, stats };
}

export function countNodeStatuses(nodes: readonly Pick<NodeWithStatus, 'status'>[]) {
  const counts = { online: 0, offline: 0, unknown: 0 };
  for (const { status } of nodes) counts[status]++;
  return counts;
}

export function samplePhase(sample: SampleState, now: number): 'waiting' | 'stale' | 'fresh' {
  if (sample.unverifiable) return 'stale';
  if (!sample.at) return 'waiting';
  return sample.fromCache || now - sample.at >= SAMPLE_FRESH_MS ? 'stale' : 'fresh';
}

export function reportedNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

// Keep wire presence with the snapshot, including when a valid zero equals the legacy default.
const metricReaders = {
  cpu: (s: NodeStats) => s.cpu?.usage,
  ramUsed: (s: NodeStats) => s.ram?.used,
  ramTotal: (s: NodeStats) => s.ram?.total,
  diskUsed: (s: NodeStats) => s.disk?.used,
  diskTotal: (s: NodeStats) => s.disk?.total,
  swapUsed: (s: NodeStats) => s.swap?.used,
  swapTotal: (s: NodeStats) => s.swap?.total,
  load1: (s: NodeStats) => s.load?.load1,
  load5: (s: NodeStats) => s.load?.load5,
  load15: (s: NodeStats) => s.load?.load15,
  uptime: (s: NodeStats) => s.uptime,
  process: (s: NodeStats) => s.process,
  tcp: (s: NodeStats) => s.connections?.tcp,
  udp: (s: NodeStats) => s.connections?.udp,
};
type Metric = keyof typeof metricReaders;
const bits = Object.fromEntries(Object.keys(metricReaders).map((field, i) => [field, 1 << i])) as Record<Metric, number>;

export function metricPresence(wire: Partial<Record<Metric, unknown>>) {
  let mask = 0;
  for (const field of Object.keys(wire) as Metric[]) if (reportedNumber(wire[field]) !== null) mask |= bits[field];
  return mask;
}

export function readMetric(stats: NodeStats | undefined, field: Metric): number | null {
  if (!stats || (stats.liveMetricFields !== undefined && !(stats.liveMetricFields & bits[field]))) return null;
  return reportedNumber(metricReaders[field](stats));
}

export function readCapacity(stats: NodeStats | undefined, kind: Capacity, inventoryTotal?: number) {
  const used = readMetric(stats, `${kind}Used`);
  const reportedTotal = readMetric(stats, `${kind}Total`);
  // An explicit zero capacity (e.g. no swap) must not be replaced by inventory.
  const capacity = reportedTotal ?? reportedNumber(inventoryTotal);
  const total = capacity === 0 ? null : capacity;
  const percent = used === null || total === null ? null : resourceUsage(used, total);
  return { used, total, percent };
}

export function formatReading(value: number | null, format: (value: number) => string) {
  return value === null ? '—' : format(value);
}

export function readWireTotal(stats: NodeStats | undefined, direction: Direction): number | null {
  const amount = reportedNumber(stats?.network?.[direction === 'up' ? 'totalUp' : 'totalDown']);
  if (amount === null) return null;
  // Legacy caches did not distinguish an absent zero counter from a reported one.
  return (stats?.liveTotals?.[direction] ?? amount > 0) ? amount : null;
}

function counterReading(stats: NodeStats | undefined, direction: Direction): CounterReading | undefined {
  const retained = stats?.lastTraffic?.[direction];
  if (retained && reportedNumber(retained.value) !== null && Number.isFinite(retained.at) && retained.at > 0) return retained;
  const value = readWireTotal(stats, direction);
  const at = Date.parse(stats?.updated_at ?? '');
  if (value !== null && Number.isFinite(at) && at > 0) return { value, at };
}

/** Keep the last actually reported counter for each direction, not the last packet's defaults. */
export function retainTrafficCounters(stats: NodeStats, previous: NodeStats | undefined): NodeStats {
  const lastTraffic: TrafficCounters = {};
  for (const direction of ['up', 'down'] as const) {
    const old = counterReading(previous, direction);
    const incoming = counterReading(stats, direction);
    const reading = old && (!incoming || old.at >= incoming.at) ? old : incoming;
    if (reading) lastTraffic[direction] = reading;
  }
  return { ...stats, lastTraffic };
}

export function readNodeTotal(node: Pick<NodeWithStatus, 'stats' | 'lastStats'> | undefined, direction: Direction): number | null {
  const last = counterReading(node?.lastStats, direction);
  const live = counterReading(node?.stats, direction);
  return (last && (!live || last.at >= live.at) ? last : live)?.value ?? null;
}

export function readWireRate(stats: NodeStats | undefined, direction: Direction): number | null {
  return stats?.liveRateFields?.[direction] === false ? null : reportedNumber(stats?.network?.[direction]);
}

export function presentWireRate(stats: NodeStats | undefined, direction: Direction, format: (value: number) => string) {
  return formatReading(readWireRate(stats, direction), format);
}

/** A whole-scope rate needs every member's state and every online contributor in that direction. */
export function summarizeNetworkRates(nodes: readonly Pick<NodeWithStatus, 'status' | 'stats'>[]) {
  const online = nodes.filter(node => node.status === 'online');
  if (!online.length || nodes.some(node => node.status === 'unknown')) return { up: null, down: null };
  const sum = (direction: Direction) => online.reduce<number | null>((acc, node) => {
    const rate = readWireRate(node.stats, direction);
    return acc === null || rate === null ? null : reportedNumber(acc + rate);
  }, 0);
  return { up: sum('up'), down: sum('down') };
}

/** Do not calculate quota usage when one of the required inputs is absent. */
export function measuredTrafficUsed(up: number | null, down: number | null, mode: string | null | undefined, defaultMode: 'sum' | 'max' = 'sum') {
  const type = mode?.trim().toLowerCase();
  if (type === 'up') return up;
  if (type === 'down') return down;
  if (up === null || down === null) return null;
  if (type === 'min') return Math.min(up, down);
  if (type === 'max' || (type !== 'sum' && defaultMode === 'max')) return Math.max(up, down);
  return reportedNumber(up + down);
}