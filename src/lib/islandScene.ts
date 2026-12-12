export const islandSeasons = ['winter', 'spring', 'summer', 'autumn'] as const;

/** Browser-local northern hemisphere calendar. Winter spans Dec, Jan, Feb. */
export function islandSeason(date: Date) {
  return islandSeasons[Math.floor(((date.getMonth() + 1) % 12) / 3)];
}

export function islandSky(hour: number) {
  if (hour >= 6 && hour < 8) return 'dawn';
  if (hour >= 16 && hour < 18) return 'dusk';
  return hour >= 8 && hour < 16 ? 'day' : 'night';
}
