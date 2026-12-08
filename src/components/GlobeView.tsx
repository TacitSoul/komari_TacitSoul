import { useState, useCallback, memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { readGlobeRoster } from '@/lib/globeRosterReturn';
import { DotGlobe } from '@/components/globe/DotGlobe';
import { DesktopGlobeRoster } from '@/components/globe/DesktopGlobeRoster';
import { Sidebar } from '@/components/Sidebar';
import { MobileFleetSheet } from '@/components/MobileFleetSheet';
import { HudSpinner } from './HudSpinner';
import { GlobeCriticalNotices, GlobeStageNotices } from './GlobeStageNotices';
import { useTheme } from '@/hooks/useTheme';
import type { VisualTheme } from '@/hooks/useTheme';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useIsMobile } from '@/hooks/useIsMobile';
import type { NodeWithStatus } from '@/services/api';
import './fleet/mobile-fleet-layout.css';

interface GlobeViewProps {
  nodes: NodeWithStatus[];
  loading?: boolean;
  onViewCharts: (uuid: string, name: string) => void;
  /** UUID of the hub node configured via `theme_settings.globe_hub_node`.
   *  Forwarded to the Globe component so it can draw hub-and-spoke arcs.
   *  `null` (the default) disables arcs. */
  hubNodeUuid?: string | null;
}

export function GlobeView({ nodes, loading = false, onViewCharts, hubNodeUuid = null }: GlobeViewProps) {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const { themeConfig, loaded: configLoaded } = useAppConfig();
  const isMobile = useIsMobile(1024); // < lg → mobile/tablet portrait
  const { key: homeKey } = useLocation();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [locateTick, setLocateTick] = useState(0);
  /** Globe taps show a region card without selecting a row in the mobile roster. */
  const [selectedFromGlobe, setSelectedFromGlobe] = useState(false);
  const mobileSelectedNodeId = selectedFromGlobe ? null : selectedNodeId;
  const clearSelection = useCallback(() => setSelectedNodeId(null), []);
  const selectFromGlobe = useCallback((uuid: string) => {
    setSelectedFromGlobe(true);
    setSelectedNodeId(uuid);
  }, []);
  const selectFromList = useCallback((uuid: string | null) => {
    setSelectedFromGlobe(false);
    setSelectedNodeId(uuid);
  }, []);
  const locateFromDesktop = useCallback((uuid: string) => {
    selectFromGlobe(uuid);
    // Choosing an already-selected node should still recenter after a drag.
    setLocateTick(tick => tick + 1);
  }, [selectFromGlobe]);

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
          <GlobeStageNotices nodes={nodes} loading={loading || !configLoaded} />
          {!isMobile && <DesktopGlobeRoster key={homeKey} nodes={nodes} loading={loading} selectedNodeId={selectedNodeId} onLocate={locateFromDesktop} />}

          {/* Dot globe (cobe globe) with flags, country outlines and arcs — mounted once
              the theme settings are in, so marker style and rotation are right from the first frame. */}
          {configLoaded ? (
            <DotGlobe
              nodes={nodes}
              theme={resolvedTheme}
              selectedNodeId={selectedNodeId}
              locateTick={locateTick}
              showDetailLink={!isMobile}
              onSelectNode={selectFromGlobe}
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

      {/* Keep the mobile bottom sheet and its list/detail flow intact. */}
      {isMobile && (
        <MobileFleetSheet nodes={nodes} selectedNodeId={mobileSelectedNodeId} onClearSelection={clearSelection}
          initiallyOpen={!!readGlobeRoster(homeKey, true)} openNotice={<GlobeCriticalNotices nodes={nodes} />}>
          <Sidebar
            nodes={nodes}
            loading={loading}
            selectedNodeId={mobileSelectedNodeId}
            onSelectNode={selectFromList}
            onViewCharts={onViewCharts}
            className="flex-1"
            mobileSheet
          />
        </MobileFleetSheet>
      )}
    </div>
  );
}

/** Static background and compass marks don't need to update on samples. */
const StageChrome = memo(function StageChrome({ theme }: { theme: VisualTheme }) {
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
