import { useCallback, useMemo } from 'react';
import { useIsIsland } from '@/hooks/useTheme';
import { useAppConfig } from '@/hooks/useAppConfig';
import { IslandSearch } from '@/island/IslandSearch';
import type { NodeWithStatus } from '@/services/api';
import { FLEET_ALL, setFleetGroup, setFleetRegion } from '@/lib/fleetFilter';
import { useHomeFilterOrder } from '@/matrix/hooks/useHomeFilterOrder';
import { useMediaQuery } from '@/matrix/hooks/useMediaQuery';
import type { ThemeSettingsState } from '@/matrix/hooks/useThemeSettings';
import {
  dedupeGroupLabels,
  getHomeGroupLabel,
  getHomeRegionOptions,
  sortHomeGroupOptions,
} from '@/matrix/utils/homeNodes';
import { MOBILE_VIEWPORT_QUERY } from '@/matrix/utils/mediaQuery';
import { GroupTabs, RegionTabs } from './FilterTabs';
import '@/matrix/styles/filters.css';

/**
 * Group tabs + region bar, shared by the card, matrix and table views.
 * `nodes` is the full (unfiltered) list; the selection lives in `fleetFilter`.
 */
export function FleetFilterBars({ nodes, selection: { group, region }, settings }: {
  nodes: NodeWithStatus[];
  selection: { group: string; region: string };
  settings: ThemeSettingsState;
}) {
  const order = useHomeFilterOrder();
  const island = useIsIsland();
  const { themeConfig } = useAppConfig();
  const isMobile = useMediaQuery(MOBILE_VIEWPORT_QUERY, true);
  const canReorder = order.canReorder && !isMobile;

  const groupOrder = order.optimistic.homeGroupOrder ?? settings.homeGroupOrder;
  const regionOrder = order.optimistic.homeRegionOrder ?? settings.homeRegionOrder;

  const groupOptions = useMemo(
    () => sortHomeGroupOptions(dedupeGroupLabels(nodes.map((node) => node.group)), groupOrder),
    [nodes, groupOrder],
  );
  const groupCounts = useMemo(() => {
    if (!island || !settings.showGroupTabs) return undefined;
    const counts = new Map<string, number>();
    for (const node of nodes) {
      const key = getHomeGroupLabel(node.group ?? '');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    counts.set(FLEET_ALL, nodes.length);
    return counts;
  }, [island, nodes, settings.showGroupTabs]);
  const groupNodes = useMemo(
    () => (group === FLEET_ALL ? nodes : nodes.filter((node) => getHomeGroupLabel(node.group ?? '') === group)),
    [nodes, group],
  );
  // Region counts follow the selected group.
  const regionOptions = useMemo(() => getHomeRegionOptions(groupNodes, regionOrder), [groupNodes, regionOrder]);
  const availableRegions = useMemo(() => getHomeRegionOptions(nodes).map(({ code }) => code), [nodes]);

  const showGroups = settings.isReady && settings.showGroupTabs && groupOptions.length > 0;
  // A single region is no filter at all.
  const showRegions = settings.isReady && settings.showRegionBar && regionOptions.length > 1;
  const { reorder } = order;
  const reorderGroups = useCallback(
    (visibleOrder: string[]) => reorder({ field: 'homeGroupOrder', visibleOrder, availableOrder: groupOptions }),
    [reorder, groupOptions],
  );
  const reorderRegions = useCallback(
    (visibleOrder: string[]) => reorder({ field: 'homeRegionOrder', visibleOrder, availableOrder: availableRegions }),
    [reorder, availableRegions],
  );

  if (!showGroups && !showRegions && !island) return null;

  return (
    <div className="fleet-filter-bars">
      <span className="sr-only" role="status">{order.status}</span>
      {order.errorMessage && (
        <div className="home-filter-order-error" role="alert">{order.errorMessage}</div>
      )}
      {showGroups && (
        <GroupTabs
          groups={groupOptions}
          counts={groupCounts}
          selectedGroup={group}
          onSelectGroup={setFleetGroup}
          canReorder={canReorder}
          onReorder={reorderGroups}
        />
      )}
      {island && <IslandSearch offlineCount={themeConfig.enable_cluster_panel
        ? undefined : nodes.filter(n => n.status === 'offline').length} />}
      {showRegions && (
        <RegionTabs
          regions={regionOptions}
          revealSelection={island}
          selectedRegion={region}
          onSelectRegion={value => setFleetRegion(value, group)}
          canReorder={canReorder}
          onReorder={reorderRegions}
        />
      )}
    </div>
  );
}
