import { useEffect, useLayoutEffect, useState, useRef, useCallback, useId, type MouseEvent, type ReactNode } from 'react';
import { motion, type PanInfo } from 'motion/react';
import { ChevronUp, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { NodeWithStatus } from '@/services/api';
import { cn } from '@/lib/utils';
import { countNodeStatuses } from '@/lib/liveTelemetry';

interface MobileFleetSheetProps {
  nodes: NodeWithStatus[];
  selectedNodeId: string | null;
  onClearSelection?: () => void;
  /** Whether a new roster selection should open the sheet. */
  autoExpandOnSelect?: boolean;
  initiallyOpen?: boolean;
  /** Keep current alerts reachable when the list covers the whole globe. */
  openNotice?: ReactNode;
  children: ReactNode;
}

const SHEET_STATES = ['peek', 'half', 'open'] as const;
type SheetState = typeof SHEET_STATES[number];
const COMPACT_SHEET_STATES: readonly SheetState[] = ['peek', 'open'];
// Below this, the 60% cap cannot leave room for the handle, filters and
// two standard roster rows. Skip the half stop instead of clipping the list.
const MIN_HALF_STAGE_HEIGHT = 440;
const SHEET_HEIGHT: Record<SheetState, string> = {
  peek: '8%',
  half: 'min(60%, clamp(264px, 43%, 300px))',
  open: '100%',
};

export function MobileFleetSheet({ nodes, selectedNodeId, onClearSelection, autoExpandOnSelect = true, initiallyOpen = false, openNotice, children }: MobileFleetSheetProps) {
  const { t } = useTranslation();
  const contentId = useId();
  const [{ state, compact }, setSheet] = useState<{ state: SheetState; compact: boolean }>({ state: initiallyOpen ? 'open' : 'peek', compact: false });
  const lastSelectedRef = useRef<string | null>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const handleRowRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLButtonElement>(null);
  const draggedRef = useRef(false);

  useLayoutEffect(() => {
    // Watch the fixed-height containing stage, not the animating drawer.
    const stage = sheetRef.current?.parentElement;
    if (!stage) return;
    const measure = () => {
      const compact = stage.clientHeight < MIN_HALF_STAGE_HEIGHT;
      setSheet(sheet => sheet.compact === compact ? sheet : {
        compact,
        state: compact && sheet.state === 'half' ? 'open' : sheet.state,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    // The collapsed sheet must show its whole handle row. Its height follows the
    // text size and wrapping, so measure it rather than guessing with rem.
    const sheet = sheetRef.current;
    const row = handleRowRef.current;
    if (!sheet || !row) return;
    const sync = () => sheet.style.setProperty('--fleet-sheet-handle', `${Math.ceil(row.getBoundingClientRect().height)}px`);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(row);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (autoExpandOnSelect && selectedNodeId && selectedNodeId !== lastSelectedRef.current) {
      setSheet(sheet => sheet.state === 'open' ? sheet : { ...sheet, state: 'open' });
    }
    lastSelectedRef.current = selectedNodeId;
  }, [selectedNodeId, autoExpandOnSelect]);

  const { online, offline, unknown } = countNodeStatuses(nodes);

  const clearRosterSelection = useCallback(() => {
    if (selectedNodeId) onClearSelection?.();
  }, [selectedNodeId, onClearSelection]);

  const toggle = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    // A pointer release over the handle can click even after a drag.
    if (event.detail > 0 && draggedRef.current) return;
    clearRosterSelection();
    setSheet(({ state, compact }) => ({
      compact,
      state: state === 'peek' ? (compact ? 'open' : 'half') : state === 'half' ? 'open' : 'peek',
    }));
  }, [clearRosterSelection]);

  // One stop per drag. Prefer sustained displacement to release velocity.
  const onDragEnd = useCallback((event: Event, info: PanInfo) => {
    // Motion also ends its pan session on pointercancel. Only a release
    // commits the new stop; cancellation leaves selection and position intact.
    if (event.type !== 'pointerup' && event.type !== 'mouseup' && event.type !== 'touchend') return;
    const direction = Math.abs(info.offset.y) > 40 ? -Math.sign(info.offset.y)
      : Math.abs(info.velocity.y) > 300 ? -Math.sign(info.velocity.y) : 0;
    if (!direction || (direction < 0 ? state === 'peek' : state === 'open')) return;
    clearRosterSelection();
    setSheet(sheet => {
      const stops = sheet.compact ? COMPACT_SHEET_STATES : SHEET_STATES;
      const index = Math.max(0, Math.min(stops.length - 1, stops.indexOf(sheet.state) + direction));
      const state = stops[index];
      return state === sheet.state ? sheet : { ...sheet, state };
    });
  }, [state, clearRosterSelection]);

  const expanded = state !== 'peek';
  const isOpen = state === 'open';
  const actionLabel = t(isOpen ? 'fleet.collapseNodes' : state === 'half' ? 'fleet.expandList' : 'fleet.expandNodes');

  return (
    <section
      ref={sheetRef}
      aria-label={t('fleet.roster')}
      data-fleet-sheet={state}
      data-fleet-compact={compact || undefined}
      className={cn(
        'absolute inset-x-0 bottom-0 z-40 lg:hidden flex flex-col overflow-hidden',
        'transition-[height] duration-200 ease-out motion-reduce:transition-none',
        'border-t border-border/60 rounded-t-2xl pb-safe hud-corners',
        expanded ? 'bg-card' : 'bg-card/92 backdrop-blur-md',
        'shadow-[0_-8px_32px_-8px_rgba(0,0,0,0.4)]',
      )}
      style={{
        height: SHEET_HEIGHT[state],
        // 45px at the default text size; the measured handle row when text is enlarged.
        minHeight: 'calc(max(45px, var(--fleet-sheet-handle, 45px)) + env(safe-area-inset-bottom, 0px))',
        maxHeight: 'min(100%, 100dvh)',
      }}
    >
      <span className="corner-bottom" />
      <div ref={handleRowRef} className="relative flex shrink-0 items-stretch">
        <span className="pointer-events-none absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-muted-foreground/40" aria-hidden />
        <motion.button
          type="button"
          ref={handleRef}
          onPointerDown={event => { if (event.isPrimary) draggedRef.current = false; }}
          onClick={toggle}
          drag="y"
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={0.15}
          onDragStart={() => { draggedRef.current = true; }}
          onDragEnd={onDragEnd}
          aria-expanded={expanded}
          aria-controls={contentId}
          className={cn(
            'flex flex-1 min-w-0 min-h-11 items-end px-3 pb-1.5 pt-3.5',
            'cursor-grab active:cursor-grabbing select-none touch-none',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset',
          )}
        >
          <span className="flex w-full items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-foreground">{actionLabel}</span>
            <span className="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5">
              {!isOpen && (
                <>
                  {(online > 0 || !unknown) && <span className={cn('tabular-nums', online > 0 && 'text-success')} data-fleet-online={online}>{online} {t('status.on')}</span>}
                  {(offline > 0 || !unknown) && <span className={cn('tabular-nums', offline > 0 && 'text-destructive')} data-fleet-offline={offline}>{offline} {t('status.off')}</span>}
                  {unknown > 0 && <span data-fleet-unknown={unknown} role="img" aria-label={t('telemetry.unknownCount', { count: unknown })}>—</span>}
                </>
              )}
              {isOpen
                ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                : <ChevronUp className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />}
            </span>
          </span>
        </motion.button>
        {state === 'half' && (
          <button
            type="button"
            onClick={() => {
              handleRef.current?.focus({ preventScroll: true });
              clearRosterSelection();
              setSheet(sheet => ({ ...sheet, state: 'peek' }));
            }}
            aria-label={t('fleet.collapseNodes')}
            title={t('fleet.collapseNodes')}
            className="grid min-h-11 w-11 shrink-0 place-items-center border-s border-border/60 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset"
          >
            <ChevronDown className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>
      <div
        id={contentId}
        className={cn(
          'fleet-sheet-body flex-1 min-h-0 overflow-y-auto flex flex-col',
          expanded ? 'pointer-events-auto' : 'pointer-events-none opacity-0 invisible',
        )}
        aria-hidden={!expanded}
        inert={!expanded}
      >
        {isOpen && openNotice}
        {children}
      </div>
    </section>
  );
}