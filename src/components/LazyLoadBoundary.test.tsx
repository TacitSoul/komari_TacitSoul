import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';
import en from '@/locales/en.json';
import hans from '@/locales/zh-Hans.json';
import hant from '@/locales/zh-Hant.json';

const languages = [
  { language: 'en', resource: en, title: 'Could not load this content.', guidance: 'Reconnect to the internet, then reload the page.', reload: 'Reload page' },
  { language: 'zh-Hans', resource: hans, title: '无法加载此内容。', guidance: '请恢复网络连接，然后重新加载页面。', reload: '重新加载页面' },
  { language: 'zh-Hant', resource: hant, title: '無法載入此內容。', guidance: '請恢復網路連線，然後重新載入頁面。', reload: '重新載入頁面' },
] as const;

describe.each(languages)('lazy content failure: $language', ({ language, resource, title, guidance, reload }) => {
  it('provides a translated failure message and explicit full-page reload guidance', async () => {
    const i18n = createInstance();
    await i18n.init({ lng: language, fallbackLng: false, resources: { [language]: { translation: resource } } });
    expect(i18n.t('viewLoadError.title')).toBe(title);
    expect(i18n.t('viewLoadError.guidance')).toBe(guidance);
    expect(i18n.t('viewLoadError.reload')).toBe(reload);
  });
});
