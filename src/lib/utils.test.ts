import { describe, it, expect } from 'vitest';
import { changeLanguage } from '@/i18n';
import { formatBytes, formatExpiryRelative, formatUptime, getExpiryStatus, getExpiryTimestamp } from './utils';

describe('elapsed time and expiry labels', () => {
  const now = Date.parse('2026-01-01T00:00:00Z');
  const day = 86_400_000;

  it('keeps whole elapsed days across month and year boundaries', async () => {
    await changeLanguage('en');
    expect(formatUptime(30 * 86400, 'minute')).toBe('30 days');
    expect(formatUptime(365 * 86400 + 7200)).toBe('365 days 2 hr');
    expect(formatUptime(3900)).toBe('1 hr 5 min');
    expect(formatUptime(59)).toBe('<1 min');
    expect(formatUptime(NaN)).toBe('—');
    expect(formatUptime(-1)).toBe('—');
  });

  it('uses complete 24-hour periods and the exact expiration boundary', async () => {
    await changeLanguage('en');
    expect(formatExpiryRelative(now, now)).toBe('Expired');
    expect(getExpiryStatus(now, now)).toBe('expired');
    expect(formatExpiryRelative(now + day - 1, now)).toBe('Less than 1 day left');
    expect(formatExpiryRelative(now + day, now)).toBe('1 day left');
    expect(formatExpiryRelative(now + 2 * day + 1, now)).toBe('2 days left');
    for (const empty of ['0001-01-01T00:00:00Z', '-1', '0', '', null, 'invalid']) {
      expect(getExpiryTimestamp(empty)).toBeNull();
      expect(formatExpiryRelative(empty, now)).toBe('');
    }
  });

  it('switches duration units and countdowns with the UI locale', async () => {
    await changeLanguage('zh-Hans');
    expect(formatUptime(30 * 86400 + 7200)).toBe('30天 2小时');
    expect(formatExpiryRelative(now + 1, now)).toBe('不足 1 天');
    await changeLanguage('zh-Hant');
    expect(formatUptime(3900)).toMatch(/1\s*小時 5\s*分鐘/);
    expect(formatExpiryRelative(now + day, now)).toBe('剩餘 1 天');
    await changeLanguage('en');
  });
});

describe('formatBytes', () => {
  it('formats real Komari capacity values using a binary (1024) base', () => {
    // traffic_limit = 200 * 1024^3 → must read as a round 200 GB (binary), not 215 GB.
    expect(formatBytes(214748364800)).toBe('200 GB');
    // disk_total
    expect(formatBytes(63290032128)).toBe('58.9 GB');
    // mem_total
    expect(formatBytes(1794953216)).toBe('1.67 GB');
    // swap_total
    expect(formatBytes(2084564992)).toBe('1.94 GB');
  });

  it('picks the right unit at each 1024 boundary', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(1024 ** 2)).toBe('1 MB');
    expect(formatBytes(1024 ** 3)).toBe('1 GB');
    expect(formatBytes(1024 ** 4)).toBe('1 TB');
    expect(formatBytes(1024 ** 5)).toBe('1 PB');
    expect(formatBytes(1024 ** 6)).toBe('1 EB');
  });

  it('keeps ~3 significant figures', () => {
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(1024 ** 3 * 1.5)).toBe('1.5 GB');
    expect(formatBytes(1024 ** 3 * 12.345)).toBe('12.3 GB');
    expect(formatBytes(1024 ** 3 * 123.45)).toBe('123 GB');
  });

  it('handles zero, negative, and non-finite inputs gracefully', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-1)).toBe('0 B');
    expect(formatBytes(-(1024 ** 3))).toBe('0 B');
    expect(formatBytes(Number.NaN)).toBe('0 B');
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('0 B');
  });
});

describe('formatSpeed (one unit system theme-wide)', () => {
  it('is 1024-based with KB / MB labels, three significant digits, promoted at 1000', async () => {
    const { formatSpeed, formatSpeedParts } = await import('./utils');
    expect(formatSpeed(0)).toBe('0 B/s');
    expect(formatSpeed(87)).toBe('87 B/s');
    expect(formatSpeed(999)).toBe('999 B/s');
    expect(formatSpeed(1000)).toBe('0.98 KB/s');
    expect(formatSpeed(1024)).toBe('1.00 KB/s');
    expect(formatSpeed(512 * 1024)).toBe('512 KB/s');
    expect(formatSpeed(30 * 1024 ** 2)).toBe('30.0 MB/s');
    expect(formatSpeedParts(Number.NaN)).toEqual({ value: '0', unit: 'B/s' });
  });

  it('matches the matrix card and cluster panel helpers', async () => {
    const { formatSpeed } = await import('./utils');
    const { formatByteRateLabel } = await import('@/matrix/utils/format');
    const { formatCompactRate } = await import('@/components/cards/cardFormat');
    for (const value of [0, 87, 1000, 1536, 999_999, 31_200_000, 2.5 * 1024 ** 3]) {
      expect(formatByteRateLabel(value)).toBe(formatSpeed(value));
      expect(formatCompactRate(value)).toBe(formatSpeed(value));
    }
  });
});
