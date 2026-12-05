import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import './fleet-status.css';

/** A whole-fleet count, never a count of the currently filtered rows. */
export function FleetStatusCounts({
  online, total, unknown = 0, showZeroOffline = true, className,
}: {
  online: number;
  total: number;
  unknown?: number;
  showZeroOffline?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const offline = total - online - unknown;
  return (
    <div className={cn('fleet-status-counts', className)} data-online={online} data-offline={offline} data-unknown={unknown} data-total={total}>
      {total === 0 ? (
        <span className="fleet-status-count">
          <i className="fleet-status-dot" aria-hidden />
          {t('cluster.noNodes')}
        </span>
      ) : (
        <>
          {(online > 0 || unknown === 0) && (
            <span className="fleet-status-count">
              {online > 0 && <i className="fleet-status-dot is-online" aria-hidden />}
              <strong>{online}/{total}</strong>{' '}{t('status.online')}
            </span>
          )}
          {(offline > 0 || (showZeroOffline && unknown === 0)) && (
            <span className={cn('fleet-status-count', offline > 0 && 'is-offline')}>
              {offline > 0 && <i className="fleet-status-dot is-offline" aria-hidden />}
              {t('cluster.offlineCount', { count: offline })}
            </span>
          )}
          {unknown > 0 && <span className="fleet-status-count">
            <span aria-hidden>—</span><span className="sr-only">{t('telemetry.unknownCount', { count: unknown })}</span>
          </span>}
        </>
      )}
    </div>
  );
}