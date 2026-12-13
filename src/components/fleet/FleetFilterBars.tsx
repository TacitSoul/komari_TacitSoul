import { useCallback, useMemo } from 'react';
import { useIsIsland } from '@/hooks/useTheme';
import type { NodeWithStatus } from '@/services/api';
import { useHomeFilterOrder } from '@/matrix/hooks/useHomeFilterOrder';
import { useMediaQuery } from '@/matrix/hooks/useMediaQuery';
import type { ThemeSettingsState } from '@/matrix/hooks/useThemeSettings';
import {
  dedupeGroupLabels,
  getHomeGroupLabel,
  sortHomeGroupOptions,
} from '@/matrix/utils/homeNodes';
import { MOBILE_VIEWPORT_QUERY } from '@/matrix/utils/mediaQuery';
import { GroupTabs, FLEET_ALL } from './FilterTabs';
import '@/matrix/styles/filters.css';

/** Only configured node groups have tabs. No search or regional preferences. */
export function FleetFilterBars({ nodes, group, onChange, settings }: {
  nodes: NodeWithStatus[];
  group: string | null;
  onChange: (group: string | null) => void;
  settings: ThemeSettingsState;
}) {
  const order = useHomeFilterOrder();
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
    counts.set(FLEET_ALL, nodes.length);
    return counts;
  }, [island, nodes, settings.showGroupTabs]);
  const { reorder } = order;
  const reorderGroups = useCallback(
    (visibleOrder: string[]) => reorder({ field: 'homeGroupOrder', visibleOrder, availableOrder: groupOptions }),
    [reorder, groupOptions],
  );
  if (!settings.isReady || !settings.showGroupTabs || !groupOptions.length) return null;

  return (
    <div className="fleet-filter-bars">
      <span className="sr-only" role="status">{order.status}</span>
      {order.errorMessage && (
        <div className="home-filter-order-error" role="alert">{order.errorMessage}</div>
      )}
      <GroupTabs
        groups={groupOptions}
        counts={groupCounts}
        selectedGroup={group ?? FLEET_ALL}
        onSelectGroup={value => onChange(value === FLEET_ALL ? null : value)}
        canReorder={canReorder}
        onReorder={reorderGroups}
      />
    </div>
  );
}
