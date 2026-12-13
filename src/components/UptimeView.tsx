import { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef, memo } from 'react';
import { useTranslation } from 'react-i18next';
import { UptimeListControls } from './uptime/UptimeListControls';
import { UptimeListHeading } from './uptime/UptimeListHeading';
import { UptimeNodeRow } from './uptime/UptimeNodeRow';
import './uptime/uptime-list.css';
import { apiService } from '@/services/api';
import type { NodeWithStatus } from '@/services/api';
import { useAppConfig } from '@/hooks/useAppConfig';
import {
  computeNodeUptime,
  needsUptimeRefresh,
  isCurrentUptimeRequest,
  sortUptimeNodes,
  buildUptimeRanges,
  type UptimeResult,
  type LoadRecord,
} from '@/lib/uptime-utils';

/* ──────────────────────────────────────────────────────────────
   Constants
   ────────────────────────────────────────────────────────────── */
/** Refresh histories at this cadence using one shared view timer. */
const NODE_REFRESH_INTERVAL = 2 * 60_000;

/** Stagger initial fetches to avoid network burst */
const FETCH_STAGGER_MS = 35;



/* ──────────────────────────────────────────────────────────────
   Shared IntersectionObserver — one observer for all rows
   (was: N observers, one per row — wasteful at scale)
   ────────────────────────────────────────────────────────────── */
type VisibilityCb = (visible: boolean) => void;
const visibilityCallbacks = new WeakMap<Element, VisibilityCb>();
let sharedObserver: IntersectionObserver | null = null;

function getSharedObserver(): IntersectionObserver {
  if (sharedObserver) return sharedObserver;
  sharedObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const cb = visibilityCallbacks.get(entry.target);
        if (cb) cb(entry.isIntersecting);
      }
    },
    { rootMargin: '400px' },
  );
  return sharedObserver;
}

function useLazyVisible() {
  const ref = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = getSharedObserver();
    const cb: VisibilityCb = (visible) => {
      if (visible) {
        setIsVisible(true);
        observer.unobserve(el);
        visibilityCallbacks.delete(el);
      }
    };
    visibilityCallbacks.set(el, cb);
    observer.observe(el);
    return () => {
      observer.unobserve(el);
      visibilityCallbacks.delete(el);
    };
  }, []);

  return { ref, isVisible };
}




/* ──────────────────────────────────────────────────────────────
   Module-level history cache
   ────────────────────────────────────────────────────────────── */
interface NodeCache {
  result: UptimeResult;
  fetchedAt: number;
  failed: boolean;
}

interface IncrementalCache {
  nodes: Map<string, NodeCache>;
  rangeHours: number;
  retentionHours: number;
}

let _cache: IncrementalCache | null = null;

/* ──────────────────────────────────────────────────────────────
   Concurrency limiter — cap parallel fetches to N (avoid 50+ in flight)
   ────────────────────────────────────────────────────────────── */
const FETCH_CONCURRENCY = 6;
let _activeFetches = 0;
const _fetchQueue: Array<() => void> = [];

function acquireFetchSlot(): Promise<void> {
  if (_activeFetches < FETCH_CONCURRENCY) {
    _activeFetches++;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    _fetchQueue.push(() => {
      _activeFetches++;
      resolve();
    });
  });
}

function releaseFetchSlot() {
  _activeFetches--;
  const next = _fetchQueue.shift();
  if (next) next();
}

/* ──────────────────────────────────────────────────────────────
   LazyNodeRow — fetches data only when scrolled into view
   ────────────────────────────────────────────────────────────── */
interface LazyNodeRowProps {
  node: NodeWithStatus;
  rangeHours: number;
  retentionHours: number;
  cache: IncrementalCache;
  now: number;
  forceKey: number;
  /** Index used for tiny initial-fetch stagger */
  indexHint: number;
}

