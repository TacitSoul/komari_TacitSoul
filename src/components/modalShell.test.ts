import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ChartModal } from './ChartModal';
import { AssetStatsPanel } from './AssetStatsPanel';
import { TooltipProvider } from './ui/tooltip';

// Keep Radix's real dialog semantics, exposing portals for server-render assertions.
vi.mock('radix-ui', async importOriginal => {
  const original = await importOriginal<typeof import('radix-ui')>();
  return {
    ...original,
    Dialog: {
      ...original.Dialog,
      Portal: ({ children }: { children: ReactNode }) => children,
    },
  };
});
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/services/api', () => ({ apiService: {} }));

describe('modal shells', () => {
  it('gives ChartModal a modal dialog role and an associated node title', () => {
    const html = renderToStaticMarkup(createElement(ChartModal, {
      nodeUuid: 'node-1', nodeName: 'Test server', onClose: vi.fn(),
    }));
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    const titleId = html.match(/aria-labelledby="([^"]+)"/)?.[1];
    expect(titleId).toBeTruthy();
    expect(html).toContain(`id="${titleId}">Test server</span>`);
    expect(html).toContain('z-[100]');
    expect(html).toContain('class="quick-chart-viewport ');
    expect(html).toContain('aria-label="action.close"');
  });

  it('opens on CPU by default and offers one connections tab and one rate tab', () => {
    const html = renderToStaticMarkup(createElement(ChartModal, {
      nodeUuid: 'node-1', nodeName: 'Test server', onClose: vi.fn(),
    }));
    expect(html).toMatch(/aria-pressed="true"[^>]*>chart\.cpu<\/button>/);
    expect(html.match(/>chart\.connections<\/button>/g)).toHaveLength(1);
    expect(html.match(/>chart\.networkTraffic<\/button>/g)).toHaveLength(1);
    expect(html).not.toMatch(/>chart\.(net|conn|traffic)<\/button>/);
  });

  it('opens the Ping chart for a configured probe', () => {
    const html = renderToStaticMarkup(createElement(TooltipProvider, null, createElement(ChartModal, {
      nodeUuid: 'node-1', nodeName: 'Test server', initialTab: 'ping', onClose: vi.fn(),
    })));
    expect(html).toMatch(/aria-pressed="true"[^>]*>chart\.ping<\/button>/);
  });

  it('places the reachable close and range controls outside the named scroll region', () => {
    const html = renderToStaticMarkup(createElement(ChartModal, {
      nodeUuid: 'node-1', nodeName: 'Test server', onClose: vi.fn(),
    }));
    const region = 'role="region" aria-label="chart.nodeMonitor" tabindex="0"';
    expect(html).toContain(region);
    const scroll = html.indexOf(region);
    const header = html.slice(0, scroll);
    const body = html.slice(scroll);
    expect(header).toContain('aria-label="chart.timeRange"');
    expect(header).toContain('aria-label="action.close"');
    expect(body).not.toContain('aria-label="action.close"');
    expect(body).toContain('class="quick-chart-plot ');
  });

  it('associates AssetStatsPanel with its title and description', () => {
    const html = renderToStaticMarkup(createElement(AssetStatsPanel, { nodes: [], onClose: vi.fn() }));
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    const titleId = html.match(/aria-labelledby="([^"]+)"/)?.[1];
    const descriptionId = html.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(titleId).toBeTruthy();
    expect(descriptionId).toBeTruthy();
    expect(html).toContain(`id="${titleId}"`);
    expect(html).toContain(`id="${descriptionId}"`);
    expect(html).toContain('assetStats.title</h2>');
    expect(html).toContain('assetStats.subtitle</p>');
    expect(html).toContain('z-[100]');
  });
});
