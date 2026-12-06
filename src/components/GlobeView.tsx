import { useState, useEffect, useRef, useCallback, memo } from 'react';
import { useTranslation } from 'react-i18next';
import { isResourceCritical } from '@/lib/globeFleetStats';
import { useLocation } from 'react-router-dom';
import { readGlobeRoster } from '@/lib/globeRosterReturn';
import { DotGlobe } from '@/components/globe/DotGlobe';
import { earthSpinFps } from '@/components/earth/earthPerformance';
import { Sidebar } from '@/components/Sidebar';
import { MobileFleetSheet } from '@/components/MobileFleetSheet';
import { HudSpinner } from './HudSpinner';
import { GlobeStageNotices } from './GlobeStageNotices';
import { GlobeTelemetryFeed } from './GlobeTelemetryFeed';
import { useTheme } from '@/hooks/useTheme';
import type { VisualTheme } from '@/hooks/useTheme';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useIsMobile } from '@/hooks/useIsMobile';
import { cn } from '@/lib/utils';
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

  // The page no longer has a visitor rotation switch. Follow the admin's live
  // mode instead of an obsolete localStorage override that cannot be reset here.
  const autoRotate = configLoaded && themeConfig.globe_mode !== 'static';
  const globeAutoSpinFps = autoRotate ? earthSpinFps(themeConfig.globe_marker_style) : 0;

  // Feed enabled on themes with HUD aesthetic. Clean theme stays minimal.
  const showFeed = resolvedTheme === 'deepspace';

  /* Threats list — top-3 nodes either spiking CPU or starving RAM.
   * Single-pass scan with early exit; small N, microsecond cost. Not
   * memoised because the result is only consumed inline in this render's
   * JSX (no memoed child receives it as a prop), so reference stability
   * wouldn't buy us anything. */
  const threats: NodeWithStatus[] = [];
  for (const n of nodes) {
    if (isResourceCritical(n)) {
      threats.push(n);
      if (threats.length >= 3) break;
    }
  }

  return (
    // Mobile (<lg): single column, globe stage owns full height; the
    // fleet panel rides on top as a bottom sheet. Desktop (lg+): the
    // original two-column row with a 22rem fixed-width sidebar.
    //
    // Height: use 100dvh on mobile so iOS Safari's address-bar collapse
    // doesn't cause layout jumps, and subtract the visible header (~9 +
    // mobile row 2 ~10 = ~76px) + footer (~36px) + main vertical padding
    // (~40px). Desktop preserves the original 100vh-based formula.
    <div
      className={cn(
        'globe-monitor-layout relative z-10 flex flex-col lg:flex-row gap-4 lg:gap-5 w-full',
        'h-[calc(100dvh-9.5rem)] sm:h-[calc(100dvh-10.5rem)] lg:h-[calc(100vh-theme(spacing.12)-theme(spacing.9)-3rem)]',
      )}
    >
      {/* Globe column — Stage with exception notices + Bottom feed */}
      {/* `min-w-0` is critical: stops nowrap children (telemetry feed)
          from inflating this flex item's intrinsic width and breaking layout. */}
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
          {/* All static decoration (ambient, radar, cardinals, sector label,
              frame counter) is grouped in a memoed sub-component so the WS
              tick that mints a new `nodes` array doesn't cause React to
              re-evaluate ~15 div elements + className concat + style
              objects every 2s. They depend only on theme + locale. */}
          <StageChrome theme={resolvedTheme} autoSpinFps={globeAutoSpinFps} />
          </div>

          {/* Exception notices and threats occupy separate corners.
              Pulses are staggered by index so the four red elements (header
              dot + up to three rows) read as a rolling wave instead of a
              single synchronised blink. Same period, different phase. */}
          <GlobeStageNotices
            nodes={nodes}
            loading={loading || !configLoaded}
            threatDetails={threats.length > 0 ? (
              <>
                <div className="text-xs font-mono text-destructive/75 uppercase tracking-[0.22em] mb-1.5 flex items-center gap-2 justify-end">
                  <span className="w-1.5 h-1.5 rounded-full bg-destructive motion-safe:animate-pulse" />
                  {t('hud.activeThreats')}
                </div>
                <div className="space-y-1">
                  {threats.map((node, i) => {
                    const tag = node.name.length > 12
                      ? `${node.name.slice(0, 11)}…`
                      : node.name;
                    return (
                      <div
                        key={node.uuid}
                        className="text-xxs font-mono text-destructive/70 flex flex-wrap gap-x-2 gap-y-0.5 items-center justify-end"
                      >
                        <span
                          className="motion-safe:animate-pulse"
                          style={{ animationDelay: `${(i + 1) * 0.2}s` }}
                        >
                          {t('hud.criticalLoad')}{' << '}
                        </span>
                        <span className="bg-destructive/10 px-1.5 py-0.5 border border-destructive/30">
                          {tag}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : null}
          />

          {/* Dot globe (cobe globe) with flags, country outlines and arcs — mounted once
              the theme settings are in, so marker style and rotation are right from the first frame. */}
          {configLoaded ? (
            <DotGlobe
              nodes={nodes}
              theme={resolvedTheme}
              selectedNodeId={selectedNodeId}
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

          {/* Loading overlay — letterspacing matches the rest of the stage
              chrome (sector label, threats, frame counter all at 0.22em) so
              the loading state doesn't read as a different typographic
              system from the panels it sits between. */}
          {loading && nodes.length === 0 && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-background/30 backdrop-blur-sm">
              <HudSpinner size="lg" />
              <div className="text-xs font-mono text-primary/60 uppercase tracking-[0.22em]">
                {t('telemetry.acquiring')}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Telemetry Feed — hidden on mobile so the bottom-sheet
             handle isn't competing with another small chrome strip for the
             user's eye. Desktop keeps the feed for ambience. */}
        <div className="hidden lg:block shrink-0">
          <GlobeTelemetryFeed nodes={nodes} enabled={showFeed} />
        </div>
      </div>

      {/* Sidebar — desktop right column */}
      <Sidebar
        nodes={nodes}
        loading={loading}
        selectedNodeId={selectedNodeId}
        onSelectNode={selectFromList}
        onViewCharts={onViewCharts}
        className="hidden lg:flex w-full lg:w-[22rem] h-full shrink-0"
      />

      {/* Mobile fleet — bottom sheet overlay (handled inside MobileFleetSheet
          which is `lg:hidden` itself). The Sidebar below is reused verbatim
          inside the sheet, so the list/detail logic stays in one place. */}
      {isMobile && (
        <MobileFleetSheet nodes={nodes} selectedNodeId={mobileSelectedNodeId} onClearSelection={clearSelection}
          initiallyOpen={!!readGlobeRoster(homeKey, true)}>
          <Sidebar
            nodes={nodes}
            loading={loading}
            selectedNodeId={mobileSelectedNodeId}
            onSelectNode={selectFromList}
            onViewCharts={onViewCharts}
            className="h-full"
            mobileSheet
          />
        </MobileFleetSheet>
      )}
    </div>
  );
}

/* ─────────── Static stage decoration ───────────
 * The DeepSpace ambient layers, radar background, cardinal markers,
 * and frame counter are driven by the existing theme and rotation state.
 * Pulled into a memoed sub-component so the every-2s
 * WS tick — which mutates `nodes` and thus re-renders `GlobeView` — doesn't
 * re-evaluate ~15 div elements with new className strings and style objects
 * just to produce the same DOM. React.memo with default shallow compare is
 * fine: `theme` is a primitive and `t` is stable for the session (only
 * changes on language switch).
 */
interface StageChromeProps {
  theme: VisualTheme;
  autoSpinFps: number;
}

const StageChrome = memo(function StageChrome({ theme, autoSpinFps }: StageChromeProps) {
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

      {/* Existing frame counter; no extra fictional sector label. */}
      <FrameCounter fps={autoSpinFps} />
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
          className={`absolute ${pos} text-xxs font-mono text-primary/40 tracking-[0.3em]`}
        >
          {label}
        </span>
      ))}
    </div>
  );
});

/* ─────────── Fake frame counter (mission-control flair) ───────────
 * Updates 1×/s. Originally used setState which forced a per-second
 * re-render of GlobeView. Now writes directly into a span via ref so
 * the React tree is untouched on tick. Also pauses while page hidden. */
const FrameCounter = memo(function FrameCounter({ fps }: { fps: number }) {
  const frameRef = useRef<HTMLSpanElement>(null);
  const startRef = useRef(Date.now());
  useEffect(() => {
    const tick = () => {
      const el = frameRef.current;
      if (!el) return;
      const frame = Math.floor((Date.now() - startRef.current) / 1000) * fps;
      el.textContent = `FRAME ${String(frame).padStart(6, '0')}`;
    };
    tick();
    let id: ReturnType<typeof setInterval> | null = null;
    const start = () => { if (id == null) id = setInterval(tick, 1000); };
    const stop = () => { if (id != null) { clearInterval(id); id = null; } };
    const onVis = () => {
      if (document.hidden) {
        stop();
      } else {
        tick();
        start();
      }
    };
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVis);
    return () => { stop(); document.removeEventListener('visibilitychange', onVis); };
  }, [fps]);
  return (
    <div className="globe-frame-counter absolute bottom-3 right-3 z-20 hidden pointer-events-none text-right text-xxs font-mono text-primary/40 uppercase tracking-[0.22em] lg:block">
      <span ref={frameRef} className="font-metric tracking-normal normal-case">FRAME 000000</span>
      <span className="mx-1.5 text-primary/25">·</span>
      <span className="font-metric tracking-normal normal-case">{fps}FPS</span>
    </div>
  );
});