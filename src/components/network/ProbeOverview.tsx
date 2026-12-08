import { Fragment, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ArrowDown, ChevronDown, ChevronRight, Info, Signal } from 'lucide-react';
import { chartColors } from '@/lib/chart-utils';
import { cn } from '@/lib/utils';

export interface ProbeSummary {
  id: number;
  name: string;
  type: string | null;
  interval: number | null;
  current: number | null;
  avg: number | null;
  min: number | null;
  max: number | null;
  p50: number | null;
  p99: number | null;
  loss: number | null;
  jitter: number | null;
  total: number | null;
}

interface ProbeOverviewProps {
  probes: readonly ProbeSummary[];
  loading: boolean;
  error: string | null;
  rangeLabel: string;
  rangeControlId: string;
  onJumpToRange: () => void;
}

const latency = (value: number | null) => value === null ? '—' : `${Math.round(value)} ms`;
const jitter = (value: number | null) => value === null ? '—' : value.toFixed(2);
const outcome = (value: number | null) => value === null ? '—' : `${value.toFixed(1)}%`;
const outcomeTone = (value: number | null) => value === null ? 'none' : value > 5 ? 'destructive' : value > 0 ? 'warning' : 'success';

export function ProbeOverview({ probes, loading, error, rangeLabel, rangeControlId, onJumpToRange }: ProbeOverviewProps) {
  const { t } = useTranslation();
  const id = useId();
  const panelId = `${id}-panel`;
  const labelId = `${id}-label`;
  const countId = `${id}-count`;
  const helpId = `${id}-help`;
  const jumpDescriptionId = `${id}-jump-description`;
  const [collapsed, setCollapsed] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [expandedTasks, setExpandedTasks] = useState<Set<number>>(() => new Set());
  const hasResult = !loading && error === null;
  const currents = collapsed && hasResult ? probes.flatMap(({ current }) => current === null ? [] : [current]) : [];
  const avgCurrent = currents.length ? currents.reduce((a, b) => a + b, 0) / currents.length : null;
  const maxLoss = collapsed && hasResult ? probes.reduce<number | null>((max, { loss }) => loss === null ? max : Math.max(max ?? loss, loss), null) : null;
  const maxLossTone = outcomeTone(maxLoss);

  function toggleTask(taskId: number) {
    setExpandedTasks(prev => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId); else next.add(taskId);
      return next;
    });
  }

  return (
    <div className="network-probe-overview rounded-lg border border-border/50 bg-card/80 backdrop-blur-xl overflow-hidden">
      <div className="network-probe-heading border-b border-border/30">
        <div className="network-probe-heading-main">
          <h2 className="min-w-0">
            <button
              type="button"
              onClick={() => setCollapsed(current => !current)}
              aria-expanded={!collapsed}
              aria-controls={panelId}
              aria-labelledby={hasResult ? `${labelId} ${countId}` : labelId}
              className="network-probe-heading-toggle flex w-full items-center gap-2 px-4 py-2.5 text-left hover:bg-muted/10 transition-colors cursor-pointer"
            >
              <Signal className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
              <span id={labelId} className="type-panel-title">{t('chart.latencyOverview')}</span>
              {hasResult && <span id={countId} className="network-probe-count font-metric tabular-nums text-muted-foreground">({probes.length})</span>}
              <ChevronDown aria-hidden className={cn('h-3.5 w-3.5 shrink-0 text-muted-foreground motion-safe:transition-transform', collapsed && '-rotate-90')} />
            </button>
          </h2>
          <a
            href={`#${rangeControlId}`}
            onClick={event => {
              if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              onJumpToRange();
            }}
            aria-describedby={jumpDescriptionId}
            className="network-probe-window text-xs text-primary"
          >
            <span>{t('chart.pingStatsWindow', { defaultValue: 'Ping statistics window: {{range}}', range: rangeLabel })}</span>
            <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
          </a>
          <span id={jumpDescriptionId} hidden>{t('chart.jumpToPingRange', { defaultValue: 'Go to the Ping time range controls.' })}</span>
          {collapsed && avgCurrent !== null && (
            <span className="network-probe-health flex flex-wrap items-center gap-2">
              <span className="text-xxs font-mono text-muted-foreground tabular-nums">
                ~{Math.round(avgCurrent)}<span className="ml-0.5">ms</span>
              </span>
              {maxLoss !== null && (
                <span className={cn(
                  'rounded px-1.5 py-px text-xxs font-mono font-bold tabular-nums',
                  maxLossTone === 'destructive' ? 'bg-destructive/10 text-destructive'
                    : maxLossTone === 'warning' ? 'bg-warning/10 text-warning' : 'bg-success/10 text-success',
                )}>
                  {t('chart.probeIssuePct', { pct: maxLoss.toFixed(1) })}
                </span>
              )}
            </span>
          )}
        </div>
        <button
          type="button"
          aria-label={t('chart.probeHelpLabel')}
          aria-expanded={helpOpen}
          aria-controls={helpId}
          onClick={() => setHelpOpen(open => !open)}
          className="network-probe-help grid size-11 shrink-0 place-items-center rounded text-muted-foreground hover:bg-muted"
        >
          <Info size={15} aria-hidden />
        </button>
      </div>
      <p id={helpId} hidden={!helpOpen} className="whitespace-pre-line px-4 py-3 text-sm text-muted-foreground">{t('chart.probeDisclaimer')}</p>
      <div id={panelId} hidden={collapsed}>
        {!collapsed && (hasResult && probes.length > 0 ? (
          <div className="network-probe-table-scroll max-h-128 overflow-auto">
            {/* Explicit roles preserve native table semantics where compact CSS changes display. */}
            <table className="network-probe-table w-full min-w-140" role="table" aria-labelledby={labelId}>
              <thead className="network-probe-table-head sticky top-0 bg-card/95 backdrop-blur-sm z-10" role="rowgroup">
                <tr className="border-b border-border/20" role="row">
                  <th scope="col" role="columnheader" className="w-8 px-2 py-2.5"><span className="sr-only">{t('chart.expandColumn')}</span></th>
                  <th scope="col" role="columnheader" className="type-hud-column px-4 py-2.5 text-left">{t('chart.taskName')}</th>
                  <th scope="col" role="columnheader" className="type-hud-column px-4 py-2.5 text-right">{t('chart.current')}</th>
                  <th scope="col" role="columnheader" className="network-probe-wide-only type-hud-column px-4 py-2.5 text-right">{t('chart.average')}</th>
                  <th scope="col" role="columnheader" className="type-hud-column px-4 py-2.5 text-right">{t('chart.probeOutcome')}</th>
                  <th scope="col" role="columnheader" className="network-probe-wide-only type-hud-column px-4 py-2.5 text-right">{t('chart.jitter')}</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {probes.map((probe, index) => {
                  const expanded = expandedTasks.has(probe.id);
                  const detailsId = `${id}-probe-${probe.id}`;
                  const tone = outcomeTone(probe.loss);
                  const failure = outcome(probe.loss);
                  const failureLabel = t(probe.type?.toLowerCase() === 'icmp' ? 'chart.icmpLoss' : 'chart.probeFailure');
                  const details = expanded ? [
                    { label: t('chart.min'), value: latency(probe.min) },
                    { label: t('chart.max'), value: latency(probe.max) },
                    { label: t('chart.average'), value: latency(probe.avg) },
                    { label: t('chart.current'), value: latency(probe.current), wideOnly: true },
                    { label: t('chart.jitter'), value: jitter(probe.jitter) },
                    { label: 'P50', value: latency(probe.p50) },
                    { label: 'P99', value: latency(probe.p99) },
                    { label: failureLabel, value: failure, className: tone === 'destructive' ? 'text-destructive' : tone === 'warning' ? 'text-warning' : 'text-foreground', wideOnly: true },
                    { label: t('chart.checkInterval'), value: probe.interval === null ? '—' : `${probe.interval}s` },
                    { label: t('chart.checkType'), value: probe.type || '—', className: 'font-mono uppercase', wideOnly: Boolean(probe.type) },
                    { label: t('chart.sampleCount'), value: probe.total ?? '—' },
                  ] : [];
                  return (
                    <Fragment key={probe.id}>
                      <tr
                        role="row"
                        className={cn(
                          'network-probe-row group cursor-pointer border-b transition-colors',
                          expanded
                            ? 'border-border/20 bg-primary/[0.07] shadow-[inset_3px_0_0_0_var(--color-primary)] hover:bg-primary/[0.09]'
                            : tone === 'destructive'
                              ? 'border-destructive/15 bg-destructive/[0.04] shadow-[inset_3px_0_0_0_color-mix(in_oklch,var(--destructive)_45%,transparent)] hover:bg-destructive/[0.07]'
                              : 'border-border/10 hover:bg-muted/10 last:border-0',
                        )}
                        onClick={() => toggleTask(probe.id)}
                      >
                        <td role="cell" className="network-probe-trigger-cell w-9 px-1 text-center align-middle">
                          <button
                            type="button"
                            className="network-probe-trigger inline-grid size-11 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground sm:size-8"
                            aria-label={t(expanded ? 'chart.collapseProbe' : 'chart.expandProbe', { name: probe.name })}
                            aria-expanded={expanded}
                            aria-controls={detailsId}
                            onClick={event => { event.stopPropagation(); toggleTask(probe.id); }}
                          >
                            {expanded ? <ChevronDown size={16} aria-hidden className="text-primary" /> : <ChevronRight size={16} aria-hidden />}
                          </button>
                        </td>
                        <td role="cell" className="network-probe-task-cell px-4 py-2.5">
                          <div className="network-probe-identity flex items-center gap-2">
                            <span
                              aria-hidden
                              className={cn('network-probe-dot h-2 w-2 shrink-0 rounded-full ring-2 ring-offset-1 ring-offset-background transition-shadow', expanded ? 'ring-primary/35' : 'ring-transparent')}
                              style={{ backgroundColor: chartColors[index % chartColors.length] }}
                            />
                            <span className={cn('network-probe-name font-mono text-xs transition-colors', expanded ? 'font-semibold text-foreground' : 'font-medium text-foreground/90')}>
                              {probe.name}
                            </span>
                            {probe.type && <span className="network-probe-protocol shrink-0 text-[11px] uppercase text-muted-foreground">{probe.type}</span>}
                            {tone === 'destructive' && !expanded && <AlertTriangle className="network-probe-alert h-3 w-3 shrink-0 text-destructive" aria-hidden />}
                          </div>
                        </td>
                        <td role="cell" className="network-probe-current px-4 py-2.5 text-right align-middle">
                          <span className="network-probe-reading whitespace-nowrap text-xs font-metric font-bold tabular-nums">{latency(probe.current)}</span>
                          <span className="network-probe-current-label network-probe-reading-label hidden text-muted-foreground" aria-hidden>
                            {t('chart.latestProbeLatency', { defaultValue: 'Latest latency' })}
                          </span>
                        </td>
                        <td role="cell" className="network-probe-wide-only px-4 py-2.5 text-right align-middle">
                          <span className="whitespace-nowrap text-xs font-metric tabular-nums text-muted-foreground">{latency(probe.avg)}</span>
                        </td>
                        <td role="cell" className="network-probe-outcome px-4 py-2.5 text-right align-middle">
                          <span className={cn(
                            'network-probe-reading inline-flex items-center rounded px-1.5 py-0.5 text-xs font-metric font-bold tabular-nums',
                            tone === 'destructive' && 'bg-destructive/12 text-destructive ring-1 ring-destructive/25',
                            tone === 'warning' && 'bg-warning/12 text-warning ring-1 ring-warning/25',
                            tone === 'success' && 'text-success',
                          )}>
                            {failure}
                          </span>
                          <span className="network-probe-reading-label block whitespace-nowrap text-[11px] text-muted-foreground">{failureLabel}</span>
                        </td>
                        <td role="cell" className="network-probe-wide-only px-4 py-2.5 text-right align-middle">
                          <span className={cn('text-xs font-metric tabular-nums', probe.jitter !== null && probe.jitter > 1 ? 'text-warning' : 'text-muted-foreground')}>
                            {jitter(probe.jitter)}
                          </span>
                        </td>
                      </tr>
                      <tr role="row" id={detailsId} hidden={!expanded} className="network-probe-details border-b border-border/10 bg-muted/[0.12]">
                        <td role="cell" colSpan={6} className="p-0">
                          {expanded && (
                            <div className="border-t border-primary/15 px-3 pb-3 pt-0">
                              <div className="network-probe-details-inner px-4 py-3.5">
                                <dl className="network-probe-details-grid grid grid-cols-3 gap-x-6 gap-y-3 sm:grid-cols-4 lg:grid-cols-6">
                                  {details.map(({ label, value, className, wideOnly }, metricIndex) => (
                                    <div key={metricIndex} className={wideOnly ? 'network-probe-wide-only' : undefined}>
                                      <dt className="text-xs font-mono text-muted-foreground uppercase">{label}</dt>
                                      <dd className={cn('text-xs font-metric font-bold tabular-nums', className)}>{value}</dd>
                                    </div>
                                  ))}
                                </dl>
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p role="status" className={cn('px-4 py-3 text-sm', error ? 'text-destructive' : 'text-muted-foreground')}>
            {loading ? t('chart.pingStatsLoading', { defaultValue: 'Loading Ping statistics…' }) : error ?? t('chart.noPingData')}
          </p>
        ))}
      </div>
    </div>
  );
}
