import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseThemeDefaults, readVisitorPreferences, resetVisitorPreferences, resolvePalette, storeVisitorPreferences } from './useTheme';

describe('theme preferences', () => {
  const saved = new Map<string, string>();
  beforeEach(() => {
    saved.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
      removeItem: (key: string) => saved.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('reads two independent preferences without modifying the Komari admin setting', () => {
    expect(readVisitorPreferences()).toEqual({ theme: null, tone: null });
    saved.set('appearance', 'system');
    for (const theme of ['default', 'island'] as const) {
      for (const tone of ['light', 'dark', 'clock'] as const) {
        storeVisitorPreferences({ theme, tone });
        expect(readVisitorPreferences()).toEqual({ theme, tone });
        expect(saved.get('appearance')).toBe('system');
      }
    }
  });

  it('does not freeze a site-provided preference when only the other preference changes', () => {
    storeVisitorPreferences({ theme: 'default', tone: null });
    expect(readVisitorPreferences()).toEqual({ theme: 'default', tone: null });
    expect(saved.has('tacitsoul:tone')).toBe(false);
    saved.clear();
    storeVisitorPreferences({ theme: null, tone: 'clock' });
    saved.set('appearance', 'dark');
    expect(readVisitorPreferences()).toEqual({ theme: null, tone: 'clock' });
    expect(saved.has('tacitsoul:skin')).toBe(false);
  });

  it('returns both preferences to site defaults even with legacy admin appearance', () => {
    saved.set('appearance', 'dark');
    saved.set('tacitsoul:island-tone', 'clock');
    storeVisitorPreferences({ theme: 'default', tone: 'light' });
    resetVisitorPreferences();
    expect(readVisitorPreferences()).toEqual({ theme: null, tone: null });
    expect(saved.get('appearance')).toBe('dark');
    storeVisitorPreferences({ theme: null, tone: 'dark' });
    expect(readVisitorPreferences()).toEqual({ theme: null, tone: 'dark' });
  });

  it('maps old light and dark preferences to a palette of Default', () => {
    for (const [name, tone] of [['"light"', 'light'], ['clean', 'light'], ['dark', 'dark'], ['deepspace', 'dark']]) {
      saved.set('appearance', name);
      const visitor = readVisitorPreferences();
      expect(visitor).toEqual({ theme: 'default', tone });
      storeVisitorPreferences({ ...visitor, theme: 'island' });
      expect(readVisitorPreferences()).toEqual({ theme: 'island', tone });
      expect(saved.get('appearance')).toBe(name);
      saved.clear();
    }
  });

  it('migrates an Island choice and ignores stale or retired preferences', () => {
    saved.set('tacitsoul:island-tone', 'clock');
    expect(readVisitorPreferences()).toEqual({ theme: null, tone: 'clock' });
    saved.set('appearance', 'dark');
    saved.set('tacitsoul:skin', 'island');
    expect(readVisitorPreferences()).toEqual({ theme: 'island', tone: 'clock' });
    saved.set('tacitsoul:island-tone', 'system');
    expect(readVisitorPreferences()).toEqual({ theme: 'island', tone: null });
    saved.delete('tacitsoul:skin');
    for (const name of ['auto', 'system', 'island', 'invalid']) {
      saved.set('appearance', name);
      expect(readVisitorPreferences()).toEqual({ theme: null, tone: null });
    }
  });

  it('handles malformed or missing settings and accepts earlier server palettes', () => {
    for (const name of ['clean', 'system', 'auto', null, 123, 'neon']) {
      expect(parseThemeDefaults(name, 'system')).toEqual({ default_theme: 'default', default_tone: 'light' });
    }
    expect(parseThemeDefaults('"deepspace"', null)).toEqual({ default_theme: 'default', default_tone: 'dark' });
    expect(parseThemeDefaults('island', 'clock')).toEqual({ default_theme: 'island', default_tone: 'clock' });
    expect(parseThemeDefaults('deepspace', 'light')).toEqual({ default_theme: 'default', default_tone: 'light' });
  });

  it('survives storage being unavailable', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(() => storeVisitorPreferences({ theme: 'default', tone: 'dark' })).not.toThrow();
    expect(readVisitorPreferences()).toEqual({ theme: null, tone: null });
  });

  it('resolves both palettes without changing the chosen skin', () => {
    expect(resolvePalette('default', 'dark', 12)).toEqual({ resolvedTheme: 'deepspace', appearance: 'dark' });
    expect(resolvePalette('default', 'light', 23)).toEqual({ resolvedTheme: 'clean', appearance: 'light' });
    expect(resolvePalette('island', 'dark', 12)).toEqual({ resolvedTheme: 'island', appearance: 'dark' });
    expect(resolvePalette('island', 'light', 23)).toEqual({ resolvedTheme: 'island', appearance: 'light' });
  });

  it('follows local time on either skin from 06:00 up to but excluding 18:00', () => {
    for (const hour of [0, 5, 6, 17, 18, 23]) {
      const expected = hour >= 6 && hour < 18 ? 'light' : 'dark';
      for (const theme of ['default', 'island'] as const) {
        expect(resolvePalette(theme, 'clock', hour)).toEqual(resolvePalette(theme, expected, hour));
      }
    }
  });
});
