import { createInstance } from 'i18next';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { expect, it } from 'vitest';
import type { NodeLatencySummary } from '@/matrix/hooks/useNodeLatency';
import en from '@/locales/en.json';
import zhHans from '@/locales/zh-Hans.json';
import zhHant from '@/locales/zh-Hant.json';
import { PingSummary } from './PingSummary';

const latency: NodeLatencySummary = {
  enabled: true, configured: true, loading: false, error: false,
  taskName: 'Relay', latest: 10, avgLatency: 50, loss: 0, buckets: [],
};

async function render(overrides: Partial<NodeLatencySummary> = {}, lng = 'en') {
  const i18n = createInstance();
  await i18n.init({
    lng,
    resources: { en: { translation: en }, 'zh-Hans': { translation: zhHans }, 'zh-Hant': { translation: zhHant } },
  });
  return renderToStaticMarkup(
    <I18nextProvider i18n={i18n}><PingSummary latency={{ ...latency, ...overrides }} up={null} down={null} /></I18nextProvider>,
  );
}

it('shows the latest latency and a short target name, keeping the full target in the tooltip', async () => {
  const html = await render({ taskName: '家庭 PVE（ICMP）' });
  expect(html).toContain('<strong class="mcard-ping-value">10 ms</strong>');
  expect(html).not.toContain('50 ms');
  expect(html).toContain('class="mcard-ping-target" title="家庭 PVE（ICMP）">家庭 PVE</span>');
  expect(html).toContain('Latest latency 10 ms');
});

it('retains measured zeroes and never fills a missing latest sample with an average', async () => {
  expect(await render({ latest: 0 })).toContain('>0.0 ms</strong>');
  const html = await render({ latest: null, loss: 100 });
  expect(html).toContain('>Unreachable</strong>');
  expect(html).toContain('>100%</strong>');
  expect(html).not.toContain('50 ms');
});

it.each([[50, '50%'], [0, '0.0%'], [null, 'No samples']])('distinguishes a reported loss from missing samples (%s)', async (loss, text) => {
  const html = await render({ loss });
  expect(html).toContain(`<strong class="mcard-ping-value">${text}</strong>`);
  expect(html).not.toContain('probe-anomaly');
});

it('reserves the no samples state for a probe without any results', async () => {
  const html = await render({ latest: null, loss: null, taskType: 'tcp' });
  expect(html).toContain('No samples');
  expect(html).not.toContain('Unreachable');
});

it('shows only speeds for a node without a configured homepage task', async () => {
  const html = await render({ configured: false });
  expect(html).toContain('is-speed-only');
  expect(html).not.toMatch(/data-ping-metric|mcard-spark|Not configured/);
});

it.each([
  ['en', 'tcp', 'Packet loss', 'Probe failure rate'],
  ['zh-Hant', 'ICMP', '丟包', 'ICMP 丟包率'],
  ['zh-Hans', undefined, '丢包', '探测失败率'],
  ['zh-Hans', 'tcp', '丢包', '探测失败率'],
  ['zh-Hans', 'ICMP', '丢包', 'ICMP 丢包率'],
])('shows a uniform visible label in %s and retains the description for %s', async (lng, taskType, label, description) => {
  const html = await render({ taskType }, lng);
  expect(html).toContain(`aria-hidden="true">${label}</span>`);
  expect(html).toContain(`<span class="sr-only">${description}</span>`);
  expect(html).toContain(`title="Relay · ${description} 0.0%`);
});
