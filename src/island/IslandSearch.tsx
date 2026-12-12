import { Search, WifiOff, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useIslandQuery } from './fleetSearch';

export function IslandOfflineButton({ count }: { count: number }) {
  const { query, update } = useIslandQuery();
  const { t } = useTranslation();
  if (count === 0 && !query.offline) return null;
  return (
    <button className="island-badge is-offline" type="button" aria-pressed={query.offline}
      onClick={() => update({ offline: !query.offline })}>
      <WifiOff size={15} aria-hidden />
      {t('cluster.offlineCount', { count })}
      {query.offline && <X size={13} aria-hidden />}
    </button>
  );
}

export function IslandSearch({ offlineCount }: { offlineCount?: number }) {
  const { query, update } = useIslandQuery();
  const { t } = useTranslation();
  return (
    <div className="island-tools">
      {offlineCount != null && <IslandOfflineButton count={offlineCount} />}
      <label className="island-search">
        <Search size={16} aria-hidden />
        <input type="search" autoComplete="off" aria-label={t('placeholder.searchNodes')}
          placeholder={t('placeholder.searchNodes')} value={query.text}
          onChange={event => update({ text: event.currentTarget.value })} />
      </label>
    </div>
  );
}
