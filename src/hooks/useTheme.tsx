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

/** Renderers and existing CSS still address the two Default palettes by their original names. */
export type VisualTheme = 'clean' | 'deepspace' | 'island';
export type Theme = 'default' | 'island';
export type AppliedAppearance = 'light' | 'dark';
export type Tone = AppliedAppearance | 'clock';

interface ThemeContextType {
  theme: Theme;
  tone: Tone;
  resolvedTheme: VisualTheme;
  appearance: AppliedAppearance;
  /** Local hour for scheduled Island artwork, otherwise null. */
  islandHour: number | null;
  setTone: (tone: Tone) => void;
  restoreDefaults: () => void;
  setTheme: (theme: Theme) => void;
  setDefaultTheme: (theme: Theme, tone: Tone) => void;
}

const DEFAULT_CACHE_KEY = 'tacitsoul:default-theme';
const DEFAULT_TONE_CACHE_KEY = 'tacitsoul:default-tone';
const SKIN_KEY = 'tacitsoul:skin';
const TONE_KEY = 'tacitsoul:tone';

function normalized(raw: unknown) {
  return typeof raw === 'string' ? raw.trim().replace(/^"|"$/g, '').trim().toLowerCase() : '';
}

function parseTone(raw: unknown): Tone | null {
  const value = normalized(raw);
  return value === 'clock' || value === 'dark' || value === 'light' ? value : null;
}

function legacyTone(name: string): AppliedAppearance | null {
  if (name === 'deepspace' || name === 'dark') return 'dark';
  if (name === 'clean' || name === 'light') return 'light';
  return null;
}

/** The same defaults are used by the dashboard, the settings editor and the first-paint cache. */
export function parseThemeDefaults(rawTheme: unknown, rawTone: unknown): { default_theme: Theme; default_tone: Tone } {
  const name = normalized(rawTheme);
  return {
    default_theme: name === 'island' ? 'island' : 'default',
    default_tone: parseTone(rawTone) ?? legacyTone(name) ?? 'light',
  };
}

interface VisitorPreferences {
  theme: Theme | null;
  tone: Tone | null;
}

/** Read former preferences without modifying Komari's separate admin appearance.
 * A retired system/auto preference defers to the site instead of following the OS. */
export function readVisitorPreferences(): VisitorPreferences {
  const skin = normalized(safeStorage.get(SKIN_KEY));
  const tone = parseTone(safeStorage.get(TONE_KEY));
  if (skin === 'site') return { theme: null, tone };
  const islandTone = parseTone(safeStorage.get('tacitsoul:island-tone'));
  if (skin === 'island') return { theme: 'island', tone: tone ?? islandTone };
  if (skin === 'default') return { theme: 'default', tone };
  if (tone) return { theme: null, tone };
  const shared = normalized(safeStorage.get('appearance'));
  const old = legacyTone(skin) ?? legacyTone(shared);
  if (old) return { theme: 'default', tone: old };
  if (shared === 'system' || shared === 'auto') return { theme: null, tone: null };
  // A visitor using the site-provided Island theme may have selected only a tone.
  return { theme: null, tone: islandTone };
}

// An explicit reset must also override legacy preferences, without altering the admin UI.
export function resetVisitorPreferences(): VisitorPreferences {
  safeStorage.set(SKIN_KEY, 'site');
  safeStorage.remove(TONE_KEY);
  safeStorage.remove('tacitsoul:island-tone');
  return { theme: null, tone: null };
}

export function storeVisitorPreferences({ theme, tone }: VisitorPreferences) {
  if (theme) safeStorage.set(SKIN_KEY, theme);
  if (tone) safeStorage.set(TONE_KEY, tone);
}

export function resolvePalette(theme: Theme, tone: Tone, hour: number) {
  const appearance: AppliedAppearance = tone === 'clock' ? (hour < 6 || hour >= 18 ? 'dark' : 'light') : tone;
  const resolvedTheme: VisualTheme = theme === 'island' ? 'island' : appearance === 'dark' ? 'deepspace' : 'clean';
  return { resolvedTheme, appearance };
}

/** Only schedule ticks while a visitor is using the clock, and resync after a suspended tab wakes up. */
function useToneClock(active: boolean) {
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
  const [visitor, setVisitor] = useState(readVisitorPreferences);
  const [defaults, setDefaults] = useState(() => parseThemeDefaults(
    safeStorage.get(DEFAULT_CACHE_KEY), safeStorage.get(DEFAULT_TONE_CACHE_KEY),
  ));
  const theme = visitor.theme ?? defaults.default_theme;
  const tone = visitor.tone ?? defaults.default_tone;
  const hour = useToneClock(tone === 'clock');
  const islandHour = theme === 'island' && tone === 'clock' ? hour : null;
  const { resolvedTheme, appearance } = resolvePalette(theme, tone, hour);

  // Migrate explicit legacy choices as a pair, keeping a site-provided value unset.
  useEffect(() => { storeVisitorPreferences(visitor); }, [visitor]);

  const setTheme = useCallback((next: Theme) => {
    setVisitor(prev => ({ ...prev, theme: next }));
  }, []);

  const setTone = useCallback((next: Tone) => {
    setVisitor(prev => ({ ...prev, tone: next }));
  }, []);

  const restoreDefaults = useCallback(() => setVisitor(resetVisitorPreferences()), []);

  const setDefaultTheme = useCallback((next: Theme, nextTone: Tone) => {
    setDefaults({ default_theme: next, default_tone: nextTone });
    safeStorage.set(DEFAULT_CACHE_KEY, next);
    safeStorage.set(DEFAULT_TONE_CACHE_KEY, nextTone);
  }, []);

  // Layout effect: the palette is on <html> before the first paint (no flash of the base palette).
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', resolvedTheme);
    root.setAttribute('data-appearance', appearance);
    if (resolvedTheme === 'island') root.dataset.islandTone = tone;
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
  }, [resolvedTheme, appearance, tone]);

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
    () => ({ theme, resolvedTheme, appearance, tone, islandHour, setTone, setTheme, restoreDefaults, setDefaultTheme }),
    [theme, resolvedTheme, appearance, tone, islandHour, setTone, setTheme, restoreDefaults, setDefaultTheme],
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
