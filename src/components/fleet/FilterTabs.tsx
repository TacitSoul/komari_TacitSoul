import { useTranslation } from 'react-i18next';
import { Flag } from '@/matrix/components/ui/Flag';
import { SortableFilterRow } from '@/matrix/components/ui/SortableFilterRow';
import { HOME_ALL_GROUP, type HomeRegionOption } from '@/matrix/utils/homeNodes';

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
          aria-pressed={selectedGroup === HOME_ALL_GROUP}
          data-active={selectedGroup === HOME_ALL_GROUP ? 'true' : 'false'}
          onClick={() => onSelectGroup(HOME_ALL_GROUP)}
        >
          {t('fleetFilter.all')}
          {counts && <span className="island-group-count">{counts.get(HOME_ALL_GROUP)}</span>}
        </button>
      }
    />
  );
}

export function RegionTabs({ regions, selectedRegion, onSelectRegion, canReorder, onReorder }: {
  regions: HomeRegionOption[];
  selectedRegion: string;
  onSelectRegion: (region: string) => void;
  canReorder: boolean;
  onReorder: (order: string[]) => void;
}) {
  const { t } = useTranslation();
  const counts = new Map(regions.map(({ code, count }) => [code, count]));
  return (
    <section className="home-region-bar" aria-label={t('fleetFilter.regions')}>
      <SortableFilterRow
        items={regions.map(({ code }) => code)}
        selected={selectedRegion}
        onSelect={onSelectRegion}
        className="home-region-chips"
        itemClassName="home-region-chip"
        revealSelection
        label={t('fleetFilter.regions')}
        canReorder={canReorder}
        onReorder={onReorder}
        renderItem={code => (
          <>
            <Flag region={code} size={14} />
            <span className="home-region-chip-code">{code}</span>
            <span className="home-region-chip-count">{counts.get(code)}</span>
          </>
        )}
      />
    </section>
  );
}
