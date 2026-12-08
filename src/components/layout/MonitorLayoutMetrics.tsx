import { useLayoutEffect } from 'react';

/** Reserve actual mobile chrome space without touching the globe renderer. */
export function MonitorLayoutMetrics() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const style = root.style;
    const shortStage = 'data-monitor-short-stage';
    const wasShort = root.hasAttribute(shortStage);
    const chrome = '--monitor-mobile-chrome';
    const stickyTop = '--monitor-sticky-top';
    const stickyBottom = '--monitor-sticky-bottom';
    const previous = new Map([chrome, stickyTop, stickyBottom].map(name => [name, style.getPropertyValue(name)]));
    const header = document.querySelector<HTMLElement>('.app-header');
    const footer = document.querySelector<HTMLElement>('footer');
    const main = document.querySelector<HTMLElement>('main');
    if (!header || !footer || !main) return;

    let frame = 0;
    const measure = () => {
      frame = 0;
      const padding = getComputedStyle(main);
      const headerHeight = header.getBoundingClientRect().height;
      const footerHeight = footer.getBoundingClientRect().height;
      const set = (name: string, pixels: number) => {
        const value = `${Math.ceil(pixels)}px`;
        if (style.getPropertyValue(name) !== value) style.setProperty(name, value);
      };
      const chromeHeight = headerHeight + footerHeight
        + (Number.parseFloat(padding.paddingTop) || 0) + (Number.parseFloat(padding.paddingBottom) || 0);
      set(chrome, chromeHeight);
      root.toggleAttribute(shortStage, window.innerHeight - Math.ceil(chromeHeight) < 240);
      set(stickyTop, getComputedStyle(header).position === 'sticky' ? headerHeight : 0);
      set(stickyBottom, getComputedStyle(footer).position === 'sticky' ? footerHeight : 0);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    for (const element of [header, footer, main]) observer?.observe(element);
    window.addEventListener('resize', schedule);
    measure();

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', schedule);
      root.toggleAttribute(shortStage, wasShort);
      if (frame) cancelAnimationFrame(frame);
      for (const [name, value] of previous) {
        if (value) style.setProperty(name, value);
        else style.removeProperty(name);
      }
    };
  }, []);

  return null;
}
