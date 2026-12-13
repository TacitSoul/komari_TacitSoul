import { cloneElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { transformLoadRecords, type LoadRecord } from '@/lib/chart-utils';
import { CpuUsageLineChart, NetworkTrafficAreaChart } from './MetricCharts';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: 'zh-Hans' } }),
}));

// Give the actual Recharts renderer a fixed phone-sized viewport in the absence of layout.
vi.mock('recharts', async importOriginal => ({
  ...await importOriginal<typeof import('recharts')>(),
  ResponsiveContainer: ({ children }: { children: ReactElement<{ width: number; height: number }> }) =>
    cloneElement(children, { width: 300, height: 200 }),
}));

const start = new Date(2026, 0, 1, 23, 55).getTime();
const chartData = transformLoadRecords([0, 1, 3, 14, 15].map(minute => ({
  time: new Date(start + minute * 60_000).toISOString(),
  cpu: 20, net_in: 2048, net_out: 1024,
} as LoadRecord)));

it.each(['modal', 'detail'] as const)('draws the %s chart to scale with a real gap and both dated endpoints', mode => {
  const html = renderToStaticMarkup(<CpuUsageLineChart chartData={chartData} mode={mode} isMobile containerClassName="" />);
  expect(html).toMatch(/23:55.*01\/01.*00:10.*01\/02/);
  const path = html.match(/<path[^>]*recharts-line-curve[^>]* d="([^"]+)"/)?.[1] ?? '';
  expect(path.match(/M/g)).toHaveLength(2);
  const [a, b, c] = [...path.matchAll(/[ML]([\d.]+),/g)].map(match => Number(match[1]));
  expect((c - b) / (b - a)).toBeCloseTo(2, 2);
});

it.each(['modal', 'detail'] as const)('shows KB/s on the %s network rate axis', mode => {
  const html = renderToStaticMarkup(<NetworkTrafficAreaChart chartData={chartData} mode={mode} isMobile containerClassName="" />);
  expect(html).toContain('KB/s');
});
