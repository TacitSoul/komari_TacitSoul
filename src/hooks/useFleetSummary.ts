import { useMemo } from 'react';
import type { NodeWithStatus } from '@/services/api';

export interface FleetSummary {
  networkStats: { totalUp: number; totalDown: number; sampled: number };
  avgCpu: number;
  cpuSampled: number;
  hasCriticalNode: boolean;
}

/** One definition of a usable live network sample for the footer and cluster panel. */
export function getLiveNetworkSample(node: NodeWithStatus) {
  const rate = node.status === 'online' ? node.stats?.network : undefined;
  return rate && Number.isFinite(rate.up) && rate.up >= 0 && Number.isFinite(rate.down) && rate.down >= 0 ? rate : undefined;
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

      if (node.status === 'online' && node.stats) {
        cpuSum += node.stats.cpu.usage;
        cpuSampled++;
      }

      if (!hasCriticalNode && node.status === 'online' && node.stats) {
        hasCriticalNode = node.stats.cpu.usage > 90 || (node.stats.ram.used / node.stats.ram.total) > 0.95;
      }
    });

    return {
      networkStats: { totalUp, totalDown, sampled },
      avgCpu: cpuSampled > 0 ? cpuSum / cpuSampled : 0,
      cpuSampled,
      hasCriticalNode,
    };
  }, [nodes]);
}
