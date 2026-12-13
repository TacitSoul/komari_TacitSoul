import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"
import prettyBytes from "pretty-bytes"
import i18n, { type TFunction } from 'i18next'
import { getRegionEnglishName } from '@/data/regionCoords'

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['xxs'] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Extract country flag emoji from the region field.
 * Region format: "🇸🇬 Singapore" or "🇯🇵 Japan".
 * A flag emoji consists of two Regional Indicator Symbols.
 */
export function extractRegionEmoji(region: string): string {
  if (!region) return '';
  const chars = [...region];
  if (chars.length >= 2) {
    const first = chars[0].codePointAt(0) ?? 0;
    if (first >= 0x1F1E6 && first <= 0x1F1FF) {
      return chars[0] + chars[1];
    }
  }
  return '';
}

/**
 * Extract text portion from the region field (everything after the flag emoji).
 * Region format: "🇸🇬 Singapore" → "Singapore", "🇯🇵" → ""
 */
export function extractRegionText(region: string): string {
  if (!region) return '';
  const emoji = extractRegionEmoji(region);
  if (!emoji) return region.trim();
  return region.slice(emoji.length).trim();
}

/** Human-readable region label: text after flag, or English name from emoji, or raw string. */
export function getRegionDisplayName(region?: string): string {
  if (!region) return '';
  const text = extractRegionText(region);
  if (text) return text;
  const emoji = extractRegionEmoji(region);
  return emoji ? getRegionEnglishName(emoji) : region.trim();
}

/**
 * Format a network speed. One unit system across the theme: 1024-based with KB / MB / GB labels
 * (as the matrix card, cluster panel, Komari's own web UI and the byte totals), three significant
 * digits, promoted at 1000 so a value never reads "1000 KB/s".
 */
export function formatSpeed(bytesPerSecond: number): string {
  const { value, unit } = formatSpeedParts(bytesPerSecond);
  return `${value} ${unit}`;
}

/**
 * Split network speed into a fixed-width numeric part and a unit part.
 * Useful for layouts that need each row to keep a steady column width
 * regardless of the underlying value (the numeric part is padded to a
 * stable character count, the unit is rendered separately with a fixed
 * column width).
 */
/** Compact speed for tight spots: "13.2M", "259K", "87B" (same rules as formatSpeed, no "B/s"). */
export function formatSpeedCompact(bytesPerSecond: number): string {
  const { value, unit } = formatSpeedParts(bytesPerSecond);
  return value + (unit.replace(/B\/s$/, '') || 'B');
}

export function formatSpeedParts(bytesPerSecond: number): { value: string; unit: string } {
  if (!bytesPerSecond || !Number.isFinite(bytesPerSecond) || bytesPerSecond < 0) {
    return { value: '0', unit: 'B/s' };
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let v = bytesPerSecond;
  let i = 0;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  // Keep numeric portion to 3 significant digits so the visual width stays
  // consistent (e.g. "1.23", "12.3", "123"); whole bytes stay whole.
  let value: string;
  if (i === 0) value = Math.round(v).toString();
  else if (v >= 100) value = v.toFixed(0);
  else if (v >= 10) value = v.toFixed(1);
  else value = v.toFixed(2);
  return { value, unit: `${units[i]}/s` };
}

/**
 * Format a byte count: 1024-based, labelled KB / MB / GB like Komari's own web UI and every other
 * view of this theme (cards, matrix, table, globe), so one value reads the same everywhere.
 *
 * Komari reports capacities in binary units — `traffic_limit = 214748364800 = 200 * 1024^3`
 * reads "200 GB", not "215 GB".
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  return prettyBytes(bytes, { binary: true }).replace(/([KMGTPEZY])iB$/, '$1B');
}

export type UptimePrecision = 'day' | 'hour' | 'minute';

const uptimeUnits = new Map<string, Intl.NumberFormat>();
function durationUnit(value: number, unit: UptimePrecision): string {
  const locale = i18n.resolvedLanguage ?? i18n.language ?? 'en';
  const key = `${locale}:${unit}`;
  let formatter = uptimeUnits.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' });
    uptimeUnits.set(key, formatter);
  }
  return formatter.format(value);
}

/** Uptime is elapsed time. Calendar months and years have no fixed duration. */
export function formatUptime(seconds: number, precision: UptimePrecision = 'minute', maxUnits = 2): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const minutes = Math.floor(seconds / 60);
  const parts: [number, UptimePrecision][] = [
    [Math.floor(minutes / 1440), 'day'],
    [Math.floor(minutes / 60) % 24, 'hour'],
    [minutes % 60, 'minute'],
  ];
  const visible: string[] = [];
  for (const [value, unit] of parts) {
    if (value > 0) visible.push(durationUnit(value, unit));
    if (unit === precision || visible.length >= maxUnits) break;
  }
  return visible.length ? visible.join(' ') : `<${durationUnit(1, precision)}`;
}

