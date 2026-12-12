import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseStoredTheme, readIslandTone, readVisitorTheme, resolvePalette, storeVisitorTheme } from './useTheme';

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

  it('uses a dedicated skin key and leaves Komari appearance unchanged in Island', () => {
    expect(readVisitorTheme()).toBeNull();
    storeVisitorTheme('island');
    expect(saved.has('appearance')).toBe(false);
    expect(saved.get('tacitsoul:skin')).toBe('island');
    expect(readVisitorTheme()).toBe('island');
    for (const [theme, appearance] of [['clean', 'light'], ['deepspace', 'dark'], ['auto', 'system']] as const) {
      storeVisitorTheme(theme);
      expect(readVisitorTheme()).toBe(theme);
      expect(saved.has('tacitsoul:skin')).toBe(false);
      storeVisitorTheme('island');
      expect(saved.get('appearance')).toBe(appearance);
      expect(readVisitorTheme()).toBe('island');
    }
  });

  it('preserves legacy values and ignores invalid or unexpected shared storage data', () => {
    expect(parseStoredTheme('"island"')).toBe('island');
    expect(parseStoredTheme('deepspace')).toBe('deepspace');
    expect(parseStoredTheme('auto')).toBe('auto');
    saved.set('appearance', 'island');
    saved.set('tacitsoul:skin', 'unknown');
    expect(readVisitorTheme()).toBeNull();
    expect(readIslandTone()).toBe('system');
    saved.set('tacitsoul:island-tone', 'unknown');
    expect(readIslandTone()).toBe('system');
    saved.set('tacitsoul:island-tone', 'clock');
    expect(readIslandTone()).toBe('clock');
    expect(readVisitorTheme()).toBeNull();
  });

  it('survives storage being unavailable', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(() => storeVisitorTheme('island')).not.toThrow();
    expect(() => storeVisitorTheme('clean')).not.toThrow();
    expect(readVisitorTheme()).toBeNull();
    expect(readIslandTone()).toBe('system');
  });

  it('keeps Island brightness separate from the base themes', () => {
    expect(resolvePalette('auto', 'dark', false, 23)).toEqual({ resolvedTheme: 'clean', appearance: 'light' });
    expect(resolvePalette('auto', 'light', true, 12)).toEqual({ resolvedTheme: 'deepspace', appearance: 'dark' });
    expect(resolvePalette('island', 'dark', false, 12)).toEqual({ resolvedTheme: 'island', appearance: 'dark' });
    expect(resolvePalette('island', 'light', true, 23)).toEqual({ resolvedTheme: 'island', appearance: 'light' });
    expect(resolvePalette('island', 'system', true, 12)).toEqual({ resolvedTheme: 'island', appearance: 'dark' });
    expect(resolvePalette('island', 'system', false, 23)).toEqual({ resolvedTheme: 'island', appearance: 'light' });
  });

  it('follows local time from 06:00 up to but excluding 18:00', () => {
    for (const hour of [0, 5, 6, 17, 18, 23]) {
      const expected = hour >= 6 && hour < 18 ? 'light' : 'dark';
      expect(resolvePalette('island', 'clock', true, hour).appearance).toBe(expected);
      expect(resolvePalette('island', 'clock', false, hour).appearance).toBe(expected);
    }
  });
});
