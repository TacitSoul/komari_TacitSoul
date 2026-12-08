import type { NodesContextType } from '@/contexts/NodesContext';

/** Use the same public roster decision for the route content and the tab title. */
export function resolvePublicNodeRoute(
  uuid: string | undefined,
  { nodes, loading, rosterSource }: Pick<NodesContextType, 'nodes' | 'loading' | 'rosterSource'>,
) {
  const node = uuid ? nodes.find(candidate => candidate.uuid === uuid) : undefined;
  if (node) return { state: 'visible', node } as const;
  if (loading || rosterSource === null) return { state: 'loading' } as const;
  return { state: rosterSource === 'live' ? 'node' : 'lookup' } as const;
}