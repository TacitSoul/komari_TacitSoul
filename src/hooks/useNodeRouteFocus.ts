import { useLayoutEffect, useRef, type FocusEvent } from 'react';
import { useLocation } from 'react-router-dom';

/** A keyboard return point is scoped to the real home history entry, not disk storage. */
export function useNodeRouteFocus() {
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const last = useRef<{ key: string; path: string } | null>(null);
  const origin = useRef<{ key: string; uuid: string; nameLink: boolean } | null>(null);
  const onFocusCapture = (event: FocusEvent<HTMLElement>) => {
    if (location.pathname !== '/' || !(event.target instanceof HTMLElement)) return;
    // The globe owns its own preview/drawer restoration.
    if (event.target.closest('#home-view-panel-globe')) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href^="/node/"]');
    const row = event.target.closest<HTMLElement>('[data-node-uuid]');
    const uuid = row?.dataset.nodeUuid ?? link?.getAttribute('href')?.match(/^\/node\/([^/]+)$/)?.[1];
    if (uuid) origin.current = { key: location.key, uuid, nameLink: !!link };
  };
  useLayoutEffect(() => {
    const previous = last.current;
    last.current = { key: location.key, path: location.pathname };
    const main = mainRef.current;
    if (!main || previous?.key === location.key) return;
    const incoming = location.pathname.startsWith('/node/');
    const point = location.pathname === '/' && previous?.path.startsWith('/node/') && origin.current?.key === location.key
      ? origin.current : null;
    if (!incoming && !point) return;
    let completed = false;
    const stop = () => { observer.disconnect(); clearTimeout(timer); };
    const apply = () => {
      if (completed) return;
      if (document.activeElement && ![document.body, main].includes(document.activeElement as HTMLElement)) {
        completed = true;
        stop();
        return;
      }
      let target: HTMLElement | null = null;
      if (incoming) target = main.querySelector<HTMLElement>('h1');
      else if (point) {
        const node = main.querySelector<HTMLElement>(`[role="tabpanel"]:not([hidden]) [data-node-uuid="${CSS.escape(point.uuid)}"]`);
        target = point.nameLink ? node?.querySelector<HTMLElement>('a[href^="/node/"]') ?? null : node ?? null;
        if (!target && point.nameLink) target = main.querySelector<HTMLElement>(`[role="tabpanel"]:not([hidden]) a[href="/node/${CSS.escape(point.uuid)}"]`);
      }
      if (!target || !target.getClientRects().length) return;
      if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) target.tabIndex = -1;
      target.focus({ preventScroll: true });
      if (point) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      completed = true;
      stop();
    };
    const observer = new MutationObserver(apply);
    observer.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    const timer = setTimeout(() => {
      apply();
      if (!completed && document.activeElement === document.body && point) {
        main.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')?.focus({ preventScroll: true });
      }
      stop();
    }, 3_000);
    const frame = requestAnimationFrame(apply);
    return () => { cancelAnimationFrame(frame); stop(); };
  }, [location.key, location.pathname]);
  return { mainRef, onFocusCapture };
}
