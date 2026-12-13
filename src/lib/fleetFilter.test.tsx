import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import '@/i18n';
import { FleetFilterBars } from '@/components/fleet/FleetFilterBars';
import { HOME_ALL_GROUP, HOME_ALL_REGION } from '@/matrix/utils/homeNodes';
import { DEFAULT_THEME_SETTINGS } from '@/matrix/utils/themeSettings';
import { resolveFleetFilter, setFleetGroup, toggleFleetRegion, useFleetFilter } from './fleetFilter';

const nodes = [
  { group: ' A ', region: '日本' },
  { group: 'B', region: 'US' },
  { group: 'A', region: 'US' },
  { group: 'A', region: '🇯🇵 Tokyo' },
  { group: '', region: 'DE' },
];
const settings = { ...DEFAULT_THEME_SETTINGS, isReady: true, isLoading: false, isError: false };
const selection = { group: 'A', regions: new Map([['A', 'JP'], ['B', 'US']]) };

it('counts all regions in the group and preserves backend order when filtering by normalized code', () => {
  const filter = resolveFleetFilter(nodes, selection, settings, ['US', 'DE', 'JP']);
  expect(filter.regions).toEqual([{ code: 'US', count: 1 }, { code: 'JP', count: 2 }]);
  expect(filter.filteredNodes).toEqual([nodes[0], nodes[3]]);
});

it('never applies hidden or unavailable groups and regions', () => {
  expect(resolveFleetFilter(nodes, selection, { ...settings, isReady: false }).filteredNodes).toBe(nodes);
  expect(resolveFleetFilter(nodes, selection, { ...settings, showGroupTabs: false }).filteredNodes).toBe(nodes);
  expect(resolveFleetFilter(nodes, { ...selection, group: 'missing' }, settings).filteredNodes).toBe(nodes);
  const groupA = [nodes[0], nodes[2], nodes[3]];
  expect(resolveFleetFilter(nodes, selection, { ...settings, showRegionBar: false })).toMatchObject({
    regions: [], region: HOME_ALL_REGION, filteredNodes: groupA,
  });
  expect(resolveFleetFilter(nodes, { ...selection, group: 'B' }, settings)).toMatchObject({
    regions: [], region: HOME_ALL_REGION, filteredNodes: [nodes[1]],
  });
  const invalid = { group: 'A', regions: new Map([['A', 'DE']]) };
  expect(resolveFleetFilter(nodes, invalid, settings).filteredNodes).toEqual(groupA);
});

function Bars({ showGroupTabs = true }) {
  const options = { ...settings, showGroupTabs };
  const filter = useFleetFilter(nodes, options, ['US', 'JP']);
  const order = { canReorder: false, reorder: vi.fn(), optimistic: {}, status: '', errorMessage: null };
  return <FleetFilterBars nodes={nodes} filter={filter} order={order} settings={options} />;
}

it('retains visible selections across remounts, scopes them by group and toggles off on a second press', () => {
  setFleetGroup('A');
  toggleFleetRegion('A', 'JP');
  const html = renderToStaticMarkup(<Bars />);
  expect(html).toContain('home-group-tabs');
  expect(html).toContain('data-sort-item="JP" data-active="true" aria-pressed="true"');
  expect(html).toContain('/assets/flags/JP.svg');
  expect(html).toContain('class="home-region-chip-code">JP</span><span class="home-region-chip-count">2</span>');
  expect(html).not.toMatch(/<input|island-search|island-badge|\/DE.svg/);
  setFleetGroup('B');
  expect(renderToStaticMarkup(<Bars />)).not.toContain('home-region-bar');
  setFleetGroup('A');
  expect(renderToStaticMarkup(<Bars />)).toEqual(html);
  toggleFleetRegion('A', 'JP');
  expect(renderToStaticMarkup(<Bars />)).toContain('data-sort-item="JP" data-active="false" aria-pressed="false"');
  setFleetGroup(HOME_ALL_GROUP);
  const regionsOnly = renderToStaticMarkup(<Bars showGroupTabs={false} />);
  expect(regionsOnly).toContain('/assets/flags/DE.svg');
  expect(regionsOnly).not.toContain('home-group-tabs');
});
