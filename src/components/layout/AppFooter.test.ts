import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { AppFooter } from './AppFooter';

const auth = vi.hoisted(() => ({ isLoggedIn: false }));
vi.mock('@/hooks/useAppConfig', () => ({ useAppConfig: () => auth }));
vi.mock('@/components/WebSocketStatus', () => ({ WebSocketStatus: () => 'connection' }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

function render(overrides: Partial<ComponentProps<typeof AppFooter>> = {}) {
  return renderToStaticMarkup(createElement(AppFooter, { version: 'v1.6.2', showFooterMetaOnMobile: false, ...overrides }));
}

beforeEach(() => { auth.isLoggedIn = false; });

it('keeps the whole-site reading name accessible without showing a scope caption', () => {
  const html = render({ fleetMetrics: { avgCpu: 0, up: 0, down: null } });
  expect(html).toContain('role="group" aria-label="fleet.siteScope"');
  expect(html).not.toContain('>fleet.siteScope<');
  expect(html).toMatch(/fleet\.upload .*0 B\/s/);
  expect(html).toMatch(/fleet\.download .*—/);
  expect(html).toMatch(/hud\.avgCpu .*0%/);
  expect(html).not.toMatch(/hud\.local|footer-clock-full/);
});

it('shows only connection and metadata without a whole-site reading', () => {
  for (const html of [render(), render({ fleetMetrics: { avgCpu: null, up: null, down: null } })]) {
    expect(html).toContain('connection');
    expect(html).not.toMatch(/footer-fleet-metrics|fleet\.siteScope|v1\.6\.2/);
    expect(html).toContain('Komari Monitor');
  }
});

it('preserves admin-only version, credit priorities, and custom text when credits are hidden', () => {
  auth.isLoggedIn = true;
  const html = render({ customFooter: '  My site notice  ', showFooterMetaOnMobile: true });
  expect(html).toMatch(/footer-pri-2[^<>]*">v1\.6\.2<\/span>/);
  expect(html).toMatch(/footer-pri-1[^<>]*">footer\.theme/);
  expect(html).toContain('title="My site notice">My site notice');
  const hidden = render({ customFooter: '  My site notice  ', hideCredit: true });
  expect(hidden).not.toMatch(/Komari Monitor|Tacit Soul|v1\.6\.2|footer-pri-/);
  expect(hidden).toContain('title="My site notice">My site notice');
});