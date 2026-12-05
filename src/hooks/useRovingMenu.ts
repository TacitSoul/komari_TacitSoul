import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';

export function useRovingMenu() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const requested = useRef<'selected' | 'first' | 'last'>('selected');
  const items = () => [...(menuRef.current?.querySelectorAll<HTMLButtonElement>(':is([role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]):not([disabled])') ?? [])];
  const close = (restore = true) => {
    setOpen(false);
    if (restore) triggerRef.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (!open) return;
    const buttons = items();
    const start = requested.current === 'last' ? buttons.at(-1) : requested.current === 'first' ? buttons[0]
      : buttons.find(item => item.getAttribute('aria-checked') === 'true') ?? buttons[0];
    start?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const toggle = () => { if (open) close(); else { requested.current = 'selected'; setOpen(true); } };
  const onTriggerKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Escape' && open) { event.preventDefault(); close(); return; }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    requested.current = event.key === 'ArrowUp' ? 'last' : 'first';
    if (!open) setOpen(true);
    else (event.key === 'ArrowUp' ? items().at(-1) : items()[0])?.focus();
  };
  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const buttons = items();
    if (!buttons.length) return;
    const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : (idx + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };
  return { open, rootRef, triggerRef, menuRef, toggle, close, onTriggerKey, onMenuKey,
    onBlur: (relatedTarget: EventTarget | null) => {
      if (relatedTarget instanceof Node && !rootRef.current?.contains(relatedTarget)) setOpen(false);
    } };
}
