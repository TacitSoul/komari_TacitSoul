import type { PingOverviewBucket } from '@/matrix/types/komari';

export function confirmedProbeFailure(
  confirmed: boolean,
  loss: number | null,
  buckets: readonly Pick<PingOverviewBucket, 'lost'>[],
): number | null {
  if (!confirmed || loss === null || !Number.isFinite(loss) || loss <= 0 || loss > 100) return null;
  // A rate alone (from an old or incomplete overview) isn't evidence of a recent failure.
  return buckets.some(bucket => bucket.lost > 0) ? loss : null;
}

export function mostSevereProbeFailure<T>(
  probes: readonly T[],
  failureRate: (probe: T) => number | null,
): { probe: T; rate: number } | null {
  let worst: { probe: T; rate: number } | null = null;
  for (const probe of probes) {
    const rate = failureRate(probe);
    // Keep configured order for ties.
    if (rate !== null && (!worst || rate > worst.rate)) worst = { probe, rate };
  }
  return worst;
}

/** Network overview thresholds: >5% critical, (0, 5]% degraded. */
export function probeFailureSeverity(rate: number) {
  return rate > 5 ? 'critical' : 'degraded';
}