import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { adaptNodeStatus, type NodeWithStatus } from '@/services/api';
import type { RPC2NodeStatus } from '@/lib/rpc2';
import { NodeNetwork } from './NodeNetwork';
import { ProbeOverview } from './network/ProbeOverview';
import { TooltipProvider } from './ui/tooltip';

const state = vi.hoisted(() => ({ privacy: false, loadError: null as string | null, loadLoading: false, telemetry: 'fresh' as 'fresh' | 'stale' | 'waiting', sampledIds: ['node-1'] as string[] }));
vi.mock('@/contexts/NodesContext', () => ({ useNodesContext: () => ({ telemetry: state.telemetry, sampledIds: state.sampledIds }) }));
vi.mock('@/lib/rpc2', () => ({ rpc2Client: { call: vi.fn() } }));
vi.mock('react-router-dom', () => ({ useParams: () => ({}), useNavigate: () => () => {}, useLocation: () => ({ state: null }) }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, options?: { count?: number }) => `${key}${options?.count ?? ''}` }),
}));
vi.mock('@/hooks/useAppConfig', () => ({
  useAppConfig: () => ({ recordPreserveTime: 720, pingRecordPreserveTime: 24, isLoggedIn: false }),
}));
vi.mock('@/hooks/usePrivacyMode', () => ({
  usePrivacyMode: () => ({ maskName: (_uuid: string, name: string) => state.privacy ? 'masked-node' : name }),
}));
vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => false }));
vi.mock('@/hooks/useAdaptiveLoadTimeRange', () => ({ useAdaptiveLoadTimeRange: () => ['realtime', () => {}] }));
vi.mock('@/hooks/useNodeRealtimeLoadRecords', () => ({
  useNodeRealtimeLoadRecords: () => ({ records: [], loading: state.loadLoading, error: state.loadError, refresh: () => {} }),
}));
vi.mock('@/components/metric-charts', () => ({
  ConnectionsLineChart: () => null,
  NetworkTrafficAreaChart: () => null,
  PingLatencyLineChart: () => createElement('span', null, 'chart.noPingData'),
}));

beforeEach(() => {
  state.privacy = false;
  state.loadError = null;
  state.loadLoading = false;
  state.telemetry = 'fresh';
  state.sampledIds = ['node-1'];
});

const render = (props = {}) => renderToStaticMarkup(createElement(
  TooltipProvider,
  null,
  createElement(NodeNetwork, { nodeUuid: 'node-1', ...props }),
));

describe('network ping section', () => {
  it('keeps the ping range picker and refresh visible while the first Ping request is pending', () => {
    const html = render();
    expect(html.match(/aria-label="chart.timeRange"/g)).toHaveLength(2);
    expect(html).toContain('chart.hours6');
    expect(html).toContain('chart.days1');
    expect(html.match(/aria-label="action.refresh"/g)).toHaveLength(2);
    expect(html).toContain('chart.pingStatsLoading');
    expect(html).not.toContain('chart.noPingData');
  });

  it.each(['loading', 'error'])('keeps ping controls independent of load %s', kind => {
    state.loadLoading = kind === 'loading';
    state.loadError = kind === 'error' ? 'load failed' : null;
    const html = render();
    expect(html.match(/aria-label="chart.timeRange"/g)).toHaveLength(2);
    expect(html).toContain('chart.hours6');
    expect(html).toContain('chart.pingStatsLoading');
    expect(html).not.toContain('chart.noPingData');
  });
  it('distinguishes a completed empty Ping response from a pending request', () => {
    const html = renderToStaticMarkup(createElement(ProbeOverview, {
      probes: [], loading: false, error: null, rangeLabel: '1 h', rangeControlId: 'ping-ranges', onJumpToRange: () => {},
    }));
    expect(html).toContain('href="#ping-ranges"');
    expect(html).toContain('chart.noPingData');
    expect(html).not.toContain('chart.pingStatsLoading');
    expect(html).not.toContain('network-probe-table');
  });
});

describe('network breadcrumb privacy', () => {
  it('masks raw prop names at render time and restores them when privacy is disabled', () => {
    expect(render({ nodeName: 'private-server' })).toContain('private-server');
    state.privacy = true;
    const masked = render({ nodeName: 'private-server' });
    expect(masked).toMatch(/<h1[^>]*>.*masked-node.*label\.network.*<\/h1>/);
    expect(masked).toMatch(/<h2[^>]*>.*chart\.pingLatency.*<\/h2>/);
    expect(masked).not.toContain('private-server');
    state.privacy = false;
    expect(render({ nodeName: 'private-server' })).toContain('private-server');
  });

  it('also masks the current node name without caching a display name', () => {
    const node = { uuid: 'node-1', name: 'raw-node-name', status: 'offline' } as NodeWithStatus;
    expect(render({ node })).toContain('raw-node-name');
    state.privacy = true;
    expect(render({ node })).not.toContain('raw-node-name');
    expect(render({ node })).toContain('masked-node');
  });
});

it('labels only fresh, measured directions as live, including a real zero', () => {
  const node = { uuid: 'node-1', name: 'Lab', status: 'online', stats: adaptNodeStatus({
    online: true, time: '2026-01-01T00:00:00Z', net_out: 0,
  } as RPC2NodeStatus) } as NodeWithStatus;
  const fresh = render({ node: { ...node, liveState: 'online' } });
  expect(fresh).toContain('data-rate-live="up"');
  expect(fresh).not.toContain('data-rate-live="down"');
  expect(fresh).toContain('0 B/s');
  state.telemetry = 'stale';
  const old = render({ node: { ...node, liveState: 'stale', lastStats: node.stats, stats: undefined } });
  expect(old).toContain('data-node-rate-state="stale"');
  expect(old).toContain('data-node-signal="stale"');
  expect(old).toContain('telemetry.outdated');
  expect(old).not.toMatch(/nodeRatesStale|nodeTotalsLast/);
  expect(old).not.toContain('data-rate-live');
  expect(old).not.toContain('0 B/s');
  state.telemetry = 'fresh';
  state.sampledIds = [];
  const unobserved = render({ node });
  expect(unobserved).toContain('chart.nodeRatesWaiting');
  expect(unobserved).not.toContain('data-rate-live');
});