const LazyNodeRow = memo(function LazyNodeRow({
  node,
  rangeHours,
  retentionHours,
  cache,
  now,
  forceKey,
  indexHint,
}: LazyNodeRowProps) {
  const { ref, isVisible } = useLazyVisible();
  const [uptime, setUptime] = useState(() => cache.nodes.get(node.uuid)?.result ?? null);
  const [failed, setFailed] = useState(() => cache.nodes.get(node.uuid)?.failed ?? false);
  const [loading, setLoading] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const lastForceKey = useRef(forceKey);
  const lastRetryKey = useRef(retryKey);
  const fetchDelay = useRef(Math.min(indexHint * FETCH_STAGGER_MS, 500));

  useEffect(() => {
    // Defer even a manual refresh until this row has approached the viewport.
    if (!isVisible) return;
    const isForceRefresh = forceKey !== lastForceKey.current || retryKey !== lastRetryKey.current;
    lastForceKey.current = forceKey;
    lastRetryKey.current = retryKey;

    const cached = cache.nodes.get(node.uuid);
    if (!isForceRefresh && !needsUptimeRefresh(cached?.fetchedAt, cached?.failed ?? false, now, NODE_REFRESH_INTERVAL)) return;

    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const isCurrent = () => isCurrentUptimeRequest(cache, _cache, cancelled);

    const doFetch = async () => {
      await acquireFetchSlot();
      if (!isCurrent()) {
        releaseFetchSlot();
        return;
      }

      setLoading(true);
      try {
        // Short delta requests use a different server bucket tier; never mix cadences.
        const data = await apiService.getLoadHistory(node.uuid, rangeHours, { loadType: 'cpu', throwOnError: true, deduplicate: false, strictRecords: true });
        if (!isCurrent()) return;
        if (!data) throw new Error('Missing load history response');
        const records = data.records as unknown as LoadRecord[];
        const entry: NodeCache = {
          result: computeNodeUptime(records, rangeHours, node.created_at, retentionHours, now),
          fetchedAt: now,
          failed: false,
        };
        cache.nodes.set(node.uuid, entry);
        setUptime(entry.result);
        setFailed(false);
      } catch {
        if (!isCurrent()) return;
        if (cached) cache.nodes.set(node.uuid, { ...cached, failed: true });
        setFailed(true);
      } finally {
        releaseFetchSlot();
        if (isCurrent()) setLoading(false);
      }
    };

    // Stagger initial fetches a touch to spread network load smoothly
    const delay = !cached ? fetchDelay.current : 0;
    if (delay > 0) {
      timeoutId = setTimeout(doFetch, delay);
    } else {
      doFetch();
    }

    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [isVisible, forceKey, retryKey, node.uuid, node.created_at, retentionHours, rangeHours, cache, now]);

  return (
    <div ref={ref}>
      <UptimeNodeRow node={node} uptime={uptime} loading={loading} failed={failed} onRetry={() => setRetryKey(k => k + 1)} />
    </div>
  );
});

/* ══════════════════════════════════════════════════════════════
   UptimeView — main exported component
   ══════════════════════════════════════════════════════════════ */
interface UptimeViewProps {
  nodes: NodeWithStatus[];
}

export function UptimeView({ nodes }: UptimeViewProps) {
  const { recordPreserveTime } = useAppConfig();

  const uptimeRanges = useMemo(
    () => buildUptimeRanges(recordPreserveTime),
    [recordPreserveTime],
  );

  const [rangeIdx, setRangeIdx] = useState(0);
  const currentIdx = Math.min(rangeIdx, uptimeRanges.length - 1);
  const range = uptimeRanges[currentIdx];
  const rootRef = useRef<HTMLDivElement>(null);
  const pendingRef = useRef<number | null>(null);
  const chooseRange = (idx: number) => {
    if (idx === currentIdx) return;
    pendingRef.current = idx;
    setRangeIdx(idx);
  };
  useLayoutEffect(() => {
    if (pendingRef.current !== currentIdx) return;
    pendingRef.current = null;
    rootRef.current?.querySelector<HTMLElement>('[data-uptime-range][aria-checked="true"]')?.focus({ preventScroll: true });
  }, [currentIdx]);

  return (
    <div ref={rootRef}>
      <UptimeRangeView
        key={`${range.hours}-${recordPreserveTime}`}
        nodes={nodes}
        rangeHours={range.hours}
        retentionHours={recordPreserveTime}
        uptimeRanges={uptimeRanges}
        rangeIdx={currentIdx}
        onRangeChange={chooseRange}
      />
    </div>
  );
}

interface UptimeRangeViewProps extends UptimeViewProps {
  rangeHours: number;
  retentionHours: number;
  uptimeRanges: Array<{ hours: number; label: string }>;
  rangeIdx: number;
  onRangeChange: (idx: number) => void;
}

function UptimeRangeView({ nodes, rangeHours, retentionHours, uptimeRanges, rangeIdx, onRangeChange }: UptimeRangeViewProps) {
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now);
  const [cache, setCache] = useState<IncrementalCache>(() => {
    if (!_cache || _cache.rangeHours !== rangeHours || _cache.retentionHours !== retentionHours) {
      _cache = { nodes: new Map(), rangeHours, retentionHours };
    }
    return _cache;
  });
  const [forceKey, setForceKey] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), NODE_REFRESH_INTERVAL);
    return () => clearInterval(timer);
  }, []);

  const visibleList = useMemo(() => sortUptimeNodes(nodes), [nodes]);

  const handleRefresh = useCallback(() => {
    // A new object invalidates every queued/in-flight request, while retaining stale data.
    const nextCache = { ...cache, nodes: new Map(cache.nodes) };
    _cache = nextCache;
    setCache(nextCache);
    setNow(Date.now());
    setForceKey((k) => k + 1);
  }, [cache]);

  return (
    <section className="uptime-view uptime-list" aria-labelledby="uptime-list-heading">
      <header className="uptime-list-toolbar">
        <UptimeListHeading rangeHours={rangeHours} showLegend={visibleList.length > 0} />
        {visibleList.length > 0 && (
          <UptimeListControls
            ranges={uptimeRanges}
            rangeIdx={rangeIdx}
            onRangeChange={onRangeChange}
            onRefresh={handleRefresh}
          />
        )}
      </header>
      {visibleList.length > 0 ? (
        <div className="uptime-list-rows">
          {visibleList.map((node, index) => (
            <LazyNodeRow
              key={node.uuid}
              node={node}
              rangeHours={rangeHours}
              retentionHours={retentionHours}
              cache={cache}
              now={now}
              forceKey={forceKey}
              indexHint={index}
            />
          ))}
        </div>
      ) : <p className="uptime-list-empty" role="status">{t('uptime.noVisibleServers')}</p>}
    </section>
  );
}
