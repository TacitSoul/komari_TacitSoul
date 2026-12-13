import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/hooks/useTheme';
import { safeStorage } from '@/lib/safeStorage';
import hans from '@/locales/zh-Hans.json';
import hant from '@/locales/zh-Hant.json';
import en from '@/locales/en.json';
import { UptimeListHeading } from './UptimeListHeading';

afterEach(() => { vi.restoreAllMocks(); });

const languages = [
  { lng: 'zh-Hans', resource: hans, title: '节点上报', island: '群岛日志', subtitle: '近24小时', step: '每格1小时' },
  { lng: 'zh-Hant', resource: hant, title: '節點回報', island: '群島日誌', subtitle: '近24小時', step: '每格1小時' },
  { lng: 'en', resource: en, title: 'Node reports', island: 'Island log', subtitle: 'Last 24 hours', step: '1 hour per block' },
];

async function heading(island: boolean, { lng, resource } = languages[0], hours = 24) {
  vi.spyOn(safeStorage, 'get').mockImplementation(key => key === 'tacitsoul:skin' && island ? 'island' : null);
  const i18n = createInstance();
  await i18n.init({ lng, fallbackLng: false, resources: { [lng]: { translation: resource } } });
  return renderToStaticMarkup(
    <I18nextProvider i18n={i18n}><ThemeProvider>
      <UptimeListHeading rangeHours={hours} showLegend />
    </ThemeProvider></I18nextProvider>,
  );
}

it.each(languages)('shows the skin title and consistent reporting legend for $lng', async language => {
  for (const island of [false, true]) {
    const html = await heading(island, language);
    const title = island ? language.island : language.title;
    expect(html).toContain(`aria-description="${language.subtitle} · ${language.step}">${title}</h2>`);
    const { slotUnregistered, slotReported, slotInsufficientEvidence } = language.resource.uptime;
    expect(html.replace(/<[^>]+>/g, '')).toBe(title + slotUnregistered + slotReported + slotInsufficientEvidence);
  }
});

it.each([[168, 7, '每格6小时'], [720, 30, '每格1天'], [1440, 60, '每格1天']] as const)(
  'keeps the period and cell duration in the accessible description only for %i hours', async (hours, days, duration) => {
    const html = await heading(false, languages[0], hours);
    expect(html).toContain(`aria-description="近${days}天 · ${duration}"`);
    expect(html.replace(/<[^>]+>/g, '')).not.toMatch(/近|每格/);
    expect(html).not.toContain('近24小时');
  },
);
