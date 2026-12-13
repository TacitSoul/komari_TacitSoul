import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { expect, it, vi } from 'vitest';
import en from '@/locales/en.json';
import { UptimeListControls } from './UptimeListControls';

async function controls(labels: string[], selected = 0, sortByMissing = false) {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(UptimeListControls, {
    ranges: labels.map(label => ({ label })), rangeIdx: selected,
    onRangeChange: vi.fn(), sortByMissing, onToggleSort: vi.fn(), onRefresh: vi.fn(),
  })));
}

it('leaves a single period to the subtitle without a redundant range selector', async () => {
  const html = await controls(['24H']);
  expect(html).not.toContain('24H');
  expect(html).not.toContain('role="radio');
  expect(html).not.toContain('data-uptime-range');
  expect(html.match(/<button/g)).toHaveLength(2);
});

it('provides one tab stop in a group of available ranges', async () => {
  const html = await controls(['24H', '7D', '30D'], 1);
  expect(html).toContain('role="radiogroup" aria-label="Time range"');
  expect(html).toMatch(/aria-checked="true" data-uptime-range="1" tabindex="0">7D/);
  expect(html.match(/role="radio" aria-checked="false" data-uptime-range="\d" tabindex="-1"/g)).toHaveLength(2);
});

it('keeps sort and refresh named and exposes the sort toggle state', async () => {
  for (const active of [false, true]) {
    const html = await controls(['24H'], 0, active);
    expect(html).toContain(`aria-pressed="${active}" title="${active ? en.uptime.sortByWeight : en.uptime.sortByMissingRatio}"`);
    expect(html).toContain(en.uptime.sortByMissing);
    expect(html).toContain('aria-label="REFRESH"');
  }
});
