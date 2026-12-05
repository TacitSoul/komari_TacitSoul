import { describe, expect, it } from "vitest";
import { LoadRecordSchema, type LoadRecord } from "@/matrix/types/komari";
import {
  buildTodayTrafficMetricSamples,
  buildTodayTrafficRecordSamples,
  RATE_DOWN_METRIC,
  RATE_UP_METRIC,
  summarizeTodayTrafficMetrics,
  summarizeTodayTrafficRecords,
  TRAFFIC_DOWN_METRIC,
  TRAFFIC_UP_METRIC,
  type TrafficMetricSeries,
} from "@/matrix/utils/trafficStats";

function metricSeries(
  metricKey: string,
  values: Array<[string, number | null, number?]>,
): TrafficMetricSeries {
  return {
    metricKey,
    client: "node-a",
    intervalSeconds: 300,
    points: values.map(([time, value, count = 1]) => ({ time, value, count })),
  };
}

function record(time: string, overrides: Partial<LoadRecord> = {}): LoadRecord {
  return {
    cpu: 0,
    gpu: 0,
    ram: 0,
    ram_total: 0,
    swap: 0,
    swap_total: 0,
    load: 0,
    temp: 0,
    disk: 0,
    disk_total: 0,
    net_in: 0,
    net_out: 0,
    net_total_up: 0,
    net_total_down: 0,
    process: 0,
    connections: 0,
    connections_udp: 0,
    client: "node-a",
    time,
    ...overrides,
  };
}

describe("today traffic stats", () => {
  it("sums traffic buckets and keeps the timestamp of each direction peak", () => {
    const stats = summarizeTodayTrafficMetrics(
      [
        metricSeries(TRAFFIC_UP_METRIC, [
          ["2026-07-16T00:00:00Z", 100],
          ["2026-07-16T00:05:00Z", 50],
        ]),
        metricSeries(TRAFFIC_DOWN_METRIC, [["2026-07-16T00:00:00Z", 300]]),
        metricSeries(RATE_UP_METRIC, [
          ["2026-07-16T00:00:00Z", 10],
          ["2026-07-16T00:05:00Z", 25],
        ]),
        metricSeries(RATE_DOWN_METRIC, [
          ["2026-07-16T00:00:00Z", 40],
          ["2026-07-16T00:05:00Z", 30],
        ]),
      ],
      ["node-a", "node-b"],
    );

    expect(stats[0]).toMatchObject({
      trafficUp: 150,
      trafficDown: 300,
      peakUp: 25,
      peakUpAt: Date.parse("2026-07-16T00:05:00Z"),
      peakDown: 40,
      peakDownAt: Date.parse("2026-07-16T00:00:00Z"),
      sampleCount: 2,
      hasSamples: true,
    });
    expect(stats[1]).toMatchObject({ uuid: "node-b", hasSamples: false, sampleCount: 0 });
  });

  it("derives counter deltas across resets for the compatibility path", () => {
    const start = Date.parse("2026-07-16T00:00:00Z");
    const stats = summarizeTodayTrafficRecords(
      "node-a",
      [
        record("2026-07-15T23:55:00Z", { net_total_up: 100, net_total_down: 200 }),
        record("2026-07-16T00:05:00Z", {
          net_total_up: 150,
          net_total_down: 260,
          net_out: 12,
          net_in: 24,
        }),
        record("2026-07-16T00:10:00Z", {
          net_total_up: 20,
          net_total_down: 30,
          net_out: 30,
          net_in: 18,
        }),
      ],
      start,
      Date.parse("2026-07-16T01:00:00Z"),
    );

    expect(stats).toMatchObject({
      trafficUp: 70,
      trafficDown: 90,
      peakUp: 30,
      peakDown: 24,
      sampleCount: 2,
      hasSamples: true,
    });
  });

  it("does not assign a pseudo peak timestamp when every rate sample is zero", () => {
    const metricStat = summarizeTodayTrafficMetrics(
      [
        metricSeries(RATE_UP_METRIC, [["2026-07-16T00:05:00Z", 0]]),
        metricSeries(RATE_DOWN_METRIC, [["2026-07-16T00:05:00Z", 0]]),
      ],
      ["node-a"],
    )[0];
    const recordStat = summarizeTodayTrafficRecords(
      "node-a",
      [record("2026-07-16T00:05:00Z")],
      Date.parse("2026-07-16T00:00:00Z"),
      Date.parse("2026-07-16T01:00:00Z"),
    );

    expect(metricStat).toMatchObject({
      peakUp: 0,
      peakUpAt: null,
      peakDown: 0,
      peakDownAt: null,
    });
    expect(recordStat).toMatchObject({
      peakUp: 0,
      peakUpAt: null,
      peakDown: 0,
      peakDownAt: null,
    });
  });

  it("builds newest-first upload and download samples for the detail table", () => {
    const metricSamples = buildTodayTrafficMetricSamples(
      [
        metricSeries(RATE_UP_METRIC, [
          ["2026-07-16T00:00:00Z", 10],
          ["2026-07-16T00:05:00Z", 20],
        ]),
        metricSeries(RATE_DOWN_METRIC, [
          ["2026-07-16T00:00:00Z", 30],
          ["2026-07-16T00:05:00Z", 40],
        ]),
      ],
      "node-a",
    );

    expect(metricSamples).toEqual([
      { timeMs: Date.parse("2026-07-16T00:05:00Z"), up: 20, down: 40 },
      { timeMs: Date.parse("2026-07-16T00:00:00Z"), up: 10, down: 30 },
    ]);

    const recordSamples = buildTodayTrafficRecordSamples(
      [
        record("2026-07-15T23:55:00Z", { net_out: 1, net_in: 2 }),
        record("2026-07-16T00:05:00Z", { net_out: 3, net_in: 4 }),
      ],
      Date.parse("2026-07-16T00:00:00Z"),
      Date.parse("2026-07-16T01:00:00Z"),
    );
    expect(recordSamples).toEqual([
      { timeMs: Date.parse("2026-07-16T00:05:00Z"), up: 3, down: 4 },
    ]);
  });
});

