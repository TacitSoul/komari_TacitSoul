import { LIVE_LINE_GAP_MS, formatReading, measuredTrafficUsed, readMetric, readNodeTotal, readWireRate } from '@/lib/liveTelemetry';
import './node-network-detail.css';
import { useEffect, useMemo, useState, useCallback, useRef, useId } from "react";
import { useLocation, useParams, useNavigate } from "react-router-dom";
import { canReturnToNodeDetail } from '@/lib/globeRosterReturn';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader } from './ui/card';
import { Button } from './ui/button';
import { Progress } from './ui/progress';
import { Sparkline } from './Sparkline';
import { ChartTimeRangeBar } from './ChartTimeRangeBar';
import { PingCurveModeToggle } from './PingCurveModeToggle';
import { OfflineNodeState } from './OfflineNodeState';
import { ArrowLeft, Signal, WifiOff, ArrowUp, ArrowDown, ArrowUpDown, Gauge, Unplug, AlertTriangle, RotateCw } from 'lucide-react';
import { HudSpinner } from './HudSpinner';
import { ProbeOverview, type ProbeSummary } from './network/ProbeOverview';
import { apiService, type NodeWithStatus } from '../services/api';
import { useAppConfig } from '@/hooks/useAppConfig';
import { usePrivacyMode } from '@/hooks/usePrivacyMode';
import { useIsMobile } from '@/hooks/useIsMobile';
import { formatSpeed, formatBytes, cn } from '@/lib/utils';
import { useAdaptiveLoadTimeRange } from '@/hooks/useAdaptiveLoadTimeRange';
import { useNodeRealtimeLoadRecords } from '@/hooks/useNodeRealtimeLoadRecords';
import {
  buildLoadChartTimeRanges,
  buildPingChartTimeRanges,
  defaultPingTimeRange,
  type PingTimeRangeId,
} from '@/lib/chart-time-ranges';
import {
  ConnectionsLineChart,
  NetworkTrafficAreaChart,
  PingLatencyLineChart,
} from '@/components/metric-charts';
import {
  chartCardClass,
  chartContainerClass,
  processPingRecords,
  interpolatePingNulls,
  ewmaSmooth,
  transformLoadRecords,
  createChartRequestGuard,
  summarizePingRecords,
  type LoadRecord,
  type PingRecord,
  type TaskInfo,
} from '@/lib/chart-utils';

interface NodeNetworkProps {
  nodeUuid?: string;
  nodeName?: string;
  node?: NodeWithStatus;
}

type PingHistoryState = { uuid: string; range: PingTimeRangeId; refreshKey: number } & (
  | { status: 'loading' }
  | { status: 'ready'; records: PingRecord[]; tasks: TaskInfo[] }
  | { status: 'error'; error: string }
);
const EMPTY_PING_TASKS: TaskInfo[] = [];

