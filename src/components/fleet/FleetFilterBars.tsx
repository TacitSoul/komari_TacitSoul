import { useCallback, useMemo } from 'react';
import { useIsIsland } from '@/hooks/useTheme';
import { setFleetGroup, toggleFleetRegion, type useFleetFilter } from '@/lib/fleetFilter';
import type { NodeWithStatus } from '@/services/api';
import type { useHomeFilterOrder } from '@/matrix/hooks/useHomeFilterOrder';
import { useMediaQuery } from '@/matrix/hooks/useMediaQuery';
import type { ThemeSettingsState } from '@/matrix/hooks/useThemeSettings';
import {
  dedupeGroupLabels,
  getHomeGroupLabel,
  getHomeRegionOptions,
  HOME_ALL_GROUP,
  sortHomeGroupOptions,
} from '@/matrix/utils/homeNodes';
import { MOBILE_VIEWPORT_QUERY } from '@/matrix/utils/mediaQuery';
import { GroupTabs, RegionTabs } from './FilterTabs';
import '@/matrix/styles/filters.css';

export function FleetFilterBars({ nodes, filter: { group, region, regions }, order, settings }: {
  nodes: Pick<NodeWithStatus, 'group' | 'region'>[];
  filter: ReturnType<typeof useFleetFilter>;
  order: ReturnType<typeof useHomeFilterOrder>;
  settings: ThemeSettingsState;
}) {
  const island = useIsIsland();
  const isMobile = useMediaQuery(MOBILE_VIEWPORT_QUERY, true);
  const canReorder = order.canReorder && !isMobile;

  const groupOrder = order.optimistic.homeGroupOrder ?? settings.homeGroupOrder;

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
    counts.set(HOME_ALL_GROUP, nodes.length);
    return counts;
  }, [island, nodes, settings.showGroupTabs]);
  const { reorder } = order;
  const reorderGroups = useCallback(
    (visibleOrder: string[]) => reorder({ field: 'homeGroupOrder', visibleOrder, availableOrder: groupOptions }),
    [reorder, groupOptions],
  );
  const reorderRegions = useCallback(
    (visibleOrder: string[]) => reorder({
      field: 'homeRegionOrder',
      visibleOrder,
      availableOrder: getHomeRegionOptions(nodes).map(({ code }) => code),
    }),
    [reorder, nodes],
  );
  const showGroups = settings.isReady && settings.showGroupTabs && groupOptions.length > 0;
  if (!showGroups && !regions.length) return null;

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
      {regions.length > 0 && (
        <RegionTabs
          regions={regions}
          selectedRegion={region}
          onSelectRegion={code => toggleFleetRegion(group, code)}
          canReorder={canReorder}
          onReorder={reorderRegions}
        />
      )}
    </div>
  );
}
