import { describe, expect, it } from 'vitest';
import { observeGlobeTransitions, type ConfirmedNodeStatus } from './globeTransitions';

const empty = new Map<string, ConfirmedNodeStatus>();
const node = (status: 'online' | 'offline' | 'unknown') => ({ uuid: 'n', name: 'Node', status });

describe('globe transitions', () => {
  it('does not narrate the initial list or repeat a confirmed state', () => {
    const first = observeGlobeTransitions(empty, [node('offline')]);
    expect(first.events).toEqual([]);
    expect(observeGlobeTransitions(first.confirmed, [node('offline')]).events).toEqual([]);
  });

  it('does not turn a missing sample into an outage or a recovery', () => {
    const baseline = observeGlobeTransitions(empty, [node('online')]);
    const gap = observeGlobeTransitions(baseline.confirmed, [node('unknown')]);
    expect(gap.events).toEqual([]);
    expect(observeGlobeTransitions(gap.confirmed, [node('online')]).events).toEqual([]);
  });

  it('announces a confirmed outage and recovery once, even with an unobserved sample in between', () => {
    const baseline = observeGlobeTransitions(empty, [node('online')]);
    const offline = observeGlobeTransitions(baseline.confirmed, [node('offline')]);
    expect(offline.events).toEqual([node('offline')]);
    const gap = observeGlobeTransitions(offline.confirmed, [node('unknown')]);
    const online = observeGlobeTransitions(gap.confirmed, [node('online')]);
    expect(online.events).toEqual([node('online')]);
    expect(observeGlobeTransitions(online.confirmed, [node('online')]).events).toEqual([]);
  });

  it('does not emit for a node re-added to the visible roster', () => {
    const offline = observeGlobeTransitions(empty, [node('offline')]);
    const removed = observeGlobeTransitions(offline.confirmed, []);
    expect(observeGlobeTransitions(removed.confirmed, [node('online')]).events).toEqual([]);
  });
});
