import { useState, useCallback, memo } from 'react';
import { useTranslation } from 'react-i18next';
import { DotGlobe } from '@/components/globe/DotGlobe';
import { HudSpinner } from './HudSpinner';
import { GlobeStageNotices } from './GlobeStageNotices';
import { nodeRegionCode } from './earth/earthRegions';
import { useTheme } from '@/hooks/useTheme';
import type { VisualTheme } from '@/hooks/useTheme';
import { useAppConfig } from '@/hooks/useAppConfig';
import type { NodeWithStatus } from '@/services/api';

interface GlobeViewProps {
  nodes: NodeWithStatus[];
  loading?: boolean;
  /** UUID of the hub node configured via `theme_settings.globe_hub_node`.
   *  Forwarded to the Globe component so it can draw hub-and-spoke arcs.
   *  `null` (the default) disables arcs. */
  hubNodeUuid?: string | null;
}

export function GlobeView({ nodes, loading = false, hubNodeUuid = null }: GlobeViewProps) {
  const { t } = useTranslation();
  const { resolvedTheme, appearance } = useTheme();
  const { themeConfig, loaded: configLoaded } = useAppConfig();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const clearSelection = useCallback(() => setSelectedNodeId(null), []);

  // The page no longer has a visitor rotation switch. Follow the admin's live
  // mode instead of an obsolete localStorage override that cannot be reset here.
  const autoRotate = configLoaded && themeConfig.globe_mode !== 'static';
  return (
    <div className="globe-monitor-layout relative z-10 flex min-w-0 flex-col w-full">
      <div className="globe-monitor-column flex-1 min-w-0 flex flex-col min-h-0 relative hud-corners z-30">
        <span className="corner-bottom" />

        {/* Stage: exception notices never consume layout height. */}
        <div
          className="globe-stage relative flex-1 min-w-0 min-h-0 flex items-center justify-center overflow-hidden focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]"
          tabIndex={-1}
          role="region"
          aria-label={t('hud.overviewTitle')}
        >
          <div className="globe-stage-decor absolute inset-0 pointer-events-none" aria-hidden>
            <StageChrome theme={resolvedTheme} />
          </div>
          {/* Island uses the pins as status indicators. Explain an empty map
              only when no region can be displayed. */}
          {(resolvedTheme !== 'island' || !nodes.some(nodeRegionCode)) && (
            <GlobeStageNotices nodes={nodes} loading={loading || !configLoaded} />
          )}

          {/* The globe with flags, country outlines and arcs — mounted once
              the theme settings are in, so marker style and rotation are right from the first frame. */}
          {configLoaded ? (
            <DotGlobe
              nodes={nodes}
              theme={resolvedTheme}
              appearance={appearance}
              selectedNodeId={selectedNodeId}
              onSelectNode={setSelectedNodeId}
              onClearSelection={clearSelection}
              hubNodeUuid={hubNodeUuid}
              respectReducedMotion={themeConfig.globe_respect_reduced_motion}
              autoRotate={autoRotate}
              markerStyle={themeConfig.globe_marker_style}
            />
          ) : (
            <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
              <HudSpinner size="lg" />
            </div>
          )}

          {loading && nodes.length === 0 && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-background/30 backdrop-blur-sm">
              <HudSpinner size="lg" />
              <div className="text-xs font-mono text-primary uppercase tracking-[0.22em]">
                {t('telemetry.acquiring')}
              </div>
            </div>
          )}
        </div>
      </div>


    </div>
  );
}

/** Static background and compass marks don't need to update on samples. */
const StageChrome = memo(function StageChrome({ theme }: { theme: VisualTheme }) {
  if (theme === 'island') return null;
  return (
    <>
      {/* DeepSpace ambient */}
      {theme === 'deepspace' && (
        <>
          <div className="deepspace-nebula" />
          <div className="deepspace-grid" />
          <div className="deepspace-circles" style={{ width: '90%', height: '90%' }} />
          <div
            className="deepspace-circles"
            style={{ width: '70%', height: '70%', animationDelay: '-5s' }}
          />
        </>
      )}

      {/* Cardinal markers — N / E / S / W */}
      <CardinalMarkers />

    </>
  );
});

/* ─────────── Cardinal markers (N/E/S/W) ─────────── */
const CARDINALS = [
  { label: 'N', pos: 'top-2 left-1/2 -translate-x-1/2' },
  { label: 'S', pos: 'bottom-2 left-1/2 -translate-x-1/2' },
  { label: 'W', pos: 'left-2 top-1/2 -translate-y-1/2' },
  { label: 'E', pos: 'right-2 top-1/2 -translate-y-1/2' },
] as const;

const CardinalMarkers = memo(function CardinalMarkers() {
  return (
    <div className="absolute inset-0 pointer-events-none z-10 hidden sm:block">
      {CARDINALS.map(({ label, pos }) => (
        <span
          key={label}
          className={`absolute ${pos} text-xxs font-mono text-muted-foreground tracking-[0.3em]`}
        >
          {label}
        </span>
      ))}
    </div>
  );
});
