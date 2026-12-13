import { useTranslation } from 'react-i18next';
import { useIsIsland } from '@/hooks/useTheme';
import { slotHoursForRange } from '@/lib/uptime-utils';

export function UptimeListHeading({ rangeHours, showLegend }: { rangeHours: number; showLegend: boolean }) {
  const { t } = useTranslation();
  const island = useIsIsland();
  const slotHours = slotHoursForRange(rangeHours);
  const period = rangeHours === 24
    ? t('uptime.lastHours', { count: rangeHours }) : t('uptime.lastDays', { count: rangeHours / 24 });
  const duration = slotHours === 24 ? t('uptime.dayPerSlot') : t('uptime.hoursPerSlot', { count: slotHours });
  return (
    <>
      <h2 id="uptime-list-heading" aria-description={showLegend ? `${period} · ${duration}` : undefined}>
        {t(island ? 'uptime.islandTitle' : 'uptime.serverAvailability')}
      </h2>
      {showLegend && (
        <div className="uptime-reporting-legend">
          <span><i className="uptime-swatch is-unregistered" aria-hidden />{t('uptime.slotUnregistered')}</span>
          <span><i className="uptime-swatch is-online" aria-hidden />{t('uptime.slotReported')}</span>
          <span><i className="uptime-swatch is-unknown" aria-hidden />{t('uptime.slotInsufficientEvidence')}</span>
        </div>
      )}
    </>
  );
}
