import { createElement, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

export type MetricChartLayoutMode = 'modal' | 'detail';

export function createMetricChartTimeFormatter(language?: string, withDate = false, withSeconds = withDate) {
  const isChinese = /^zh(?:-|$)/i.test(language ?? '');
  const locale = isChinese ? (/(?:Hant|TW|HK|MO)(?:-|$)/i.test(language ?? '') ? 'zh-TW' : 'zh-CN') : undefined;
  const options: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    ...(isChinese && { hourCycle: 'h23' as const }),
    ...(withSeconds && { second: '2-digit' as const }),
    ...(withDate && { month: '2-digit' as const, day: '2-digit' as const }),
  };
  return (value: number | string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    // Resolve the local timezone at formatting time, not when this closure is created.
    return withDate ? date.toLocaleString(locale, options) : date.toLocaleTimeString(locale, options);
  };
}

interface TimeTick {
  x: number;
  y: number;
  payload: { value: number };
}

/** Anchor the outside labels inward instead of relying on Recharts' filtered tick indices. */
export function metricTimeAxis(start: number, end: number, isMobile: boolean, language?: string) {
  const span = end - start;
  const ticks = span === 0 ? [start] : isMobile ? [start, end] : [start, start + span / 2, end];
  const showDate = new Date(start).toDateString() !== new Date(end).toDateString();
  const formatTime = createMetricChartTimeFormatter(language, false, span < 120_000);
  return {
    dataKey: 'time',
    type: 'number' as const,
    scale: 'linear' as const,
    domain: ['dataMin', 'dataMax'],
    ticks,
    tickLine: false,
    axisLine: false,
    interval: 0,
    height: showDate ? 38 : 26,
    tick: ({ x, y, payload: { value } }: TimeTick): React.JSX.Element => {
      const anchor = span === 0 ? 'middle' : value === start ? 'start' : value === end ? 'end' : 'middle';
      const date = new Date(value);
      const day = [date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('/');
      return createElement('text', {
        x, y: y + 10, textAnchor: anchor, fontSize: 11, className: 'recharts-cartesian-axis-tick-value',
      }, formatTime(value), showDate && createElement('tspan', { x, dy: 13 }, day));
    },
  };
}

export function useMetricChartAxes(
  mode: MetricChartLayoutMode,
  data: readonly { time: number }[],
  isMobile: boolean,
) {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const labelFormatter = useMemo(() => createMetricChartTimeFormatter(language, true), [language]);
  const start = data[0]?.time ?? 0;
  const end = data.at(-1)?.time ?? start;
  const xAxisProps = useMemo(() => metricTimeAxis(start, end, isMobile, language), [start, end, isMobile, language]);
  const margin = useMemo(() => {
    if (mode === 'modal') {
      return { top: 8, right: 8, bottom: 4, left: 8 };
    }
    return {
      top: 10,
      right: isMobile ? 4 : 16,
      bottom: isMobile ? 20 : 10,
      left: isMobile ? 4 : 16,
    };
  }, [mode, isMobile]);

  const yAxisConfig = useMemo(
    () => ({
      tick: { fontSize: isMobile ? 11 : 12, dx: -5 },
      width: isMobile ? 42 : 44,
    }),
    [isMobile],
  );

  const yPctProps = useMemo(() => {
    const base = {
      domain: [0, 100] as [number, number],
      tickLine: false,
      axisLine: false,
      unit: '%',
      allowDecimals: false,
    };
    if (mode === 'modal') {
      return { ...base, tick: { fontSize: 11 }, width: 42 };
    }
    return {
      ...base,
      orientation: 'left' as const,
      type: 'number' as const,
      tick: yAxisConfig.tick,
      width: yAxisConfig.width,
    };
  }, [mode, yAxisConfig]);

  const yPlainProps = useMemo(() => {
    if (mode === 'modal') {
      return { tickLine: false, axisLine: false, tick: { fontSize: 11 }, width: 42 };
    }
    return {
      tickLine: false,
      axisLine: false,
      orientation: 'left' as const,
      type: 'number' as const,
      tick: yAxisConfig.tick,
      width: yAxisConfig.width,
    };
  }, [mode, yAxisConfig]);

  return { margin, xAxisProps, yPctProps, yPlainProps, yAxisConfig, labelFormatter };
}
