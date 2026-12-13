import { createInstance } from 'i18next';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { expect, it } from 'vitest';
import type { NodeLatencySummary } from '@/matrix/hooks/useNodeLatency';
import en from '@/locales/en.json';
import zh from '@/locales/zh-Hans.json';
import { PingSummary } from './PingSummary';

const latency: NodeLatencySummary = {
  enabled: true, configured: true, loading: false, error: false,
  taskName: 'Relay', latest: 10, avgLatency: 50, loss: 0, buckets: [],
};

async function render(overrides: Partial<NodeLatencySummary> = {}, lng = 'en') {
  const i18n = createInstance();
  await i18n.init({ lng, resources: { en: { translation: en }, 'zh-Hans': { translation: zh } } });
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

it.each([[50, '50%'], [0, '0.0%'], [null, 'No samples']])('distinguishes a reported loss from missing samples (%s)', async (loss, text) => {
  const html = await render({ loss });
  expect(html).toContain(`<strong class="mcard-ping-value">${text}</strong>`);
  expect(html).not.toContain('probe-anomaly');
});

it('shows only speeds for a node without a configured homepage task', async () => {
  const html = await render({ configured: false });
  expect(html).toContain('is-speed-only');
  expect(html).not.toMatch(/data-ping-metric|mcard-spark|Not configured/);
});

it.each([[undefined, '失败率'], ['tcp', '失败率'], ['ICMP', '丢包率']])('uses the reported protocol for %s', async (taskType, label) => {
  expect(await render({ taskType }, 'zh-Hans')).toContain(`aria-hidden="true">${label}</span>`);
});
