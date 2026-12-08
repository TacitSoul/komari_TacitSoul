import { countNodeStatuses, formatReading, measuredTrafficUsed, presentWireRate, readCapacity, readMetric, readNodeTotal } from '@/lib/liveTelemetry';
import { useState, useMemo, useRef, useEffect, useLayoutEffect, useCallback, useId, memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { clearGlobeRoster, readGlobeRoster, rememberGlobeRoster, type RosterPosition } from '@/lib/globeRosterReturn';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowLeft, ArrowUp, ArrowDown, ChevronDown, Cpu, HardDrive, MemoryStick, Network, BarChart3, ExternalLink, Server, Layers, Search, X, Activity, ListFilter, MapPin, Terminal, Clock, Gauge } from 'lucide-react';
import { SystemIcon } from '@/lib/systemIcon';
import { safeStorage } from '@/lib/safeStorage';
import type { NodeWithStatus } from '@/services/api';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { FlagIcon } from './FlagIcon';
import { cn, getRegionDisplayName, formatSpeed, formatBytes, formatUptime, getUsageStatus, formatTrafficType, getExpiryStatus, formatExpiry } from '@/lib/utils';
import type { TrafficLimitType } from '@/lib/utils';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useFleetNameColumn } from '@/hooks/useFleetNameColumn';
import dayjs from 'dayjs';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { RemarkNote } from './RemarkNote';
import { TagPill } from './TagPill';
import { OfflineNodeState } from './OfflineNodeState';
import { parseTagList } from '@/lib/parseTags';
import { formatResourceUsage } from '@/lib/resourceUsage';
import { OsLogo, resolveOsInfo } from '@/matrix/components/ui/OsLogo';
import './fleet/fleet-panel.css';
interface SidebarProps {
  nodes: NodeWithStatus[];
  loading?: boolean;
  selectedNodeId: string | null;
  onSelectNode: (uuid: string | null) => void;
  onViewCharts: (uuid: string, name: string) => void;
  className?: string;
  mobileSheet?: boolean;
}

const bytes = (value: number | null) => formatReading(value, formatBytes);
const loadText = (value: number | null) => formatReading(value, n => n.toFixed(2));

const statusColorMap: Record<'normal' | 'warning' | 'critical', string> = {
  normal: '',
  warning: 'bg-warning',
  critical: 'bg-destructive',
};

/** Ring gauge of the globe panel: ring + label / value, the same height as the two-line speed block. */
function FleetGauge({ label, value, tone, title }: { label: string; value: number | null; tone: string; title: string }) {
  const pct = Math.max(0, Math.min(100, value ?? 0));
  return (
    <span className={cn('fleet-gauge', tone)} title={title}>
      <svg className="fleet-gauge-ring" viewBox="0 0 36 36" aria-hidden>
        <circle className="fleet-gauge-track" cx="18" cy="18" r="14.5" pathLength={100} />
        {pct >= 0.5 && (
          <circle
            className="fleet-gauge-fill"
            cx="18"
            cy="18"
            r="14.5"
            pathLength={100}
            strokeDasharray={`${pct.toFixed(1)} 100`}
            transform="rotate(-90 18 18)"
          />
        )}
      </svg>
      <span className="fleet-gauge-text">
        <span className="fleet-gauge-label">{label}</span>
        <span className="fleet-gauge-value">{formatResourceUsage(value === null ? null : pct, 0)}</span>
      </span>
    </span>
  );
}

// ── Threshold: switch to virtualizer before large fleets become DOM-heavy ──
const VIRTUALIZE_THRESHOLD = 80;

