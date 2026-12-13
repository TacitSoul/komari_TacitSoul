import { useMemo, useState } from "react";
import type { NodeWithStatus } from "@/services/api";
import { useMinuteClock } from "@/matrix/hooks/useClock";
import { useMatrixNodeSync } from "@/matrix/hooks/useNode";
import {
  buildPingBuckets,
  readPingSnapshot,
  useHomepagePingOverview,
  useNodePingOverview,
} from "@/matrix/hooks/usePingOverview";
import { useThemeSettings } from "@/matrix/hooks/useThemeSettings";
import { isMatrixStoreEmpty, syncMatrixNodes } from "@/matrix/services/nodeStore";
import type { PingOverviewBucket, PingOverviewItem } from "@/matrix/types/komari";
import { resolvePingSampleCounts } from "@/matrix/utils/pingMetrics";
import { resolveLatencySource, type LatencySettings } from "@/matrix/utils/summaryPing";

export { resolveLatencySource, type LatencySource } from "@/matrix/utils/summaryPing";

export interface NodeLatencySummary {
  /** Latency is shown at all (master switch). */
  enabled: boolean;
  /** A probe is assigned to this node. */
  configured: boolean;
  loading: boolean;
  error: boolean;
  /** The summary target can differ from every matrix line. */
  taskId?: number | null;
  taskName: string | null;
  taskType?: string;
  /** Latest latency (ms). */
  latest: number | null;
  /** Last hour's latency, weighted by successful samples (ms). */
  avgLatency: number | null;
  /** Last hour's probe failure rate (%); packet loss only for ICMP probes. */
  loss: number | null;
  /** Time-ordered buckets covering the last hour. */
  buckets: PingOverviewBucket[];
}

const EMPTY_BUCKETS: PingOverviewBucket[] = [];

export function summarizeSamples(samples: PingOverviewItem["samples"], now: number): {
  avgLatency: number | null;
  loss: number | null;
} {
  let weighted = 0;
  let weight = 0;
  let total = 0;
  let lost = 0;
  // Display buckets may repeat a rollup point; only source samples carry unique counts.
  const windowStart = now - 60 * 60 * 1000;
  const seen = new Set<number>();
  for (const sample of samples) {
    if (!Number.isFinite(sample.time) || sample.time < windowStart || sample.time > now) continue;
    if (seen.has(sample.time)) continue;
    seen.add(sample.time);
    const counts = resolvePingSampleCounts(sample);
    total += counts.total;
    lost += counts.lost;
    if (sample.value >= 0 && Number.isFinite(sample.value) && counts.valid > 0) {
      weighted += sample.value * counts.valid;
      weight += counts.valid;
    }
  }
  return {
    avgLatency: weight > 0 ? weighted / weight : null,
    loss: total > 0 ? (lost / total) * 100 : null,
  };
}

function finiteOrNull(value: number | null | undefined): number | null {
  return value != null && Number.isFinite(value) && value >= 0 ? value : null;
}

/** Never show samples from the previous task while switching settings or views. */
export function readNodeLatencyItem(uuid: string, settings: LatencySettings): PingOverviewItem | undefined {
  const { taskId } = resolveLatencySource(uuid, settings);
  if (taskId == null) return undefined;
  const { single } = readPingSnapshot(uuid);
  return single.taskId === taskId ? single : undefined;
}

/** Latest latency for sorting (undefined = no value, sorts last). Reads the store directly. */
export function readNodeLatestLatency(uuid: string, settings: LatencySettings): number | undefined {
  return finiteOrNull(readNodeLatencyItem(uuid, settings)?.lastValue) ?? undefined;
}

/** Same one-hour window and sample weighting as the card and table cells. */
export function readNodeLoss(uuid: string, settings: LatencySettings, now: number): number | undefined {
  const item = readNodeLatencyItem(uuid, settings);
  return item ? summarizeSamples(item.samples, now).loss ?? undefined : undefined;
}

export function useNodeLatency(uuid: string, bucketCount = 24): NodeLatencySummary {
  const settings = useThemeSettings();
  const source = useMemo(() => resolveLatencySource(uuid, settings), [uuid, settings]);
  const single = useNodePingOverview(uuid, source.configured);
  const now = useMinuteClock(source.configured);
  const item = single.taskId === source.taskId ? single : null;

  const buckets = useMemo(
    () => (item ? buildPingBuckets(item, bucketCount, now) : EMPTY_BUCKETS),
    [item, bucketCount, now],
  );

  return useMemo<NodeLatencySummary>(() => {
    if (!source.configured) {
      return {
        enabled: settings.showLatency,
        configured: false,
        loading: false,
        error: false,
        taskId: null,
        taskName: null,
        latest: null,
        avgLatency: null,
        loss: null,
        buckets: EMPTY_BUCKETS,
      };
    }
    const stats = summarizeSamples(item?.samples ?? [], now);
    const loadState = item?.loadState ?? "pending";
    return {
      enabled: true,
      configured: true,
      loading: loadState === "pending",
      error: loadState === "error",
      taskId: source.taskId,
      taskName: item?.taskName ?? null,
      taskType: item?.taskType,
      latest: finiteOrNull(item?.lastValue),
      avgLatency: stats.avgLatency,
      loss: stats.loss,
      buckets,
    };
  }, [buckets, item, now, settings.showLatency, source]);
}

/**
 * Keep the shared latency store fed while a card / table view is mounted: the matrix node store
 * (the poller's list of nodes) follows the app's node list, and one poller serves every view.
 */
export function useLatencyFeed(allNodes: readonly NodeWithStatus[]) {
  // Fill the store before the first row renders; later updates go through the layout effect.
  useState(() => {
    if (isMatrixStoreEmpty()) syncMatrixNodes(allNodes);
  });
  useMatrixNodeSync(allNodes);
  useHomepagePingOverview("list");
}
