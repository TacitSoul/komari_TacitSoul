import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { expect, it, vi } from 'vitest';
import en from '@/locales/en.json';
import type { RateDirection } from '@/lib/fleetPlot';
import { RateChart } from './RateChart';

async function render(visible: readonly RateDirection[], history = true) {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(RateChart, {
    points: [{ time: 0, up: 14, down: 28, upNodes: 1, downNodes: 2 }],
    visible, onToggle: vi.fn(), appearance: 'light', totalNodes: 2,
    range: history ? { start: 0, end: 300000 } : undefined,
  })));
}

it('labels shaded partial history within the chart heading, not a status paragraph', async () => {
  const html = await render(['up', 'down']);
  expect(html).toMatch(/class="cluster-coverage-key"[^>]+data-partial-history="true">Partial reporting<\/span>/);
  expect(html).not.toContain('cluster-trend-status');
  expect(html).not.toMatch(/5-minute averages|Shaded periods show/);
});

it('shows no coverage key when the visible direction has full coverage or in live mode', async () => {
  expect(await render(['down'])).not.toContain('data-partial-history');
  expect(await render(['up', 'down'], false)).not.toContain('data-partial-history');
});

it('distinguishes upload and download by line pattern in both ranges', async () => {
  for (const history of [true, false]) {
    const html = await render(['up', 'down'], history);
    const [up, down] = html.match(/<svg[^>]+class="cluster-line-mark .*?<\/svg>/g) ?? [];
    expect(up).toContain('is-up');
    expect(up).not.toContain('stroke-dasharray');
    expect(down).toContain('is-down');
    expect(down).toContain('stroke-dasharray="6 4"');
  }
});
