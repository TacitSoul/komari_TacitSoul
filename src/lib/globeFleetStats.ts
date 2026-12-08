import type { NodeWithStatus } from '@/services/api';
import { readCapacity, readMetric } from '@/lib/liveTelemetry';

/** Confirmed current overload; unknown and offline samples never raise an alert. */
export function readCriticalResources(node: NodeWithStatus) {
  if (node.status !== 'online') return null;
  const cpu = readMetric(node.stats, 'cpu');
  const ram = readCapacity(node.stats, 'ram', node.mem_total).percent;
  const critical = {
    cpu: cpu !== null && cpu > 90 ? cpu : null,
    ram: ram !== null && ram > 95 ? ram : null,
  };
  return critical.cpu !== null || critical.ram !== null ? critical : null;
}

export function isResourceCritical(node: NodeWithStatus) {
  return readCriticalResources(node) !== null;
}
