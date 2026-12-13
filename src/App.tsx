import { lazy, Suspense, useState, useEffect, useCallback, useMemo } from 'react';
import { Routes, Route, useMatch, useParams } from 'react-router-dom';
import { EffectsOverlay } from '@/components/EffectsOverlay';
import { Starfield } from '@/components/Starfield';
import { AppHeader } from '@/components/layout/AppHeader';
import { AppFooter } from '@/components/layout/AppFooter';
import { PageTitle } from '@/components/layout/PageTitle';
import { NodesContext } from '@/contexts/NodesContext';
import {
  ViewModeContext,
  readPreferredViewMode,
  resolveDashboardView,
  type ViewMode,
} from '@/contexts/ViewModeContext';
import { useNodes } from '@/hooks/useNodes';
import { useEffects } from '@/hooks/useEffects';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useTheme } from '@/hooks/useTheme';
import { useIslandScene } from '@/hooks/useIslandScene';
import { usePrivacyMode } from '@/hooks/usePrivacyMode';
import { useSiteMeta } from '@/hooks/useSiteMeta';
import { useFleetSummary } from '@/hooks/useFleetSummary';
import { SAMPLE_FRESH_MS, samplePhase, projectNodeSample } from '@/lib/liveTelemetry';
import { statusClockNow } from '@/lib/statusClock';
import { useNodeRouteFocus } from '@/hooks/useNodeRouteFocus';
import { safeStorage } from '@/lib/safeStorage';
import { Dashboard } from '@/pages/Dashboard';
import { ViewLoadingFallback } from '@/components/ViewLoadingFallback';
import { NodeDetailPage } from '@/pages/NodeDetailPage';
import { NodeNetworkPage } from '@/pages/NodeNetworkPage';
import { RequireVisibleNode, RouteNotice } from '@/pages/RouteNotice';

const ThemeSettingsPage = lazy(() => import('@/pages/settings/ThemeSettingsPage'));

function PublicNodeRoute({ network = false, onBack }: { network?: boolean; onBack?: () => void }) {
  const { uuid } = useParams<{ uuid: string }>();
  return <RequireVisibleNode uuid={uuid}>{network ? <NodeNetworkPage /> : <NodeDetailPage onBack={onBack} />}</RequireVisibleNode>;
}

