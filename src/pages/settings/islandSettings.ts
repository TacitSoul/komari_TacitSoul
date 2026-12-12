/** Keep the settings editor's defaults identical to the public dashboard's. */
export const ISLAND_SEASONS = ['auto', 'spring', 'summer', 'autumn', 'winter'] as const;
export const ISLAND_WEATHER = ['clear', 'rain', 'snow', 'leaves'] as const;

export interface IslandSettings {
  island_season: typeof ISLAND_SEASONS[number];
  island_weather: typeof ISLAND_WEATHER[number];
  island_motion: boolean;
  island_stickers: boolean;
}

export function parseIslandSettings(raw: Record<string, unknown>): IslandSettings {
  return {
    island_season: ISLAND_SEASONS.find(item => item === raw.island_season) ?? 'auto',
    island_weather: ISLAND_WEATHER.find(item => item === raw.island_weather) ?? 'clear',
    island_motion: raw.island_motion !== false && raw.island_motion !== 'false',
    island_stickers: raw.island_stickers !== false && raw.island_stickers !== 'false',
  };
}
