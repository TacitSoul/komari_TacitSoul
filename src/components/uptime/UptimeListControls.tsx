import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface UptimeListControlsProps {
  ranges: ReadonlyArray<{ label: string }>;
  rangeIdx: number;
  onRangeChange: (idx: number) => void;
  onRefresh: () => void;
}

export function UptimeListControls({ ranges, rangeIdx, onRangeChange, onRefresh }: UptimeListControlsProps) {
  const { t } = useTranslation();
  const rangeLabel = t('uptime.historyRange');

  return (
    <div className="uptime-list-controls">
      {ranges.length > 1 && (
        <div className="uptime-range" role="radiogroup" aria-label={rangeLabel}>
          {ranges.map((range, idx) => (
            <button
              key={range.label}
              type="button"
              role="radio"
              aria-checked={idx === rangeIdx}
              data-uptime-range={idx}
              tabIndex={idx === rangeIdx ? 0 : -1}
              onClick={() => onRangeChange(idx)}
              onKeyDown={event => {
                const next = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? idx + 1
                  : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? idx - 1
                    : event.key === 'Home' ? 0 : event.key === 'End' ? ranges.length - 1 : null;
                if (next === null) return;
                event.preventDefault();
                onRangeChange((next + ranges.length) % ranges.length);
              }}
            >
              {range.label}
            </button>
          ))}
        </div>
      )}
      <button type="button" className="uptime-icon-btn" aria-label={t('action.refresh')} title={t('action.refresh')} onClick={onRefresh}>
        <RefreshCw size={15} aria-hidden />
      </button>
    </div>
  );
}
