import { useEffect, useState } from 'react';
import { rpc2Client } from '@/lib/rpc2';
import { useAppConfig } from '@/hooks/useAppConfig';
import { alignFleetRateDay, RATE_BUCKET_MS, RATE_DAY_BUCKETS, rateDayBounds } from '@/lib/fleetRateDay';

type Day = ReturnType<typeof alignFleetRateDay>;
type Snapshot = { key: string; data?: Day; failed: boolean };

export function useFleetRateDay(rosterKey: string, active: boolean) {
  const { isLoggedIn, username } = useAppConfig();
  const cacheKey = JSON.stringify([rosterKey, isLoggedIn, username]);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!active) return;
    const key = cacheKey;
    const ids: string[] = JSON.parse(rosterKey);
    if (!ids.length) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function refresh() {
      const bounds = rateDayBounds(Date.now());
      try {
        const payload = await rpc2Client.call('public:queryMetrics', {
          start: new Date(bounds.start).toISOString(),
          end: new Date(bounds.end - 1).toISOString(),
          entity_ids: ids,
          metric_keys: ['net.out.rate', 'net.in.rate'],
          max_points: RATE_DAY_BUCKETS,
          aggregation: 'avg',
          fill_empty: false,
        }, { signal: abort.signal, timeout: 12_000 });
        const data = alignFleetRateDay(payload, ids, bounds);
        if (!abort.signal.aborted) setSnapshot({ key, data, failed: false });
      } catch {
        if (!abort.signal.aborted) setSnapshot(old => ({ key, data: old?.key === key ? old.data : undefined, failed: true }));
      } finally {
        if (!abort.signal.aborted) timer = setTimeout(refresh, RATE_BUCKET_MS - Date.now() % RATE_BUCKET_MS + 2_000);
      }
    }

    void refresh();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [active, cacheKey, rosterKey, retry]);

  const current = snapshot?.key === cacheKey ? snapshot : undefined;
  return { data: current?.data, failed: current?.failed ?? false, retry: () => setRetry(n => n + 1) };
}