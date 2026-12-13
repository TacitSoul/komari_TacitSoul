import { memo, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { UptimeSlot } from '@/lib/uptime-utils';

/** One keyboard stop per node; pointer hover is separate from the pinned reading. */
export const UptimeNodeTimeline = memo(function UptimeNodeTimeline({ slots, name }: { slots: UptimeSlot[]; name: string }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const [pickedTime, setPickedTime] = useState<number | null>(null);
  const [hover, setHover] = useState<{ at: number; left: number } | null>(null);
  const picked = pickedTime === null ? -1 : slots.findIndex(slot => slot.start === pickedTime);
  const pinned = picked >= 0;
  const index = pinned ? picked : slots.length - 1;
  const current = slots[index];
  const over = !pinned && hover ? slots.find(slot => slot.start === hover.at) : undefined;
  const stamp = useMemo(() => new Intl.DateTimeFormat(i18n.language, {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }), [i18n.language]);
  const period = (slot: UptimeSlot) => typeof stamp.formatRange === 'function'
    ? stamp.formatRange(slot.start, slot.end) : `${stamp.format(slot.start)} – ${stamp.format(slot.end)}`;
  const status = (slot: UptimeSlot) => {
    const label = slot.status === 'unregistered' ? t('uptime.slotUnregistered')
      : slot.status === 'online' ? t('uptime.slotReported') : t('uptime.slotInsufficientEvidence');
    return slot.eligibleFrom === undefined ? label
      : `${label} · ${t('uptime.assessedFrom', { time: stamp.format(slot.eligibleFrom) })}`;
  };
  const title = t('uptime.nodeReportingTimeline', { name });

  const cells = useMemo(() => slots.map((slot, i) => <span key={slot.start} aria-hidden data-idx={i}
    data-status={slot.status} className={`uptime-slot uptime-cell is-${slot.status}${i === picked ? ' is-selected' : ''}`} />), [slots, picked]);

  useEffect(() => {
    if (!pinned) return;
    function outside(e: MouseEvent) {
      if (e.target instanceof Node && !wrapRef.current?.contains(e.target)) {
        setPickedTime(null);
        setHover(null);
      }
    }
    // Closing on pointerdown would move following rows before the tap can click them.
    document.addEventListener('click', outside);
    return () => document.removeEventListener('click', outside);
  }, [pinned]);

  if (!current) return null;
  const start = slots[0].start;
  const end = slots[slots.length - 1].end;

  // A gap can be almost as wide as a cell on a phone showing sixty days.
  function cellAt(bar: HTMLDivElement, target: EventTarget, clientX: number) {
    if (target instanceof HTMLElement && target.dataset.idx !== undefined) return target;
    const rect = bar.getBoundingClientRect();
    const index = Math.floor((clientX - rect.left) / rect.width * slots.length);
    return bar.children.item(Math.min(slots.length - 1, Math.max(0, index))) as HTMLElement | null;
  }

  function select(i: number) {
    const slot = slots[Math.min(slots.length - 1, Math.max(0, i))];
    if (slot) {
      setHover(null);
      setPickedTime(slot.start);
    }
  }
  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && (pinned || hover)) {
      event.preventDefault();
      if (event.target !== sliderRef.current) sliderRef.current?.focus({ preventScroll: true });
      setPickedTime(null);
      setHover(null);
      return;
    }
    if (event.target !== sliderRef.current) return;
    const next = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? index + 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? index - 1
      : event.key === 'Home' ? 0 : event.key === 'End' ? slots.length - 1
      : event.key === 'Enter' || event.key === ' ' ? index : null;
    if (next === null) return;
    event.preventDefault();
    select(next);
  }

  return (
    <div ref={wrapRef} className="uptime-node-timeline" onKeyDown={onKey}>
      <p className="sr-only" id={`${id}-help`}>{t('uptime.nodeTimelineHelp')}</p>
      <div className="uptime-node-plot">
        <div ref={sliderRef} className="uptime-bar uptime-cells uptime-node-slider" role="slider" tabIndex={0}
          aria-label={title} aria-describedby={`${id}-help`} aria-valuemin={1} aria-valuemax={slots.length}
          aria-valuenow={index + 1} aria-valuetext={`${period(current)} · ${status(current)}`}
          onClick={event => {
            const el = cellAt(event.currentTarget, event.target, event.clientX);
            if (el) select(Number(el.dataset.idx));
          }}
          onPointerMove={event => {
            if (pinned || event.pointerType !== 'mouse') return;
            const el = cellAt(event.currentTarget, event.target, event.clientX);
            const slot = el && slots[Number(el.dataset.idx)];
            if (!el || !slot) { setHover(null); return; }
            const rect = el.getBoundingClientRect();
            const left = rect.left + rect.width / 2 - event.currentTarget.getBoundingClientRect().left;
            setHover(old => old?.at === slot.start && old.left === left ? old : { at: slot.start, left });
          }} onPointerLeave={() => setHover(null)}>
          {cells}
        </div>
        {over && hover && <div className="uptime-node-tooltip" aria-hidden
          style={{ left: `clamp(min(120px, 50%), ${hover.left}px, max(50%, calc(100% - 120px)))` }}>
          {period(over)} · {status(over)}
        </div>}
      </div>
      <div className="uptime-node-bounds">
        <time dateTime={new Date(start).toISOString()}>{stamp.format(start)}</time>
        <time dateTime={new Date(end).toISOString()}>{stamp.format(end)}</time>
      </div>
      {pinned && <div className="uptime-node-inspector">
        <div className="uptime-node-reading" id={`${id}-reading`} role="status" aria-atomic="true">
          <time dateTime={new Date(current.start).toISOString()}>{period(current)}</time>
          <span>{status(current)}</span>
        </div>
        <div className="uptime-node-step" role="group" aria-label={title}>
          <button type="button" aria-label={t('uptime.timelinePrevious')} aria-controls={`${id}-reading`}
            disabled={index === 0} onClick={() => select(index - 1)}><ChevronLeft size={16} aria-hidden /></button>
          <button type="button" aria-label={t('uptime.timelineNext')} aria-controls={`${id}-reading`}
            disabled={index === slots.length - 1} onClick={() => select(index + 1)}><ChevronRight size={16} aria-hidden /></button>
        </div>
      </div>}
    </div>
  );
});
