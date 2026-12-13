import { I18nextProvider } from 'react-i18next';
import { createInstance } from 'i18next';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import en from '@/locales/en.json';
import { IslandSummary } from './IslandSummary';

it('keeps missing samples distinct from zero in the island overview', async () => {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  const render = (unknown: number) => renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <IslandSummary online={0} total={1} unknown={unknown} up={null} down={0} />
    </I18nextProvider>,
  );
  const unknown = render(1);
  expect(unknown).toContain(en.cluster.islandTitle);
  expect(unknown).not.toContain(en.cluster.title);
  expect(unknown).not.toContain('island-boat');
  expect(unknown).toContain('1 awaiting data');
  expect(unknown).not.toContain('1 offline');
  expect(unknown).toContain('<strong>—</strong>');
  expect(unknown).toContain('<strong>0 <small>B/s</small></strong>');
  expect(render(0)).toContain('1 offline');
  expect(render(0)).not.toContain('<button');
});
