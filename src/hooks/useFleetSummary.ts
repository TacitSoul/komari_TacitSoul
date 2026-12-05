import { useMemo } from 'react';
import type { NodeWithStatus } from '@/services/api';
import { readCapacity, readMetric, readWireRate, summarizeNetworkRates } from '@/lib/liveTelemetry';

export interface FleetSummary {
  networkStats: { totalUp: number; totalDown: number; sampled: number };
  currentRates: ReturnType<typeof summarizeNetworkRates>;
  avgCpu: number;
  cpuSampled: number;
  hasCriticalNode: boolean;
}

/** One definition of a usable live network sample for the footer and cluster panel. */
export function getLiveNetworkSample(node: NodeWithStatus) {
  const up = node.status === 'online' ? readWireRate(node.stats, 'up') : null;
  const down = node.status === 'online' ? readWireRate(node.stats, 'down') : null;
  return up !== null && down !== null ? { up, down } : undefined;
}

export function useFleetSummary(nodes: NodeWithStatus[]): FleetSummary {
  return useMemo(() => {
    let totalUp = 0;
    let totalDown = 0;
    let sampled = 0;
    let cpuSum = 0;
    let cpuSampled = 0;
    let hasCriticalNode = false;

    nodes.forEach(node => {
      const rate = getLiveNetworkSample(node);
      if (rate) {
        totalUp += rate.up;
        totalDown += rate.down;
        sampled++;
      }

      if (node.status !== 'online' || !node.stats) return;
      const cpu = readMetric(node.stats, 'cpu');
      if (cpu !== null) {
        cpuSum += cpu;
        cpuSampled++;
      }
      hasCriticalNode ||= (cpu ?? 0) > 90 || (readCapacity(node.stats, 'ram', node.mem_total).percent ?? 0) > 95;
    });

    return {
      networkStats: { totalUp, totalDown, sampled },
      currentRates: summarizeNetworkRates(nodes),
      avgCpu: cpuSampled > 0 ? cpuSum / cpuSampled : 0,
      cpuSampled,
      hasCriticalNode,
    };
  }, [nodes]);
}