import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocketStatus } from './WebSocketStatus';

const { sample, client } = vi.hoisted(() => ({
  sample: {
    telemetry: 'fresh' as 'fresh' | 'stale' | 'waiting',
    sampledAt: new Date(2026, 0, 1, 0, 23, 45).getTime(),
    sampledIds: ['lab'],
    nodes: [{ uuid: 'lab' }],
  },
  client: { state: 'connected' },
}));
vi.mock('@/contexts/NodesContext', () => ({ useNodesContext: () => sample }));
vi.mock('@/lib/rpc2', () => ({
  rpc2Client: client,
  RPC2ConnectionState: { CONNECTED: 'connected', CONNECTING: 'connecting', RECONNECTING: 'reconnecting' },
}));
vi.mock('../services/api', () => ({ wsService: {} }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const render = () => renderToStaticMarkup(createElement(WebSocketStatus));

describe('exception-only footer status', () => {
  beforeEach(() => {
    sample.telemetry = 'fresh';
    sample.sampledIds = ['lab'];
    client.state = 'connected';
  });

  it.each(['connected', 'disconnected', 'connecting', 'reconnecting'])('shows nothing for working telemetry with transport %s', state => {
    client.state = state;
    expect(render()).toBe('');
  });

  it.each(['connected', 'disconnected'])('keeps only the real partial-sample status with transport %s', state => {
    client.state = state;
    sample.sampledIds = [];
    expect(render()).toMatch(/role="status">telemetry\.partialBadge<\/span>/);
    expect(render()).not.toMatch(/<button|<time|telemetry\.(connected|liveBadge)|HTTP/);
  });

  it('does not show a stale-data banner when the transport is still connected', () => {
    sample.telemetry = 'stale';
    expect(render()).toBe('');
  });

  it('keeps explicit first-sample waiting and reconnecting states distinct', () => {
    sample.telemetry = 'waiting';
    expect(render()).toContain('telemetry.awaiting');
    client.state = 'reconnecting';
    expect(render()).toContain('ws.connecting');
    expect(render()).not.toMatch(/<button|<time|telemetry\.awaiting/);
  });

  it('keeps retry for a genuine disconnect with no usable reading', () => {
    sample.telemetry = 'stale';
    client.state = 'disconnected';
    expect(render()).toMatch(/<button[^>]*aria-label="telemetry\.disconnected · action\.retry"/);
    expect(render()).not.toMatch(/<time|telemetry\.(awaiting|connected|partialBadge|liveBadge)/);
  });
});
