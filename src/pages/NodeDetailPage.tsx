import { Suspense, useState, useMemo, useCallback } from 'react';
import { Link, useLocation, useParams, useNavigate } from 'react-router-dom';
import { canReturnToGlobeRoster, rememberNetworkOrigin } from '@/lib/globeRosterReturn';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Network } from 'lucide-react';
import { NodeInfoPanel } from '@/components/NodeInfoPanel';
import { RegionFlag } from '@/components/RegionFlag';
import { ChartTimeRangeBar } from '@/components/ChartTimeRangeBar';
import { ChartsRouteFallback } from '@/components/ViewLoadingFallback';
import { LazyLoadBoundary } from '@/components/LazyLoadBoundary';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { useNodesContext } from '@/contexts/NodesContext';
import { useAppConfig } from '@/hooks/useAppConfig';
import { usePrivacyMode } from '@/hooks/usePrivacyMode';
import { NodeCharts } from '@/lib/lazyViews';
import { useAdaptiveLoadTimeRange } from '@/hooks/useAdaptiveLoadTimeRange';
import { buildLoadChartTimeRanges } from '@/lib/chart-time-ranges';
import { cn } from '@/lib/utils';
import './node-detail.css';

export function NodeDetailPage() {
  const { t } = useTranslation();
  const { uuid } = useParams<{ uuid: string }>();
  const navigate = useNavigate();
  const { state: navigationState, key: detailKey } = useLocation();
  const { nodes } = useNodesContext();
  const appConfig = useAppConfig();
  const { maskName } = usePrivacyMode();
  const node = nodes.find(n => n.uuid === uuid);
  const [timeRange, setTimeRange] = useAdaptiveLoadTimeRange(
    node && node.status !== 'unknown' ? node.status === 'online' : undefined,
    appConfig.recordPreserveTime,
    uuid,
  );
  const [refreshKey, setRefreshKey] = useState(0);

  const loadTimeRangeOptions = useMemo(
    () => buildLoadChartTimeRanges(appConfig.recordPreserveTime),
    [appConfig.recordPreserveTime],
  );

  const handleRefresh = useCallback(() => {
    setRefreshKey(k => k + 1);
  }, []);

  const displayName = uuid && node ? maskName(uuid, node.name) : '';
  const liveState = node?.liveState ?? 'waiting';
  const isOnline = liveState === 'online';
  const lastReport = node?.lastSeenAt ?? node?.stats?.updated_at;
  const nodeTitle = (
    <h1 className="text-sm sm:text-base font-display font-bold truncate max-w-[60vw] sm:max-w-md">
      {displayName || uuid}
    </h1>
  );
  const renderIpChip = (
    label: 'IPv4' | 'IPv6',
    value: string | undefined,
    className: string,
  ) => {
    const ip = value?.trim();
    if (!ip) return null;

    const chip = (
      <span className={cn(
        'text-xxs font-mono font-bold px-1.5 py-0.5 rounded cursor-default shrink-0',
        className,
      )}>
        {label}
      </span>
    );

    if (!appConfig.isLoggedIn) return chip;

    return (
      <Tooltip>
        <TooltipTrigger asChild>
          {chip}
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-xs text-xs font-mono select-all break-all">
          {label}: {ip}
        </TooltipContent>
      </Tooltip>
    );
  };

  if (!uuid) return null;

  return (
    <div className="node-detail-page space-y-3 sm:space-y-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            if (canReturnToGlobeRoster(navigationState, uuid)) navigate(-1);
            else navigate('/');
          }}
          className="h-7 px-2 text-xs font-mono hover:bg-primary/15 hover:text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5 mr-1" aria-hidden />
          {t('action.back')}
        </Button>
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xxs font-mono text-muted-foreground uppercase tracking-[0.2em]">NODE</span>
          <span className="text-xxs font-mono text-muted-foreground/30">/</span>
          {node && (
            <span
              className={cn(
                'w-2 h-2 rounded-full shrink-0',
                isOnline ? 'bg-success motion-safe:animate-pulse' : liveState === 'offline' ? 'bg-destructive' : 'bg-muted-foreground',
              )}
              aria-hidden
            />
          )}
          {node?.region && <RegionFlag region={node.region} size="lg" tooltipSide="bottom" />}
          {node && appConfig.isLoggedIn ? (
            <Tooltip>
              <TooltipTrigger asChild>
                {nodeTitle}
              </TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs font-mono select-all">UUID: {node.uuid}</TooltipContent>
            </Tooltip>
          ) : nodeTitle}
          {node && liveState !== 'stale' && (
            isOnline && lastReport ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="text-xxs font-mono font-bold px-1.5 py-0.5 rounded cursor-default shrink-0 bg-success/15 text-success">
                    {t('status.online')}
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs font-mono">
                  {t('label.lastReport')}: {new Date(lastReport).toLocaleString()}
                </TooltipContent>
              </Tooltip>
            ) : (
              <span className={cn(
                'text-xxs font-mono font-bold px-1.5 py-0.5 rounded shrink-0',
                isOnline ? 'bg-success/15 text-success' : liveState === 'offline' ? 'bg-destructive/15 text-destructive' : 'bg-muted text-muted-foreground',
              )}>
                {t(isOnline ? 'status.online' : liveState === 'offline' ? 'status.offline' : 'telemetry.awaiting')}
              </span>
            )
          )}
          {renderIpChip('IPv4', node?.ipv4, 'bg-chart-7/15 text-chart-7 ring-1 ring-chart-7/25')}
          {renderIpChip('IPv6', node?.ipv6, 'bg-chart-6/15 text-chart-6 ring-1 ring-chart-6/25')}
        </div>
        <Link to={`/node/${uuid}/network`} state={{ fromNodeDetail: detailKey }}
          onClick={event => {
            if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) rememberNetworkOrigin(uuid, detailKey);
          }} aria-label={t('label.networkDetailHint')}
          className="inline-flex min-h-9 items-center gap-1.5 rounded px-2 text-sm text-primary hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
          <Network size={14} aria-hidden />{t('label.network')}
        </Link>
      </div>

      {node && <NodeInfoPanel node={node} />}

      <ChartTimeRangeBar
        className="node-detail-time-range"
        value={timeRange}
        onChange={setTimeRange}
        onRefresh={handleRefresh}
        options={loadTimeRangeOptions}
      />

      <LazyLoadBoundary>
        <Suspense fallback={<ChartsRouteFallback />}>
          <NodeCharts
            nodeUuid={uuid}
            nodeName={displayName}
            timeRange={timeRange}
            refreshKey={refreshKey}
          />
        </Suspense>
      </LazyLoadBoundary>
    </div>
  );
}