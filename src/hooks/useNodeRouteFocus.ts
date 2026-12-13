import { useLayoutEffect, useRef, type SyntheticEvent } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';

/** A keyboard return point is scoped to the real home history entry, not disk storage. */
export function useNodeRouteFocus() {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const detailEntry = useRef<string | null>(null);
  const returnToDashboard = () => {
    if (detailEntry.current === location.key) navigate(-1);
    else navigate('/', { replace: true });
  };
  const mainRef = useRef<HTMLElement>(null);
  const last = useRef<{ key: string; path: string } | null>(null);
  const origin = useRef<{ key: string; uuid: string; nameLink: boolean; scroll: number } | null>(null);
  const rememberOrigin = (event: SyntheticEvent<HTMLElement>) => {
    if (location.pathname !== '/' || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href^="/node/"]');
    const row = event.target.closest<HTMLElement>('[data-node-uuid]');
    const uuid = row?.dataset.nodeUuid ?? link?.getAttribute('href')?.match(/^\/node\/([^/]+)$/)?.[1];
    if (uuid) origin.current = { key: location.key, uuid, nameLink: !!link, scroll: window.scrollY };
  };
  useLayoutEffect(() => {
    const previous = last.current;
    last.current = { key: location.key, path: location.pathname };
    const main = mainRef.current;
    if (!main || previous?.key === location.key) return;
    const incoming = location.pathname.startsWith('/node/');
    if (previous?.path === '/' && incoming && navigationType === 'PUSH') detailEntry.current = location.key;
    const point = location.pathname === '/' && previous?.path.startsWith('/node/') && origin.current?.key === location.key
      ? origin.current : null;
    if (!incoming && !point) return;
    let completed = false;
    if (incoming) window.scrollTo({ top: 0, behavior: 'instant' });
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
      if (point) {
        window.scrollTo({ top: point.scroll, behavior: 'instant' });
        const box = target.getBoundingClientRect();
        if (box.bottom < 0 || box.top > window.innerHeight) target.scrollIntoView({ block: 'center', behavior: 'instant' });
      }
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
  }, [location.key, location.pathname, navigationType]);
  return { mainRef, rememberOrigin, returnToDashboard };
}
