import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import type { UptimeResult } from '@/lib/uptime-utils';
import type { NodeWithStatus } from '@/services/api';
import { RegionFlag } from '../RegionFlag';
import { UptimeNodeTimeline } from './UptimeNodeTimeline';

interface UptimeNodeRowProps {
  node: NodeWithStatus;
  uptime: UptimeResult | null;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
}

export const UptimeNodeRow = memo(function UptimeNodeRow({ node, uptime, loading, failed, onRetry }: UptimeNodeRowProps) {
  const { t } = useTranslation();
  const current = node.liveState ?? node.status;
  const live = current === 'online' || current === 'offline';
  const coverage = !uptime ? null : uptime.observedMs === 0 ? 'none' : uptime.unknownMs > 0 ? 'partial' : 'complete';
  const pct = coverage === 'complete' ? uptime?.uptimePercent : null;
  const incidents = uptime?.offlineSlots ?? 0;

  return (
    <div data-node-uuid={node.uuid} className="uptime-row group relative flex flex-col gap-2">
      <Link to={`/node/${node.uuid}`} className="uptime-row-head rounded focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2">
        <span className="uptime-row-identity">
          <RegionFlag region={node.region} size="sm" />
          <span className="node-name min-w-0 text-sm group-hover:text-primary transition-colors">{node.name}</span>
          {node.group && <span className="uptime-row-group" title={node.group}>{node.group}</span>}
        </span>
        {(live || coverage) && (
          <span className="uptime-row-summary">
            {live && (
              <span className="uptime-row-status" data-live-state={current}>
                <span className={`uptime-row-dot is-${current}`} aria-hidden />
                {t('uptime.liveStatus', { defaultValue: 'Live: {{status}}', status: t(current === 'online' ? 'status.online' : 'status.offline') })}
              </span>
            )}
            {coverage && (
              <span className="uptime-row-history" data-history-coverage={coverage}>
                <span>
                  {coverage === 'complete' ? t('uptime.coverageComplete', { defaultValue: 'Full reporting coverage' })
                    : coverage === 'partial' ? t('uptime.coveragePartial', { defaultValue: 'Partial reporting coverage' })
                      : t('uptime.coverageNone', { defaultValue: 'No reports' })}
                </span>
                {incidents > 0 && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-destructive">
                    <AlertTriangle className="h-3 w-3" aria-hidden />
                    {t('uptime.downSlots', { count: incidents })}
                  </span>
                )}
                {pct != null && <span className="uptime-row-pct">{pct.toFixed(2)}%</span>}
              </span>
            )}
          </span>
        )}
        <ChevronRight className="uptime-row-chevron" aria-hidden />
      </Link>

      {failed && (
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span role="status">{t(uptime ? 'uptime.stale' : 'uptime.loadFailed')}</span>
          <button type="button" className="min-h-6 rounded underline focus-visible:outline-2 focus-visible:outline-ring" onClick={onRetry} disabled={loading}>
            {t('action.retry')}
          </button>
        </div>
      )}

      {(uptime || !failed) && (
        <div className="relative pt-[3px]" aria-busy={!uptime && loading ? true : undefined}>
          {uptime ? <UptimeNodeTimeline slots={uptime.slots} name={node.name} /> : <div className="uptime-cells is-loading" aria-hidden />}
        </div>
      )}
    </div>
  );
});