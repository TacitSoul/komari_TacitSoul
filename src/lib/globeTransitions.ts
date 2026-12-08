import type { NodeWithStatus } from '@/services/api';

export type ConfirmedNodeStatus = 'online' | 'offline';
export type GlobeTransition = { uuid: string; name: string; status: ConfirmedNodeStatus };

/** Prime on the first observation. A missing sample is not a transition. */
export function observeGlobeTransitions(
  previous: ReadonlyMap<string, ConfirmedNodeStatus>,
  nodes: readonly Pick<NodeWithStatus, 'uuid' | 'name' | 'status'>[],
) {
  const confirmed = new Map<string, ConfirmedNodeStatus>();
  const events: GlobeTransition[] = [];
  for (const { uuid, name, status } of nodes) {
    const last = previous.get(uuid);
    if (status !== 'offline' && status !== 'online') {
      if (last) confirmed.set(uuid, last);
      continue;
    }
    confirmed.set(uuid, status);
    if (last && last !== status) events.push({ uuid, name, status });
  }
  return { confirmed, events };
}
