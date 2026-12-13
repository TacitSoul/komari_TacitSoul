import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, WifiOff } from 'lucide-react';
import type { NodeWithStatus } from '@/services/api';
import { readCriticalResources } from '@/lib/globeFleetStats';
import { nodeRegionCode } from '@/components/earth/earthRegions';
import { GlobeNodeEvents } from './GlobeTelemetryFeed';

type CriticalNode = Pick<NodeWithStatus, 'uuid' | 'name'> & NonNullable<ReturnType<typeof readCriticalResources>>;

function GlobeCriticalNotices({ critical }: { critical: CriticalNode[] }) {
  const { t } = useTranslation();
  const percent = (n: number) => `${Number(n.toFixed(1))}%`;
  return (
    <>
      {/* Announce membership changes, not each new CPU sample. */}
      <span className="sr-only" role="status" aria-atomic="true">
        {critical.length > 0 && `${t('hud.activeThreats')}: ${critical.map(node => node.name).join(' · ')}`}
      </span>
      {critical.length > 0 && (
        <div className="globe-stage-critical-list" data-globe-load-notices>
          {critical.map(({ uuid, name, cpu, ram }) => (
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
        </div>
      )}
    </>
  );
}

/** Exception-only overlay. No extra chrome on a healthy globe. */
export const GlobeStageNotices = memo(function GlobeStageNotices({
  nodes,
  loading = false,
}: { nodes: NodeWithStatus[]; loading?: boolean }) {
  const { t } = useTranslation();
  const { unmapped, down, critical } = useMemo(() => ({
    unmapped: nodes.filter(node => !nodeRegionCode(node)),
    down: nodes.filter(node => node.status === 'offline'),
    critical: nodes.flatMap(node => {
      const readings = readCriticalResources(node);
      return readings ? [{ uuid: node.uuid, name: node.name, ...readings }] : [];
    }),
  }), [nodes]);
  const offline = down.length;
  const hasExceptions = offline > 0 || unmapped.length > 0 || critical.length > 0;
  return (
    <div className="globe-stage-overlay">
      <div className="globe-stage-notices">
        {hasExceptions && (
          <details className="globe-exceptions">
            <summary>
              <span role="status">
                {offline > 0 && <span className="globe-stage-notice is-offline">
                  <WifiOff size={12} aria-hidden />{t('hud.overviewOffline', { count: offline })}
                </span>}
                {critical.length > 0 && <span className="globe-stage-notice is-critical">
                  <AlertTriangle size={13} aria-hidden />{t('hud.overviewCritical', { count: critical.length })}
                </span>}
                {unmapped.length > 0 && <span className="globe-stage-notice is-unmapped">
                  {t('hud.overviewUnmapped', { count: unmapped.length })}
                </span>}
              </span>
            </summary>
            <div className="globe-exception-details">
              {down.map(n => <span key={'offline-' + n.uuid} className="globe-stage-notice is-offline">
                <WifiOff size={12} aria-hidden />{n.name} · {t('status.offline')}
              </span>)}
              <GlobeCriticalNotices critical={critical} />
              {unmapped.map(n => <span key={n.uuid} className="globe-stage-notice is-unmapped">
                {n.name} · {t('hud.unmapped')}
              </span>)}
            </div>
          </details>
        )}
        {!loading && nodes.length === 0 && (
          <span className="globe-stage-notice is-empty" role="status">{t('hud.overviewEmpty')}</span>
        )}
      </div>
      <div className="globe-stage-threats"><GlobeNodeEvents nodes={nodes} /></div>
    </div>
  );
});
