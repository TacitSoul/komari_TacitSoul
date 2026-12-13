import { useTranslation } from 'react-i18next';
import { SortableFilterRow } from '@/matrix/components/ui/SortableFilterRow';
export const FLEET_ALL = '__all__';

export function GroupTabs({
  groups,
  counts,
  selectedGroup,
  onSelectGroup,
  canReorder,
  onReorder,
}: {
  groups: string[];
  counts?: ReadonlyMap<string, number>;
  selectedGroup: string;
  onSelectGroup: (group: string) => void;
  canReorder: boolean;
  onReorder: (order: string[]) => void;
}) {
  const { t } = useTranslation();
  return (
    <SortableFilterRow
      items={groups}
      selected={selectedGroup}
      onSelect={onSelectGroup}
      className="home-group-tabs"
      label={t('fleetFilter.groups')}
      revealSelection
      canReorder={canReorder}
      onReorder={onReorder}
      renderItem={(group) => (
        <>
          <span className="home-group-tab-label">{group}</span>
          {counts && <span className="island-group-count">{counts.get(group)}</span>}
        </>
      )}
      leadingContent={
        <button
          type="button"
          aria-pressed={selectedGroup === FLEET_ALL}
          data-active={selectedGroup === FLEET_ALL ? 'true' : 'false'}
          onClick={() => onSelectGroup(FLEET_ALL)}
        >
          {t('fleetFilter.all')}
          {counts && <span className="island-group-count">{counts.get(FLEET_ALL)}</span>}
        </button>
      }
    />
  );
}
