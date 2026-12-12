import { useLayoutEffect } from 'react';
import { useTheme } from './useTheme';
import type { ThemeConfig } from './useAppConfig';
import { islandSeason, islandSky } from '@/lib/islandScene';

/** Decorative scene only. Never requests the visitor's location or a weather service. */
export function useIslandScene(config: ThemeConfig) {
  const { resolvedTheme, islandHour } = useTheme();
  const {
    island_season: season, island_weather: weather,
    island_motion: motion, island_stickers: stickers,
  } = config;
  useLayoutEffect(() => {
    if (resolvedTheme !== 'island') return;
    const { dataset } = document.documentElement;
    dataset.islandWeather = weather;
    dataset.islandMotion = String(motion);
    dataset.islandStickers = String(stickers);
    let timer: number | undefined;
    const updateScene = () => {
      window.clearTimeout(timer);
      const now = new Date();
      dataset.islandSeason = season === 'auto' ? islandSeason(now) : season;
      if (islandHour !== null) dataset.islandSky = islandSky(islandHour);
      if (!document.hidden && islandHour === null && season === 'auto') {
        const midnight = new Date(now);
        midnight.setHours(24, 0, 0, 0);
        timer = window.setTimeout(updateScene, Math.max(1000, midnight.getTime() - now.getTime()));
      }
    };
    updateScene();
    document.addEventListener('visibilitychange', updateScene);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', updateScene);
      delete dataset.islandWeather;
      delete dataset.islandMotion;
      delete dataset.islandStickers;
      delete dataset.islandSeason;
      delete dataset.islandSky;
    };
  }, [resolvedTheme, islandHour, season, weather, motion, stickers]);
}
