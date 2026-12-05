import { createContext, useContext } from 'react';
import { safeStorage } from '@/lib/safeStorage';

export type ViewMode = 'globe' | 'grid' | 'matrix' | 'table' | 'uptime';

/** Display order of the views (header switcher, settings). */
export const VIEW_MODES: readonly ViewMode[] = ['globe', 'matrix', 'grid', 'table', 'uptime'];

export const homeViewPanelId = (mode: ViewMode) => `home-view-panel-${mode}`;

/** Warm Vite async chunks on hover, on a best-effort basis when offline. */
export function prefetchDashboardView(mode: ViewMode) {
  switch (mode) {
    case 'globe':
      void import('@/components/GlobeView').catch(() => {});
      break;
    case 'uptime':
      void import('@/components/UptimeView').catch(() => {});
      break;
    case 'grid':
    case 'table':
      void import('@/components/NodeList').catch(() => {});
      break;
    case 'matrix':
      void import('@/components/NodeList').catch(() => {});
      void import('@/matrix/MatrixGrid').catch(() => {});
      break;
    default:
      break;
  }
}

export function readPreferredViewMode(): ViewMode | null {
  const saved = safeStorage.get('nodeViewMode');
  return saved && (VIEW_MODES as readonly string[]).includes(saved) ? saved as ViewMode : null;
}

export function getInitialViewMode(): ViewMode {
  return readPreferredViewMode() ?? 'globe';
}

export type DashboardViewSettings = {
  default_view: ViewMode;
  enable_globe: boolean;
  enable_uptime: boolean;
  enable_matrix: boolean;
};

export function isDashboardViewEnabled(mode: ViewMode, settings: DashboardViewSettings): boolean {
  if (mode === 'globe') return settings.enable_globe;
  if (mode === 'uptime') return settings.enable_uptime;
  if (mode === 'matrix') return settings.enable_matrix;
  return true;
}

export function resolveDashboardView(preferred: ViewMode | null, settings: DashboardViewSettings): ViewMode {
  if (preferred && isDashboardViewEnabled(preferred, settings)) return preferred;
  return isDashboardViewEnabled(settings.default_view, settings) ? settings.default_view : 'grid';
}

export interface ViewModeContextType {
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
}

export const ViewModeContext = createContext<ViewModeContextType>({
  viewMode: 'globe',
  setViewMode: () => {},
});

export function useViewMode() {
  return useContext(ViewModeContext);
}
