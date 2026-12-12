import { describe, expect, it } from 'vitest';
import { parseHistoryRetentionFromPublicSettings, parseLoginState, parseThemeConfigFromPublicSettings } from './useAppConfig';
import type { UserInfo } from '@/services/api';

const samplePublicInfo = {
  sitename: 'Tacit Soul Monitor',
  theme_settings: {
    custom_footer: 'Footer text',
    default_theme: 'clean',
    default_view: 'globe',
    enable_globe: true,
    enable_privacy_mode: false,
    enable_uptime: true,
    enable_asset_stats: true,
    globe_hub_node: '  hub-node  ',
    globe_marker_style: 'lite',
    globe_mode: 'static',
    globe_respect_reduced_motion: false,
  },
};

describe('parseLoginState', () => {
  it('preserves the current session when the auth request failed', () => {
    expect(parseLoginState(null)).toEqual({});
  });

  it('applies a confirmed logout and clears the username', () => {
    expect(parseLoginState({ logged_in: false, username: '' } as UserInfo))
      .toEqual({ isLoggedIn: false, username: '' });
  });

  it('applies the refreshed admin session', () => {
    expect(parseLoginState({ logged_in: true, username: 'admin' } as UserInfo))
      .toEqual({ isLoggedIn: true, username: 'admin' });
  });
});

describe('parseThemeConfigFromPublicSettings', () => {
  it('loads the two preferences independently and migrates legacy default palettes', () => {
    expect(parseThemeConfigFromPublicSettings({ default_theme: 'deepspace' }))
      .toMatchObject({ default_theme: 'default', default_tone: 'dark' });
    expect(parseThemeConfigFromPublicSettings({ default_tone: 'dark', theme_settings: {
      default_theme: 'island', default_tone: 'clock',
    } })).toMatchObject({ default_theme: 'island', default_tone: 'clock' });
    expect(parseThemeConfigFromPublicSettings({ default_theme: 'auto', default_tone: 'system' }))
      .toMatchObject({ default_theme: 'default', default_tone: 'light' });
  });

  it('reads a stored Island default and normalizes both nested and flat scene preferences', () => {
    const settings = parseThemeConfigFromPublicSettings({
      island_season: 'autumn', island_motion: false, island_weather: 'rain',
      theme_settings: JSON.stringify({ default_theme: 'island', island_weather: 'leaves', island_stickers: 'false' }),
    });
    expect(settings).toMatchObject({
      default_theme: 'island', island_weather: 'leaves', island_season: 'autumn',
      island_motion: false,
    });
    expect(settings).not.toHaveProperty('island_stickers');
  });

  it('uses the same Island defaults on missing and malformed settings', () => {
    const defaults = { island_season: 'auto', island_weather: 'clear', island_motion: true };
    expect(parseThemeConfigFromPublicSettings(null)).toMatchObject(defaults);
    expect(parseThemeConfigFromPublicSettings({
      island_season: 'rain', island_weather: 'spring', island_motion: 1, island_stickers: null,
    })).toMatchObject(defaults);
  });

  it('reads hide_footer_credit as boolean or string', () => {
    expect(parseThemeConfigFromPublicSettings({ theme_settings: { hide_footer_credit: true } }).hide_footer_credit).toBe(true);
    expect(parseThemeConfigFromPublicSettings({ theme_settings: { hide_footer_credit: 'true' } }).hide_footer_credit).toBe(true);
    expect(parseThemeConfigFromPublicSettings({ theme_settings: {} }).hide_footer_credit).toBe(false);
  });

  it('returns defaults when publicSettings is null', () => {
    const tc = parseThemeConfigFromPublicSettings(null);
    expect(tc.globe_mode).toBe('dynamic');
    expect(tc.globe_respect_reduced_motion).toBe(true);
    expect(tc.globe_marker_style).toBe('rich');
    expect(tc.default_view).toBe('globe');
  });

  it('reads nested theme_settings object', () => {
    const tc = parseThemeConfigFromPublicSettings(samplePublicInfo);
    expect(tc.globe_mode).toBe('static');
    expect(tc.globe_marker_style).toBe('lite');
    expect(tc.globe_hub_node).toBe('hub-node');
    expect(tc.default_theme).toBe('default');
    expect(tc.default_tone).toBe('light');
    expect(tc.default_view).toBe('globe');
    expect(tc.enable_globe).toBe(true);
    expect(tc.enable_uptime).toBe(true);
    expect(tc.enable_asset_stats).toBe(true);
    expect(tc.enable_privacy_mode).toBe(false);
    expect(tc.globe_respect_reduced_motion).toBe(false);
    expect(tc.custom_footer).toBe('Footer text');
    expect(tc.hide_footer_credit).toBe(false);
  });

  it('parses theme_settings JSON string', () => {
    const tc = parseThemeConfigFromPublicSettings({
      theme_settings: JSON.stringify({
        globe_mode: 'dynamic',
        globe_marker_style: 'calm',
      }),
    });
    expect(tc.globe_mode).toBe('dynamic');
    expect(tc.globe_marker_style).toBe('calm');
  });

  it('falls back to flat keys when theme_settings is missing', () => {
    const tc = parseThemeConfigFromPublicSettings({
      globe_mode: 'static',
      enable_globe: 'false',
      enable_uptime: 'true',
    });
    expect(tc.globe_mode).toBe('static');
    expect(tc.enable_globe).toBe(false);
    expect(tc.enable_uptime).toBe(true);
  });

  it('prefers nested theme_settings over flat keys', () => {
    const tc = parseThemeConfigFromPublicSettings({
      globe_mode: 'dynamic',
      theme_settings: { globe_mode: 'static' },
    });
    expect(tc.globe_mode).toBe('static');
  });

  it('falls back default_view when globe is disabled', () => {
    const tc = parseThemeConfigFromPublicSettings({
      theme_settings: {
        default_view: 'globe',
        enable_globe: false,
      },
    });
    expect(tc.default_view).toBe('grid');
  });

  it('ignores invalid enum values', () => {
    const tc = parseThemeConfigFromPublicSettings({
      theme_settings: {
        globe_mode: 'spinning',
        globe_marker_style: 'fancy',
        default_view: 'map',
        default_theme: 'neon',
      },
    });
    expect(tc.globe_mode).toBe('dynamic');
    expect(tc.globe_marker_style).toBe('rich');
    expect(tc.default_view).toBe('globe');
    expect(tc.default_theme).toBe('default');
    expect(tc.default_tone).toBe('light');
  });
});