const at = "2026-07-16T00:05:00Z";
const start = Date.parse("2026-07-16T00:00:00Z");
const end = Date.parse("2026-07-16T01:00:00Z");

it("distinguishes a missing upload total and peak from explicitly measured zero", () => {
  const down = [metricSeries(TRAFFIC_DOWN_METRIC, [[at, 4096]]), metricSeries(RATE_DOWN_METRIC, [[at, 32]])];
  const [missing] = summarizeTodayTrafficMetrics(down, ["node-a"]);
  expect(missing).toMatchObject({ trafficUp: null, peakUp: null, trafficDown: 4096, peakDown: 32, hasSamples: true });
  const [idle] = summarizeTodayTrafficMetrics([...down, metricSeries(TRAFFIC_UP_METRIC, [[at, 0]]), metricSeries(RATE_UP_METRIC, [[at, 0]])], ["node-a"]);
  expect(idle).toMatchObject({ trafficUp: 0, peakUp: 0, peakUpAt: null });
  expect(buildTodayTrafficMetricSamples(down, "node-a")).toEqual([{ timeMs: Date.parse(at), up: null, down: 32 }]);
});

it("rejects null, negative, zero-count and unrelated metric samples without introducing zeros", () => {
  const series = [
    metricSeries(TRAFFIC_UP_METRIC, [[at, null], [at, 0, 0], [at, -10]]),
    metricSeries(RATE_UP_METRIC, [[at, -1]]),
    metricSeries("cpu", [[at, 12]]),
  ];
  expect(summarizeTodayTrafficMetrics(series, ["node-a"])[0]).toMatchObject({
    trafficUp: null, peakUp: null, hasSamples: false, sampleCount: 0,
  });
  expect(buildTodayTrafficMetricSamples(series, "node-a")).toEqual([]);
});

it("retains directional absence through legacy decoding, and a zero delta only with two valid counters", () => {
  const before = LoadRecordSchema.parse({ time: "2026-07-15T23:55:00Z", net_total_down: 100 });
  const now = LoadRecordSchema.parse({ time: at, net_in: 0, net_total_down: 100, net_out: "bad" });
  expect(now).toMatchObject({ net_in: 0, net_out: null, net_total_up: null, net_total_down: 100 });
  expect(summarizeTodayTrafficRecords("node-a", [before, now], start, end)).toMatchObject({
    trafficUp: null, trafficDown: 0, peakUp: null, peakDown: 0,
  });
  expect(summarizeTodayTrafficRecords("node-a", [now], start, end)).toMatchObject({ trafficDown: null, peakDown: 0 });
  expect(buildTodayTrafficRecordSamples([before, now], start, end)).toEqual([{ timeMs: Date.parse(at), up: null, down: 0 }]);
});

it("does not reinterpret a missing counter as a reset when the next valid value arrives", () => {
  const rows = [
    LoadRecordSchema.parse({ time:"2026-07-15T23:55:00Z", net_total_up:9000 }),
    LoadRecordSchema.parse({ time:at }),
    LoadRecordSchema.parse({ time:"2026-07-16T00:10:00Z", net_total_up:20, net_out:12 }),
    LoadRecordSchema.parse({ time:"2026-07-16T00:15:00Z", net_total_up:30 }),
  ];
  expect(summarizeTodayTrafficRecords("node-a", rows, start, end)).toMatchObject({ trafficUp: 10, peakUp: 12, trafficDown: null });
});
