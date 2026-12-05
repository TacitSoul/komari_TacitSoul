export function availabilityNumber(pct: number | null, target: number, locale: string) {
  if (pct === null) return '—';
  if (pct === 100) return '100';
  const number = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const rounded = Number(pct.toFixed(2));
  if (pct < target && rounded >= target) return `<${new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(target)}`;
  if (pct < 100 && rounded === 100) return '<100';
  return number.format(pct);
}

export function availabilityDuration(seconds: number, locale: string) {
  const mins = Math.floor(seconds / 60);
  const unit = (value: number, name: 'day' | 'hour' | 'minute') => new Intl.NumberFormat(locale, { style: 'unit', unit: name, unitDisplay: 'short' }).format(value);
  if (mins < 1) return `<${unit(1, 'minute')}`;
  const labels = [[Math.floor(mins / 1440), 'day'], [Math.floor(mins / 60) % 24, 'hour'], [mins % 60, 'minute']] as const;
  return labels.filter(([n]) => n > 0).slice(0, 2).map(([n, name]) => unit(n, name)).join(' ');
}

export function availabilityTimeAgo(seconds: number, locale: string) {
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (seconds >= 86400) return formatter.format(-Math.floor(seconds / 86400), 'day');
  if (seconds >= 3600) return formatter.format(-Math.floor(seconds / 3600), 'hour');
  return formatter.format(-Math.max(0, Math.floor(seconds / 60)), 'minute');
}