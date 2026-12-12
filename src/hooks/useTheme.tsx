import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { safeStorage } from '@/lib/safeStorage';

/** Visual themes that map to actual CSS styling */
export type VisualTheme = 'clean' | 'deepspace' | 'island';

/** Selectable preference: a visual theme, or "auto" which follows the OS colour scheme. */
export type Theme = VisualTheme | 'auto';

/** Value persisted under Komari's shared `appearance` key (also read by the built-in admin UI). */
type StoredAppearance = 'light' | 'dark' | 'system';
export type IslandTone = StoredAppearance | 'clock';

interface ThemeContextType {
  /** Effective preference (may be "auto"). */
  theme: Theme;
  /** The actually-applied visual theme (never "auto"). */
  resolvedTheme: VisualTheme;
  /** Brightness is independent of the active skin. */
  appearance: AppliedAppearance;
  islandTone: IslandTone;
  /** Local hour for clock-scheduled dawn / dusk artwork; null in other modes. */
  islandHour: number | null;
  setIslandTone: (tone: IslandTone) => void;
  /** Explicit visitor choice — persisted. */
  setTheme: (theme: Theme) => void;
  /** Admin default — used only while the visitor has made no explicit choice. */
  setDefaultTheme: (theme: Theme) => void;
}

const STORAGE_KEY = 'appearance';
const DEFAULT_CACHE_KEY = 'tacitsoul:default-theme';
const SKIN_KEY = 'tacitsoul:skin';
const ISLAND_TONE_KEY = 'tacitsoul:island-tone';

const TO_STORED: Record<Exclude<Theme, 'island'>, StoredAppearance> = {
  clean: 'light', deepspace: 'dark', auto: 'system',
};

/** Map anything found in storage (Komari's values, or the base theme's legacy palette names) to a preference. */
export function parseStoredTheme(raw: string | null | undefined): Theme | null {
  if (!raw) return null;
  const value = raw.replace(/^"|"$/g, '').trim().toLowerCase();
  if (value === 'light' || value === 'clean') return 'clean';
  if (value === 'dark' || value === 'deepspace') return 'deepspace';
  if (value === 'island') return 'island';
  if (value === 'system' || value === 'auto') return 'auto';
  return null;
}

export function readVisitorTheme(): Theme | null {
  if (safeStorage.get(SKIN_KEY) === 'island') return 'island';
  const shared = parseStoredTheme(safeStorage.get(STORAGE_KEY));
  return shared === 'island' ? null : shared;
}

export function storeVisitorTheme(next: Theme) {
  // Komari's admin UI must retain its last light/dark/system preference while Island is active.
  if (next === 'island') {
    safeStorage.set(SKIN_KEY, 'island');
  } else {
    safeStorage.remove(SKIN_KEY);
    safeStorage.set(STORAGE_KEY, TO_STORED[next]);
  }
}

export function readIslandTone(): IslandTone {
  const tone = safeStorage.get(ISLAND_TONE_KEY);
  return tone === 'clock' || tone === 'light' || tone === 'dark' ? tone : 'system';
}

export function resolvePalette(theme: Theme, tone: IslandTone, systemDark: boolean, hour: number) {
  const resolvedTheme: VisualTheme = theme === 'auto' ? (systemDark ? 'deepspace' : 'clean') : theme;
  const islandDark = tone === 'clock' ? hour < 6 || hour >= 18 : tone === 'system' ? systemDark : tone === 'dark';
  const dark = resolvedTheme === 'island' ? islandDark : resolvedTheme === 'deepspace';
  const appearance: AppliedAppearance = dark ? 'dark' : 'light';
  return { resolvedTheme, appearance };
}

