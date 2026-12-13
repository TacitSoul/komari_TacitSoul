import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import "@/i18n";
import type { HomepagePingDisplayLine, PingOverviewBucket, PingOverviewItem } from "@/matrix/types/komari";
import { NodeCard } from "./NodeCard";

const state = vi.hoisted(() => ({
  showLatency: true,
  multi: false,
  probes: [] as Partial<HomepagePingDisplayLine>[],
  single: null as { item: Partial<PingOverviewItem>; buckets: PingOverviewBucket[] } | null,
}));
vi.mock("@/lib/rpc2", () => ({ rpc2Client: {} }));
// Rendering the histories uses canvas colors read from document; this test targets the surrounding markup.
vi.mock("./LatencyBars", () => ({ LatencyBars: () => null }));
vi.mock("./QualityBars", () => ({ QualityBars: () => null }));
vi.mock("@/matrix/hooks/useThemeSettings", () => ({
  useThemeSettings: () => ({ showLatency: state.showLatency, isReady: true, showConnections: false }),
}));
vi.mock("@/matrix/hooks/usePreferences", () => ({
  usePreferences: () => ({ resolvedAppearance: "dark" }),
}));
vi.mock("@/matrix/hooks/useNodeCardModel", () => ({
  useNodeCardModel: () => ({
    node: {
      uuid: "a", name: "Node A", os: "Linux", region: "US", cpu_cores: 1,
      cpuPct: 0, ramPct: 0, diskPct: 0, load1: 0, ramUsed: 0, ramTotal: 0,
      diskUsed: 0, diskTotal: 0, trafficUp: 0, trafficDown: 0, netUp: 0, netDown: 0,
      uptime: null,
    },
    traffic: { fraction: 0, remainingLabel: "∞", detail: "0 B / ∞", typeLabel: "total" },
    trafficReset: null,
    trafficTrend: { up: [], down: [] },
    ping: { lastValue: null, loss: null, ...state.single?.item },
    pingBuckets: state.single?.buckets ?? [],
    homepagePingLines: state.multi ? [1, 2, 3].map((taskId) => ({
      taskId, taskName: `Probe ${taskId}`, client: "a", isAssigned: true, loadState: "ready",
      lastValue: 10, loss: 0, samples: [], max: 10, buckets: [],
      ...state.probes[taskId - 1],
    })) : [],
    compactFooterTags: [],
    subtitle: "",
    expire: { value: "", unit: "" },
    expireColor: "gray",
    renewalPrice: null,
    latencyColor: "green",
    lossColor: "green",
    loadFraction: 0,
    upRate: { value: "0", unit: "B/s" },
    downRate: { value: "0", unit: "B/s" },
    hasRealHomepagePingBinding: state.single !== null,
    pingLoading: false,
    pingError: false,
    isOnline: true,
    isOffline: false,
    osName: "Linux",
  }),
}));

afterEach(() => {
  state.showLatency = true;
  state.multi = false;
  state.probes = [];
  state.single = null;
});

function renderCard() {
  return renderToStaticMarkup(createElement(MemoryRouter, null,
    createElement(NodeCard, { uuid: "a", showTodayTraffic: false }),
  ));
}

describe("matrix card latency visibility", () => {
  it("keeps both traffic totals and the unlimited quota track without unconfigured health or expiry", () => {
    const html = renderCard();
    expect(html).not.toMatch(/server-health|multi-ping|Expires/);
    expect(html).toContain('class="traffic-quota-track"');
    expect(html).toContain("0 B / ∞");
    expect(html.match(/traffic-stat-foot/g)).toHaveLength(2);
  });

  it("keeps assigned probes visible without inventing a measurement or protocol", () => {
    state.single = { item: { isAssigned: true, loadState: "ready" }, buckets: [] };
    expect(renderCard()).toMatch(/server-health-grid.*No samples.*aria-hidden="true">Packet loss/);
    expect(renderCard()).toContain('class="sr-only">Probe failure rate');
    state.single.item.taskType = "ICMP";
    expect(renderCard()).toContain('aria-hidden="true">Packet loss');
  });

  it.each([false, true])("omits both health variants and their section wrapper when hidden (multi=%s)", (multi) => {
    state.multi = multi;
    state.showLatency = false;
    const html = renderCard();
    expect(html).not.toContain("server-health");
    expect(html).not.toContain("multi-ping");
    expect(html.match(/class="card-metric-section/g)).toHaveLength(3);
    expect(html).toContain("server-card-footer");
  });

  it("still renders three-line latency when enabled", () => {
    state.multi = true;
    const html = renderCard();
    expect(html).toContain("multi-ping-metric-row");
    expect(html).toContain("Probe 1");
    expect(html).not.toContain("server-health-grid");
    expect(html).not.toContain('class="probe-anomaly');
  });

  it("keeps a single visible loss heading and protocol-specific tooltips", () => {
    state.multi = true;
    state.probes = [{ taskType: "icmp" }, { taskType: "tcp" }, { taskType: "icmp" }];
    const mixed = renderCard();
    expect(mixed).toContain("<span>Packet loss</span>");
    expect(mixed).toContain("Probe 1 · ICMP packet loss");
    expect(mixed).toContain("Probe 2 · Probe failure rate");
    state.probes[1].taskType = "ICMP";
    expect(renderCard()).toContain("<span>Packet loss</span>");
  });

  it("keeps one node detail link and a non-interactive OS identity", () => {
    const html = renderCard();
    expect(html.match(/href="\/node\/a"/g)).toHaveLength(1);
    expect(html).toMatch(/<span class="server-card-os"><img[^>]+alt="Linux"/);
  });

  it("shows nonzero, zero and missing results in their own rows without a failure badge", () => {
    const buckets = [{ index: 0, value: null, loss: 100, total: 1, lost: 1, startAt: 0, endAt: 1 }];
    state.multi = true;
    state.probes = [{ loss: 0 }, { loss: 20, buckets }, { lastValue: null, loss: null }];
    const html = renderCard();
    expect(html).toContain('title="Probe 1 · Probe failure rate 0.0%"');
    expect(html).toContain('title="Probe 2 · Probe failure rate 20.0%"');
    expect(html).toContain('title="Probe 3 · Probe failure rate No samples"');
    expect(html).not.toContain('probe-anomaly');
  });

  it("keeps a measured single-probe failure rate without adding a card alert", () => {
    state.single = {
      item: { lastValue: null, loss: 5, isAssigned: true, loadState: "ready" },
      buckets: [{ index: 0, value: null, loss: 100, total: 1, lost: 1, startAt: 0, endAt: 1 }],
    };
    const html = renderCard();
    expect(html).toContain('5.0<span class="server-health-unit">%</span>');
    expect(html).not.toContain('probe-anomaly');
  });
});
