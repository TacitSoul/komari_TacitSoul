import { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef, memo } from 'react';
import { useTranslation } from 'react-i18next';
import { UptimeListControls } from './uptime/UptimeListControls';
import { UptimeNodeRow } from './uptime/UptimeNodeRow';
import './uptime/uptime-list.css';
import { apiService } from '@/services/api';
import type { NodeWithStatus } from '@/services/api';
import { useAppConfig } from '@/hooks/useAppConfig';
import {
  computeUptime,
  observableStart,
  needsUptimeRefresh,
  isCurrentUptimeRequest,
  hydrateUptimeMeasurements,
  sortUptimeNodes,
  buildUptimeRanges,
  type UptimeResult,
  type UptimeMeasurement,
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
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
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
  records: LoadRecord[];
  result: UptimeResult;
  fetchedAt: number;
  failed: boolean;
}

interface IncrementalCache {
  nodes: Map<string, NodeCache>;
  rangeHours: number;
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
  onResult: (uuid: string, result: UptimeMeasurement) => void;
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
  onResult,
  forceKey,
  indexHint,
}: LazyNodeRowProps) {
  const { ref, isVisible } = useLazyVisible();
  const [history, setHistory] = useState<NodeCache | null>(() => cache.nodes.get(node.uuid) ?? null);
  const [failed, setFailed] = useState(() => history?.failed ?? false);
  const [loading, setLoading] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const lastForceKey = useRef(forceKey);
  const lastRetryKey = useRef(retryKey);
  const fetchDelay = useRef(Math.min(indexHint * FETCH_STAGGER_MS, 500));
  // Keep the accepted measurement window until another history request actually finishes.
  const uptime = history?.result ?? null;

  // Cache hydration is a measurement too; no parent mount effect may clear it afterwards.
  useEffect(() => {
    if (uptime || failed) onResult(node.uuid, { result: uptime, failed });
  }, [node.uuid, uptime, failed, onResult]);

  useEffect(() => {
    const isForceRefresh = forceKey !== lastForceKey.current || retryKey !== lastRetryKey.current;
    lastForceKey.current = forceKey;
    lastRetryKey.current = retryKey;

    if (!isVisible && !isForceRefresh) return;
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
        const entry: NodeCache = {
          records: data.records as unknown as LoadRecord[],
          result: computeUptime(data.records as unknown as LoadRecord[], rangeHours, observableStart(node.created_at, retentionHours, now), now),
          fetchedAt: Date.now(),
          failed: false,
        };
        cache.nodes.set(node.uuid, entry);
        setHistory(entry);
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

type SortMode = 'weight' | 'uptime';

export function UptimeView({ nodes }: UptimeViewProps) {
  const { recordPreserveTime } = useAppConfig();

  const uptimeRanges = useMemo(
    () => buildUptimeRanges(recordPreserveTime),
    [recordPreserveTime],
  );

  const [rangeIdx, setRangeIdx] = useState(0);
  const [sortMode, setSortMode] = useState<SortMode>('weight');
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
      key={range.hours}
      nodes={nodes}
      rangeHours={range.hours}
      retentionHours={recordPreserveTime}
      uptimeRanges={uptimeRanges}
      rangeIdx={currentIdx}
      onRangeChange={chooseRange}
      sortMode={sortMode}
      onToggleSort={() => setSortMode(mode => mode === 'weight' ? 'uptime' : 'weight')}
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
  sortMode: SortMode;
  onToggleSort: () => void;
}

function UptimeRangeView({ nodes, rangeHours, retentionHours, uptimeRanges, rangeIdx, onRangeChange, sortMode, onToggleSort }: UptimeRangeViewProps) {
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now);
  const [cache, setCache] = useState<IncrementalCache>(() => {
    if (!_cache || _cache.rangeHours !== rangeHours) _cache = { nodes: new Map(), rangeHours };
    return _cache;
  });
  const [forceKey, setForceKey] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), NODE_REFRESH_INTERVAL);
    return () => clearInterval(timer);
  }, []);

  /* ─── Batched result map ──────────────────────────────────────
     LazyNodeRow children call onResult; we accumulate in a ref and
     flush once per animation frame to avoid N state-updates → N
     parent re-renders during initial load. */
  const [resultMap, setResultMap] = useState(() => hydrateUptimeMeasurements(nodes, cache.nodes, rangeHours, retentionHours, now));
  const pendingResultsRef = useRef<Map<string, UptimeMeasurement>>(new Map());
  const frameRef = useRef<number | null>(null);

  const handleResult = useCallback((uuid: string, result: UptimeMeasurement) => {
    pendingResultsRef.current.set(uuid, result);
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      const pending = pendingResultsRef.current;
      if (pending.size === 0) return;
      pendingResultsRef.current = new Map();
      setResultMap((prev) => {
        const next = new Map(prev);
        pending.forEach((v, k) => next.set(k, v));
        return next;
      });
    });
  }, []);

  // The keyed range view resets only when the range changes, never after child hydration.
  useEffect(() => {
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
  }, []);

  const baseSortedNodes = useMemo(
    () => sortUptimeNodes(nodes),
    [nodes],
  );

  // Apply optional sort by uptime
  const visibleList = useMemo(() => {
    if (sortMode === 'weight') return baseSortedNodes;
    return [...baseSortedNodes].sort((a, b) => {
      const am = resultMap.get(a.uuid);
      const bm = resultMap.get(b.uuid);
      const ap = am?.failed ? 101 : am?.result?.uptimePercent ?? 101;
      const bp = bm?.failed ? 101 : bm?.result?.uptimePercent ?? 101;
      return ap - bp;
    });
  }, [baseSortedNodes, resultMap, sortMode]);

  const handleRefresh = useCallback(() => {
    // A new object invalidates every queued/in-flight request, while retaining stale data.
    const nextCache = { nodes: new Map(cache.nodes), rangeHours };
    _cache = nextCache;
    setCache(nextCache);
    setNow(Date.now());
    setForceKey((k) => k + 1);
  }, [cache, rangeHours]);

  return (
    <section className="uptime-view uptime-list" aria-labelledby="uptime-list-heading" aria-describedby="uptime-reporting-basis">
      <header className="uptime-list-toolbar">
        <div>
          <h2 id="uptime-list-heading">{t('uptime.serverAvailability')}</h2>
          <p id="uptime-reporting-basis" className="uptime-reporting-basis">
            {t('uptime.reportingBasis', { defaultValue: 'Based on node reports, not a service SLA.' })}
          </p>
        </div>
        {visibleList.length > 0 && (
          <UptimeListControls
            ranges={uptimeRanges}
            rangeIdx={rangeIdx}
            onRangeChange={onRangeChange}
            sortByUptime={sortMode === 'uptime'}
            onToggleSort={onToggleSort}
            onRefresh={handleRefresh}
          />
        )}
      </header>
      {visibleList.length > 0 ? (
        <>
          <p className="uptime-reporting-legend">
            <span className="uptime-legend-swatch" aria-hidden />
            <span>{t('uptime.unknownLegend', { defaultValue: 'Gray means insufficient evidence, not downtime.' })}</span>
          </p>
          <div className="uptime-list-rows">
            {visibleList.map((node, index) => (
              <LazyNodeRow
                key={node.uuid}
                node={node}
                rangeHours={rangeHours}
                retentionHours={retentionHours}
                cache={cache}
                now={now}
                onResult={handleResult}
                forceKey={forceKey}
                indexHint={index}
              />
            ))}
          </div>
        </>
      ) : <p className="uptime-list-empty">{t('uptime.noVisibleServers')}</p>}
    </section>
  );
}