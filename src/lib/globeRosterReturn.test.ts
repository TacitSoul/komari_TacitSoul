import { expect, it } from 'vitest';
import { canReturnToGlobeRoster, clearGlobeRoster, readGlobeRoster, rememberGlobeRoster } from './globeRosterReturn';

it('restores only the matching history entry and presentation, and consumes it once', () => {
  const value = { homeKey: 'home', detailUuid: 'one', mobile: true, query: 'lab', position: { uuid: 'one', top: 125 } };
  rememberGlobeRoster(value);
  expect(readGlobeRoster('different', true)).toBeNull();
  expect(readGlobeRoster('home', false)).toBeNull();
  expect(canReturnToGlobeRoster({}, 'one')).toBe(false);
  expect(canReturnToGlobeRoster({ globeRosterHome: 'home' }, 'another')).toBe(false);
  expect(canReturnToGlobeRoster({ globeRosterHome: 'home' }, 'one')).toBe(true);
  expect(readGlobeRoster('home', true)).toEqual(value);
  clearGlobeRoster('home', true);
  expect(readGlobeRoster('home', true)).toBeNull();
});