describe('parseHistoryRetentionFromPublicSettings', () => {
  it('prefers the Komari 1.2.6 metric retention setting for both histories', () => {
    expect(parseHistoryRetentionFromPublicSettings({
      metric_retention_days: 90,
      record_preserve_time: 24,
      ping_record_preserve_time: 48,
    })).toEqual({ recordPreserveTime: 2160, pingRecordPreserveTime: 2160 });
  });

  it('falls back to the separate 1.2.5 retention settings', () => {
    expect(parseHistoryRetentionFromPublicSettings({
      record_preserve_time: '720',
      ping_record_preserve_time: 48,
    })).toEqual({ recordPreserveTime: 720, pingRecordPreserveTime: 48 });
  });

  it('uses the shortest relevant v1.4.3 metric retention for each chart family', () => {
    expect(parseHistoryRetentionFromPublicSettings({
      record_preserve_time: 1440,
      ping_record_preserve_time: 1440,
    }, [
      { name: 'cpu.usage', retention_days: 7 },
      { name: 'memory.used', retention_days: 14 },
      { name: 'ping.latency_ms', retention_days: 1 },
      { name: 'ping.loss', retention_days: 3 },
      { name: 'custom.metric', retention_days: 90 },
    ])).toEqual({ recordPreserveTime: 168, pingRecordPreserveTime: 24 });
  });

  it('falls back to legacy settings when metric definitions are unavailable', () => {
    expect(parseHistoryRetentionFromPublicSettings({
      record_preserve_time: 720,
      ping_record_preserve_time: 48,
    }, [])).toEqual({ recordPreserveTime: 720, pingRecordPreserveTime: 48 });
  });

  it('uses safe defaults when no usable server setting is returned', () => {
    expect(parseHistoryRetentionFromPublicSettings(null))
      .toEqual({ recordPreserveTime: 720, pingRecordPreserveTime: 48 });
  });
});
