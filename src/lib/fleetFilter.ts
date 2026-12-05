import { useMemo, useSyncExternalStore } from 'react';
import { getHomeGroupLabel } from '@/matrix/utils/homeNodes';
import { getDisplayRegionCode } from '@/matrix/utils/geo';

/** In-memory preferences shared by the card, matrix and table views. */
export const FLEET_ALL = '__all__';

type Selection = { group: string; regions: ReadonlyMap<string, string> };
type FilterSettings = { isReady: boolean; showGroupTabs: boolean; showRegionBar: boolean };
type FilterNode = { group?: string | null; region?: string | null };
let state: Selection = { group: FLEET_ALL, regions: new Map() };
const listeners = new Set<() => void>();

function publish(next: Selection) {
  state = next;
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const getSnapshot = () => state;

export function setFleetGroup(group: string) {
  if (state.group !== group) publish({ ...state, group });
}

export function setFleetRegion(region: string, group: string) {
  const regions = new Map(state.regions);
  if (region === FLEET_ALL) {
    if (!regions.delete(group)) return;
  } else {
    if (regions.get(group) === region) return;
    regions.set(group, region);
  }
  publish({ ...state, regions });
}

export function resolveFleetFilter(nodes: readonly FilterNode[], selection: Selection, settings: FilterSettings) {
  const label = (n: FilterNode) => getHomeGroupLabel(n.group ?? '');
  const group = settings.isReady && settings.showGroupTabs && selection.group !== FLEET_ALL &&
    nodes.some(n => label(n) === selection.group) ? selection.group : FLEET_ALL;
  const groupNodes = group === FLEET_ALL ? nodes : nodes.filter(n => label(n) === group);
  const remembered = selection.regions.get(group);
  if (!remembered || !settings.isReady || !settings.showRegionBar) return { group, region: FLEET_ALL };
  const regions = new Set(groupNodes.map(n => getDisplayRegionCode(n.region)));
  // Hiding an irrelevant or temporarily unavailable filter does not erase the preference.
  return { group, region: regions.size > 1 && regions.has(remembered) ? remembered : FLEET_ALL };
}

export function useFleetFilter(nodes: readonly FilterNode[], settings: FilterSettings) {
  const selection = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return useMemo(() => resolveFleetFilter(nodes, selection, settings), [nodes, selection, settings]);
}
