import { expect, it } from 'vitest';
import { forgetGlobeReturn, readGlobeReturn, rememberGlobeReturn, rememberNetworkOrigin, canReturnToNodeDetail } from './globeRosterReturn';

it('only restores the selected region on the original dashboard history entry', () => {
  rememberGlobeReturn('globe-page', 'node-2');
  expect(readGlobeReturn('new-page')).toBeNull();
  expect(readGlobeReturn('globe-page')).toBe('node-2');
  forgetGlobeReturn();
  expect(readGlobeReturn('globe-page')).toBeNull();
});

it('only goes back through the originating detail entry for the same node', () => {
  rememberNetworkOrigin('node-1', 'detail-key');
  const state = { fromNodeDetail: 'detail-key' };
  expect(canReturnToNodeDetail(state, 'node-2')).toBe(false);
  expect(canReturnToNodeDetail({}, 'node-1')).toBe(false);
  expect(canReturnToNodeDetail(state, 'node-1')).toBe(true);
});
