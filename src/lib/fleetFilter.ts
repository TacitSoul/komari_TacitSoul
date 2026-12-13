import { useMemo, useSyncExternalStore } from 'react';
import type { ThemeSettingsState } from '@/matrix/hooks/useThemeSettings';
import { getDisplayRegionCode } from '@/matrix/utils/geo';
import { getHomeGroupLabel, getHomeRegionOptions, HOME_ALL_GROUP, HOME_ALL_REGION } from '@/matrix/utils/homeNodes';

type Selection = { group: string; regions: ReadonlyMap<string, string> };
type FilterSettings = Pick<ThemeSettingsState, 'isReady' | 'showGroupTabs' | 'showRegionBar'>;
type FilterNode = { group: string; region: string };

// The dashboard remounts NodeList when switching between cards, matrix and table.
let state: Selection = { group: HOME_ALL_GROUP, regions: new Map() };
const listeners = new Set<() => void>();
const getSnapshot = () => state;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish(next: Selection) {
  state = next;
  for (const listener of listeners) listener();
}

export function setFleetGroup(group: string) {
  if (state.group !== group) publish({ ...state, group });
}

export function toggleFleetRegion(group: string, code: string) {
  const regions = new Map(state.regions);
  if (regions.get(group) === code) regions.delete(group);
  else regions.set(group, code);
  publish({ ...state, regions });
}

export function resolveFleetFilter<T extends FilterNode>(
  nodes: T[], selection: Selection, settings: FilterSettings, regionOrder: readonly string[] = [],
) {
  const requested = settings.isReady && settings.showGroupTabs ? selection.group : HOME_ALL_GROUP;
  const matching = requested === HOME_ALL_GROUP ? nodes : nodes.filter(n => getHomeGroupLabel(n.group ?? '') === requested);
  const group = matching.length ? requested : HOME_ALL_GROUP;
  const groupNodes = group === HOME_ALL_GROUP ? nodes : matching;

  // The same options drive the bar and validate the selection. A hidden chip cannot filter the list.
  const options = settings.isReady && settings.showRegionBar ? getHomeRegionOptions(groupNodes, regionOrder) : [];
  const regions = options.length > 1 ? options : [];
  const remembered = selection.regions.get(group);
  const region = remembered && regions.some(option => option.code === remembered) ? remembered : HOME_ALL_REGION;
  const filteredNodes = region === HOME_ALL_REGION ? groupNodes : groupNodes.filter(n => getDisplayRegionCode(n.region) === region);
  return { group, region, regions, filteredNodes };
}

export function useFleetFilter<T extends FilterNode>(nodes: T[], settings: FilterSettings, regionOrder: readonly string[]) {
  const selection = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return useMemo(() => resolveFleetFilter(nodes, selection, settings, regionOrder), [nodes, selection, settings, regionOrder]);
}