/** Get resource usage status */
export function getUsageStatus(
  usage: number,
  thresholds: { warning: number; critical: number } = { warning: 60, critical: 80 }
): 'normal' | 'warning' | 'critical' {
  if (usage >= thresholds.critical) return 'critical';
  if (usage >= thresholds.warning) return 'warning';
  return 'normal';
}

/** Traffic limit type */
export type TrafficLimitType = 'max' | 'min' | 'sum' | 'up' | 'down';

/**
 * Calculate current traffic usage based on traffic_limit_type.
 * totalUp/totalDown come from WebSocket realtime data network.totalUp/totalDown (bytes).
 */
export function calcTrafficUsage(
  totalUp: number,
  totalDown: number,
  type: TrafficLimitType
): number {
  switch (type) {
    case 'up': return totalUp;
    case 'down': return totalDown;
    case 'sum': return totalUp + totalDown;
    case 'max': return Math.max(totalUp, totalDown);
    case 'min': return Math.min(totalUp, totalDown);
    default: return totalUp + totalDown;
  }
}

/** Format traffic limit type display label */
export function formatTrafficType(type: string): string {
  switch (type) {
    case 'up': return '↑UP';
    case 'down': return '↓DOWN';
    case 'sum': return '↑+↓';
    case 'max': return 'MAX';
    case 'min': return 'MIN';
    default: return type.toUpperCase();
  }
}

export const LONG_TERM_EXPIRE_DAYS = 36500;
type ExpiryInput = string | number | null | undefined;

/** Komari sends ISO dates or Unix seconds/milliseconds. Zero, -1 and Go's zero time are unset. */
export function getExpiryTimestamp(expiredAt: ExpiryInput): number | null {
  const raw = String(expiredAt ?? '').trim();
  if (!raw) return null;
  const timestamp = /^-?\d+$/.test(raw)
    ? Number(raw) * (Number(raw) < 1e12 ? 1000 : 1)
    : Date.parse(raw);
  return timestamp > 0 && timestamp <= 8.64e15 ? timestamp : null;
}

/** Whole 24-hour periods remaining. Zero is reserved for a future expiry under one day. */
export function getExpireDaysRemaining(expiredAt: ExpiryInput, now = Date.now()): number | null {
  const expiry = getExpiryTimestamp(expiredAt);
  if (expiry === null || !Number.isFinite(now)) return null;
  if (expiry === now) return -1;
  return Math.floor((expiry - now) / 86_400_000);
}

export function getExpiryStatus(expiredAt: ExpiryInput, now = Date.now()): 'normal' | 'warning' | 'expired' | null {
  const days = getExpireDaysRemaining(expiredAt, now);
  if (days === null) return null;
  if (days < 0) return 'expired';
  return days <= 7 ? 'warning' : 'normal';
}

/** True when the node is expired or within the 7-day warning window. */
export function isExpiredOrAlmostExpired(expiredAt: ExpiryInput): boolean {
  const status = getExpiryStatus(expiredAt);
  return status === 'expired' || status === 'warning';
}

export function formatExpiryRelative(expiredAt: ExpiryInput, now = Date.now(), t: TFunction = i18n.t): string {
  const days = getExpireDaysRemaining(expiredAt, now);
  if (days === null) return '';
  if (days < 0) return t('mcard.expired');
  if (days === 0) return t('mcard.lessThanDay');
  if (days > LONG_TERM_EXPIRE_DAYS) return t('mcard.longTerm');
  return t('mcard.daysLeft', { count: days });
}

export const formatExpiry = formatExpiryRelative;
