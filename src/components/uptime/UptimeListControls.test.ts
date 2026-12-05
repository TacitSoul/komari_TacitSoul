import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { expect, it, vi } from 'vitest';
import en from '@/locales/en.json';
import { UptimeListControls } from './UptimeListControls';

async function controls(labels: string[], selected = 0, sortByUptime = false) {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(UptimeListControls, {
    ranges: labels.map(label => ({ label })), rangeIdx: selected,
    onRangeChange: vi.fn(), sortByUptime, onToggleSort: vi.fn(), onRefresh: vi.fn(),
  })));
}

it('renders a sole configured range as text instead of a radio or button', async () => {
  const html = await controls(['24H']);
  expect(html).toContain('Time range: </span>24H');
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
    expect(html).toContain(`aria-label="Sort by uptime ascending" aria-pressed="${active}"`);
    expect(html).toContain('aria-label="REFRESH"');
  }
});
