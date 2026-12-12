import { I18nextProvider } from 'react-i18next';
import { createInstance } from 'i18next';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import en from '@/locales/en.json';
import { IslandSummary } from './IslandSummary';
import { chooseSticker, visibleStickerTags } from './sticker';
import { filterIslandNodes } from './fleetSearch';

it('uses a stable sticker unless a supported tag explicitly requests one', () => {
  const tags = [{ label: 'core' }, { label: 'island:tent' }, { label: 'island:rabbit' }];
  expect(chooseSticker('alpha', 'core;island:boat<green>;island:hill')).toBe('boat');
  expect(chooseSticker('alpha', 'island:https://example.invalid;island:constructor')).toBe(chooseSticker('alpha'));
  expect(visibleStickerTags(tags, null)).toBe(tags);
  expect(visibleStickerTags(tags, 'tent')).toEqual([tags[0], tags[2]]);
});

it('intersects the offline filter with masked text, group, real tag labels, and region aliases, preserving backend order', () => {
  const nodes = [
    { name: 'Alpha', region: '🇯🇵', tags: 'edge<blue>', group: 'core', status: 'offline' },
    { name: 'Beta', region: 'JP', tags: 'edge', group: 'test', status: 'online' },
    { name: 'Gamma', region: 'SG', tags: '', group: 'core', status: 'unknown' },
  ] as const;
  const list = [...nodes];
  const match = (text: string, offline = false) => filterIslandNodes(list, { text, offline });
  expect(match(' ')).toBe(list);
  expect(match(' ALP ')).toEqual([nodes[0]]);
  expect(match('edge')).toEqual([nodes[0], nodes[1]]);
  expect(match('blue')).toEqual([]);
  expect(match('日本')).toEqual([nodes[0], nodes[1]]);
  expect(match('core')).toEqual([nodes[0], nodes[2]]);
  expect(match('jp', true)).toEqual([nodes[0]]);
  expect(match('', true)).toEqual([nodes[0]]);
});

it('keeps missing samples distinct from zero in the island overview', async () => {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  const render = (unknown: number) => renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <IslandSummary online={0} total={1} unknown={unknown} up={null} down={0} />
    </I18nextProvider>,
  );
  const unknown = render(1);
  expect(unknown).toContain('1 awaiting data');
  expect(unknown).not.toContain('1 offline');
  expect(unknown).toContain('<strong>—</strong>');
  expect(unknown).toContain('<strong>0 <small>B/s</small></strong>');
  expect(render(0)).toContain('1 offline');
});