// ── Extracted node row content (shared by both plain and virtualized modes) ──
//
// Memoized with a custom comparator: in the globe view, the parent re-renders
// every ~2s as the WebSocket pushes new stats. Without memoization, every row
// would re-render even when only one node's stats actually changed. We compare
// only the fields the row actually displays (status + the live numeric stats
// + selection). Static fields (name, group, tags, region, os/arch) change so
// rarely that we don't bother — when they DO change, the parent's `nodes`
// array reference is replaced anyway, but the per-row prop reference is what
// we gate on, and identity stability there is enough.
function NodeRowContentInner({
  node,
  isSelected,
  onSelectNode,
}: {
  node: NodeWithStatus;
  isSelected: boolean;
  onSelectNode: (uuid: string) => void;
}) {
  const { t } = useTranslation();
  const isOnline = node.status === 'online';
  const stats = isOnline ? node.stats : undefined;
  const cpuUsage = readMetric(stats, 'cpu');
  const ram = readCapacity(stats, 'ram', node.mem_total);
  const ramUsage = ram.percent;
  const sidebarCpuLine = `${t('label.cpu')} ${formatResourceUsage(cpuUsage, 0)}`;
  const sidebarRamLine = `${t('label.ram')} ${formatResourceUsage(ramUsage, 0)}`;
  const readingId = useId();
  const up = presentWireRate(stats, 'up', formatSpeed);
  const down = presentWireRate(stats, 'down', formatSpeed);
  const sidebarNetLine = `${t('label.uploadShort')} ${up} · ${t('label.downloadShort')} ${down}`;
  const tagList = parseTagList(node.tags);
  // The chip column is narrow: show the group (or the first tag) whole; the rest fold into +N.
  const maxVisibleTags = node.group ? 0 : 1;
  const visibleTags = tagList.slice(0, maxVisibleTags);
  const hiddenTagCount = tagList.length - visibleTags.length;

  // System without the virtualisation type (kvm / lxc …): logo + short name, full OS string on hover.
  const osName = node.os ? resolveOsInfo(node.os).name.replace(/\s+(Linux|VE)$/i, '') : '';
  const cpuTone = (cpuUsage ?? 0) >= 80 ? 'is-critical' : (cpuUsage ?? 0) >= 60 ? 'is-warning' : '';
  const ramTone = (ramUsage ?? 0) >= 85 ? 'is-critical' : (ramUsage ?? 0) >= 70 ? 'is-warning' : '';

  return (
    <button
      type="button"
      onClick={() => onSelectNode(node.uuid)}
      aria-current={isSelected ? 'true' : undefined}
      aria-labelledby={`${readingId}-name`}
      aria-describedby={node.liveState === 'stale' && !stats ? undefined : `${readingId}-readings`}
      data-node-uuid={node.uuid}
      className={cn('fleet-row', isSelected && 'is-selected', node.liveState === 'offline' && 'is-offline')}
    >
      {/* line 1: status · flag · name · group / tags · (right) system */}
      <span className="fleet-row-head">
        <span className={cn('fleet-row-status', node.liveState === 'online' ? 'is-online' : node.liveState === 'offline' ? 'is-offline' : 'bg-muted-foreground')} aria-hidden />
        {node.region && <FlagIcon region={node.region} size={16} className="fleet-row-flag" />}
        <span className="fleet-row-name node-name" id={`${readingId}-name`} title={node.name}>{node.name}</span>
        {(node.group || visibleTags.length > 0 || node.hidden) && (
          <span className="fleet-row-chips">
            {node.group && <span className="fleet-chip is-group" title={node.group}>{node.group}</span>}
            {visibleTags.map((tag, i) => (
              <span key={i} className="fleet-chip is-tag" data-tag={tag.color || undefined} title={tag.label}>{tag.label}</span>
            ))}
            {hiddenTagCount > 0 && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="fleet-chip is-more" role="img" aria-label={tagList.slice(maxVisibleTags).map(t => t.label).join(', ')} title={tagList.slice(maxVisibleTags).map(t => t.label).join(', ')}>+{hiddenTagCount}</span>
                </TooltipTrigger>
                <TooltipContent side="right" className="text-xs font-mono">
                  {tagList.slice(maxVisibleTags).map(t => t.label).join(', ')}
                </TooltipContent>
              </Tooltip>
            )}
            {node.hidden && <span className="fleet-chip is-hidden">{t('node.hidden')}</span>}
          </span>
        )}
        {node.os && (
          <span className="fleet-row-os" title={node.os}>
            <OsLogo value={node.os} size={14} />
            <span className="fleet-row-os-name">{osName}</span>
          </span>
        )}
      </span>

      {/* line 2: CPU · memory · live speeds */}
      {isOnline && stats ? (
        <span className="fleet-row-metrics">
          <FleetGauge label={t('label.cpu')} value={cpuUsage} tone={cpuTone} title={sidebarCpuLine} />
          <FleetGauge label={t('label.ram')} value={ramUsage} tone={ramTone} title={sidebarRamLine} />
          <span className="fleet-rate" title={sidebarNetLine}>
            <ArrowUp className="fleet-rate-arrow is-up" size={12} aria-hidden />
            <span className="fleet-rate-value">{up}</span>
            <ArrowDown className="fleet-rate-arrow is-down" size={12} aria-hidden />
            <span className="fleet-rate-value">{down}</span>
          </span>
          <span id={`${readingId}-readings`} className="sr-only">
            {t('status.online')} · {sidebarCpuLine} · {sidebarRamLine} · {sidebarNetLine}
          </span>
        </span>
      ) : node.liveState !== 'stale' && (
        <span id={`${readingId}-readings`} className={node.liveState === 'offline' ? 'fleet-row-offline' : 'text-xs text-muted-foreground'}>{t(node.liveState === 'offline' ? 'status.offline' : 'telemetry.awaiting')}</span>
      )}
    </button>
  );
}

const NodeRowContent = memo(NodeRowContentInner, (prev, next) => {
  // Re-render only when something the row actually displays changed.
  if (prev.isSelected !== next.isSelected) return false;
  if (prev.onSelectNode !== next.onSelectNode) return false;
  const a = prev.node;
  const b = next.node;
  if (a === b) return true;
  if (a.uuid !== b.uuid) return false;
  if (a.status !== b.status || a.liveState !== b.liveState) return false;
  // Static-ish fields that are still cheap to compare and DO change occasionally.
  if (a.name !== b.name) return false;
  if (a.group !== b.group) return false;
  if (a.tags !== b.tags) return false;
  if (a.region !== b.region) return false;
  if (a.os !== b.os) return false;
  if (a.arch !== b.arch) return false;
  if (a.virtualization !== b.virtualization) return false;
  if (a.hidden !== b.hidden) return false;
  // Live stats — the hot path. We compare only what the row renders.
  const sa = a.stats;
  const sb = b.stats;
  if (sa === sb) return true;
  if (!sa || !sb) return false;
  if (sa.liveMetricFields !== sb.liveMetricFields || sa.liveRateFields?.up !== sb.liveRateFields?.up || sa.liveRateFields?.down !== sb.liveRateFields?.down) return false;
  if (sa.cpu.usage !== sb.cpu.usage || a.mem_total !== b.mem_total) return false;
  if (sa.ram.used !== sb.ram.used) return false;
  if (sa.ram.total !== sb.ram.total) return false;
  if (sa.network.up !== sb.network.up) return false;
  if (sa.network.down !== sb.network.down) return false;
  return true;
});

