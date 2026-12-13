import { describe, expect, it, vi } from "vitest";
import {
  readNodeLatencyItem,
  readNodeLatestLatency,
  readNodeLoss,
  resolveLatencySource,
  summarizeSamples,
} from "@/matrix/hooks/useNodeLatency";
import * as overview from "@/matrix/hooks/usePingOverview";
import { buildPingBuckets, buildPingOverviewMap } from "@/matrix/hooks/usePingOverview";
import { PingTaskSchema } from "@/matrix/types/komari";
import type { PingOverviewItem } from "@/matrix/types/komari";
import { resolveSummaryPingBindings } from "@/matrix/utils/summaryPing";

const base = {
  showLatency: true,
  homepagePingBindings: {},
  enableHomepageMultiPing: false,
  homepageMultiPingTaskIds: [] as number[],
  homepageMultiPingNodeTaskIds: {},
};

describe("independent card/table probes", () => {
  const settings = {
    ...base,
    homepagePingBindings: { "1": ["home"], "7": ["core", "edge"] },
    enableHomepageMultiPing: true,
    homepageMultiPingTaskIds: [1, 2, 3],
    homepageMultiPingNodeTaskIds: { home: [1, 4, 5], core: [5, 6, 7] },
  };

  it("selects an explicit single task even outside the matrix, preserving its three ordered lines", async () => {
    const uuids = ["home", "core", "edge"];
    const load = vi.fn(async (_hours?: number, id = 0, options?: { entityIds?: string[] }) => ({
      tasks: [PingTaskSchema.parse({ id, name: id === 7 ? "Home" : "ISP", type: "icmp" })],
      records: (options?.entityIds ?? []).map(client => ({
        client, task_id: id, time: 1, value: 10 * id,
      })),
    }));
    const summary = resolveSummaryPingBindings(uuids, settings);
    expect(summary).toEqual(settings.homepagePingBindings);
    const result = await buildPingOverviewMap(1, uuids, summary, [], undefined, undefined, load);
    expect(load).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenCalledWith(1, 7, expect.objectContaining({ entityIds: ["core", "edge"] }));
    expect(result.multiLines.size).toBe(0);
    expect(result.singleItems.get("core")).toMatchObject({ taskId: 7, taskName: "Home", lastValue: 70 });
    expect(result.singleItems.get("edge")).toMatchObject({ taskId: 7, taskName: "Home", lastValue: 70 });
    expect(result.singleItems.get("home")).toMatchObject({ taskId: 1, taskName: "ISP", lastValue: 10 });

    const matrix = await buildPingOverviewMap(
      1, uuids, settings.homepagePingBindings, settings.homepageMultiPingTaskIds, undefined, result,
      load, undefined, undefined, settings.homepageMultiPingNodeTaskIds,
    );
    expect(matrix.singleItems.size).toBe(0);
    expect(matrix.multiLines.get("edge")?.map(l => l.taskId)).toEqual([1, 2, 3]);
    expect(matrix.multiLines.get("core")?.map(l => l.taskId)).toEqual([5, 6, 7]);
    expect(matrix.multiLines.get("home")?.map(l => l.taskId)).toEqual([1, 4, 5]);
  });

  it("uses matrix line one only for unbound nodes, and respects the master switches", () => {
    const uuids = ["home", "core", "edge", "new"];
    const partial = { ...settings, homepagePingBindings: { "7": ["edge"] } };
    expect(resolveSummaryPingBindings(uuids, partial)).toEqual({ "1": ["home", "new"], "5": ["core"], "7": ["edge"] });
    expect(resolveSummaryPingBindings(uuids, { ...partial, enableHomepageMultiPing: false })).toEqual({ "7": ["edge"] });
    expect(resolveSummaryPingBindings(uuids, { ...partial, showLatency: false })).toEqual({});
  });

  it("sorts the selected task, keeps zero latency and refuses stale readings from a previous target", () => {
    const single = {
      client: "edge", taskId: 7, taskName: "Home", taskType: "icmp", isAssigned: true,
      samples: [{ time: 1, value: -1 }, { time: 2, value: 0 }], lastValue: 0, max: 1, loss: 50,
    };
    const spy = vi.spyOn(overview, "readPingSnapshot").mockReturnValue({ single, lines: [] });
    try {
      expect(readNodeLatestLatency("edge", settings)).toBe(0);
      expect(readNodeLoss("edge", settings, 2)).toBe(50);
      expect(readNodeLoss("edge", settings, 4_000_000)).toBeUndefined();
      const switched = { ...settings, homepagePingBindings: { "3": ["edge"] } };
      expect(readNodeLatencyItem("edge", switched)).toBeUndefined();
      expect(readNodeLatestLatency("edge", switched)).toBeUndefined();
      expect(readNodeLoss("edge", switched, 2)).toBeUndefined();
    } finally {
      spy.mockRestore();
    }
  });
});

