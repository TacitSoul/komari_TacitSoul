/** Calibrate status age against the same-origin public HTTP clock, never a node report. */
let anchor: { at: number; monotonic: number } | null = null;
let pending: Promise<void> | null = null;
let lastAttempt = -Infinity;
const RESYNC_MS = 5 * 60_000;

export function statusClockNow(): number {
  return anchor ? anchor.at + Math.max(0, performance.now() - anchor.monotonic) : Date.now();
}

export function sampleServerClock(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  if (anchor && performance.now() - anchor.monotonic < RESYNC_MS) return Promise.resolve();
  if (pending) return pending;
  const start = performance.now();
  if (start - lastAttempt < 30_000) return Promise.resolve();
  lastAttempt = start;
  pending = fetch('/api/public', { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(1_500) })
    .then(r => {
      const serverTime = Date.parse(r.headers.get('Date') ?? '');
      const end = performance.now();
      if (r.ok && Number(r.headers.get('Age') ?? '0') === 0 && Number.isFinite(serverTime) && end - start <= 1_500) {
        // HTTP Date has second precision. Midpoint avoids treating its truncation as negative skew.
        anchor = { at: serverTime + 500 + (end - start) / 2, monotonic: end };
      }
      void r.body?.cancel().catch(() => {});
    }).catch(() => {}).finally(() => { pending = null; });
  return pending;
}
