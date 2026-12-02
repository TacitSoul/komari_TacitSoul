import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { offlineCache } from '@/lib/offlineCache';
import { rpc2Client } from '@/lib/rpc2';
import { WebSocketService } from './api';

vi.mock('@/lib/rpc2', () => ({ rpc2Client: { state: 'connected', call: vi.fn() } }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

const snapshot = (cpu: number) => ({ a: { online: true, cpu, time: '2026-01-01T00:00:00Z' } });
const rpc = vi.mocked(rpc2Client.call);

beforeEach(() => {
  rpc.mockReset();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('live status polling', () => {
  it('skips overlapping ticks but accepts a new snapshot on the next free tick', async () => {
    const slow = deferred<unknown>();
    rpc.mockReturnValueOnce(slow.promise).mockResolvedValue(snapshot(20));
    const service = new WebSocketService();
    const listener = vi.fn();
    service.subscribe(listener);

    service.send('get');
    service.send('get');
    expect(rpc).toHaveBeenCalledTimes(1);
    slow.resolve(snapshot(10));
    await vi.advanceTimersByTimeAsync(0);
    expect(service.getNodeData('a')?.cpu.usage).toBe(10);

    service.send('get');
    await vi.advanceTimersByTimeAsync(0);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(service.getNodeData('a')?.cpu.usage).toBe(20);
  });

  it('publishes the new session even when the previous poll finishes after reconnect', async () => {
    const stale = deferred<unknown>();
    const current = deferred<unknown>();
    rpc.mockReturnValueOnce(stale.promise).mockReturnValueOnce(current.promise);
    const service = new WebSocketService();
    const delivered: number[] = [];
    service.subscribe(({ data }) => delivered.push(data.a.cpu.usage));

    service.send('get');
    service.disconnect();
    service.connect();
    current.resolve(snapshot(20));
    await vi.advanceTimersByTimeAsync(0);
    stale.resolve(snapshot(10)); // A transport may already have buffered this response.
    await vi.advanceTimersByTimeAsync(0);

    expect(delivered).toEqual([20]);
    expect(service.getNodeData('a')?.cpu.usage).toBe(20);
  });

  it('keeps the last live snapshot during reconnect when disk writes have been throttled', async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('window', { localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    } });
    offlineCache.clear();
    rpc.mockResolvedValueOnce(snapshot(10)).mockResolvedValueOnce(snapshot(20));
    const service = new WebSocketService();
    service.send('get');
    await vi.advanceTimersByTimeAsync(2_000);
    service.send('get');
    await vi.advanceTimersByTimeAsync(0);
    const liveAt = service.getLastUpdatedAt();
    expect(offlineCache.getStatuses()?.data.data.a.cpu.usage).toBe(10);

    service.disconnect();
    service.connect();
    expect(service.getNodeData('a')?.cpu.usage).toBe(20);
    expect(service.getLastUpdatedAt()).toBe(liveAt);
    const coldStart = new WebSocketService();
    coldStart.connect();
    expect(coldStart.getNodeData('a')?.cpu.usage).toBe(10);
  });

  it('probes the same subset once after manual reconnect rather than pinning a transient failure forever', async () => {
    const service = new WebSocketService();
    service.setPollUuids(['a']);
    rpc.mockRejectedValueOnce(new Error('temporary transport failure')).mockResolvedValue(snapshot(10));
    service.send('get');
    await vi.advanceTimersByTimeAsync(0);
    service.send('get');
    await vi.advanceTimersByTimeAsync(0);
    service.disconnect();
    service.connect();
    await vi.advanceTimersByTimeAsync(0);
    expect(rpc.mock.calls.map(([, params]) => params)).toEqual([{ uuids: ['a'] }, undefined, undefined, { uuids: ['a'] }]);
  });

  it('only retries a failed subset when the target UUIDs change', async () => {
    rpc.mockImplementation(async (_method, params) => params ? {} : snapshot(10));
    const service = new WebSocketService();
    for (const uuids of [['a', 'b'], ['a', 'b'], ['b', 'a'], ['c']]) {
      // The node hook supplies a new UUID array even on telemetry-only updates.
      service.setPollUuids(uuids);
      service.send('get');
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(rpc.mock.calls.map(([, params]) => params)).toEqual([
      { uuids: ['a', 'b'] }, undefined, // First rejection falls back to a full poll.
      undefined, undefined,             // Same target set: one full poll per tick.
      { uuids: ['c'] }, undefined,       // New target set can try subset polling again.
    ]);
  });
});
