import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { NodeWithStatus } from '@/services/api';
import { useFleetSummary, type FleetSummary } from './useFleetSummary';

function summary(nodes: NodeWithStatus[]): FleetSummary {
  let result: FleetSummary | undefined;
  function Probe() { result = useFleetSummary(nodes); return null; }
  renderToStaticMarkup(<Probe />);
  return result!;
}
const fixture = (status: 'online' | 'offline', up?: number, down?: number) => ({ status,
  stats: up === undefined ? undefined : { cpu: { usage: 1 }, ram: { used: 0, total: 1 }, network: { up, down } },
}) as NodeWithStatus;

it('counts only nodes with real usable live rate samples, including measured zero', () => {
  expect(summary([fixture('offline', 999, 999), fixture('online'), fixture('online', 0, 0), fixture('online', 20, 30), fixture('online', -1, 3), fixture('online', Infinity, 2)]).networkStats)
    .toEqual({ totalUp: 20, totalDown: 30, sampled: 2 });
});
it('has no network sample when the entire fleet has no report', () => {
  expect(summary([fixture('offline', 8, 16), fixture('online')]).networkStats).toEqual({ totalUp: 0, totalDown: 0, sampled: 0 });
});
