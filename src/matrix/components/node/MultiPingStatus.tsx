import { memo, useState } from "react";
import { useTranslation } from "react-i18next";
import { clsx } from "clsx";
import { useMetricColorsVersion } from "@/matrix/hooks/useMetricColors";
import { usePreferences } from "@/matrix/hooks/usePreferences";
import type { HomepagePingDisplayLine } from "@/matrix/types/komari";
import { latencyHeatColor, lossHeatColor } from "@/matrix/utils/metricTone";
import { HealthBucketTooltip } from "./HealthBucketTooltip";
import { LatencyBars } from "./LatencyBars";
import { QualityBars } from "./QualityBars";
import { formatHealthBucketTooltip } from "./pingBucketText";
import { tsText } from "@/matrix/i18n/tsText";

type MultiPingStatusDensity = "large" | "compact";

/** Visible task label: without a trailing protocol / port note in brackets. */
const resolvedSignalColor = (color: string, metric: MultiPingMetric) => `color-mix(in srgb, ${color} ${metric === "loss" ? "var(--ts-loss-signal-ink, var(--ts-signal-ink, 100%))" : "var(--ts-signal-ink, 100%)"}, var(--foreground))`;

export function shortTaskName(name: string): string {
  const short = name.replace(/\s*[（(][^（）()]*(?:TCP|UDP|ICMP|HTTP|PING)[^（）()]*[）)]\s*$/i, "").trim();
  return short || name;
}
type MultiPingMetric = "latency" | "loss";

const MultiPingMetricCell = memo(function MultiPingMetricCell({
  line,
  metric,
  density,
  label,
  redrawKey,
  targetId,
}: {
  line: HomepagePingDisplayLine;
  metric: MultiPingMetric;
  density: MultiPingStatusDensity;
  label: string;
  redrawKey: string;
  targetId?: string;
}) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const isLoading = line.loadState === "pending";
  const isError = line.loadState === "error";
  const isUnassigned = line.isAssigned === false;
  const hoveredBucket =
    hoveredIndex == null ? null : (line.buckets[hoveredIndex] ?? null);
  const tooltip = hoveredBucket
    ? formatHealthBucketTooltip(hoveredBucket, metric)
    : null;
  const chartHeight = density === "compact" ? 9 : 11;
  const value = metric === "latency" ? line.lastValue : line.loss;
  const valueColor = metric === "latency" ? latencyHeatColor(value) : lossHeatColor(value);
  const unit = metric === "latency" ? "ms" : "%";
  const waiting = isLoading && value == null;
  const displayValue =
    waiting
      ? "..."
      : isError && value == null
        ? "!"
        : value == null
          ? "—"
          : metric === "latency"
            ? Math.round(value)
            : value.toFixed(1);
  const unavailable = isUnassigned ? tsText("后台未绑定") : waiting ? tsText("加载中") : isError ? tsText("加载失败") : tsText("无样本");
  const text = value === null ? unavailable : `${displayValue}${unit}`;
  const lastValueNotice = isError && value !== null ? tsText(" · 刷新失败，显示上次数据") : "";
  const readingLabel = `${line.taskName} · ${label} ${text}${lastValueNotice}`;
  return (
    <div
      className="multi-ping-metric-row"
      data-probe-metric={metric}
      id={targetId}
      tabIndex={targetId ? -1 : undefined}
      data-probe-anomaly-target={targetId ? "" : undefined}
      role={targetId ? "group" : undefined}
      aria-label={targetId ? readingLabel : undefined}
      data-load-state={line.loadState ?? "ready"}
      data-assigned={line.isAssigned ? "true" : "false"}
      title={readingLabel}
    >
      <div className="multi-ping-reading">
        {metric === "latency" && (
          <span className="multi-ping-name-wrap" title={line.taskName}>
            <span className="multi-ping-name">{shortTaskName(line.taskName)}</span>
            {isUnassigned && <span className="multi-ping-unassigned">{tsText("未绑定")}</span>}
          </span>
        )}
        <strong
          className="multi-ping-value tabular"
          style={{ color: value == null ? "var(--ts-text-tertiary)" : resolvedSignalColor(valueColor, metric) }}
        >
          <span className="sr-only">{label}: {text}{lastValueNotice}</span>
          <span aria-hidden>{displayValue}{value != null && <small>{unit}</small>}</span>
        </strong>
      </div>
      <span className="multi-ping-buckets">
        {metric === "latency" ? (
          <LatencyBars
            buckets={line.buckets}
            redrawKey={redrawKey}
            height={chartHeight}
            onHoverIndex={setHoveredIndex}
          />
        ) : (
          <QualityBars
            buckets={line.buckets}
            redrawKey={redrawKey}
            height={chartHeight}
            onHoverIndex={setHoveredIndex}
          />
        )}
        <HealthBucketTooltip
          text={tooltip}
          index={hoveredIndex}
          count={line.buckets.length}
        />
      </span>
    </div>
  );
});

export const MultiPingStatus = memo(function MultiPingStatus({
  lines,
  density,
  className,
  failureTaskId,
  failureTargetId,
}: {
  lines: HomepagePingDisplayLine[];
  density: MultiPingStatusDensity;
  className?: string;
  failureTaskId?: number;
  failureTargetId?: string;
}) {
  const { t } = useTranslation();
  const { resolvedAppearance } = usePreferences();
  const colorsVersion = useMetricColorsVersion();
  const redrawKey = `${resolvedAppearance}:${colorsVersion}`;
  const latencyLabel = t("mcard.latencyLabel");
  const lossHeading = t("mcard.probeFailureLabel");
  const failureLabel = t("chart.probeFailure");

  return (
    <div
      className={clsx("multi-ping-status", `is-${density}`, className)}
      role="group"
      aria-label={`${latencyLabel} · ${failureLabel}`}
    >
      <div className="multi-ping-headings" aria-hidden>
        <span>{latencyLabel}</span>
        <span>{lossHeading}</span>
      </div>
      <div className="multi-ping-lines" role="list">
        {lines.map(line => (
          <div className="multi-ping-line" key={line.taskId} role="listitem">
            <MultiPingMetricCell line={line} metric="latency" label={latencyLabel} density={density} redrawKey={redrawKey} />
            <MultiPingMetricCell
              line={line}
              metric="loss"
              label={failureLabel}
              density={density}
              redrawKey={redrawKey}
              targetId={failureTaskId === line.taskId ? failureTargetId : undefined}
            />
          </div>
        ))}
      </div>
    </div>
  );
});
