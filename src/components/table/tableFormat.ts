/**
 * Tacit Soul's data: OS + arch label, traffic used / limit with the limit-type badge, usage tiers
 * and the expiry / billing cell.
 */
import { formatBytes } from '@/matrix/utils/format';
import { normalizeLimitType, type TrafficLimitType } from '@/components/cards/cardFormat';

import { formatReading, measuredTrafficUsed } from '@/lib/liveTelemetry';

export const SEGMENTS = 10;
export const LATENCY_BLOCKS = SEGMENTS * 2;

/** "DEBIAN AMD64" — family name + architecture, upper case. */
export function osArchLabel(os: string | null | undefined, arch: string | null | undefined): string {
  const upper = (os ?? '').toUpperCase();
  const known = ['DEBIAN', 'UBUNTU', 'CENTOS', 'ALPINE', 'ROCKY', 'ORACLE', 'WINDOWS', 'MACOS'];
  let family = known.find((name) => upper.includes(name)) ?? '';
  // Match "REDHAT" too; agents report "Red Hat Enterprise Linux …" with a space.
  if (!family && (upper.includes('REDHAT') || upper.includes('RED HAT') || upper.includes('RHEL'))) family = 'RHEL';
  if (!family) family = (os ?? '').split(/[\s,._-]+/)[0]?.toUpperCase() || 'LINUX';
  let archKey = (arch ?? '').toUpperCase();
  if (archKey === 'AARCH64') archKey = 'ARM64';
  if (archKey === 'X86_64') archKey = 'AMD64';
  return archKey ? `${family} ${archKey}` : family;
}

/** Tiers: CPU warns above 40 %, alarms above 75 %; memory / disk at 50 % and 80 %. */
export type MetricTier = 'normal' | 'warn' | 'bad';

export function cpuTier(pct: number): MetricTier {
  return pct > 75 ? 'bad' : pct > 40 ? 'warn' : 'normal';
}

export function capacityTier(pct: number): MetricTier {
  return pct > 80 ? 'bad' : pct > 50 ? 'warn' : 'normal';
}

export function filledSegments(pct: number, segments = SEGMENTS): number {
  const clamped = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  return Math.round((clamped / 100) * segments);
}

/** Short labels for the limit type: SUM / OUT / IN / MAX / MIN. */
export function limitTypeShort(type: TrafficLimitType): string {
  switch (type) {
    case 'up':
      return 'OUT';
    case 'down':
      return 'IN';
    case 'max':
      return 'MAX';
    case 'min':
      return 'MIN';
    default:
      return 'SUM';
  }
}

/** "2.44 / 1000 GB" when both sides share a unit, else "512 MB / 1.00 TB". */
export function compactPair(used: number, total: number): string {
  const a = formatBytes(used);
  const b = formatBytes(total);
  const unitA = a.split(' ')[1];
  const unitB = b.split(' ')[1];
  return unitA && unitA === unitB ? `${a.split(' ')[0]} / ${b}` : `${a} / ${b}`;
}

export interface TrafficCell {
  text: string;
  /** null = unlimited (∞ badge). */
  badge: string | null;
  type: TrafficLimitType;
  /** Used share of the limit, for sorting; used bytes when unlimited. */
  sortValue: number | undefined;
}

export function trafficCell(
  totalUp: number | null,
  totalDown: number | null,
  limit: number | null | undefined,
  limitType: string | null | undefined,
): TrafficCell {
  const type = normalizeLimitType(limitType, limit && limit > 0 ? 'max' : 'sum');
  const used = measuredTrafficUsed(totalUp, totalDown, type);
  if (!limit || limit <= 0) {
    return { text: formatReading(used, formatBytes), badge: null, type, sortValue: used ?? undefined };
  }
  return {
    text: used === null ? `— / ${formatBytes(limit)}` : compactPair(used, limit),
    badge: limitTypeShort(type),
    type,
    sortValue: used === null ? undefined : used / limit,
  };
}

/**
 * A different destination is not directly comparable with the fleet's usual target.
 * Use the configured tasks, not successful samples or the filtered set, to find the
 * strict majority. Preserve the chosen ascending/descending order inside each group.
 */
export function groupProbeRows<T extends { original: { uuid: string } }>(
  rows: T[],
  targets: ReadonlyMap<string, number>,
): T[] {
  const counts = new Map<number, number>();
  for (const target of targets.values()) counts.set(target, (counts.get(target) ?? 0) + 1);
  if (counts.size < 2) return rows;
  const main = [...counts].find(([, count]) => count > targets.size / 2)?.[0];
  if (main === undefined) return rows;
  const matching: T[] = [];
  const other: T[] = [];
  for (const row of rows) {
    (targets.get(row.original.uuid) === main ? matching : other).push(row);
  }
  return matching.concat(other);
}
