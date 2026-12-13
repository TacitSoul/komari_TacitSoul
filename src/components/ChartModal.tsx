import { useEffect, useMemo, useState, useCallback, useRef, type FocusEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { createDialogFocusHandlers } from '@/lib/dialogFocus';
import { PingCurveModeToggle } from './PingCurveModeToggle';
import { HudSpinner } from './HudSpinner';
import { motion, useReducedMotion } from 'motion/react';
import { apiService } from '@/services/api';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useIsMobile } from '@/hooks/useIsMobile';
import { buildModalHistoryRanges, resolveModalHistoryRange } from '@/lib/chart-time-ranges';
import {
  CpuUsageLineChart,
  SystemLoadLineChart,
  MemoryLineChart,
  DiskUsageLineChart,
  ConnectionsLineChart,
  NetworkTrafficAreaChart,
  PingLatencyLineChart,
} from '@/components/metric-charts';
import {
  transformLoadRecords,
  processPingRecords,
  interpolatePingNulls,
  ewmaSmooth,
  type LoadRecord,
  type PingRecord,
  type TaskInfo,
  type ChartDataPoint,
} from '@/lib/chart-utils';
import './chart-modal.css';

interface ChartModalProps {
  nodeUuid: string;
  nodeName: string;
  initialTab?: 'cpu' | 'ping';
  onClose: () => void;
}

const chartTabIds = ['cpu', 'load', 'ram', 'disk', 'connections', 'traffic', 'ping'] as const;
type ChartType = typeof chartTabIds[number];

const chartTabKeys: Record<ChartType, string> = {
  load: 'chart.load',
  cpu: 'chart.cpu',
  ram: 'chart.ram',
  disk: 'chart.disk',
  connections: 'chart.connections',
  traffic: 'chart.networkTraffic',
  ping: 'chart.ping',
};

type HistorySide = 'load' | 'ping';
type HistoryState = { status: 'pending' | 'error' }
  | { status: 'ready'; kind: 'load'; load: LoadRecord[] }
  | { status: 'ready'; kind: 'ping'; ping: PingRecord[]; tasks: TaskInfo[] };
const NO_TASKS: TaskInfo[] = [];

function fetchChartHistory(uuid: string, side: HistorySide, hours: number): Promise<HistoryState> {
  if (side === 'ping') {
    return apiService.getPingHistory(uuid, hours, { throwOnError: true }).then(history => ({
      status: 'ready', kind: 'ping', ping: history?.records ?? [], tasks: history?.tasks ?? [],
    }));
  }
  return apiService.getLoadHistory(uuid, hours, { throwOnError: true }).then(history => ({
    status: 'ready', kind: 'load', load: history?.records ?? [],
  }));
}

function useModalHistory(uuid: string, side: HistorySide, hours: number) {
  const [history, setHistory] = useState<Record<string, HistoryState>>({});
  const inFlight = useRef(new Map<string, symbol>());
  const key = JSON.stringify([uuid, side, hours]);
  const state = history[key];
  useEffect(() => {
    const running = inFlight.current;
    return () => running.clear();
  }, []);
  const fetchData = useCallback(() => {
    const running = inFlight.current;
    if (running.has(key)) return;
    const token = Symbol(key);
    running.set(key, token);
    setHistory(items => ({ ...items, [key]: { status: 'pending' } }));
    const settle = (next: HistoryState) => {
      if (running.get(key) !== token) return;
      running.delete(key);
      setHistory(items => ({ ...items, [key]: next }));
    };
    void fetchChartHistory(uuid, side, hours).then(settle, () => settle({ status: 'error' }));
  }, [uuid, side, hours, key]);

  useEffect(() => {
    if (!state || state.status === 'pending') fetchData();
  }, [state, fetchData]);
  return { state, fetchData };
}

const modalChartClass = 'h-full w-full';
const MotionDialogContent = motion.create(DialogPrimitive.Content);

function revealChartControl(strip: HTMLElement, control: HTMLElement) {
  const target = control.getBoundingClientRect();
  const box = strip.getBoundingClientRect();
  if (target.left < box.left + 4) strip.scrollLeft += target.left - box.left - 4;
  else if (target.right > box.right - 4) strip.scrollLeft += target.right - box.right + 4;
}