export function NodeNetwork({ nodeUuid: propUuid, nodeName: propName, node: propNode }: NodeNetworkProps) {
  const { t } = useTranslation();
  const pingRangeControlId = useId();
  const pingRangeControl = useRef<HTMLDivElement>(null);
  const params = useParams<{ uuid: string }>();
  const navigate = useNavigate();
  const { state: navigationState } = useLocation();
  const nodeUuid = propUuid || params.uuid || '';
  const [nodeName, setNodeName] = useState({ uuid: nodeUuid, name: '' });
  const { recordPreserveTime, pingRecordPreserveTime, isLoggedIn } = useAppConfig();
  const { maskName } = usePrivacyMode();

  const [loadTimeRange, setLoadTimeRange] = useAdaptiveLoadTimeRange(
    propNode && propNode.status !== 'unknown' ? propNode.status === 'online' : undefined,
    recordPreserveTime,
    nodeUuid,
  );
  const [pingTimeRange, setPingTimeRange] = useState<PingTimeRangeId>(() =>
    defaultPingTimeRange(pingRecordPreserveTime),
  );
  const [loadRefreshKey, setLoadRefreshKey] = useState(0);
  const [pingRefreshKey, setPingRefreshKey] = useState(0);
  const isLoadRealtime = loadTimeRange === 'realtime';

  const [historicalLoadData, setHistoricalLoadData] = useState<LoadRecord[] | null>(null);
  const [historicalLoadLoading, setHistoricalLoadLoading] = useState(false);
  const [historicalLoadError, setHistoricalLoadError] = useState<string | null>(null);
  const [pingHistory, setPingHistory] = useState<PingHistoryState | null>(null);
  const pingRequest = useRef(createChartRequestGuard());
  const loadRequest = useRef(createChartRequestGuard());
  const [hiddenLines, setHiddenLines] = useState<Record<string, boolean>>({});
  const [smooth, setSmooth] = useState(false);
  const isMobile = useIsMobile();

  // Hide results from the previous request even before the next fetch effect runs.
  const currentPing = pingHistory?.uuid === nodeUuid && pingHistory.range === pingTimeRange &&
    pingHistory.refreshKey === pingRefreshKey ? pingHistory : null;
  const pingLoading = !currentPing || currentPing.status === 'loading';
  const pingError = currentPing?.status === 'error' ? currentPing.error : null;
  const pingData = currentPing?.status === 'ready' ? currentPing.records : null;
  const tasks = currentPing?.status === 'ready' ? currentPing.tasks : EMPTY_PING_TASKS;

  // Accept node data from parent context if available
  const state = propNode?.liveState ?? 'waiting';
  const isOnline = state === 'online';
  const statusKnown = isOnline || state === 'offline';
  const liveStats = isOnline ? propNode?.stats : undefined;
  const totalUp = readNodeTotal(propNode, 'up');
  const totalDown = readNodeTotal(propNode, 'down');
  const limit = propNode?.traffic_limit ?? 0;
  const showSummary = propNode && (isOnline || state === 'stale' || totalUp !== null || totalDown !== null);
  const upload = readWireRate(liveStats, 'up');
  const download = readWireRate(liveStats, 'down');
  const bothRatesLive = upload !== null && download !== null;
  const signalState = state === 'stale' ? 'stale' : statusKnown ? 'fresh' : 'waiting';

  // ──────────────────────────────────────────────────────────────
  // Keep only consecutive, verified reports; a replay, gap, or missing direction isn't zero.
  const SPARK_CAP = 60;
  const [sparks, setSparks] = useState<{ uuid: string; at: number; up: number[]; down: number[] } | null>(null);
  const reportTime = liveStats ? Date.parse(liveStats.updated_at) : NaN;
  useEffect(() => {
    if (!Number.isFinite(reportTime)) {
      setSparks(null);
      return;
    }
    setSparks(prev => {
      const sameNode = prev?.uuid === nodeUuid;
      if (sameNode && reportTime <= prev.at) return prev;
      const continuous = sameNode && reportTime - prev.at <= LIVE_LINE_GAP_MS;
      const extend = (values: number[], value: number | null) => value === null ? [] : [...values.slice(-(SPARK_CAP - 1)), value];
      return { uuid: nodeUuid, at: reportTime,
        up: extend(continuous ? prev.up : [], upload),
        down: extend(continuous ? prev.down : [], download) };
    });
  }, [nodeUuid, reportTime, upload, download]);
  const upHistory = sparks?.uuid === nodeUuid ? sparks.up : [];
  const downHistory = sparks?.uuid === nodeUuid ? sparks.down : [];

  const loadTimeRangeOptions = useMemo(
    () => buildLoadChartTimeRanges(recordPreserveTime),
    [recordPreserveTime],
  );
  const pingTimeRangeOptions = useMemo(
    () => buildPingChartTimeRanges(pingRecordPreserveTime),
    [pingRecordPreserveTime],
  );

  const {
    records: realtimeLoadRecords,
    loading: realtimeLoadLoading,
    error: realtimeLoadError,
    refresh: refreshRealtimeLoad,
  } = useNodeRealtimeLoadRecords(nodeUuid, isLoadRealtime);

  useEffect(() => {
    let active = true;
    if (!propName && !propNode?.name && nodeUuid) {
      apiService.getNodes().then(nodes => {
        const node = nodes.find(n => n.uuid === nodeUuid);
        if (active && node) setNodeName({ uuid: node.uuid, name: node.name });
      });
    }
    return () => { active = false; };
  }, [nodeUuid, propName, propNode?.name]);

  const fetchPingData = useCallback(() => {
    if (!nodeUuid) return;
    const isCurrent = pingRequest.current.start();
    const request = { uuid: nodeUuid, range: pingTimeRange, refreshKey: pingRefreshKey };
    setPingHistory({ ...request, status: 'loading' });
    apiService.getPingHistory(nodeUuid, pingTimeRange, { throwOnError: true })
      .then((history) => {
        if (!isCurrent()) return;
        const records = history?.records ?? [];
        records.sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());
        setPingHistory({ ...request, status: 'ready', records, tasks: history?.tasks ?? [] });
      })
      .catch(() => {
        if (!isCurrent()) return;
        setPingHistory({ ...request, status: 'error', error: t('chart.fetchError') });
      });
  }, [nodeUuid, pingTimeRange, pingRefreshKey, t]);

  const fetchHistoricalLoad = useCallback(() => {
    if (!nodeUuid || isLoadRealtime || typeof loadTimeRange !== 'number') return;
    const isCurrent = loadRequest.current.start();
    setHistoricalLoadLoading(true);
    setHistoricalLoadError(null);
    setHistoricalLoadData(null);
    apiService.getLoadHistory(nodeUuid, loadTimeRange, { throwOnError: true })
      .then((loadHistory) => {
        if (!isCurrent()) return;
        if (loadHistory?.records) {
          const records = (loadHistory.records || []) as LoadRecord[];
          records.sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());
          setHistoricalLoadData(records);
        } else {
          setHistoricalLoadData([]);
        }
        setHistoricalLoadLoading(false);
      })
      .catch(() => {
        if (!isCurrent()) return;
        setHistoricalLoadError(t('chart.fetchError'));
        setHistoricalLoadLoading(false);
      });
  }, [nodeUuid, loadTimeRange, isLoadRealtime, t]);

  useEffect(() => {
    const guard = pingRequest.current;
    fetchPingData();
    return () => guard.invalidate();
  }, [fetchPingData]);
  useEffect(() => {
    const guard = loadRequest.current;
    if (!isLoadRealtime) fetchHistoricalLoad();
    return () => guard.invalidate();
  }, [fetchHistoricalLoad, isLoadRealtime, loadRefreshKey]);

  useEffect(() => {
    if (isLoadRealtime && loadRefreshKey > 0) {
      refreshRealtimeLoad();
    }
  }, [isLoadRealtime, loadRefreshKey, refreshRealtimeLoad]);

  const loadData = isLoadRealtime ? realtimeLoadRecords : historicalLoadData;
  const loadLoading = isLoadRealtime ? realtimeLoadLoading : historicalLoadLoading;
  const loadError = isLoadRealtime ? realtimeLoadError : historicalLoadError;

  const chartData = useMemo(() => {
    const data = loadData || [];
    if (!data.length) return [];
    return transformLoadRecords(data, isLoadRealtime);
  }, [loadData, isLoadRealtime]);

  const pingChartData = useMemo(() => {
    const data = pingData || [];
    if (!data.length) return [];
    const taskKeys = tasks.map(t => String(t.id));
    let processed = processPingRecords(data, tasks, pingTimeRange);
    if (smooth) {
      processed = interpolatePingNulls(processed, taskKeys);
      processed = ewmaSmooth(processed, taskKeys, 0.3);
    }
    return processed;
  }, [pingData, tasks, pingTimeRange, smooth]);

  // Latency summary — uses backend stats when available, falls back to local calculation
  const latencySummary = useMemo<ProbeSummary[]>(() => {
    if (!tasks.length) return [];
    const localStats = summarizePingRecords(pingData || [], pingTimeRange);

    return tasks.map(task => {
      // Use backend-provided stats when available
      if (task.avg !== undefined && task.latest !== undefined) {
        const p50 = task.p50 ?? null;
        const p99 = task.p99 ?? null;
        const jitter = p99 !== null && p50 !== null ? (p99 - p50) / Math.max(Math.min(p50, 50), 10) : null;
        return {
          id: task.id,
          name: task.name,
          current: task.latest ?? null,
          avg: task.avg ?? null,
          min: task.min ?? null,
          max: task.max ?? null,
          p50,
          p99,
          loss: typeof task.loss === 'number' && task.total !== 0 ? task.loss : null,
          jitter,
          interval: task.interval ?? null,
          type: task.type ?? null,
          total: task.total ?? null,
        };
      }

      return {
        id: task.id,
        name: task.name,
        ...(localStats.get(task.id) ?? {
          current: null, avg: null, min: null, max: null,
          p50: null, p99: null, loss: null, jitter: null, total: 0,
        }),
        interval: task.interval ?? null,
        type: task.type ?? null,
      };
    });
  }, [pingData, tasks, pingTimeRange]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleLegendClick = useCallback((e: any) => {
    if (e?.dataKey != null) {
      const key = String(e.dataKey);
      setHiddenLines((prev) => ({ ...prev, [key]: !prev[key] }));
    }
  }, []);

  if (!nodeUuid) return null;
  const displayName = maskName(nodeUuid, propName || propNode?.name || (nodeName.uuid === nodeUuid ? nodeName.name : '') || nodeUuid);
  const pingRangeLabel = pingTimeRange >= 24 && pingTimeRange % 24 === 0
    ? t('chart.days', { count: pingTimeRange / 24 })
    : t('chart.hours', { count: pingTimeRange });

  return (
    <div className="w-full space-y-5 overflow-hidden">
      <div className="node-network-route-heading">
        <Button
          variant="ghost"
          size="sm"
          type="button"
          onClick={() => {
            if (canReturnToNodeDetail(navigationState, nodeUuid)) navigate(-1);
            else navigate(`/node/${nodeUuid}`, { replace: true });
          }}
          className="h-7 px-2 font-mono text-xs hover:bg-primary/15 hover:text-primary"
        >
          <ArrowLeft className="mr-1 h-3.5 w-3.5" />
          {t('action.back')}
        </Button>
        <h1 className="node-network-heading font-display font-semibold">
          {displayName}<span className="node-network-heading-suffix"> · {t('label.network')}</span>
        </h1>
        {propNode && statusKnown && (
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-xs font-semibold',
              isOnline
                ? 'bg-success/15 text-success'
                : 'bg-destructive/15 text-destructive',
            )}
          >
            {isOnline ? (
              <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden />
            ) : (
              <WifiOff className="h-3 w-3" aria-hidden />
            )}
            {isOnline ? t('status.online') : t('status.offline')}
          </span>
        )}
      </div>

      {propNode && signalState === 'waiting' && (
        <p data-node-signal="waiting" role="status" className="rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground">
          {t('chart.nodeRatesWaiting')}
        </p>
      )}
      {propNode && statusKnown && !isOnline && (
        <div
          className="border-y border-destructive/25 bg-destructive/[0.025] px-4 sm:px-5"
          role="status"
          aria-live="polite"
        >
          <OfflineNodeState
            node={propNode}
            lastStats={propNode.lastStats}
            lastSeenAt={propNode.lastSeenAt}
            variant="detail"
            statusInHeader
          />
        </div>
      )}

      {/* Network Info Panel — 实时速率与累计流量分层，避免 lg 三列栅格错位 */}
      {showSummary && (
        <div data-node-rate-state={signalState} className="network-stats-panel contain-layout rounded-lg border border-border/50 bg-card/80 backdrop-blur-xl overflow-hidden">
          <div className="node-network-rates-heading">
            <h2>{t('chart.networkSummary')}</h2>
            {bothRatesLive && <span data-network-live-shared className="text-xs font-semibold text-primary">{t('chart.realtime')}</span>}
          </div>
          <div className="node-network-rates">
            {[
              { direction: 'up', label: t('label.upload'), rate: upload, history: upHistory, Icon: ArrowUp, color: 'var(--color-primary)' },
              { direction: 'down', label: t('label.download'), rate: download, history: downHistory, Icon: ArrowDown, color: 'var(--network-down-color, var(--color-accent))' },
            ].map(({ direction, label, rate, history, Icon, color }) => (
              <div key={direction} className="node-network-rate" data-rate-direction={direction} data-rate-live={rate === null ? undefined : direction}>
                <div className="node-network-rate-label">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <span>{label}</span>
                  {!bothRatesLive && rate !== null && <span data-rate-live-label className="text-xs font-semibold text-primary">{t('chart.realtime')}</span>}
                </div>
                <div className="type-metric-xl tabular-nums text-foreground">{rate === null ? '—' : formatSpeed(rate)}</div>
                {rate !== null && history.length >= 2 && (
                  <div className="node-network-rate-spark" aria-hidden>
                    <Sparkline data={history} width={84} height={24} color={color} />
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* 累计上下行：次级信息，统一字阶与对齐 */}
          <div className="grid grid-cols-2 divide-x divide-border/20 border-t border-border/20">
            <div className="stat-section group relative p-4 sm:p-4">
              <div className="network-stat-glow pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
              <div className="relative flex min-h-[3.75rem] flex-col justify-center gap-1.5">
                <div className="flex items-center gap-2">
                  <span className="stat-chip stat-chip--up">
                    <ArrowUp className="h-3 w-3" />
                  </span>
                  <span className="type-hud-label-sm sm:text-xs sm:leading-4">{t('label.totalUp')}</span>
                </div>
                <div className="type-metric-md sm:text-base text-foreground tabular-nums">
                  {formatReading(totalUp, formatBytes)}
                </div>
              </div>
            </div>
            <div className="stat-section group relative p-4 sm:p-4">
              <div className="network-stat-glow pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
              <div className="relative flex min-h-[3.75rem] flex-col justify-center gap-1.5">
                <div className="flex items-center gap-2">
                  <span className="stat-chip stat-chip--down">
                    <ArrowDown className="h-3 w-3" />
                  </span>
                  <span className="type-hud-label-sm sm:text-xs sm:leading-4">{t('label.totalDown')}</span>
                </div>
                <div className="type-metric-md sm:text-base text-foreground tabular-nums">
                  {formatReading(totalDown, formatBytes)}
                </div>
              </div>
            </div>
          </div>

          {/* Traffic limit progress — only shown when the node has a configured quota */}
          {limit > 0 ? (() => {
            const used = measuredTrafficUsed(totalUp, totalDown, propNode.traffic_limit_type, 'max');
            const pct = used === null ? null : Math.min((used / limit) * 100, 100);
            const tone = (pct ?? 0) >= 90 ? 'destructive' : (pct ?? 0) >= 70 ? 'warning' : 'primary';
            return (
              <div className="stat-section relative border-t border-border/20 px-4 py-3 sm:px-5 flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 type-hud-label-sm sm:text-xs sm:leading-4">
                    <span className="stat-chip stat-chip--traffic"><Gauge className="h-3 w-3" /></span>
                    {t('label.traffic')}
                  </span>
                  <span
                    className={cn(
                      'min-w-0 text-right text-xs font-metric font-bold tabular-nums wrap-break-word',
                      tone === 'destructive' && 'text-destructive',
                      tone === 'warning' && 'text-warning',
                    )}
                  >
                    {formatReading(used, formatBytes)} / {formatBytes(limit)}
                    {pct !== null && <span className="ml-2 text-xxs font-mono text-muted-foreground">
                      {t('chart.ofLimit', { pct: `${pct.toFixed(1)}%` })}
                    </span>}
                  </span>
                </div>
                <Progress
                  value={pct}
                  className="h-1.5"
                  indicatorClassName={
                    tone === 'destructive'
                      ? 'bg-destructive'
                      : tone === 'warning'
                        ? 'bg-warning'
                        : ''
                  }
                />
              </div>
            );
          })() : null}

          {isLoggedIn && (
            <div className="stat-section relative border-t border-border/20 p-4 sm:px-5 sm:py-4 group" data-accent="network">
              <div className="network-stat-glow pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
              <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <span className="stat-chip stat-chip--network"><Unplug className="h-3 w-3" /></span>
                  <span className="type-hud-label text-muted-foreground">{t('label.tcpUdp')}</span>
                </div>
                <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 sm:justify-end">
                  <div className="flex items-baseline gap-2">
                    <span className="text-xs font-mono text-muted-foreground">TCP</span>
                    <span className="text-base font-metric font-bold tabular-nums text-chart-5">{readMetric(liveStats, 'tcp') ?? '—'}</span>
                  </div>
                  <div className="hidden h-4 w-px bg-border/35 sm:block" aria-hidden />
                  <div className="flex items-baseline gap-2">
                    <span className="text-xs font-mono text-muted-foreground">UDP</span>
                    <span className="text-base font-metric font-bold tabular-nums text-chart-6">{readMetric(liveStats, 'udp') ?? '—'}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <ProbeOverview
        probes={latencySummary}
        loading={pingLoading}
        error={pingError}
        rangeLabel={pingRangeLabel}
        rangeControlId={pingRangeControlId}
        onJumpToRange={() => {
          const group = pingRangeControl.current;
          if (!group) return;
          const target = group.querySelector<HTMLButtonElement>('button[aria-pressed="true"]:not(:disabled)')
            ?? group.querySelector<HTMLButtonElement>('button[aria-pressed]:not(:disabled)')
            ?? group;
          target.focus({ preventScroll: true });
          target.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' });
        }}
      />

      {/* Load charts — time range aligned with node detail page */}
      <ChartTimeRangeBar
        value={loadTimeRange}
        onChange={setLoadTimeRange}
        onRefresh={() => setLoadRefreshKey(k => k + 1)}
        options={loadTimeRangeOptions}
        loading={loadLoading}
      />

      {loadLoading && (
        <div className="flex h-48 items-center justify-center rounded-lg border border-border/50 bg-card/40 backdrop-blur-xl">
          <HudSpinner size="lg" />
        </div>
      )}

      {loadError && !loadLoading && (
        <div className="flex flex-col items-center justify-center gap-3 h-48 rounded-lg border border-destructive/40 bg-card/80 backdrop-blur-xl px-4">
          <AlertTriangle className="h-5 w-5 text-destructive/80" aria-hidden />
          <div className="text-sm text-destructive text-center">{loadError}</div>
          <button
            type="button"
            onClick={isLoadRealtime ? refreshRealtimeLoad : fetchHistoricalLoad}
            className="px-3 py-1.5 text-xs font-mono rounded border border-primary/30 text-primary hover:bg-primary/15 transition-colors cursor-pointer inline-flex items-center gap-1.5"
          >
            <RotateCw className="h-3 w-3" aria-hidden />
            {t('action.retry')}
          </button>
        </div>
      )}

      {!loadLoading && !loadError && (
      <div className="grid w-full grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className={chartCardClass}>
          <CardHeader className="px-4 pt-3 pb-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-none">
              <Unplug className="h-4 w-4 text-chart-5" />
              {t('chart.connections')}
            </h2>
          </CardHeader>
          <CardContent className="px-4 pb-3">
            <ConnectionsLineChart
              chartData={chartData}
              mode="detail"
              isMobile={isMobile}
              containerClassName={chartContainerClass}
            />
          </CardContent>
        </Card>

        <Card className={chartCardClass}>
          <CardHeader className="px-4 pt-3 pb-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-none">
              <ArrowUpDown className="h-4 w-4 text-chart-7" />
              {t('chart.networkTraffic')}
            </h2>
          </CardHeader>
          <CardContent className="px-4 pb-3">
            <NetworkTrafficAreaChart
              chartData={chartData}
              mode="detail"
              isMobile={isMobile}
              containerClassName={chartContainerClass}
            />
          </CardContent>
        </Card>

      </div>
      )}

      <div className="grid w-full grid-cols-1 gap-4 lg:grid-cols-2">
        <div
          id={pingRangeControlId}
          ref={pingRangeControl}
          role="group"
          aria-label={t('chart.pingRangeControl', { defaultValue: 'Ping time range' })}
          tabIndex={-1}
          className="node-network-ping-range-target min-w-0 lg:col-span-2"
        >
          <ChartTimeRangeBar
            value={pingTimeRange}
            onChange={setPingTimeRange}
            onRefresh={() => setPingRefreshKey(k => k + 1)}
            options={pingTimeRangeOptions}
            loading={pingLoading}
            className="node-network-ping-ranges"
          />
        </div>
        <Card className={`${chartCardClass} lg:col-span-2`}>
          <CardHeader className="px-4 pt-3 pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold leading-none">
              <h2 className="flex min-w-0 items-center gap-2">
                <Signal className="h-4 w-4 text-chart-2" />
                {t('chart.pingLatency')}
              </h2>
              <PingCurveModeToggle
                value={smooth ? 'smooth' : 'raw'}
                onChange={mode => setSmooth(mode === 'smooth')}
              />
            </div>
          </CardHeader>
          <CardContent className="px-4 pb-3">
            {pingLoading ? (
              <div className="flex h-48 items-center justify-center">
                <HudSpinner size="lg" />
              </div>
            ) : pingError ? (
              <div className="flex h-48 flex-col items-center justify-center gap-3">
                <AlertTriangle className="h-5 w-5 text-destructive/80" aria-hidden />
                <div className="text-sm text-destructive text-center">{pingError}</div>
                <button
                  type="button"
                  onClick={fetchPingData}
                  className="node-network-ping-retry px-3 py-1.5 text-xs font-mono rounded border border-primary/30 text-primary hover:bg-primary/15 transition-colors cursor-pointer inline-flex items-center gap-1.5"
                >
                  <RotateCw className="h-3 w-3" aria-hidden />
                  {t('action.retry')}
                </button>
              </div>
            ) : (
              <PingLatencyLineChart
                pingChartData={pingChartData}
                tasks={tasks}
                mode="detail"
                isMobile={isMobile}
                containerClassName={chartContainerClass}
                smooth={smooth}
                hiddenLines={hiddenLines}
                onLegendClick={handleLegendClick}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}