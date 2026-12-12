import { expect, it } from 'vitest';
import { islandSeason, islandSky } from './islandScene';

it('selects local seasons with winter spanning the year boundary', () => {
  expect(Array.from({ length: 12 }, (_, month) => islandSeason(new Date(2026, month, 1)))).toEqual([
    'winter', 'winter', 'spring', 'spring', 'spring', 'summer',
    'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter',
  ]);
});

it('uses the same day/night boundaries as the local-clock palette', () => {
  expect([0, 5, 6, 7, 8, 15, 16, 17, 18, 23].map(islandSky)).toEqual([
    'night', 'night', 'dawn', 'dawn', 'day', 'day', 'dusk', 'dusk', 'night', 'night',
  ]);
});
