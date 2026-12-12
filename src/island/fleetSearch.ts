import { useSyncExternalStore } from 'react';
import { usePrivacyMode } from '@/hooks/usePrivacyMode';
import { useIsIsland } from '@/hooks/useTheme';
import { getRegionDisplayName } from '@/lib/utils';
import { parseTagLabels } from '@/lib/parseTags';
import { getCountryCodeFromRegion, getDisplayRegionCode } from '@/matrix/utils/geo';
import type { NodeWithStatus } from '@/services/api';

type IslandQuery = { text: string; offline: boolean };
type SearchableNode = Pick<NodeWithStatus, 'name' | 'region' | 'group' | 'tags' | 'status'>;

// Match the lifetime of the group/region controls. Never show a previous search
// in privacy mode and never put names, tags or search terms in URL or storage.
const empty: IslandQuery = { text: '', offline: false };
const queries = { masked: empty, plain: empty };
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useIslandQuery() {
  const island = useIsIsland();
  const scope = usePrivacyMode().privacyMode ? 'masked' : 'plain';
  const snapshot = () => island ? queries[scope] : empty;
  const query = useSyncExternalStore(subscribe, snapshot, () => empty);
  const update = (changes: Partial<IslandQuery>) => {
    queries[scope] = { ...queries[scope], ...changes };
    listeners.forEach(listener => listener());
  };
  return { query, update };
}

export function filterIslandNodes<T extends SearchableNode>(nodes: T[], { text, offline }: IslandQuery): T[] {
  const term = text.trim().toLowerCase();
  if (!term && !offline) return nodes;
  const regionCode = getCountryCodeFromRegion(term);
  return nodes.filter(node => {
    if (offline && node.status !== 'offline') return false;
    if (!term) return true;
    const region = getDisplayRegionCode(node.region);
    return (regionCode && regionCode === region)
      || [node.name, node.group, node.region, region, getRegionDisplayName(node.region), ...parseTagLabels(node.tags)]
        .some(part => part?.toLowerCase().includes(term));
  });
}
