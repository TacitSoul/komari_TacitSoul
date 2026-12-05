import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { WebSocketStatus } from './WebSocketStatus';

const sample = vi.hoisted(() => ({
  telemetry: 'fresh' as 'fresh' | 'stale' | 'waiting',
  sampledAt: 1_767_225_600_000,
  sampledIds: ['lab'],
  nodes: [{ uuid: 'lab' }],
}));
vi.mock('@/contexts/NodesContext', () => ({ useNodesContext: () => sample }));
vi.mock('@/lib/rpc2', () => ({
  rpc2Client: { state: 'connected' },
  RPC2ConnectionState: { CONNECTED: 'connected', CONNECTING: 'connecting', RECONNECTING: 'reconnecting' },
}));
vi.mock('../services/api', () => ({ wsService: {} }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

describe('footer telemetry presentation', () => {
  it('keeps transport status but omits labels, times and fallback notices for stale telemetry', () => {
    sample.telemetry = 'stale';
    const html = renderToStaticMarkup(createElement(WebSocketStatus));
    expect(html).toContain('data-sample-state="stale"');
    expect(html).toContain('telemetry.connected');
    expect(html).not.toMatch(/role="status"|<time|telemetry\.(liveBadge|awaiting|sampleTime)|offline\.stale/);
  });

  it('distinguishes real live data from first-sample waiting', () => {
    sample.telemetry = 'fresh';
    expect(renderToStaticMarkup(createElement(WebSocketStatus))).toMatch(/role="status">telemetry\.liveBadge<\/span><time/);
    sample.telemetry = 'waiting';
    const waiting = renderToStaticMarkup(createElement(WebSocketStatus));
    expect(waiting).toContain('telemetry.awaiting');
    expect(waiting).not.toMatch(/<time|telemetry\.liveBadge/);
  });
});
