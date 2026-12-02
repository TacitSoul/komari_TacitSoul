import { memo, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, WifiOff } from 'lucide-react';
import type { NodeWithStatus } from '@/services/api';
import { computeGlobeFleetStats } from '@/lib/globeFleetStats';
import { countUnmappedNodes } from '@/components/earth/earthRegions';

interface GlobeStageNoticesProps {
  nodes: NodeWithStatus[];
  loading?: boolean;
  threatDetails?: ReactNode;
}

/** Exception-only overlay. Healthy nodes leave the stage free of extra chrome. */
export const GlobeStageNotices = memo(function GlobeStageNotices({
  nodes,
  loading = false,
  threatDetails,
}: GlobeStageNoticesProps) {
  const { t } = useTranslation();
  const stats = useMemo(() => computeGlobeFleetStats(nodes), [nodes]);
  const unmappedCount = useMemo(() => countUnmappedNodes(nodes), [nodes]);
  return (
    <div className="globe-stage-overlay">
      <div className="globe-stage-notices" role="status" aria-live="polite" aria-atomic="true">
        {unmappedCount > 0 && (
          <span className="globe-stage-notice is-unmapped">
            {t('hud.overviewUnmapped', { count: unmappedCount })}
          </span>
        )}
        {stats.offline > 0 && (
          <span className="globe-stage-notice is-offline">
            <WifiOff className="size-3" aria-hidden />
            {t('hud.overviewOffline', { count: stats.offline })}
          </span>
        )}
        {stats.critical > 0 && (
          <span className="globe-stage-notice is-critical">
            <AlertTriangle className="size-3" aria-hidden />
            {t('hud.overviewCritical', { count: stats.critical })}
          </span>
        )}
        {!loading && nodes.length === 0 && (
          <span className="globe-stage-notice is-empty">{t('hud.overviewEmpty')}</span>
        )}
      </div>

      {threatDetails && <div className="globe-stage-threats">{threatDetails}</div>}
    </div>
  );
});