describe("shared latency source", () => {
  it("preserves explicit protocols without assuming that missing metadata means ICMP", async () => {
    const load = async (_hours?: number, id?: number) => ({
      tasks: [PingTaskSchema.parse({ id, type: id === 1 ? "ICMP" : id === 2 ? "tcp" : undefined })],
      records: [],
    });
    const single = await buildPingOverviewMap(1, ["a", "b"], { "1": ["a"], "3": ["b"] }, [], undefined, undefined, load);
    expect(single.singleItems.get("a")?.taskType).toBe("icmp");
    expect(single.singleItems.get("b")?.taskType).toBeUndefined();
    const multi = await buildPingOverviewMap(1, ["a"], {}, [1, 2, 3], undefined, undefined, load);
    expect(multi.multiLines.get("a")?.map(line => line.taskType)).toEqual(["icmp", "tcp", undefined]);
  });

  it("is not configured without a binding, and never when latency is switched off", () => {
    expect(resolveLatencySource("a", base).configured).toBe(false);
    const bound = { ...base, homepagePingBindings: { "7": ["a"] } };
    expect(resolveLatencySource("a", bound)).toEqual({ configured: true, multi: false, taskId: 7 });
    expect(resolveLatencySource("a", { ...bound, showLatency: false }).configured).toBe(false);
  });

  it("uses line 1 in three-line mode, with per-node overrides first", () => {
    const multi = { ...base, enableHomepageMultiPing: true, homepageMultiPingTaskIds: [3, 4, 5] };
    expect(resolveLatencySource("a", multi)).toEqual({ configured: true, multi: true, taskId: 3 });
    const override = { ...multi, homepageMultiPingNodeTaskIds: { a: [9, 8, 7] } };
    expect(resolveLatencySource("a", override).taskId).toBe(9);
  });

  it("falls back to the single binding when three-line mode is incomplete", () => {
    const partial = {
      ...base,
      enableHomepageMultiPing: true,
      homepageMultiPingTaskIds: [3, 4],
      homepagePingBindings: { "7": ["a"] },
    };
    expect(resolveLatencySource("a", partial)).toEqual({ configured: true, multi: false, taskId: 7 });
  });

  it("weights latency by successful samples and computes loss over all samples", () => {
    const stats = summarizeSamples([
      { time: 1, value: 10, count: 10, loss: 0 },
      { time: 2, value: 100, count: 2, loss: 50 },
      { time: 3, value: -1, count: 4 },
    ], 4);
    // (10*10 + 100*1) / 11
    expect(stats.avgLatency).toBeCloseTo(200 / 11);
    expect(stats.loss).toBeCloseTo((5 / 16) * 100);
    expect(summarizeSamples([], 4).avgLatency).toBeNull();
    expect(summarizeSamples([], 4).loss).toBeNull();
  });

  it("counts rollup samples once regardless of display bucket count or window phase", () => {
    const now = 7_200_000;
    const samples: PingOverviewItem["samples"] = [
      { time: now - 600_000, value: 10, count: 10, loss: 0 },
      { time: now - 300_000, value: 100, count: 10, loss: 50 },
    ];
    const item = { samples, metricIntervalMs: 240_000 };
    for (const phase of [0, 60_000, 120_000]) {
      for (const count of [12, 24, 60]) {
        const buckets = buildPingBuckets(item, count, now + phase);
        expect(buckets).toHaveLength(count);
        if (count === 60) expect(buckets.reduce((total, bucket) => total + bucket.total, 0)).toBeGreaterThan(20);
        expect(summarizeSamples(samples, now + phase)).toEqual({ avgLatency: 40, loss: 25 });
      }
    }
  });

  it("only includes source timestamps in the last-hour window, including both boundaries", () => {
    const now = 7_200_000;
    const samples = [
      { time: now - 3_600_001, value: 999, count: 100 },
      { time: now - 3_600_000, value: 10 },
      { time: now, value: 30 },
      { time: now + 1, value: -1, count: 100 },
      { time: NaN, value: 999 },
    ];
    expect(summarizeSamples(samples, now)).toEqual({ avgLatency: 20, loss: 0 });
    expect(summarizeSamples(samples.slice(0, 1), now)).toEqual({ avgLatency: null, loss: null });
  });

  it("deduplicates repeated timestamps without collapsing distinct samples of the same value", () => {
    const sample = { time: 1, value: 10, count: 4, loss: 25 };
    const samples = [sample, { ...sample }, { time: 2, value: 10 }, { time: 3, value: 100 }];
    const stats = summarizeSamples(samples, 3);
    expect(stats.avgLatency).toBe(28);
    expect(stats.loss).toBeCloseTo(100 / 6);
  });

  it("handles raw failures, zero latency, and all-lost rollups without inventing successes", () => {
    expect(summarizeSamples([{ time: 1, value: -1 }], 1)).toEqual({ avgLatency: null, loss: 100 });
    expect(summarizeSamples([{ time: 1, value: 50, count: 10, loss: 100 }], 1)).toEqual({ avgLatency: null, loss: 100 });
    expect(summarizeSamples([{ time: 1, value: 0 }, { time: 2, value: -1 }], 2)).toEqual({ avgLatency: 0, loss: 50 });
  });
});
