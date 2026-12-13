import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ChartContainer, ChartLegendContent, ChartTooltipContent } from './chart';

// ResponsiveContainer needs layout measurements; the legend itself does not.
vi.mock('recharts', async importOriginal => ({
  ...await importOriginal<typeof import('recharts')>(),
  ResponsiveContainer: ({ children }: { children: ReactNode }) => children,
}));

function renderLegend(props: Partial<Parameters<typeof ChartLegendContent>[0]> = {}) {
  return renderToStaticMarkup(createElement(ChartContainer, {
    config: { cpu: { label: 'CPU' }, ram: { label: 'Memory', strokeDasharray: '6 3' } },
    children: createElement(ChartLegendContent, {
      payload: [
        { dataKey: 'cpu', value: 'cpu', color: 'red' },
        { dataKey: 'ram', value: 'ram', color: 'blue' },
      ],
      ...props,
    }),
  }));
}

it('passes the numeric X timestamp to the tooltip formatter', () => {
  const time = Date.parse('2026-01-01T06:00:00Z');
  const html = renderToStaticMarkup(createElement(ChartContainer, {
    config: { cpu: { label: 'CPU' } },
    children: createElement(ChartTooltipContent, {
      active: true, label: time, labelFormatter: label => String(label),
      payload: [{ dataKey: 'cpu', value: 20, color: 'red', payload: { time } }],
    }),
  }));
  expect(html).toContain(String(time));
});

describe('ChartLegendContent keyboard access', () => {
  it('renders interactive entries as native buttons with pressed state and a focus ring', () => {
    const html = renderLegend({ onClick: vi.fn(), inactiveDataKeys: { ram: true } });
    expect(html.match(/<button /g)).toHaveLength(2);
    expect(html).toContain('type="button" aria-pressed="true"');
    expect(html).toContain('type="button" aria-pressed="false"');
    expect(html).toContain('focus-visible:ring-2');
    expect(html).toContain('bg-transparent');
    expect(html).toContain('Memory</span></button>');
  });

  it('treats either an onClick handler or an inactive map as interactive', () => {
    expect(renderLegend({ onClick: vi.fn() })).toContain('<button ');
    expect(renderLegend({ inactiveDataKeys: {} })).toContain('<button ');
  });

  it('shows the same dashed stroke in a keyboard-operable ping legend', () => {
    const html = renderLegend({ lineSample: true, onClick: vi.fn() });
    expect(html.match(/ping-series-toggle/g)).toHaveLength(2);
    expect(html).toContain('stroke="blue" stroke-width="2" stroke-dasharray="6 3"');
  });

  it('keeps noninteractive legends as plain elements', () => {
    const html = renderLegend();
    expect(html).not.toContain('<button');
    expect(html).not.toContain('aria-pressed');
    expect(html).toContain('CPU</span></div>');
  });
});
