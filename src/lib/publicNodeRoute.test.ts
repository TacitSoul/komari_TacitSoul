import { describe, expect, it } from 'vitest';
import type { NodeWithStatus } from '@/services/api';
import { resolvePublicNodeRoute } from './publicNodeRoute';

describe('shared public node route resolution', () => {
  it('uses the screen-visible record and its masked name, without waiting for telemetry', () => {
    const node = { uuid: 'fixture', name: 'Masked node' } as NodeWithStatus;
    expect(resolvePublicNodeRoute('fixture', { nodes: [node], loading: true, rosterSource: 'cache' })).toEqual({ state: 'visible', node });
  });

  it('separates loading, unknown roster, and confirmed missing without exposing the raw route ID', () => {
    const state = { nodes: [], loading: false };
    expect(resolvePublicNodeRoute('private-path', { ...state, rosterSource: null })).toEqual({ state: 'loading' });
    expect(resolvePublicNodeRoute('private-path', { ...state, rosterSource: 'error' })).toEqual({ state: 'lookup' });
    expect(resolvePublicNodeRoute('private-path', { ...state, rosterSource: 'live' })).toEqual({ state: 'node' });
  });
});