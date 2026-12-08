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
  online: true,
  probes: [] as Partial<HomepagePingDisplayLine>[],
  single: null as { item: Partial<PingOverviewItem>; buckets: PingOverviewBucket[]; bound: boolean } | null,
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
    expire: { value: "—", unit: "" },
    expireColor: "gray",
    uptime: { value: "0", unit: "d" },
    renewalPrice: null,
    latencyColor: "green",
    lossColor: "green",
    loadFraction: 0,
    upRate: { value: "0", unit: "B/s" },
    downRate: { value: "0", unit: "B/s" },
    hasRealHomepagePingBinding: state.single?.bound ?? false,
    shouldRenderPingBars: false,
    pingLoading: false,
    pingError: false,
    isOnline: state.online,
    isOffline: false,
    osName: "Linux",
  }),
}));

afterEach(() => {
  state.showLatency = true;
  state.multi = false;
  state.online = true;
  state.probes = [];
  state.single = null;
});

function renderCard() {
  return renderToStaticMarkup(createElement(MemoryRouter, null,
    createElement(NodeCard, { uuid: "a", showTodayTraffic: false }),
  ));
}

describe("matrix card latency visibility", () => {
  it("renders the unconfigured health section when latency is enabled", () => {
    const html = renderCard();
    expect(html).toContain("server-health-grid");
    expect(html.match(/server-health-placeholder/g)).toHaveLength(2);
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

  it("keeps one node detail link and a non-interactive OS identity", () => {
    const html = renderCard();
    expect(html.match(/href="\/node\/a"/g)).toHaveLength(1);
    expect(html).toMatch(/<span class="server-card-os"><img[^>]+alt="Linux"/);
  });

  it("links just the worst confirmed failure to its original loss cell", () => {
    const buckets = [{ index: 0, value: null, loss: 100, total: 1, lost: 1, startAt: 0, endAt: 1 }];
    state.multi = true;
    state.probes = [{ loss: 2, buckets }, { loss: 20, buckets }, { loss: 100, buckets, loadState: "error" }];
    const html = renderCard();
    const trigger = html.match(/<button[^>]+class="probe-anomaly is-critical"[^>]+aria-controls="([^"]+)"[^>]*>/);
    expect(trigger).not.toBeNull();
    expect(html.match(/class="probe-anomaly is-/g)).toHaveLength(1);
    expect(html).toContain('> · Probe 2</span>');
    expect(html).toContain(`data-probe-metric="loss" id="${trigger?.[1]}" tabindex="-1" data-probe-anomaly-target="" role="group" aria-label="Probe 2 · Probe failure rate 20.0%"`);

    state.online = false;
    expect(renderCard()).not.toContain('class="probe-anomaly');
    state.online = true;
    state.showLatency = false;
    expect(renderCard()).not.toContain('class="probe-anomaly');
  });

  it("ignores a previous single-line result after its configured binding is removed", () => {
    state.single = {
      item: { lastValue: null, loss: 5, isAssigned: true, loadState: "ready" },
      buckets: [{ index: 0, value: null, loss: 100, total: 1, lost: 1, startAt: 0, endAt: 1 }],
      bound: true,
    };
    expect(renderCard()).toContain('class="probe-anomaly is-degraded"');
    state.single.bound = false;
    expect(renderCard()).not.toContain('class="probe-anomaly');
  });
});
