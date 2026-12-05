import { Suspense, useState, useCallback, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { wsService } from '@/services/api';
import { ViewLoadingFallback } from '@/components/ViewLoadingFallback';
import { LazyLoadBoundary } from '@/components/LazyLoadBoundary';
import { useNodesContext } from '@/contexts/NodesContext';
import { homeViewPanelId, useViewMode, VIEW_MODES, type ViewMode } from '@/contexts/ViewModeContext';
import { ChartModal, GlobeView, NodeList, UptimeView } from '@/lib/lazyViews';

function DashboardPanels({ active, children }: { active: ViewMode; children: ReactNode }) {
  const { t } = useTranslation();
  return VIEW_MODES.map(mode => (
    <div key={mode} id={homeViewPanelId(mode)} role="tabpanel" aria-label={t(`view.${mode}`)}
      hidden={mode !== active} tabIndex={mode === active ? 0 : undefined}
      className="min-w-0 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2">
      {mode === active && children}
    </div>
  ));
}

export function Dashboard() {
  const { viewMode } = useViewMode();
  const [chartModal, setChartModal] = useState<{ uuid: string; name: string; tab?: 'ping' } | null>(null);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { nodes, loading, hubNodeUuid, rosterSource, refreshNodes } = useNodesContext();

  const handleViewCharts = useCallback((uuid: string, name: string) => {
    if (viewMode === 'globe') {
      setChartModal({ uuid, name });
    } else {
      navigate(`/node/${uuid}`);
    }
  }, [viewMode, navigate]);

  const handleOpenLatencyChart = useCallback((uuid: string, name: string) => {
    setChartModal({ uuid, name, tab: 'ping' });
  }, []);

  const rosterFailed = !loading && nodes.length === 0 && (rosterSource === 'error' || rosterSource === 'cache');
  const retry = () => { void refreshNodes(); wsService.send('get'); };
  if (rosterFailed || (loading && nodes.length === 0)) {
    return (
      <DashboardPanels active={viewMode}>
        <div data-telemetry-state={rosterFailed ? 'roster-error' : 'waiting'} className="rounded-lg border border-border bg-card px-4 py-4 text-sm text-foreground">
          <p role="status">{t(rosterFailed ? 'telemetry.rosterError' : 'telemetry.loadingRoster')}</p>
          {rosterFailed && <button type="button" className="mt-2 min-h-11 rounded-md border border-border px-3 text-primary focus-visible:ring-2 focus-visible:ring-ring" onClick={retry}>{t('action.retry')}</button>}
        </div>
      </DashboardPanels>
    );
  }

  return (
    <DashboardPanels active={viewMode}>
      <Suspense fallback={<ViewLoadingFallback />}>
        <div key={viewMode} className="min-w-0" data-dashboard-view={viewMode}>
          <LazyLoadBoundary>
            {viewMode === 'globe' ? (
              <GlobeView
                nodes={nodes}
                loading={loading}
                onViewCharts={handleViewCharts}
                hubNodeUuid={hubNodeUuid}
              />
            ) : viewMode === 'uptime' ? (
              <UptimeView nodes={nodes} />
            ) : (
              <NodeList
                nodes={nodes}
                fleetNodes={nodes}
                loading={loading}
                defaultView={viewMode === 'grid' ? 'grid' : viewMode === 'matrix' ? 'matrix' : 'table'}
                onOpenChart={handleOpenLatencyChart}
              />
            )}
          </LazyLoadBoundary>
        </div>
      </Suspense>

      {chartModal && (
        <LazyLoadBoundary onDismiss={() => setChartModal(null)}>
          <Suspense fallback={null}>
            <ChartModal
              nodeUuid={chartModal.uuid}
              nodeName={chartModal.name}
              initialTab={chartModal.tab}
              onClose={() => setChartModal(null)}
            />
          </Suspense>
        </LazyLoadBoundary>
      )}
    </DashboardPanels>
  );
}