function NodeListView({
  nodes,
  loading,
  selectedNodeId,
  onSelectNode,
  mobileSheet,
  searchQuery,
  setSearchQuery,
  position,
  onRestorePosition,
}: {
  nodes: NodeWithStatus[];
  loading?: boolean;
  selectedNodeId: string | null;
  onSelectNode: (uuid: string, top: number) => void;
  mobileSheet?: boolean;
  searchQuery: string;
  setSearchQuery: (value: string) => void;
  position: RosterPosition | null;
  onRestorePosition: () => void;
}) {
  const { t } = useTranslation();
  const searchRef = useRef<HTMLInputElement>(null);
  const clearSearch = () => {
    setSearchQuery('');
    searchRef.current?.focus({ preventScroll: true });
  };
  const [sortByActive, _setSortByActive] = useState(() => {
    // Old releases enabled activity sorting by default. Do not carry that
    // implicit preference into the new backend-ordered default.
    return safeStorage.get('globeSortMode') === 'activity';
  });
  const skeletonNameWidths = [52, 68, 61, 75, 57, 70, 64, 58];
  const skeletonMetaWidths = [18, 27, 22, 31, 20, 25, 29, 21];
  const setSortByActive = useCallback((val: boolean | ((prev: boolean) => boolean)) => {
    _setSortByActive(prev => {
      const next = typeof val === 'function' ? val(prev) : val;
      safeStorage.set('globeSortMode', next ? 'activity' : 'backend');
      return next;
    });
  }, []);
  
  // Determine if we need virtualization based on total node count
  const useVirtual = nodes.length > VIRTUALIZE_THRESHOLD;

  // Force-disable sort by activity when in virtualized mode (sort causes layout issues with virtualizer)
  const effectiveSortByActive = useVirtual ? false : sortByActive;

  // Keep track of the stable order to prevent frequent jumping
  const [stableOrder, setStableOrder] = useState<string[]>([]);
  const lastSortUpdate = useRef(0);

  // Initial order or manual toggle update
  // Note: intentionally excludes `nodes` from deps — we only re-sort on toggle change,
  // not on every real-time stats update (which would cause constant jumping).
  useEffect(() => {
    const getOrder = () => {
      const items = [...nodes];
      if (effectiveSortByActive) {
        items.sort((a, b) => {
          const aActivity = (a.stats?.network.up ?? 0) + (a.stats?.network.down ?? 0);
          const bActivity = (b.stats?.network.up ?? 0) + (b.stats?.network.down ?? 0);
          return bActivity - aActivity;
        });
      } else {
        items.sort((a, b) => (a.weight ?? 0) - (b.weight ?? 0));
      }
      return items.map(n => n.uuid);
    };

    setStableOrder(getOrder());
    lastSortUpdate.current = Date.now();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveSortByActive]);

  // Keep a ref of latest nodes so the interval callback can access current data
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  // Periodic slow re-sort if enabled (every 10s) to keep it fresh but not jumpy.
  // Skipped while the page is hidden — there's no visible jitter to schedule
  // and reordering would just churn React for no reason.
  useEffect(() => {
    if (!effectiveSortByActive) return;

    const interval = setInterval(() => {
      if (document.hidden) return;
      const newOrder = [...nodesRef.current]
        .sort((a, b) => {
          const aActivity = (a.stats?.network.up ?? 0) + (a.stats?.network.down ?? 0);
          const bActivity = (b.stats?.network.up ?? 0) + (b.stats?.network.down ?? 0);
          return bActivity - aActivity;
        })
        .map(n => n.uuid);
      setStableOrder(newOrder);
    }, 10000);

    return () => clearInterval(interval);
  }, [effectiveSortByActive]);

  const sortedAndFiltered = useMemo(() => {
    const nodeMap = new Map(nodes.map(n => [n.uuid, n]));
    
    // Only explicit activity mode pins a cached order. Backend mode must
    // immediately follow refreshed weights, equal-weight ranks and new nodes.
    const result: NodeWithStatus[] = [];
    const seen = new Set<string>();
    (effectiveSortByActive ? stableOrder : nodes.map(node => node.uuid)).forEach(uuid => {
      const node = nodeMap.get(uuid);
      if (node) {
        result.push(node);
        seen.add(uuid);
      }
    });

    // Add nodes not in stable order (newly joined)
    nodes.forEach(node => {
      if (!seen.has(node.uuid)) {
        result.push(node);
      }
    });

    if (!searchQuery) return result;
    const q = searchQuery.toLowerCase();
    return result.filter(n =>
      n.name.toLowerCase().includes(q)
      || n.region?.toLowerCase().includes(q)
      || n.group?.toLowerCase().includes(q)
    );
  }, [nodes, searchQuery, stableOrder, effectiveSortByActive]);

  const { online, unknown } = countNodeStatuses(nodes);

  const parentRef = useRef<HTMLDivElement>(null);
  const selectRow = useCallback((uuid: string) => {
    onSelectNode(uuid, parentRef.current?.scrollTop ?? 0);
  }, [onSelectNode]);
  useFleetNameColumn(parentRef, nodes);
  const [showMoreIndicator, setShowMoreIndicator] = useState(false);

  const virtualizer = useVirtualizer({
    count: useVirtual ? sortedAndFiltered.length : 0,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 76,
    initialOffset: position?.top ?? 0,
    overscan: 8,
    enabled: useVirtual,
  });

  useLayoutEffect(() => {
    const list = parentRef.current;
    if (!position || !list?.getClientRects().length) return;
    list.scrollTop = position.top;
    let frame = 0;
    let remaining = 8;
    const restoreFocus = () => {
      const row = list.querySelector<HTMLButtonElement>(`button[data-node-uuid="${CSS.escape(position.uuid)}"]`);
      if (!row && useVirtual && remaining-- > 0) {
        frame = requestAnimationFrame(restoreFocus);
        return;
      }
      // Do not steal focus if the user moved elsewhere during the transition.
      if (document.activeElement === document.body || list.contains(document.activeElement)) {
        (row ?? searchRef.current)?.focus({ preventScroll: true });
      }
      onRestorePosition();
    };
    frame = requestAnimationFrame(restoreFocus);
    return () => cancelAnimationFrame(frame);
  }, [position, onRestorePosition, useVirtual]);

  const checkScroll = () => {
    if (parentRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = parentRef.current;
      setShowMoreIndicator(scrollHeight > clientHeight && scrollTop + clientHeight < scrollHeight - 5);
    }
  };

  useEffect(() => {
    checkScroll();
  }, [sortedAndFiltered.length]);

  const sortControl = !useVirtual && (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => setSortByActive(!sortByActive)}
          aria-pressed={sortByActive}
          aria-label={t('filter.sortByActivity')}
          className={cn('fleet-panel-icon-btn fleet-panel-sort-btn', sortByActive && 'is-active')}
        >
          {mobileSheet ? (
            <>
              <ListFilter className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{t('filter.sortShort')}</span>
            </>
          ) : <Activity className="h-3.5 w-3.5" aria-hidden />}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="text-xs">
        {t('filter.sortByActivity')} · {sortByActive ? 'ON' : 'OFF'}
      </TooltipContent>
    </Tooltip>
  );

  return (
    <div className="flex flex-col h-full relative">
      {/* One utility row; the node rows, not their container, carry the status. */}
      <div className="fleet-panel-head">
        <div className="fleet-panel-filter-row">
          <div className="fleet-panel-search">
            <Search className="fleet-panel-search-icon" aria-hidden />
            <input
              ref={searchRef}
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={t('placeholder.filterNodes')}
              aria-label={t('placeholder.filterNodes')}
            />
            {searchQuery && (
              <button type="button" className="fleet-panel-icon-btn fleet-panel-clear-btn" onClick={clearSearch} aria-label={t('filter.clearSearch')}>
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {sortControl}
          {(!mobileSheet || searchQuery) && (
            <span className="fleet-panel-inline-status" role={searchQuery ? 'status' : undefined}>
              {searchQuery ? `${sortedAndFiltered.length}/${nodes.length} ${t('filter.matched')}`
                : !nodes.length ? null : unknown === nodes.length ? <span role="img" aria-label={t('telemetry.unknownCount', { count: unknown })}>—</span>
                  : `${online}/${nodes.length} ${t('legend.online')}`}
            </span>
          )}
        </div>
      </div>

      {/* Node list */}
      <div 
        ref={parentRef} 
        className="fleet-panel-list flex-1 min-h-0 overflow-y-auto"
        onScroll={checkScroll}
      >
        {loading && nodes.length === 0 ? (
          /* ── Skeleton loading (same two-line shape as the rows) ── */
          <div className="relative">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="fleet-row is-skeleton" style={{ animationDelay: `${i * 80}ms` }}>
                <span className="fleet-row-head">
                  <span className="fleet-row-status" />
                  <span className="h-3 w-4 rounded-sm bg-muted/30 motion-safe:animate-pulse" />
                  <span className="h-3.5 rounded bg-muted/25 motion-safe:animate-pulse" style={{ width: `${skeletonNameWidths[i % skeletonNameWidths.length]}%` }} />
                  <span className="h-4 w-10 rounded bg-primary/10 motion-safe:animate-pulse" />
                  <span className="ml-auto h-3 rounded bg-muted/20 motion-safe:animate-pulse" style={{ width: `${skeletonMetaWidths[i % skeletonMetaWidths.length]}%` }} />
                </span>
                <span className="fleet-row-metrics">
                  <span className="fleet-gauge"><span className="fleet-gauge-ring rounded-full border-[3px] border-muted/40 motion-safe:animate-pulse" /><span className="h-3 w-8 rounded bg-muted/20 motion-safe:animate-pulse" /></span>
                  <span className="fleet-gauge"><span className="fleet-gauge-ring rounded-full border-[3px] border-muted/40 motion-safe:animate-pulse" /><span className="h-3 w-8 rounded bg-muted/20 motion-safe:animate-pulse" /></span>
                  <span className="h-6 w-10 justify-self-end rounded bg-muted/15 motion-safe:animate-pulse" />
                </span>
              </div>
            ))}
          </div>
        ) : sortedAndFiltered.length === 0 ? (
          <div className="fleet-panel-empty">
            <p>{t(searchQuery ? 'filter.noMatchingNodes' : 'node.addFromAdmin')}</p>
            {searchQuery && <button type="button" onClick={clearSearch}>{t('filter.clearSearch')}</button>}
          </div>
        ) : useVirtual ? (
          /* ── Virtualized mode (200+ nodes): fixed height rows ── */
          <div
            style={{ height: `${virtualizer.getTotalSize()}px`, width: '100%', position: 'relative' }}
          >
            {virtualizer.getVirtualItems().map((virtualItem) => {
              const node = sortedAndFiltered[virtualItem.index];
              return (
                <div
                  key={node.uuid}
                  ref={virtualizer.measureElement}
                  data-index={virtualItem.index}
                  className="absolute top-0 left-0 w-full"
                  style={{
                    transform: `translateY(${virtualItem.start}px)`,
                  }}
                >
                  <NodeRowContent
                    node={node}
                    isSelected={selectedNodeId === node.uuid}
                    onSelectNode={selectRow}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          /* ── Plain mode (<= 200 nodes): direct rendering ── */
          <div>
            {sortedAndFiltered.map((node) => (
              <NodeRowContent
                key={node.uuid}
                node={node}
                isSelected={selectedNodeId === node.uuid}
                onSelectNode={selectRow}
              />
            ))}
          </div>
        )}
      </div>

      {/* Overflow cue: a soft fade at the bottom edge while more rows are below (no dots over content) */}
      <div className={cn('fleet-panel-fade', showMoreIndicator && 'is-visible')} aria-hidden />
    </div>
  );
}

function NodeSystemInfo({ node }: { node: NodeWithStatus }) {
  const { t } = useTranslation();
  const regionName = getRegionDisplayName(node.region);

  return (
    <div className="stat-section p-2.5">
      <div className="flex items-center gap-1.5 mb-2">
        <span className="stat-chip stat-chip--system"><Server className="h-3 w-3" /></span>
        <span className="type-hud-label">{t('info.system')}</span>
      </div>
      <div className="grid grid-cols-[12px_auto_1fr] gap-x-2 gap-y-1.5 text-xs font-mono items-center">
        <SystemIcon kind="cpu" value={node.cpu_name} className="h-3 w-3 text-muted-foreground/70" />
        <span className="type-hud-label-sm whitespace-nowrap">{t('label.cpu')}</span>
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="truncate cursor-default type-spec-value font-mono text-xs">{node.cpu_name || '-'} ({node.cpu_cores}C)</span>
          </TooltipTrigger>
          <TooltipContent side="right" className="max-w-xs text-xs font-mono">{node.cpu_name || '-'} ({node.cpu_cores}C)</TooltipContent>
        </Tooltip>
        <SystemIcon kind="arch" value={node.arch} className="h-3 w-3 text-muted-foreground/70" />
        <span className="type-hud-label-sm whitespace-nowrap">{t('label.arch')}</span>
        <span className="truncate type-spec-value font-mono text-xs">{node.arch || '-'}</span>
        <SystemIcon kind="os" value={node.os} className="h-3 w-3 text-muted-foreground/70" />
        <span className="type-hud-label-sm whitespace-nowrap">{t('label.os')}</span>
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="truncate cursor-default type-spec-value font-mono text-xs">{node.os || '-'}</span>
          </TooltipTrigger>
          <TooltipContent side="right" className="max-w-xs text-xs font-mono">{node.os || '-'}</TooltipContent>
        </Tooltip>
        <SystemIcon kind="virt" value={node.virtualization} className="h-3 w-3 text-muted-foreground/70" />
        <span className="type-hud-label-sm whitespace-nowrap">{t('label.virt')}</span>
        <span className="truncate type-spec-value font-mono text-xs">{node.virtualization || '-'}</span>
        <MapPin className="h-3 w-3 text-muted-foreground/70" />
        <span className="type-hud-label-sm whitespace-nowrap">{t('label.region')}</span>
        <span className="inline-flex min-w-0 items-center gap-1 truncate type-spec-value font-mono text-xs">
          {node.region ? (
            <>
              <FlagIcon region={node.region} size={12} />
              <span className="truncate">{regionName || node.region}</span>
            </>
          ) : (
            '-'
          )}
        </span>
        {node.kernel_version && (
          <>
            <Terminal className="h-3 w-3 text-muted-foreground/70" />
            <span className="type-hud-label-sm whitespace-nowrap">{t('label.kernel')}</span>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="truncate cursor-default type-spec-value font-mono text-xs">{node.kernel_version}</span>
              </TooltipTrigger>
              <TooltipContent side="right" className="max-w-xs text-xs font-mono">{node.kernel_version}</TooltipContent>
            </Tooltip>
          </>
        )}
      </div>
    </div>
  );
}

function NodeDetailView({
  node,
  onBack,
  onViewCharts,
  onOpenPage,
}: {
  node: NodeWithStatus;
  onBack: () => void;
  onViewCharts: (uuid: string, name: string) => void;
  onOpenPage: (uuid: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const isOnline = node.status === 'online';
  const stats = isOnline ? node.stats : undefined;
  const { isLoggedIn } = useAppConfig();

  const cpuUsage = readMetric(stats, 'cpu');
  const ram = readCapacity(stats, 'ram', node.mem_total);
  const ramUsage = ram.percent;
  const disk = readCapacity(stats, 'disk', node.disk_total);
  const swap = readCapacity(stats, 'swap', node.swap_total);
  const diskUsage = disk.percent;
  const swapUsage = swap.percent;
  const load1 = readMetric(stats, 'load1');
  const load5 = readMetric(stats, 'load5');
  const load15 = readMetric(stats, 'load15');
  const uptime = readMetric(stats, 'uptime');
  const processes = readMetric(stats, 'process');
  const up = readNodeTotal(node, 'up');
  const down = readNodeTotal(node, 'down');
  const quotaUsed = measuredTrafficUsed(up, down, node.traffic_limit_type, 'max');
  const quotaPercent = quotaUsed !== null && node.traffic_limit ? Math.min((quotaUsed / node.traffic_limit) * 100, 100) : null;

  const cpuStatus = getUsageStatus(cpuUsage ?? 0, { warning: 60, critical: 80 });
  const ramStatus = getUsageStatus(ramUsage ?? 0, { warning: 70, critical: 85 });
  const diskStatus = getUsageStatus(diskUsage ?? 0, { warning: 75, critical: 90 });
  const cores = node.cpu_cores || 1;
  const loadRatio = (load1 ?? 0) / cores;
  const loadStatusTone =
    loadRatio >= 1.5 ? 'text-destructive' : loadRatio >= 1 ? 'text-warning' : 'text-foreground';
  return (
    <div className="fleet-node-preview flex flex-col h-full min-h-0">
      {/* Header */}
      <div className="px-3 py-2 border-b border-border/50 flex items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={onBack}
              className="inline-grid min-h-[44px] min-w-[44px] lg:min-h-7 lg:min-w-7 place-items-center rounded hover:bg-muted/50 transition-colors cursor-pointer"
              aria-label={t('action.backToNodes')}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="text-xs font-mono">
            {t('action.backToNodes')} · Esc
          </TooltipContent>
        </Tooltip>
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <div className="node-name text-base truncate">{node.name}</div>
          {node.liveState !== 'stale' && (
            <div className="flex items-center gap-1.5">
              <span className={cn(
                'w-1.5 h-1.5 rounded-full shrink-0',
                node.liveState === 'online' ? 'bg-success motion-safe:animate-pulse' : node.liveState === 'offline' ? 'bg-destructive' : 'bg-muted-foreground'
              )} />
              {isOnline && stats?.updated_at ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="text-xs font-mono text-muted-foreground cursor-default">
                      {t('status.online')}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="text-xs font-mono">
                    {t('label.lastReport')}: {new Date(stats.updated_at).toLocaleString(i18n.language, { hourCycle: 'h23' })}
                  </TooltipContent>
                </Tooltip>
              ) : (
                <span className="text-xs font-mono text-muted-foreground">
                  {t(node.liveState === 'online' ? 'status.online' : node.liveState === 'offline' ? 'status.offline' : 'telemetry.awaiting')}
                </span>
              )}
            </div>
          )}
          {/* Chips row: group + expiry */}
          {(node.group || (isLoggedIn && node.price !== -1 && getExpiryStatus(node.expired_at))) && (
            <div className="flex items-center flex-wrap gap-1">
              {node.group && (
                <span className="text-xs font-mono text-primary/90 bg-primary/12 border border-primary/20 px-1.5 py-0.5 rounded-sm">
                  {node.group}
                </span>
              )}
              {isLoggedIn && node.price !== -1 && (() => {
                const expiryStatus = getExpiryStatus(node.expired_at);
                if (!expiryStatus) return null;
                const tone = expiryStatus === 'expired'
                  ? 'text-destructive bg-destructive/12 border-destructive/25'
                  : expiryStatus === 'warning'
                    ? 'text-warning bg-warning/12 border-warning/25'
                    : 'text-muted-foreground bg-muted/40 border-border/30';
                return (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className={cn(
                        'text-xs font-metric border px-1.5 py-0.5 rounded-sm cursor-default',
                        tone,
                      )}>
                        {formatExpiry(node.expired_at)}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="whitespace-pre-line text-xs font-mono">
                      {t('label.expiryTooltipDetail', {
                        date: dayjs(node.expired_at).format('YYYY-MM-DD HH:mm'),
                        cycle: node.billing_cycle ?? '-',
                        renewal: node.auto_renewal ? t('label.yes') : t('label.no'),
                        price: node.price === -1 ? t('label.free') : node.price === 0 ? t('label.notSet') : `${node.currency}${node.price}`,
                      })}
                    </TooltipContent>
                  </Tooltip>
                );
              })()}
            </div>
          )}
          {/* Tags */}
          {node.tags && (() => {
            const tagList = parseTagList(node.tags);
            const maxTags = 5;
            const visibleTags = tagList.slice(0, maxTags);
            const hiddenCount = tagList.length - visibleTags.length;
            return tagList.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {visibleTags.map((tag, i) => (
                  <TagPill key={i} label={tag.label} color={tag.color} size="sm" />
                ))}
                {hiddenCount > 0 && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="text-xs font-mono text-muted-foreground bg-muted/30 px-1.5 py-0.5 rounded-sm cursor-default">
                        +{hiddenCount}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="text-xs font-mono">
                      {tagList.slice(maxTags).map(t => t.label).join(', ')}
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>
            ) : null;
          })()}
        </div>
      </div>

      {/* Content */}
      <div className="fleet-node-preview-reading flex-1 overflow-y-auto relative min-h-0">
        <div className="p-3 pb-3 space-y-4">
        {node.liveState === 'offline' ? (
          <OfflineNodeState
            node={node}
            lastStats={node.lastStats}
            lastSeenAt={node.lastSeenAt}
            variant="sidebar"
          />
        ) : (
          <>
            {/* Telemetry sections — flat inside sidebar-fleet-panel (no nested instrument chrome) */}
            <div className="sidebar-detail-telemetry">
              {/* Resource gauges */}
              <div className="stat-section border-t border-border/20 p-2.5 space-y-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="stat-chip stat-chip--cpu"><Cpu className="h-3 w-3" /></span>
                      <span className="type-hud-label">{t('label.cpu')}</span>
                    </div>
                    <span className={cn('type-metric-md', {
                      'text-destructive': cpuStatus === 'critical',
                      'text-warning': cpuStatus === 'warning',
                    })}>
                      {formatResourceUsage(cpuUsage, 1)}
                    </span>
                  </div>
                  <Progress value={cpuUsage} className="h-1.5" indicatorClassName={statusColorMap[cpuStatus]} />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="stat-chip stat-chip--ram"><MemoryStick className="h-3 w-3" /></span>
                      <span className="type-hud-label shrink-0">{t('label.ram')}</span>
                      <span className="truncate text-xxs text-muted-foreground font-metric tabular-nums">
                        {bytes(ram.used)}/{bytes(ram.total)}
                      </span>
                    </div>
                    <span className={cn('type-metric-md shrink-0', {
                      'text-destructive': ramStatus === 'critical',
                      'text-warning': ramStatus === 'warning',
                    })}>
                      {formatResourceUsage(ramUsage, 1)}
                    </span>
                  </div>
                  <Progress value={ramUsage} className="h-1.5" indicatorClassName={statusColorMap[ramStatus]} />
                </div>

                {(swap.total ?? 0) > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="stat-chip stat-chip--ram"><Layers className="h-3 w-3" /></span>
                        <span className="type-hud-label shrink-0">{t('label.swap')}</span>
                        <span className="truncate text-xxs text-muted-foreground font-metric tabular-nums">
                          {bytes(swap.used)}/{bytes(swap.total)}
                        </span>
                      </div>
                      <span className="type-metric-md shrink-0">{formatResourceUsage(swapUsage, 1)}</span>
                    </div>
                    <Progress value={swapUsage} className="h-1.5" />
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="stat-chip stat-chip--disk"><HardDrive className="h-3 w-3" /></span>
                      <span className="type-hud-label shrink-0">{t('label.disk')}</span>
                      <span className="truncate text-xxs text-muted-foreground font-metric tabular-nums">
                        {bytes(disk.used)}/{bytes(disk.total)}
                      </span>
                    </div>
                    <span className={cn('type-metric-md shrink-0', {
                      'text-destructive': diskStatus === 'critical',
                      'text-warning': diskStatus === 'warning',
                    })}>
                      {formatResourceUsage(diskUsage, 1)}
                    </span>
                  </div>
                  <Progress value={diskUsage} className="h-1.5" indicatorClassName={statusColorMap[diskStatus]} />
                </div>
              </div>

              {/* Network */}
              <div className="stat-section border-t border-border/20 p-2.5 flex flex-col gap-2" data-accent="network">
                <div className="flex items-center gap-1.5">
                  <span className="stat-chip stat-chip--network"><Network className="h-3 w-3" /></span>
                  <span className="type-hud-label">{t('label.network')}</span>
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-3 tabular-nums">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <span className="type-hud-label-sm shrink-0">{t('label.totalUp')}</span>
                      <span className="type-metric-md">
                        {bytes(up)}
                      </span>
                    </div>
                    <span className="type-metric-md shrink-0 text-chart-7">{presentWireRate(stats, 'up', formatSpeed)}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 tabular-nums">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <span className="type-hud-label-sm shrink-0">{t('label.totalDown')}</span>
                      <span className="type-metric-md">
                        {bytes(down)}
                      </span>
                    </div>
                    <span className="type-metric-md shrink-0 text-chart-8">{presentWireRate(stats, 'down', formatSpeed)}</span>
                  </div>
                </div>
                {isLoggedIn && (
                  <div className="flex items-center gap-2 pt-1.5 border-t border-border/15">
                    <span className="type-hud-label-sm">{t('label.tcp')}</span>
                    <span className="text-xxs font-metric font-bold tabular-nums text-chart-5">{readMetric(stats, 'tcp') ?? '—'}</span>
                    <span className="text-xxs text-muted-foreground/20">|</span>
                    <span className="type-hud-label-sm">{t('label.udp')}</span>
                    <span className="text-xxs font-metric font-bold tabular-nums text-chart-6">{readMetric(stats, 'udp') ?? '—'}</span>
                  </div>
                )}
              </div>

              {/* Load */}
              <div className="stat-section border-t border-border/20 p-2.5 flex flex-col gap-1.5" data-accent="load">
                <div className="flex items-center gap-1.5">
                  <span className="stat-chip stat-chip--load"><Activity className="h-3 w-3" /></span>
                  <span className="type-hud-label">{t('label.load')}</span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <div>
                    <div className="type-hud-label-sm">{t('label.load1m')}</div>
                    <div className={cn('type-metric-md tabular-nums', loadStatusTone)}>{loadText(load1)}</div>
                  </div>
                  <div>
                    <div className="type-hud-label-sm">{t('label.load5m')}</div>
                    <div className="type-metric-md tabular-nums text-foreground/85">{loadText(load5)}</div>
                  </div>
                  <div>
                    <div className="type-hud-label-sm">{t('label.load15m')}</div>
                    <div className="type-metric-md tabular-nums text-foreground/65">{loadText(load15)}</div>
                  </div>
                </div>
              </div>

              {/* Uptime + process — single-line readout, no hero metric */}
              <div className="stat-section border-t border-border/20 p-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="stat-chip stat-chip--uptime"><Clock className="h-3 w-3" /></span>
                    <span className="type-hud-label">{t('label.uptime')}</span>
                  </div>
                  <span className="type-metric-md tabular-nums shrink-0">{formatReading(uptime, n => formatUptime(n))}</span>
                </div>
                {isLoggedIn && processes !== null && (
                  <div className="flex items-baseline justify-between gap-3 pt-1.5 mt-1.5 border-t border-border/15 tabular-nums">
                    <span className="type-hud-label-sm">{t('label.proc')}</span>
                    <span className="type-metric-md">{processes}</span>
                  </div>
                )}
              </div>

              {/* Traffic limit */}
              {!!(node.traffic_limit && node.traffic_limit > 0 && node.traffic_limit_type && node.traffic_limit_type !== 'no_limit') && (
                <div className="stat-section border-t border-border/20 p-2.5 flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="stat-chip stat-chip--traffic shrink-0"><Gauge className="h-3 w-3" /></span>
                    <span className="type-hud-label truncate">
                      {t('label.traffic')} <span className="text-muted-foreground normal-case">({formatTrafficType(node.traffic_limit_type as TrafficLimitType)})</span>
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 tabular-nums">
                    <span className={cn(
                      'type-metric-md',
                      (quotaPercent ?? 0) >= 90 ? 'text-destructive' : (quotaPercent ?? 0) >= 70 ? 'text-warning' : ''
                    )}>
                      {bytes(quotaUsed)}
                      <span className="text-muted-foreground/60 mx-0.5">/</span>
                      {formatBytes(node.traffic_limit)}
                    </span>
                  </div>
                  <Progress
                    value={quotaPercent}
                    className="h-1.5"
                    indicatorClassName={(quotaPercent ?? 0) >= 90 ? 'bg-destructive' : (quotaPercent ?? 0) >= 70 ? 'bg-warning' : ''}
                  />
                </div>
              )}

              {/* Remark — inline annotation, same panel rhythm */}
              {node.public_remark && (
                <div className="stat-section border-t border-border/20 px-2.5 py-2">
                  <RemarkNote text={node.public_remark} variant="public" layout="inline" />
                </div>
              )}
            </div>
          </>
        )}
        <details key={node.uuid} className="fleet-hardware-details">
          <summary>{t('label.hardwareSpecs')}<ChevronDown size={16} aria-hidden /></summary>
          <NodeSystemInfo node={node} />
        </details>
        </div>
      </div>

      {/* Action buttons — Charts hidden on mobile (modal too small), Detail always visible */}
      <div className="sidebar-detail-action-bar">
        <Button
          variant="outline"
          size="sm"
          className="hidden sm:flex flex-1 text-xs font-mono border-primary/30 bg-card/40 backdrop-blur-sm hover:bg-primary/15 hover:text-primary"
          onClick={() => onViewCharts(node.uuid, node.name)}
        >
          <BarChart3 className="h-3 w-3 mr-1.5" />
          {t('action.charts')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="flex-1 text-xs font-mono border-primary/30 bg-card/40 backdrop-blur-sm hover:bg-primary/15 hover:text-primary"
          onClick={() => onOpenPage(node.uuid)}
        >
          <ExternalLink className="h-3 w-3 mr-1.5" />
          {t('action.detail')}
        </Button>
      </div>
    </div>
  );
}

export function Sidebar({ nodes, loading, selectedNodeId, onSelectNode, onViewCharts, className, mobileSheet }: SidebarProps) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const navigate = useNavigate();
  const { key: homeKey } = useLocation();
  const mobile = !!mobileSheet;
  const [view, setView] = useState<'list' | 'detail'>('list');
  const [searchQuery, setSearchQuery] = useState(() => readGlobeRoster(homeKey, mobile)?.query ?? '');
  const [position, setPosition] = useState<RosterPosition | null>(() => readGlobeRoster(homeKey, mobile)?.position ?? null);
  const clearPosition = useCallback(() => {
    clearGlobeRoster(homeKey, mobile);
    setPosition(null);
  }, [homeKey, mobile]);

  const handleOpenPage = (uuid: string) => {
    rememberGlobeRoster({ homeKey, detailUuid: uuid, mobile, query: searchQuery, position: position ?? { uuid, top: 0 } });
    navigate(`/node/${uuid}`, { state: { globeRosterHome: homeKey } });
  };

  const selectedNode = useMemo(
    () => nodes.find((n: NodeWithStatus) => n.uuid === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  // Sync view state: if selectedNodeId is cleared externally, go back to list
  useEffect(() => {
    if (!selectedNodeId) {
      setView('list');
    } else if (selectedNode) {
      setView('detail');
    }
  }, [selectedNodeId, selectedNode]);

  const handleSelectNode = useCallback((uuid: string, top: number) => {
    setPosition({ uuid, top });
    onSelectNode(uuid);
    setView('detail');
  }, [onSelectNode]);

  const handleBack = useCallback(() => {
    setView('list');
    onSelectNode(null);
  }, [onSelectNode]);

  return (
    <div role={mobileSheet ? undefined : 'region'} aria-label={mobileSheet ? undefined : t('fleet.roster')}
      data-fleet-view={view} className={cn(
      'fleet-panel flex flex-col h-full min-h-0 overflow-hidden',
      !mobileSheet && view === 'detail'
        ? 'sidebar-fleet-panel bg-card/80 backdrop-blur-md border border-border/50 rounded-lg hud-corners'
        : 'fleet-flat-roster',
      className
    )}>
      {!mobileSheet && view === 'detail' && <span className="corner-bottom" />}
      <AnimatePresence mode="wait" initial={false}>
        {view === 'list' ? (
          <motion.div
            key="list"
            initial={reduceMotion ? { x: 0, opacity: 1 } : { x: -20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={reduceMotion ? { x: 0, opacity: 1 } : { x: -20, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.2 }}
            className="flex-1 overflow-hidden flex flex-col"
          >
            <NodeListView
              nodes={nodes}
              loading={loading}
              selectedNodeId={selectedNodeId}
              onSelectNode={handleSelectNode}
              mobileSheet={mobileSheet}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              position={position}
              onRestorePosition={clearPosition}
            />
          </motion.div>
        ) : (
          <motion.div
            key="detail"
            initial={reduceMotion ? { x: 0, opacity: 1 } : { x: 20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={reduceMotion ? { x: 0, opacity: 1 } : { x: 20, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.2 }}
            className="flex-1 overflow-hidden flex flex-col"
          >
            {selectedNode ? (
              <NodeDetailView
                node={selectedNode}
                onBack={handleBack}
                onViewCharts={onViewCharts}
                onOpenPage={handleOpenPage}
              />
            ) : (
              <div className="flex items-center justify-center h-full text-xs font-mono text-muted-foreground">
                <button type="button" onClick={handleBack} className="min-h-[44px] min-w-[44px] inline-grid place-items-center hover:text-primary cursor-pointer" aria-label={t('action.backToNodes')}>
                  <ArrowLeft className="h-4 w-4" aria-hidden />
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}