function App() {
  const { mainRef, rememberOrigin, returnToDashboard } = useNodeRouteFocus();
  const isDashboard = Boolean(useMatch('/'));
  const [preferredView, setPreferredView] = useState(readPreferredViewMode);

  const { nodes, loading, refreshNodes, rosterSource, sample } = useNodes();
  const [expiryTick, setExpiryTick] = useState(0);
  const clockNow = statusClockNow();
  useEffect(() => {
    const now = statusClockNow();
    const candidates = [sample, ...sample.nodeSamples.values()].filter(s => samplePhase(s, now) === 'fresh');
    if (!candidates.length) return;
    const next = candidates.reduce((soonest, s) => Math.min(soonest, s.at + SAMPLE_FRESH_MS), Infinity);
    const timeout = setTimeout(() => setExpiryTick(n => n + 1), Math.max(1, next - now + 1));
    return () => clearTimeout(timeout);
  }, [sample, expiryTick]);
  const telemetry = samplePhase(sample, clockNow);
  const { activeEffects } = useEffects();
  const appConfig = useAppConfig();
  const { setDefaultTheme } = useTheme();
  const { maskNodes, setDefaultPrivacyMode } = usePrivacyMode();
  const { siteName, siteDescription, version } = useSiteMeta();

  const { themeConfig } = appConfig;
  useIslandScene(themeConfig);
  const viewMode = resolveDashboardView(preferredView, themeConfig);
  // Keep the page logo in sync with Komari's administrator-uploaded favicon.
  const logoSrc = '/favicon.ico?v=1.0.7-rc.19';

  useEffect(() => {
    if (!appConfig.loaded) return;
    setDefaultTheme(themeConfig.default_theme, themeConfig.default_tone);
  }, [appConfig.loaded, themeConfig.default_theme, themeConfig.default_tone, setDefaultTheme]);

  useEffect(() => {
    if (!appConfig.loaded) return;
    setDefaultPrivacyMode(themeConfig.enable_privacy_mode);
  }, [appConfig.loaded, themeConfig.enable_privacy_mode, setDefaultPrivacyMode]);

  const maskedNodes = useMemo(() => {
    const now = statusClockNow();
    return maskNodes(nodes.map(node => projectNodeSample(node, sample.nodeSamples.get(node.uuid), now)));
  // expiryTick is also invalidation when the transport stops; no new node object arrives then.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maskNodes, nodes, sample.nodeSamples, expiryTick]);

  const hubNodeUuid = useMemo<string | null>(() => {
    const target = themeConfig.globe_hub_node?.trim().toLowerCase();
    if (!target) return null;
    const match = nodes.find(n => n.name.trim().toLowerCase() === target);
    return match?.uuid ?? null;
  }, [nodes, themeConfig.globe_hub_node]);

  const handleSetViewMode = useCallback((mode: ViewMode) => {
    setPreferredView(mode);
    safeStorage.set('nodeViewMode', mode);
  }, []);



  const { currentRates, avgCpu, cpuSampled, hasCriticalNode } = useFleetSummary(maskedNodes);
  const showFooterMetaOnMobile = Boolean(appConfig.isLoggedIn && version);

  const nodesContextValue = useMemo(
    () => ({ nodes: maskedNodes, loading, refreshNodes, rosterSource, telemetry, sampledAt: sample.unverifiable ? undefined : sample.at, sampledIds: sample.ids, hubNodeUuid }),
    [maskedNodes, loading, refreshNodes, rosterSource, telemetry, sample.at, sample.unverifiable, sample.ids, hubNodeUuid],
  );

  const viewModeContextValue = useMemo(
    () => ({ viewMode, setViewMode: handleSetViewMode }),
    [viewMode, handleSetViewMode],
  );

  return (
    <NodesContext.Provider value={nodesContextValue}>
        <PageTitle siteName={siteName} />
        <ViewModeContext.Provider value={viewModeContextValue}>
          <div className="min-h-dvh flex flex-col text-foreground">
            <AppHeader
              siteName={siteName}
              siteDescription={siteDescription}
              logoSrc={logoSrc}
              hasCriticalNode={telemetry === 'fresh' && hasCriticalNode}
            />

            <main ref={mainRef} onFocusCapture={rememberOrigin} onClickCapture={rememberOrigin} className="flex-1 container mx-auto px-3 sm:px-4 py-5 sm:py-7">
              <Routes>
                <Route path="/" element={appConfig.loaded ? <><h1 className="sr-only">{siteName}</h1><Dashboard /></> : <ViewLoadingFallback />} />
                <Route path="/node/:uuid" element={<PublicNodeRoute onBack={returnToDashboard} />} />
                <Route path="/node/:uuid/network" element={<PublicNodeRoute network />} />
                <Route
                  path="/theme-settings"
                  element={
                    <Suspense fallback={null}>
                      <ThemeSettingsPage />
                    </Suspense>
                  }
                />
                <Route path="*" element={<RouteNotice />} />
              </Routes>
            </main>

            <AppFooter
              fleetMetrics={isDashboard && telemetry === 'fresh' ? {
                avgCpu: cpuSampled > 0 ? avgCpu : null,
                up: currentRates.up,
                down: currentRates.down,
              } : undefined}
              version={version}
              customFooter={themeConfig.custom_footer}
              hideCredit={themeConfig.hide_footer_credit}
              showFooterMetaOnMobile={showFooterMetaOnMobile}
            />

            <Starfield />
            <EffectsOverlay activeEffects={activeEffects} />
          </div>
        </ViewModeContext.Provider>
    </NodesContext.Provider>
  );
}

export default App;
