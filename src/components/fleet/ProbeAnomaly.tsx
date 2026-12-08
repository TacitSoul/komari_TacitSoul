import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { probeFailureSeverity } from './probeIssue';
import './probe-anomaly.css';

export function ProbeAnomaly({ rate, targetId, taskName }: {
  rate: number;
  targetId: string;
  taskName?: string | null;
}) {
  const { t } = useTranslation();
  const severity = probeFailureSeverity(rate);
  // Match the matrix precision, without calling a confirmed sub-0.05% failure zero.
  const value = rate < 0.05 ? '<0.1%' : `${rate.toFixed(1)}%`;

  return (
    <button
      type="button"
      className={`probe-anomaly is-${severity}`}
      aria-controls={targetId}
      title={taskName || undefined}
      onClick={event => {
        event.stopPropagation();
        const target = document.getElementById(targetId);
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      }}
    >
      <TriangleAlert size={14} strokeWidth={2} aria-hidden />
      <span>{t('mcard.probeAnomaly', { value, defaultValue: 'Probe failures: {{value}}' })}</span>
      {taskName && <span className="probe-anomaly-task">{' · '}{taskName}</span>}
      <span className="sr-only">{' '}{t('mcard.jumpToProbeResult', { defaultValue: 'Jump to probe result' })}</span>
    </button>
  );
}