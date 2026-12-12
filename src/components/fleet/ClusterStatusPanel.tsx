import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, ChevronDown, Landmark } from 'lucide-react';
import type { NodeWithStatus } from '@/services/api';
import { useAppliedAppearance, useIsIsland } from '@/hooks/useTheme';
import { IslandSummary } from '@/island/IslandSummary';
import { useFleetRateHistory } from '@/lib/fleetRateHistory';
import { useFleetRateDay } from '@/hooks/useFleetRateDay';
import { countNodeStatuses, summarizeNetworkRates } from '@/lib/liveTelemetry';
import { RATE_DIRECTIONS, type RateDirection } from '@/lib/fleetPlot';
import { formatByteRateLabel } from '@/matrix/utils/format';
import { FleetStatusCounts } from './FleetStatusCounts';
import { RateChart } from './RateChart';
import '@/matrix/styles/cluster.css';

type TrendMode = 'day' | 'live';

function ClusterTrends({ up, down, onlineRate, nodes, mode, setMode, day }: {
  up: number | null;
  down: number | null;
  onlineRate: number | null;
  nodes: NodeWithStatus[];
  mode: TrendMode;
  setMode: (mode: TrendMode) => void;
  day: ReturnType<typeof useFleetRateDay>;
}) {
  const { t } = useTranslation();
  const appearance = useAppliedAppearance();
  const history = useFleetRateHistory();
  const [visible, setVisible] = useState<readonly RateDirection[]>(RATE_DIRECTIONS);
  const range = mode === 'day' && day.data?.hasData ? day.data : undefined;
  const dayStatus = mode !== 'day' ? null
    : day.failed ? (range ? 'cluster.trendStale' : 'cluster.trendFailed')
      : !day.data ? 'cluster.trendLoading'
        : !range ? 'cluster.trendEmpty' : null;
  return (
    <>
      <div className="cluster-trend-toolbar">
        <div className="cluster-trend-meta">
          <span>{t('cluster.onlineRate')} <strong>{onlineRate === null ? '—' : `${onlineRate.toFixed(0)}%`}</strong></span>
          <span>{t('cluster.liveBandwidth')} <strong>{up === null || down === null ? '—' : formatByteRateLabel(up + down)}</strong></span>
        </div>
        <div className="cluster-range" role="group" aria-label={t('cluster.trendRange')}>
          <button type="button" aria-pressed={mode === 'day'} onClick={() => setMode('day')}>{t('cluster.lastDay')}</button>
          <button type="button" aria-pressed={mode === 'live'} onClick={() => setMode('live')}>{t('cluster.liveTrend')}</button>
        </div>
      </div>
      {dayStatus && (
        <div className="cluster-trend-status">
          <span role="status">{t(dayStatus)}</span>
          {day.failed && <button className="cluster-trends-toggle" type="button" onClick={day.retry}>{t('cluster.trendRetry')}</button>}
        </div>
      )}
      {(mode === 'live' || range) && (
        <RateChart key={mode} points={range?.points ?? history} visible={visible} onToggle={direction => setVisible(current => {
          if (!current.includes(direction)) return RATE_DIRECTIONS;
          return current.length > 1 ? current.filter(d => d !== direction) : current;
        })} appearance={appearance} range={range} totalNodes={nodes.length} />
      )}
    </>
  );
}

/** Whole-fleet status. The group/region filter only changes the rows below. */
export function ClusterStatusPanel({ nodes, onOpenAssetStats }: { nodes: NodeWithStatus[]; onOpenAssetStats?: () => void }) {
  const { t } = useTranslation();
  const island = useIsIsland();
  const [trendsOpen, setTrendsOpen] = useState(false);
  const [mode, setMode] = useState<TrendMode>('day');
  const rosterKey = useMemo(() => JSON.stringify([...new Set(nodes.map(n => n.uuid))].sort()), [nodes]);
  // Retain the last successful response while the chart is folded, but pause all polling.
  const day = useFleetRateDay(rosterKey, trendsOpen && mode === 'day');
  const trendsId = useId();

  const { online, unknown } = useMemo(() => countNodeStatuses(nodes), [nodes]);
  const { up, down } = useMemo(() => summarizeNetworkRates(nodes), [nodes]);

  return (
    <section className="cluster-panel" aria-label={island ? t('cluster.islandTitle') : `${t('fleet.status')} · ${t('fleet.siteScope')}`}>
      <header className="cluster-head">
        {island ? (
          <IslandSummary online={online} total={nodes.length} unknown={unknown} up={up} down={down} />
        ) : (
          <>
            <FleetStatusCounts online={online} total={nodes.length} unknown={unknown} className="cluster-counts" />
            <div className="cluster-rates">
              <span className="cluster-rate is-up">
                <ArrowUp size={14} aria-hidden />
                <span className="cluster-rate-label">{t('fleet.upload')}</span>
                <strong>{up !== null ? formatByteRateLabel(up) : '—'}</strong>
              </span>
              <span className="cluster-rate is-down">
                <ArrowDown size={14} aria-hidden />
                <span className="cluster-rate-label">{t('fleet.download')}</span>
                <strong>{down !== null ? formatByteRateLabel(down) : '—'}</strong>
              </span>
            </div>
          </>
        )}
        <div className="cluster-head-actions">
          {onOpenAssetStats && (
            <button type="button" className="cluster-action-btn" onClick={onOpenAssetStats}
              aria-label={t('assetStats.title')} title={t('assetStats.title')}>
              <Landmark size={14} aria-hidden />
              <span>{t('assetStats.short')}</span>
            </button>
          )}
          <button type="button" className="cluster-trends-toggle" aria-expanded={trendsOpen}
            aria-controls={trendsId} onClick={() => {
              if (!trendsOpen) setMode('day');
              setTrendsOpen(!trendsOpen);
            }}>
            {t(trendsOpen ? 'cluster.hideTrends' : 'cluster.showTrends')}
            <ChevronDown size={14} aria-hidden />
          </button>
        </div>
      </header>
      <div className="cluster-body" id={trendsId} hidden={!trendsOpen}>
        {trendsOpen && (
          <ClusterTrends
            mode={mode}
            setMode={setMode}
            day={day}
            nodes={nodes}
            up={up}
            down={down}
            onlineRate={unknown === 0 && nodes.length > 0 ? (online / nodes.length) * 100 : null}
          />
        )}
      </div>
    </section>
  );
}
