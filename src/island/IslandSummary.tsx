import { ArrowDown, ArrowUp, Server } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatSpeedParts } from '@/lib/utils';
import { IslandBay } from './IslandBay';

function Reading({ rate }: { rate: number | null }) {
  if (rate === null) return <strong>—</strong>;
  const { value, unit } = formatSpeedParts(rate);
  return <strong>{value} <small>{unit}</small></strong>;
}

interface IslandSummaryProps {
  online: number;
  total: number;
  unknown: number;
  up: number | null;
  down: number | null;
}

/** Share the existing summary totals with the other themes, including missing samples. */
export function IslandSummary({ online, total, unknown, up, down }: IslandSummaryProps) {
  const { t } = useTranslation();
  const offline = total - online - unknown;
  return (
    <>
      <IslandBay />
      <div className="island-heading">
        <h2>{t('cluster.islandTitle')}</h2>
        {offline > 0 && <span className="island-badge is-offline">{t('cluster.offlineCount', { count: offline })}</span>}
        {unknown > 0 && (
          <span className="island-badge is-unknown">
            {t('telemetry.unknownCount', { count: unknown })}
          </span>
        )}
      </div>
      <dl className="island-readings">
        <div>
          <dt><Server size={15} aria-hidden />{t('cluster.onlineNodes')}</dt>
          <dd>{total > 0
            ? <strong>{unknown && !online ? '—' : online} <small>/ {total}</small></strong>
            : t('cluster.noNodes')}</dd>
        </div>
        <div>
          <dt className="is-up"><ArrowUp size={16} aria-hidden />{t('fleet.upload')}</dt>
          <dd><Reading rate={up} /></dd>
        </div>
        <div>
          <dt className="is-down"><ArrowDown size={16} aria-hidden />{t('fleet.download')}</dt>
          <dd><Reading rate={down} /></dd>
        </div>
      </dl>
    </>
  );
}
