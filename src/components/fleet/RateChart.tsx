import { useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { RateChartPoint } from '@/lib/fleetRateDay';
import { useAppliedPaletteKey, type AppliedAppearance } from '@/hooks/useTheme';
import { formatByteRateLabel } from '@/matrix/utils/format';
import { fleetPlotCeiling, fleetPlotRuns, RATE_DIRECTIONS, type RateDirection } from '@/lib/fleetPlot';

const MIN_PAD_LEFT = 52;
const PAD_RIGHT = 16;
const TICK_GAP = 8;
const meta = {
  up: { label: 'fleet.upload', fallback: '#195cd1', dash: [] },
  down: { label: 'fleet.download', fallback: '#bd5007', dash: [6, 4] },
} as const;

function clockTime(ms: number) {
  const d = new Date(ms);
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map(v => String(v).padStart(2, '0')).join(':');
}

function RateMark({ direction }: { direction: RateDirection }) {
  return (
    <svg className={`cluster-line-mark is-${direction}`} width="20" height="12" viewBox="0 0 20 12" aria-hidden="true">
      <path d="M1 6h18" stroke="currentColor" strokeWidth="2.25" strokeDasharray={meta[direction].dash.join(' ') || undefined} />
    </svg>
  );
}

export function RateChart({ points, visible, onToggle, appearance, range, totalNodes }: {
  points: RateChartPoint[];
  visible: readonly RateDirection[];
  onToggle: (direction: RateDirection) => void;
  appearance: AppliedAppearance;
  range?: { start: number; end: number };
  totalNodes: number;
}) {
  const { t, i18n } = useTranslation();
  const paletteKey = useAppliedPaletteKey();
  const canvasId = useId();
  const keyboardHelpId = useId();
  const coverageKeyId = useId();
  const [announcement, setAnnouncement] = useState('');
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const plotRef = useRef<{ left: number; width: number } | null>(null);
  const [hover, setHover] = useState<{ time: number; pinned: boolean } | null>(null);
  const touchStart = useRef<{ id: number; x: number; y: number } | null>(null);
  const selectedIndex = hover ? points.findIndex(point => point.time === hover.time) : -1;
  const hoverIndex = selectedIndex < 0 ? null : selectedIndex;
  const pinned = !!hover?.pinned && hoverIndex !== null;

  useEffect(() => {
    if (!pinned) return;
    function dismissOutside(event: globalThis.PointerEvent) {
      if (event.target instanceof Node && !wrapRef.current?.contains(event.target)) {
        setHover(null);
        setAnnouncement('');
      }
    }
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [pinned]);
  const fraction = useCallback((i: number) => {
    const first = range?.start ?? points[0].time;
    const last = range?.end ?? points[points.length - 1].time;
    return last > first ? (points[i].time - first) / (last - first) : 1;
  }, [points, range]);
  const axisMax = useMemo(() => fleetPlotCeiling(points, visible), [points, visible]);
  const curves = useMemo(() => visible.map(dir => ({ dir, runs: fleetPlotRuns(points, dir) })), [points, visible]);
  const hasData = curves.some(c => c.runs.length > 0);
  const partial = useMemo(() => range ? points.map(point => visible.some(dir => point[dir] !== null &&
    ((dir === 'up' ? point.upNodes : point.downNodes) ?? 0) < totalNodes)) : [], [range, points, visible, totalNodes]);
  const hasPartial = partial.includes(true);
  const localClock = useMemo(() => new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), [i18n.language]);
  const localDateClock = useMemo(() => new Intl.DateTimeFormat(i18n.language, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), [i18n.language]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const pw = Math.max(1, Math.round(width * dpr));
    const ph = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const ticks = [axisMax, axisMax / 2, 0].map(formatByteRateLabel);
    const style = getComputedStyle(canvas);
    // CSS color can still be transitioning when a palette change triggers the only redraw.
    const axisColor = style.getPropertyValue('--muted-foreground').trim() || style.color;
    ctx.font = `${style.fontSize} ${style.fontFamily}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const tickMetrics = ticks.map(label => ctx.measureText(label));
    const labelWidth = Math.max(...tickMetrics.map(m => Math.max(m.width, m.actualBoundingBoxLeft || 0)));
    const fontPx = Number.parseFloat(style.fontSize);
    const padTop = Math.max(13, Math.ceil(fontPx / 2 + 5), ...tickMetrics.map(m => Math.ceil((m.actualBoundingBoxAscent || 0) + 4)));
    const padBottom = Math.max(28, Math.ceil(fontPx * 1.35 + 9));
    const left = Math.max(MIN_PAD_LEFT, Math.ceil(labelWidth + TICK_GAP + 6));
    const plotW = width - left - PAD_RIGHT;
    const plotH = height - padTop - padBottom;
    plotRef.current = plotW > 0 && plotH > 0 ? { left, width: plotW } : null;
    if (!plotRef.current) return;
    wrapRef.current?.style.setProperty('--rate-plot-left', `${left}px`);
    wrapRef.current?.style.setProperty('--rate-plot-width', `${plotW}px`);

    const isDark = appearance === 'dark';
    if (hasPartial) {
      const bucketWidth = plotW / Math.max(1, points.length);
      ctx.fillStyle = style.getPropertyValue('--cluster-coverage-fill').trim()
        || (isDark ? 'rgba(177, 197, 216, 0.21)' : 'rgba(72, 90, 110, 0.16)');
      for (let i = 0; i < partial.length; i++) {
        if (!partial[i]) continue;
        let end = i + 1;
        while (partial[end]) end++;
        ctx.fillRect(left + i * bucketWidth, padTop, (end - i) * bucketWidth, plotH);
        i = end - 1;
      }
    }
    ctx.strokeStyle = isDark ? 'rgba(160, 176, 195, 0.22)' : 'rgba(90, 110, 132, 0.2)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.fillStyle = axisColor;
    ticks.forEach((label, i) => {
      const y = padTop + plotH * i / 2;
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(width - PAD_RIGHT, y); ctx.stroke();
      ctx.fillText(label, left - TICK_GAP, y);
    });
    ctx.setLineDash([]);
    if (points.length === 0) return;

    ctx.textBaseline = 'top';
    const first = range?.start ?? points[0].time;
    const last = range?.end ?? points[points.length - 1].time;
    const stamp = (time: number, endpoint: boolean) => range ? (endpoint ? localDateClock : localClock).format(time) : clockTime(time);
    const labelW = Math.max(ctx.measureText(stamp(first, true)).width, ctx.measureText(stamp(last, true)).width);
    const steps = points.length < 2 || plotW < labelW * 2 + 10 ? 0 : plotW < labelW * 3 + 16 ? 1 : range && plotW >= labelW * 5 + 24 ? 4 : 2;
    for (let i = 0; i <= steps; i++) {
      const x = steps === 0 ? width - PAD_RIGHT : left + plotW * i / steps;
      ctx.textAlign = steps === 0 || i === steps ? 'right' : i === 0 ? 'left' : 'center';
      const time = steps === 0 ? last : first + (last - first) * i / steps;
      const label = stamp(time, i === 0 || i === steps);
      ctx.fillText(steps === 0 && ctx.measureText(label).width > plotW ? stamp(time, false) : label, x, height - padBottom + 7);
    }

    const xAt = (i: number) => left + fraction(i) * plotW;
    const yAt = (v: number) => padTop + plotH - v / axisMax * plotH;
    if (hoverIndex !== null) {
      const x = xAt(hoverIndex);
      ctx.strokeStyle = axisColor;
      ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(x, padTop); ctx.lineTo(x, padTop + plotH); ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const { dir, runs } of curves) {
      const color = style.getPropertyValue(`--ts-traffic-${dir}`).trim() || meta[dir].fallback;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.25;
      ctx.lineJoin = 'round';
      ctx.setLineDash([...meta[dir].dash]);
      ctx.beginPath();
      for (const run of runs) {
        if (run.length < 2) continue;
        ctx.moveTo(xAt(run[0].index), yAt(run[0].value));
        for (const { index, value } of run.slice(1)) ctx.lineTo(xAt(index), yAt(value));
      }
      ctx.stroke();
      ctx.setLineDash([]);
      for (const run of runs) {
        if (run.length !== 1) continue;
        ctx.beginPath(); ctx.arc(xAt(run[0].index), yAt(run[0].value), 2.5, 0, Math.PI * 2); ctx.fill();
      }
      const value = hoverIndex === null ? null : points[hoverIndex][dir];
      if (hoverIndex !== null && value !== null) {
        ctx.beginPath(); ctx.arc(xAt(hoverIndex), yAt(value), 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
  }, [appearance, axisMax, curves, fraction, hoverIndex, localClock, localDateClock, points, range, hasPartial, partial]);

  useEffect(() => {
    const frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [draw, paletteKey]);
  useEffect(() => {
    const target = canvasRef.current;
    if (!target || typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    const observer = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); });
    observer.observe(target);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [draw]);

  function select(index: number, pin = false) {
    const plot = plotRef.current;
    if (!plot || !points.length) return;
    const i = Math.max(0, Math.min(points.length - 1, index));
    const point = points[i];
    setHover(previous => previous?.time === point.time && previous.pinned === pin
      ? previous : { time: point.time, pinned: pin });
    return point;
  }
  const pointAtPointer = (event: PointerEvent<HTMLDivElement>, pin = false) => {
    const plot = plotRef.current;
    if (!plot) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - event.currentTarget.getBoundingClientRect().left - plot.left) / plot.width));
    if (!points.length) return;
    if (range) return select(Math.floor(ratio * points.length), pin);
    else {
      let best = 0;
      for (let i = 1; i < points.length; i++) if (Math.abs(fraction(i) - ratio) < Math.abs(fraction(best) - ratio)) best = i;
      return select(best, pin);
    }
  };
  const hovered = hoverIndex === null ? null : points[hoverIndex];
  const title = t('cluster.trafficTrend');
  const pointTime = (ms: number) => range ? localDateClock.format(ms) : clockTime(ms);
  const coverage = (point: RateChartPoint, dir: RateDirection) => t('cluster.trendCoverage', {
    count: (dir === 'up' ? point.upNodes : point.downNodes) ?? 0, total: totalNodes,
  });

  function announcePoint(point: RateChartPoint) {
    const readings = visible.map(dir => {
      const rate = point[dir];
      const reading = rate === null ? t('cluster.chartNoReading') : formatByteRateLabel(rate);
      return `${t(meta[dir].label)}: ${reading}${range ? `, ${coverage(point, dir)}` : ''}`;
    });
    setAnnouncement([pointTime(point.time), ...readings].join('; '));
  }

  return (
    <div className="cluster-chart-card">
      <div className="cluster-chart-head">
        <div className="cluster-chart-heading">
          <h3 className="cluster-chart-title">{title}</h3>
          {hasPartial && <span className="cluster-coverage-key" id={coverageKeyId} data-partial-history>{t('cluster.trendPartialLabel')}</span>}
        </div>
        <div className="cluster-line-legend" role="group" aria-label={t('cluster.chartSeries')}>
          {RATE_DIRECTIONS.map(dir => {
            const shown = visible.includes(dir);
            return (
              <button key={dir} type="button" data-direction={dir} aria-pressed={shown} aria-controls={canvasId}
                aria-disabled={shown && visible.length === 1 ? true : undefined} onClick={() => onToggle(dir)}>
                <RateMark direction={dir} />{t(meta[dir].label)}
              </button>
            );
          })}
        </div>
      </div>
      {!hasData && <div className="cluster-trend-status" role="status">{t(range ? 'cluster.noVisibleSeries' : 'cluster.noRateSamples')}</div>}
      <p className="sr-only" id={keyboardHelpId}>{t('cluster.chartKeyboardHelp')}</p>
      <div className="sr-only" role="status" aria-atomic="true" data-rate-announcement>{announcement}</div>
      <div ref={wrapRef} className="cluster-chart-interaction">
        <div className="cluster-chart-canvas-wrap" tabIndex={points.length > 0 ? 0 : undefined}
          role="group" aria-label={title} aria-describedby={points.length > 0 ? [keyboardHelpId, hasPartial ? coverageKeyId : null].filter(Boolean).join(' ') : undefined}
          onBlur={() => { setHover(current => current?.pinned ? current : null); setAnnouncement(''); }}
          onPointerMove={event => {
            if (event.pointerType !== 'touch' && !pinned) pointAtPointer(event);
          }}
          onPointerDown={event => {
            if (event.pointerType === 'touch' && event.isPrimary) {
              touchStart.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
            } else if (event.pointerType !== 'touch') pointAtPointer(event);
          }}
          onPointerUp={event => {
            const start = touchStart.current;
            if (event.pointerType !== 'touch' || start?.id !== event.pointerId) return;
            touchStart.current = null;
            // Let vertical swipes scroll the page; only a tap pins a sample.
            if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) return;
            const point = pointAtPointer(event, true);
            if (point) announcePoint(point);
          }}
          onPointerLeave={event => {
            if (event.pointerType !== 'touch') setHover(current => current?.pinned ? current : null);
          }}
          onPointerCancel={event => { if (touchStart.current?.id === event.pointerId) touchStart.current = null; }}
          onKeyDown={event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape'].includes(event.key)) return;
            event.preventDefault();
            if (event.key === 'Escape') {
              setHover(null);
              setAnnouncement('');
              return;
            }
            const last = points.length - 1;
            // A deliberate keyboard selection survives scrolling to the reading below the plot.
            const point = select(event.key === 'Home' ? 0 : event.key === 'End' ? last : hoverIndex === null ? 0 : hoverIndex + (event.key === 'ArrowLeft' ? -1 : 1), true);
            if (point) announcePoint(point);
          }}>
          <canvas id={canvasId} ref={canvasRef} className="cluster-chart-canvas" role="img"
            aria-label={`${title}: ${t(range ? 'cluster.lastDay' : 'cluster.liveTrend')}`} />
        </div>
        {hovered && hoverIndex !== null && (
          <div className="cluster-chart-tooltip" data-pinned={pinned || undefined} style={{
            left: `clamp(min(var(--rate-tooltip-half), 50%), calc(var(--rate-plot-left) + var(--rate-plot-width) * ${fraction(hoverIndex)}), max(50%, calc(100% - var(--rate-tooltip-half))))`,
          }}>
            <div className="cluster-chart-tooltip-time">{pointTime(hovered.time)}</div>
            {visible.map(dir => (
              <div className="cluster-chart-tooltip-series" data-direction={dir} key={dir}>
                <div className="cluster-chart-tooltip-row">
                  <span className="cluster-chart-tooltip-label"><RateMark direction={dir} />{t(meta[dir].label)}</span>
                  <span className="cluster-chart-tooltip-val">{hovered[dir] === null ? '—' : formatByteRateLabel(hovered[dir])}</span>
                </div>
                {range && <div className="cluster-chart-tooltip-coverage">{coverage(hovered, dir)}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
