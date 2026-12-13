import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { expect, it } from 'vitest';
import en from '@/locales/en.json';
import { UptimeNodeTimeline } from './UptimeNodeTimeline';

async function render(slots: Parameters<typeof UptimeNodeTimeline>[0]['slots']) {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n },
    createElement(UptimeNodeTimeline, { slots, name: 'Lab' })));
}

it('offers one named input with a truthful reading when the latest bucket is unknown', async () => {
  const html = await render([
    { start: 0, end: 3600000, status: 'online', onlineMs: 3600000, offlineMs: 0 },
    { start: 3600000, end: 7200000, status: 'unknown', onlineMs: 300000, offlineMs: 0 },
  ]);
  expect(html.match(/tabindex="0"/g)).toHaveLength(1);
  expect(html).toMatch(/role="slider"[^>]+aria-label="Reporting history for Lab"[^>]+aria-valuenow="2"/);
  expect(html).toContain('Insufficient records');
  expect(html).not.toContain('Partially offline');
  expect(html).not.toContain('role="img"');
  expect(html).toContain('<time dateTime="1970-01-01T00:00:00.000Z">');
  expect(html).toContain('<time dateTime="1970-01-01T02:00:00.000Z">');
});

it('does not render a focusable range for empty history', async () => {
  expect(await render([])).toBe('');
});

it('describes a green period as reporting evidence, not as service uptime', async () => {
  const html = await render([{ start: 0, end: 3600000, status: 'online', onlineMs: 3600000, offlineMs: 0 }]);
  expect(html).toMatch(/aria-valuetext="[^"]*Reports complete"/);
  expect(html).not.toContain('Full reporting coverage');
  expect(html).not.toContain(en.uptime.slotOk);
});
