import { expect, it } from 'vitest';
import { FLEET_ALL, resolveFleetFilter } from './fleetFilter';

const nodes = [{ group: 'A', region: 'US' }, { group: 'A', region: 'JP' }, { group: 'B', region: 'DE' }];
const settings = { isReady: true, showRegionBar: true, showGroupTabs: true };
const regions = new Map([['A', 'US'], ['B', 'DE'], [FLEET_ALL, 'JP']]);

it('restores each group preference without applying a hidden or invalid region', () => {
  expect(resolveFleetFilter(nodes, { group: 'B', regions }, settings)).toEqual({ group: 'B', region: FLEET_ALL });
  expect(resolveFleetFilter(nodes, { group: 'A', regions }, settings)).toEqual({ group: 'A', region: 'US' });
  expect(resolveFleetFilter(nodes, { group: 'A', regions }, { ...settings, showRegionBar: false })).toEqual({ group: 'A', region: FLEET_ALL });
  expect(resolveFleetFilter(nodes, { group: 'A', regions }, { ...settings, showGroupTabs: false })).toEqual({ group: FLEET_ALL, region: 'JP' });
});
