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
  const { t, i18n } = useTranslation();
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
    <h1 className="node-detail-title font-display font-bold">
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
      <div className="node-detail-heading">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            if (canReturnToGlobeRoster(navigationState, uuid)) navigate(-1);
            else navigate('/');
          }}
          className="node-detail-back px-2 text-xs hover:bg-primary/15 hover:text-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5 mr-1" aria-hidden />
          {t('action.back')}
        </Button>
        <div className="node-detail-identity">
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
                  <span className="node-detail-status rounded px-1.5 py-0.5 text-xs font-semibold bg-success/15 text-success">
                    {t('status.online')}
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs font-mono">
                  {t('label.lastReport')}: {new Date(lastReport).toLocaleString(i18n.language, { hourCycle: 'h23' })}
                </TooltipContent>
              </Tooltip>
            ) : (
              <span className={cn(
                'node-detail-status rounded px-1.5 py-0.5 text-xs font-semibold',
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
          }}
          className="node-network-link inline-flex items-center gap-1.5 rounded px-2 text-sm font-semibold text-primary hover:bg-muted">
          <Network size={14} aria-hidden className="shrink-0" />{t('label.networkDetail')}
        </Link>
      </div>

      {node && <NodeInfoPanel node={node} />}

      <section className="node-detail-trends" aria-labelledby="node-detail-trends-title">
        <div className="node-detail-trends-header">
          <h2 id="node-detail-trends-title">{t('chart.nodeTrends')}</h2>
          <ChartTimeRangeBar
            className="node-detail-time-range"
            variant="inline"
            value={timeRange}
            onChange={setTimeRange}
            onRefresh={handleRefresh}
            options={loadTimeRangeOptions}
          />
        </div>
        <LazyLoadBoundary>
          <Suspense fallback={<ChartsRouteFallback />}>
            <NodeCharts nodeUuid={uuid} timeRange={timeRange} refreshKey={refreshKey} />
          </Suspense>
        </LazyLoadBoundary>
      </section>
    </div>
  );
}