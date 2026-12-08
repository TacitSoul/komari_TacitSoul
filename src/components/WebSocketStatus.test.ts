import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocketStatus } from './WebSocketStatus';

const { sample, client, i18n } = vi.hoisted(() => ({
  sample: {
    telemetry: 'fresh' as 'fresh' | 'stale' | 'waiting',
    sampledAt: undefined as number | undefined,
    sampledIds: ['lab'],
    nodes: [{ uuid: 'lab' }],
  },
  client: { state: 'connected' },
  i18n: { language: 'en-US' },
}));
vi.mock('@/contexts/NodesContext', () => ({ useNodesContext: () => sample }));
vi.mock('@/lib/rpc2', () => ({
  rpc2Client: client,
  RPC2ConnectionState: { CONNECTED: 'connected', CONNECTING: 'connecting', RECONNECTING: 'reconnecting' },
}));
vi.mock('../services/api', () => ({ wsService: {} }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n, t: (key: string, opts?: { defaultValue: string; time: string }) =>
    opts ? opts.defaultValue.replace('{{time}}', opts.time) : key }),
}));

describe('footer telemetry presentation', () => {
  beforeEach(() => {
    sample.telemetry = 'fresh';
    sample.sampledAt = new Date(2026, 0, 1, 0, 23, 45).getTime();
    sample.sampledIds = ['lab'];
    client.state = 'connected';
    i18n.language = 'en-US';
  });

  it('keeps transport status but omits labels, times and fallback notices for stale telemetry', () => {
    sample.telemetry = 'stale';
    const html = renderToStaticMarkup(createElement(WebSocketStatus));
    expect(html).toContain('data-sample-state="stale"');
    expect(html).toContain('telemetry.connected');
    expect(html).not.toMatch(/role="status"|<time|telemetry\.(liveBadge|awaiting)|stale notice|Sampled at/);
  });

  it('distinguishes real live data from first-sample waiting', () => {
    const fresh = renderToStaticMarkup(createElement(WebSocketStatus));
    expect(fresh).toMatch(/role="status">telemetry\.liveBadge<\/span><time/);
    expect(fresh).toContain(`dateTime="${new Date(sample.sampledAt!).toISOString()}"`);
    expect(fresh).toMatch(/>Sampled at 00:23<\/time>/);
    sample.telemetry = 'waiting';
    const waiting = renderToStaticMarkup(createElement(WebSocketStatus));
    expect(waiting).toContain('telemetry.awaiting');
    expect(waiting).not.toMatch(/<time|telemetry\.liveBadge/);
  });

  it('uses the active UI locale and minute precision, not the browser default', () => {
    i18n.language = 'ar-EG';
    expect(renderToStaticMarkup(createElement(WebSocketStatus))).toContain('Sampled at ٠٠:٢٣');
  });

  it.each([undefined, 0, NaN, Infinity, -1, 9e15])('does not render a timestamp for invalid sample time %s', invalid => {
    sample.sampledAt = invalid;
    expect(renderToStaticMarkup(createElement(WebSocketStatus))).not.toContain('<time');
  });

  it('keeps the HTTP fallback and partial badge, and only offers retry after a genuine disconnect', () => {
    client.state = 'disconnected';
    sample.sampledIds = [];
    const http = renderToStaticMarkup(createElement(WebSocketStatus));
    expect(http).toContain('>HTTP</span>');
    expect(http).toMatch(/role="status">telemetry\.partialBadge<\/span><time/);
    expect(http).not.toContain('<button');
    sample.telemetry = 'stale';
    expect(renderToStaticMarkup(createElement(WebSocketStatus))).toMatch(/<button[^>]*aria-label="telemetry\.disconnected · action\.retry"/);
    client.state = 'reconnecting';
    const reconnecting = renderToStaticMarkup(createElement(WebSocketStatus));
    expect(reconnecting).toContain('ws.connecting');
    expect(reconnecting).not.toMatch(/<button|<time/);
  });
});