export function ChartModal({ nodeUuid, nodeName, initialTab = 'cpu', onClose }: ChartModalProps) {
  const reduceMotion = useReducedMotion();
  const { t } = useTranslation();
  const dialogFocusHandlers = useMemo(createDialogFocusHandlers, []);
  const config = useAppConfig();
  const isMobile = useIsMobile();
  const [selectedChart, setSelectedChart] = useState<ChartType>();
  const activeChart = selectedChart ?? initialTab;
  const [manualRange, setManualRange] = useState<Partial<Record<HistorySide, number>>>({});
  const side: HistorySide = activeChart === 'ping' ? 'ping' : 'load';
  const retention = side === 'ping' ? config.pingRecordPreserveTime : config.recordPreserveTime;
  const choices = useMemo(() => buildModalHistoryRanges(retention), [retention]);
  const timeRange = resolveModalHistoryRange(choices, manualRange[side]);
  const rangeRef = useRef<HTMLDivElement>(null);
  const tabRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = tabRef.current;
    const selected = strip?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (strip && selected) revealChartControl(strip, selected);
  }, [activeChart, isMobile]);
  useEffect(() => {
    const strip = rangeRef.current;
    const selected = strip?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!strip || !selected) return;
    const reveal = () => revealChartControl(strip, selected);
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    observer.observe(selected);
    return () => observer.disconnect();
  }, [choices, timeRange]);
  const { state, fetchData } = useModalHistory(nodeUuid, side, timeRange);
  // An obsolete binding can outlive its Ping task. Never redirect an explicit selection.
  const missingInitialTask = !selectedChart && state?.status === 'ready' && state.kind === 'ping' && !state.tasks.length;
  useEffect(() => {
    if (missingInitialTask) setSelectedChart('cpu');
  }, [missingInitialTask]);
  const loading = missingInitialTask || !state || state.status === 'pending';
  const error = state?.status === 'error';
  const loadData = state?.status === 'ready' && state.kind === 'load' ? state.load : undefined;
  const pingData = state?.status === 'ready' && state.kind === 'ping' ? state.ping : undefined;
  const tasks = state?.status === 'ready' && state.kind === 'ping' ? state.tasks : NO_TASKS;
  const [hiddenLines, setHiddenLines] = useState<Record<string, boolean>>({});
  const [smooth, setSmooth] = useState(false);

  const chartData: ChartDataPoint[] = useMemo(() => {
    if (!loadData?.length) return [];
    return transformLoadRecords(loadData);
  }, [loadData]);

  const pingChartData = useMemo(() => {
    const data = pingData || [];
    if (!data.length) return [];
    const taskKeys = tasks.map(t => String(t.id));
    let processed = processPingRecords(data, tasks, timeRange);
    if (smooth) {
      processed = interpolatePingNulls(processed, taskKeys);
      processed = ewmaSmooth(processed, taskKeys, 0.3);
    }
    return processed;
  }, [pingData, tasks, timeRange, smooth]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleLegendClick = useCallback((e: any) => {
    if (e?.dataKey != null) {
      const key = String(e.dataKey);
      setHiddenLines(prev => ({ ...prev, [key]: !prev[key] }));
    }
  }, []);

  const renderChart = () => {
    if (loading) {
      return (
        <div className="flex h-full items-center justify-center">
          <HudSpinner size="md" />
        </div>
      );
    }

    if (error) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3">
          <span role="status" className="text-xs font-mono text-destructive">{t('chart.fetchError')}</span>
          <button
            type="button"
            onClick={fetchData}
            className="cursor-pointer rounded border border-primary/30 px-3 py-1.5 font-mono text-xs text-primary transition-colors hover:bg-primary/15"
          >
            {t('action.retry')}
          </button>
        </div>
      );
    }

    if (activeChart === 'ping') {
      return (
        <PingLatencyLineChart
          pingChartData={pingChartData}
          tasks={tasks}
          mode="modal"
          isMobile={isMobile}
          containerClassName={modalChartClass}
          smooth={smooth}
          hiddenLines={hiddenLines}
          onLegendClick={handleLegendClick}
        />
      );
    }

    if (!chartData.length) {
      return (
        <div className="flex h-full items-center justify-center">
          <span className="text-xs font-mono text-muted-foreground">{t('chart.noData')}</span>
        </div>
      );
    }

    const chartProps = { chartData, mode: 'modal' as const, isMobile, containerClassName: modalChartClass };
    switch (activeChart) {
      case 'load':
        return <SystemLoadLineChart {...chartProps} />;
      case 'cpu':
        return <CpuUsageLineChart {...chartProps} />;
      case 'ram':
        return <MemoryLineChart {...chartProps} />;
      case 'disk':
        return <DiskUsageLineChart {...chartProps} />;
      case 'connections':
        return <ConnectionsLineChart {...chartProps} />;
      case 'traffic':
        return <NetworkTrafficAreaChart {...chartProps} />;
      default:
        return null;
    }
  };

  const backdropTransition = reduceMotion ? { duration: 0 } : { duration: 0.2 };
  const panelTransition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.25, ease: [0.16, 1, 0.3, 1] as const };

  const keepHorizontalFocusVisible = (event: FocusEvent<HTMLDivElement>) => {
    const control = event.target;
    const scroller = control.closest<HTMLElement>('[data-chart-scroll]');
    if (!scroller) return;
    requestAnimationFrame(() => {
      if (document.activeElement === control) revealChartControl(scroller, control);
    });
  };

  const dialogContent = (
    <div className="quick-chart-viewport fixed inset-0 z-[100] flex items-stretch justify-center sm:items-center">
      <motion.div
        className="absolute inset-0 bg-background/60 backdrop-blur-sm"
        initial={{ opacity: reduceMotion ? 1 : 0 }}
        animate={{ opacity: 1 }}
        transition={backdropTransition}
      />
      <MotionDialogContent
        aria-modal="true"
        aria-describedby={undefined}
        {...dialogFocusHandlers}
        onOpenAutoFocus={event => {
          dialogFocusHandlers.onOpenAutoFocus();
          const selected = rangeRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
          if (selected) {
            event.preventDefault();
            selected.focus({ preventScroll: true });
          }
        }}
        onFocusCapture={keepHorizontalFocusVisible}
        className="quick-chart-dialog node-card-hud chart-card-hud hud-corners relative flex w-full flex-col overflow-hidden border border-border/50 bg-card/95 shadow-2xl backdrop-blur-xl sm:w-[90vw] sm:max-w-3xl sm:rounded-lg"
        initial={
          reduceMotion
            ? { opacity: 1, scale: 1, y: 0 }
            : { opacity: 0, scale: 0.92, y: 20 }
        }
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={panelTransition}
      >
        <span className="corner-bottom" />
        {/* Header */}
        <div className="quick-chart-header telemetry-panel flex shrink-0 flex-col gap-2 rounded-none border-x-0 border-t-0 border-b border-border/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 min-w-0 w-full sm:w-auto">
            <DialogPrimitive.Title asChild>
              <span className="font-mono text-xs font-bold truncate">{nodeName}</span>
            </DialogPrimitive.Title>
            <span className="hidden sm:inline text-xxs font-mono text-muted-foreground shrink-0">{t('chart.nodeMonitor')}</span>
          </div>
          <div className="flex w-full min-w-0 items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <div ref={rangeRef} data-chart-scroll role="group" aria-label={t('chart.timeRange')} className="scrollbar-none flex min-w-0 items-center gap-0.5 overflow-x-auto">
              {choices.map(h => (
                <button
                  key={h}
                  type="button"
                  aria-pressed={timeRange === h}
                  onClick={() => {
                    setSelectedChart(activeChart);
                    setManualRange(prev => ({ ...prev, [side]: h }));
                  }}
                  className={`shrink-0 whitespace-nowrap rounded h-9 min-w-9 px-2 font-mono text-xs transition-colors cursor-pointer sm:h-7 sm:min-w-0 ${
                    timeRange === h
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-muted/50'
                  }`}
                >
                  {h > 24 && h % 24 === 0 ? t('chart.days', { count: h / 24 }) : t('chart.hours', { count: h })}
                </button>
              ))}
            </div>
            <DialogPrimitive.Close
              type="button"
              aria-label={t('action.close', 'Close')}
              className="quick-chart-close flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2 sm:h-8 sm:w-8"
            >
              <X className="h-4 w-4" aria-hidden />
            </DialogPrimitive.Close>
          </div>
        </div>

        <div role="region" aria-label={t('chart.nodeMonitor')} tabIndex={0}
          className="quick-chart-body focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2">
          <div className="relative shrink-0">
            <div ref={tabRef} data-chart-scroll className="scrollbar-none flex items-center justify-between gap-0.5 overflow-x-auto border-b border-border/30 px-4 py-2 bg-[color-mix(in_oklch,var(--telemetry-surface)_72%,transparent)]">
              <div className="flex shrink-0 items-center gap-0.5">
                {chartTabIds.map(id => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={activeChart === id}
                    onClick={() => setSelectedChart(id)}
                    className={`whitespace-nowrap rounded px-3 h-9 sm:h-7 font-mono text-xs font-bold transition-colors cursor-pointer ${
                      activeChart === id
                        ? 'border border-primary/30 bg-primary/15 text-primary'
                        : 'text-muted-foreground hover:bg-muted/30 hover:text-foreground'
                    }`}
                  >
                    {t(chartTabKeys[id])}
                  </button>
                ))}
              </div>
              {activeChart === 'ping' && (
                <PingCurveModeToggle
                  value={smooth ? 'smooth' : 'raw'}
                  onChange={mode => setSmooth(mode === 'smooth')}
                />
              )}
            </div>
            <div className="pointer-events-none absolute top-0 right-0 bottom-0 w-6 bg-gradient-to-l from-card/95 to-transparent sm:hidden" />
          </div>
          <div className="quick-chart-plot p-4 sm:p-5">{renderChart()}</div>
        </div>
      </MotionDialogContent>
    </div>
  );

  return (
    <DialogPrimitive.Root open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay asChild>{dialogContent}</DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
