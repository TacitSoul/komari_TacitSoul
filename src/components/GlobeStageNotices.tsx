import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, WifiOff } from 'lucide-react';
import type { NodeWithStatus } from '@/services/api';
import { readCriticalResources } from '@/lib/globeFleetStats';
import { countNodeStatuses } from '@/lib/liveTelemetry';
import { countUnmappedNodes } from '@/components/earth/earthRegions';
import { GlobeNodeEvents } from './GlobeTelemetryFeed';

/** One useful reading per affected node instead of a badge + count + ticker. */
export const GlobeCriticalNotices = memo(function GlobeCriticalNotices({ nodes }: { nodes: readonly NodeWithStatus[] }) {
  const { t } = useTranslation();
  const critical = useMemo(() => nodes.flatMap(node => {
    const readings = readCriticalResources(node);
    return readings ? [{ uuid: node.uuid, name: node.name, ...readings }] : [];
  }), [nodes]);
  const named = critical.slice(0, 3);
  const more = critical.length - named.length;
  const percent = (n: number) => `${Number(n.toFixed(1))}%`;
  return (
    <>
      {/* Announce membership changes, not each new CPU sample. */}
      <span className="sr-only" role="status" aria-atomic="true">
        {named.length > 0 && `${t('hud.activeThreats')}: ${named.map(node => node.name).join(' · ')}`}
      </span>
      {named.length > 0 && (
        <div className="globe-stage-critical-list" data-globe-load-notices>
          {named.map(({ uuid, name, cpu, ram }) => (
            <span className="globe-stage-notice is-critical" data-globe-load-notice key={uuid} title={name}>
              <AlertTriangle size={13} aria-hidden />
              <span className="globe-stage-notice-name">{name}</span>
              <strong className="globe-stage-notice-reading">
                {cpu !== null && `${t('label.cpu')} ${percent(cpu)}`}
                {cpu !== null && ram !== null && ' · '}
                {ram !== null && `${t('label.ram')} ${percent(ram)}`}
              </strong>
            </span>
          ))}
          {more > 0 && <span className="globe-stage-notice is-critical">{t('hud.moreHighLoad', { count: more })}</span>}
        </div>
      )}
    </>
  );
});

/** Exception-only overlay. No extra chrome on a healthy globe. */
export const GlobeStageNotices = memo(function GlobeStageNotices({
  nodes,
  loading = false,
}: { nodes: NodeWithStatus[]; loading?: boolean }) {
  const { t } = useTranslation();
  const { offline } = countNodeStatuses(nodes);
  const unmappedCount = useMemo(() => countUnmappedNodes(nodes), [nodes]);
  return (
    <div className="globe-stage-overlay">
      <div className="globe-stage-notices">
        {unmappedCount > 0 && (
          <span className="globe-stage-notice is-unmapped">
            {t('hud.overviewUnmapped', { count: unmappedCount })}
          </span>
        )}
        {offline > 0 && (
          <span className="globe-stage-notice is-offline" role="status">
            <WifiOff size={12} aria-hidden />
            {t('hud.overviewOffline', { count: offline })}
          </span>
        )}
        {!loading && nodes.length === 0 && (
          <span className="globe-stage-notice is-empty" role="status">{t('hud.overviewEmpty')}</span>
        )}
      </div>
      <div className="globe-stage-threats">
        <GlobeCriticalNotices nodes={nodes} />
        <GlobeNodeEvents nodes={nodes} />
      </div>
    </div>
  );
});
