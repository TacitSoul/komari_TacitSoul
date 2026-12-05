import { expect, it } from 'vitest';
import { resolveDashboardView } from '@/contexts/ViewModeContext';

const config = { default_view: 'matrix', enable_globe: true, enable_uptime: true, enable_matrix: true } as const;

it('prefers an available saved view, otherwise the server default', () => {
  expect(resolveDashboardView('table', config)).toBe('table');
  expect(resolveDashboardView(null, config)).toBe('matrix');
  expect(resolveDashboardView('globe', { ...config, enable_globe: false })).toBe('matrix');
  expect(resolveDashboardView(null, { ...config, enable_matrix: false })).toBe('grid');
});