/** Only schedule ticks while a visitor is using the clock, and resync after a suspended tab wakes up. */
function useIslandClock(active: boolean) {
  const [hour, setHour] = useState(() => new Date().getHours());
  useLayoutEffect(() => {
    if (!active) return;
    let timer: number | undefined;
    const update = () => {
      window.clearTimeout(timer);
      const now = new Date();
      setHour(now.getHours());
      if (document.hidden) return;
      const next = new Date(now);
      next.setHours(now.getHours() + 1, 0, 0, 0);
      timer = window.setTimeout(update, next.getTime() - now.getTime());
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [active]);
  return hour;
}

/**
 * Appearance that is *already applied* to <html>.
 *
 * Canvas-drawn widgets read CSS variables at draw time. React runs child effects before the
 * provider's, so a component that redraws on `resolvedTheme` would sample the previous palette.
 * This store flips only after the attributes are on the root element, which makes it the safe
 * redraw trigger.
 */
export type AppliedAppearance = 'light' | 'dark';

let appliedAppearance: AppliedAppearance =
  typeof document !== 'undefined' && document.documentElement.dataset.appearance === 'dark' ? 'dark' : 'light';
let appliedPaletteKey = '';
const appearanceListeners = new Set<() => void>();

function publishAppliedAppearance(skin: VisualTheme, next: AppliedAppearance) {
  const key = `${skin}:${next}`;
  if (key === appliedPaletteKey) return;
  appliedPaletteKey = key;
  appliedAppearance = next;
  appearanceListeners.forEach((listener) => listener());
}

function subscribeAppliedAppearance(listener: () => void) {
  appearanceListeners.add(listener);
  return () => {
    appearanceListeners.delete(listener);
  };
}

const getAppliedAppearance = () => appliedAppearance;
const getAppliedPaletteKey = () => appliedPaletteKey;

/** Canvases must also repaint on light-to-light and dark-to-dark skin changes. */
export function useAppliedPaletteKey(): string {
  return useSyncExternalStore(subscribeAppliedAppearance, getAppliedPaletteKey, getAppliedPaletteKey);
}

export function useAppliedAppearance(): AppliedAppearance {
  return useSyncExternalStore(subscribeAppliedAppearance, getAppliedAppearance, getAppliedAppearance);
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [explicitTheme, setExplicitTheme] = useState<Theme | null>(readVisitorTheme);
  const [defaultTheme, setDefaultThemeState] = useState<Theme>(() => parseStoredTheme(safeStorage.get(DEFAULT_CACHE_KEY)) ?? 'clean');
  const [islandTone, setTone] = useState<IslandTone>(readIslandTone);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );

  const theme: Theme = explicitTheme ?? defaultTheme;
  const clockActive = theme === 'island' && islandTone === 'clock';
  const hour = useIslandClock(clockActive);
  const islandHour = clockActive ? hour : null;

  // Both the base auto theme and Island's system tone follow the OS.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const { resolvedTheme, appearance } = resolvePalette(theme, islandTone, systemDark, hour);

  const setTheme = useCallback((next: Theme) => {
    setExplicitTheme(next);
    storeVisitorTheme(next);
  }, []);

  const setIslandTone = useCallback((next: IslandTone) => {
    setTone(next);
    safeStorage.set(ISLAND_TONE_KEY, next);
  }, []);

  const setDefaultTheme = useCallback((next: Theme) => {
    setDefaultThemeState(next);
    safeStorage.set(DEFAULT_CACHE_KEY, next);
  }, []);

  // Layout effect: the palette is on <html> before the first paint (no flash of the base palette).
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', resolvedTheme);
    root.setAttribute('data-appearance', appearance);
    if (resolvedTheme === 'island') root.dataset.islandTone = islandTone;
    else delete root.dataset.islandTone;
    root.classList.toggle('dark', appearance === 'dark');
    root.style.colorScheme = appearance;

    // Sync <meta name="theme-color"> so the PWA standalone-mode status bar
    // tracks the active theme. Values mirror the --background tokens in index.css.
    const themeColor = resolvedTheme === 'island'
      ? (appearance === 'dark' ? '#132e36' : '#def3e6')
      : (resolvedTheme === 'deepspace' ? '#0a0e1a' : '#fcfcfd');
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', themeColor);

    publishAppliedAppearance(resolvedTheme, appearance);
  }, [resolvedTheme, appearance, islandTone]);

  // Toggle a root attribute when the page is hidden so a global CSS rule
  // can pause all decorative animations.
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      if (document.hidden) {
        root.setAttribute('data-page-hidden', '');
      } else {
        root.removeAttribute('data-page-hidden');
      }
    };
    apply();
    document.addEventListener('visibilitychange', apply);
    return () => document.removeEventListener('visibilitychange', apply);
  }, []);

  const value = useMemo(
    () => ({ theme, resolvedTheme, appearance, islandTone, islandHour, setIslandTone, setTheme, setDefaultTheme }),
    [theme, resolvedTheme, appearance, islandTone, islandHour, setIslandTone, setTheme, setDefaultTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useIsIsland() {
  return useContext(ThemeContext)?.resolvedTheme === 'island';
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
