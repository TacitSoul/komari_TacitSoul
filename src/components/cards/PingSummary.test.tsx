import { createInstance } from 'i18next';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { expect, it } from 'vitest';
import type { NodeLatencySummary } from '@/matrix/hooks/useNodeLatency';
import en from '@/locales/en.json';
import { PingSummary } from './PingSummary';

const latency: NodeLatencySummary = {
  enabled: true, configured: true, loading: false, error: false,
  taskName: 'Relay', latest: 10, avgLatency: 50, loss: 0, buckets: [],
};

async function render(overrides: Partial<NodeLatencySummary> = {}) {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  return renderToStaticMarkup(
    <I18nextProvider i18n={i18n}><PingSummary latency={{ ...latency, ...overrides }} up={null} down={null} /></I18nextProvider>,
  );
}

it('labels a measured one-hour average and never substitutes the latest latency', async () => {
  const html = await render();
  expect(html).toContain('<strong class="mcard-ping-value">50 ms</strong>');
  expect(html).not.toContain('<strong class="mcard-ping-value">10 ms</strong>');
  expect(html).toMatch(/class="mcard-ping-basis">[^<]+/);
  expect(await render({ avgLatency: null })).not.toContain('mcard-ping-basis');
});

it.each([[50, '50%'], [0, '0.0%'], [null, '—']])('keeps the original inline loss reading (%s)', async (loss, text) => {
  const html = await render({ loss });
  expect(html).toContain(`<strong class="mcard-ping-value">${text}</strong>`);
  expect(html).not.toContain('probe-anomaly');
});