export const RATE_BUCKET_MS = 5 * 60_000;
export const RATE_DAY_BUCKETS = 288;

export interface RateChartPoint {
  time: number;
  up: number | null;
  down: number | null;
  upNodes?: number;
  downNodes?: number;
}

export function rateDayBounds(now: number) {
  const end = Math.floor(now / RATE_BUCKET_MS) * RATE_BUCKET_MS;
  return { start: end - RATE_DAY_BUCKETS * RATE_BUCKET_MS, end };
}

export function alignFleetRateDay(payload: unknown, ids: readonly string[], bounds: ReturnType<typeof rateDayBounds>) {
  const series = (payload as { series?: unknown } | null)?.series;
  if (!Array.isArray(series)) throw new Error('Invalid network metric response');
  const allowed = new Set(ids);
  const buckets = Array.from({ length: RATE_DAY_BUCKETS }, () => ({ up: new Map<string, number>(), down: new Map<string, number>() }));

  for (const s of series) {
    const dir = s?.metric_key === 'net.out.rate' ? 'up' : s?.metric_key === 'net.in.rate' ? 'down' : null;
    if (!dir || !allowed.has(s.entity_id)) continue;
    if (!Array.isArray(s.points)) throw new Error('Invalid network metric points');
    if (s.points.length && s.interval_seconds !== RATE_BUCKET_MS / 1000) throw new Error('Unexpected network metric interval');
    for (const p of s.points) {
      const at = typeof p?.time === 'string' ? Date.parse(p.time) : NaN;
      if (!Number.isFinite(at) || (p.value !== null &&
          (typeof p.value !== 'number' || !Number.isFinite(p.value) || p.value < 0))) {
        throw new Error('Invalid network metric sample');
      }
      if (p.value === null || p.count === 0) continue;
      const index = (at - bounds.start) / RATE_BUCKET_MS;
      if (!Number.isInteger(index) || index < 0 || index >= buckets.length) continue;
      // One average per visible node and time bucket; never double-count a duplicate.
      buckets[index][dir].set(s.entity_id, p.value);
    }
  }

  function sum(values: Map<string, number>): number | null {
    if (values.size === 0) return null;
    let total = 0;
    for (const value of values.values()) total += value;
    return Number.isFinite(total) ? total : null;
  }
  const points: RateChartPoint[] = buckets.map(({ up, down }, index) => ({
    time: bounds.start + index * RATE_BUCKET_MS, up: sum(up), down: sum(down), upNodes: up.size, downNodes: down.size,
  }));
  return { ...bounds, points, hasData: points.some(p => p.up !== null || p.down !== null) };
}