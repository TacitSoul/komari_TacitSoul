import type { NodeWithStatus } from '@/services/api';
import { readCapacity, readMetric } from '@/lib/liveTelemetry';

export function isResourceCritical(node: NodeWithStatus) {
  return node.status === 'online' && ((readMetric(node.stats, 'cpu') ?? 0) > 90 ||
    (readCapacity(node.stats, 'ram', node.mem_total).percent ?? 0) > 95);
}

export function computeGlobeFleetStats(nodes: readonly NodeWithStatus[]) {
  let offline = 0;
  let critical = 0;
  for (const node of nodes) {
    if (node.status === 'offline') offline++;
    if (isResourceCritical(node)) critical++;
  }
  return { offline, critical };
}
