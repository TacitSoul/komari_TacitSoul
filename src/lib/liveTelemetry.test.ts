import { afterEach, expect, it } from 'vitest';
import { adaptNodeStatus, type NodeWithStatus } from '@/services/api';
import type { RPC2NodeStatus } from '@/lib/rpc2/types';
import { countNodeStatuses, measuredTrafficUsed, projectNodeSample, readCapacity, readMetric, readNodeTotal, readWireRate, readWireTotal, retainTrafficCounters, samplePhase, summarizeNetworkRates } from './liveTelemetry';
import { getFleetRateHistory, pushFleetRate, resetFleetRateHistory } from './fleetRateHistory';
import { availabilityNumber, availabilityDuration, availabilityTimeAgo } from './availabilityPresentation';

afterEach(resetFleetRateHistory);

it('distinguishes a live measured zero from a missing rate in the other direction', () => {
  const sample = adaptNodeStatus({ online: true, net_out: 0 } as RPC2NodeStatus);
  expect(readWireRate(sample, 'up')).toBe(0);
  expect(readWireRate(sample, 'down')).toBeNull();
});

it('expires successful readings even if the transport stays connected; caches are never fresh', () => {
  expect(samplePhase({ at: 0, fromCache: false }, 0)).toBe('waiting');
  expect(samplePhase({ at: 1_000, fromCache: true }, 1_001)).toBe('stale');
  expect(samplePhase({ at: 1_000, fromCache: false }, 15_999)).toBe('fresh');
  expect(samplePhase({ at: 1_000, fromCache: false }, 16_000)).toBe('stale');
});

it('keeps constant-rate points at successive sample times and breaks a silent interval', () => {
  pushFleetRate(5, 0, 1_000);
  pushFleetRate(5, 0, 3_000);
  pushFleetRate(null, 0, 5_000);
  pushFleetRate(8, 2, 20_000);
  expect(getFleetRateHistory()).toEqual([
    { time: 1_000, up: 5, down: 0 }, { time: 3_000, up: 5, down: 0 },
    { time: 5_000, up: null, down: 0 }, { time: 11_000, up: null, down: null },
    { time: 20_000, up: 8, down: 2 },
  ]);
});

it('does not round a missed target or a short outage into success or zero', () => {
  expect(availabilityNumber(99.86, 99.9, 'en')).toBe('99.86');
  expect(availabilityNumber(99.899, 99.9, 'en')).toBe('<99.9');
  expect(availabilityNumber(99.999, 99.9, 'en')).toBe('<100');
  expect(availabilityDuration(13 * 60, 'zh-CN')).toContain('13');
  expect(availabilityDuration(12, 'en')).toBe('<1 min');
  expect(availabilityTimeAgo(9 * 3600, 'zh-CN')).toContain('前');
});

it('separates a genuine zero-byte total from an unreported one', () => {
  const sample = adaptNodeStatus({ online: true, net_total_up: 0 } as RPC2NodeStatus);
  expect(readWireTotal(sample, 'up')).toBe(0);
  expect(readWireTotal(sample, 'down')).toBeNull();
});

it('projects the same roster to verified online, verified offline, and unknown independently of the transport', () => {
  const source = { uuid: 'local', status: 'online', stats: adaptNodeStatus({ online: true, cpu: 4, net_out: 20 } as RPC2NodeStatus) } as NodeWithStatus;
  const observation = { at: 2_000, fromCache: false, online: true };
  const waiting = projectNodeSample(source, undefined, 2_001);
  const online = projectNodeSample(source, observation, 2_001);
  const offline = projectNodeSample(source, { ...observation, online: false }, 2_001);
  const stale = projectNodeSample(source, observation, 17_000);
  const cached = projectNodeSample(source, { ...observation, fromCache: true }, 2_001);
  expect([waiting, online, offline, stale, cached].map(n => [n.status, n.liveState, !!n.stats])).toEqual([
    ['unknown', 'waiting', false], ['online', 'online', true], ['offline', 'offline', false],
    ['unknown', 'stale', false], ['unknown', 'stale', false],
  ]);
  expect(countNodeStatuses([online, offline, stale])).toEqual({ online: 1, offline: 1, unknown: 1 });
  expect(summarizeNetworkRates([online, offline])).toEqual({ up: 20, down: null });
  expect(summarizeNetworkRates([online, stale])).toEqual({ up: null, down: null });
});

it('separates missing and malformed resources from explicit zero and ignores inconsistent connection splits', () => {
  const sparse = adaptNodeStatus({ online: true, cpu: 0, ram_total: 8192, disk: -5, disk_total: 2,
    swap: 0, swap_total: 0, load5: 0, connections: 2, connections_udp: 3 } as RPC2NodeStatus);
  expect(readMetric(sparse, 'cpu')).toBe(0);
  expect(readMetric(sparse, 'load1')).toBeNull();
  expect(readMetric(sparse, 'load5')).toBe(0);
  expect(readMetric(sparse, 'tcp')).toBeNull();
  expect(readMetric(sparse, 'udp')).toBeNull();
  expect(readCapacity(sparse, 'ram', 8192)).toEqual({ used: null, total: 8192, percent: null });
  expect(readCapacity(sparse, 'disk')).toEqual({ used: null, total: 2, percent: null });
  expect(readCapacity(sparse, 'swap', 8192)).toEqual({ used: 0, total: null, percent: null });
});

it('retains independently verified counters, accepts a reported reset to zero, and does not backdate them', () => {
  const at = (seconds: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, seconds)).toISOString();
  const complete = adaptNodeStatus({ online: true, time: at(1), net_total_up: 7, net_total_down: 20 } as RPC2NodeStatus);
  const partial = adaptNodeStatus({ online: true, time: at(2), net_total_up: 0 } as RPC2NodeStatus);
  const next = retainTrafficCounters(partial, complete);
  const replay = retainTrafficCounters(complete, next);
  expect(readNodeTotal({ lastStats: replay }, 'up')).toBe(0);
  expect(readNodeTotal({ lastStats: replay }, 'down')).toBe(20);
  expect(readNodeTotal({ stats: partial, lastStats: complete }, 'up')).toBe(0);
  expect(measuredTrafficUsed(0, null, 'up')).toBe(0);
  expect(measuredTrafficUsed(0, null, 'sum')).toBeNull();
  expect(readNodeTotal({ lastStats: { ...partial, updated_at: '' } }, 'up')).toBeNull();
});
