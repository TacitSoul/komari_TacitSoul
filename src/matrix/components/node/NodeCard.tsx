import { memo, useCallback, useId, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Cpu,
  Gauge,
  MemoryStick,
  HardDrive,
  Globe,
  ArrowDown,
  ArrowUp,
  Clock3,
  Unplug,
  Calendar,
  RefreshCw,
  Network,
} from "lucide-react";
import { ProbeAnomaly } from "@/components/fleet/ProbeAnomaly";
import { confirmedProbeFailure, mostSevereProbeFailure } from "@/components/fleet/probeIssue";
import { useNodeCardModel } from "@/matrix/hooks/useNodeCardModel";
import { usePreferences } from "@/matrix/hooks/usePreferences";
import { useMetricColorsVersion } from "@/matrix/hooks/useMetricColors";
import { useThemeSettings } from "@/matrix/hooks/useThemeSettings";
import { formatBytes, formatByteRate, formatByteRateLabel } from "@/matrix/utils/format";
import { TRAFFIC_TREND_SAMPLE_COUNT } from "@/matrix/services/nodeStore";
import { HOMEPAGE_MULTI_PING_TASK_COUNT } from "@/matrix/utils/pingTasks";
import {
  speedRateColor,
  trafficQuotaSegmentColor,
} from "@/matrix/utils/metricTone";
import { Flag } from "@/matrix/components/ui/Flag";
import { OsLogo } from "@/matrix/components/ui/OsLogo";
import { MetricBar } from "./MetricBar";
import { LatencyBars } from "./LatencyBars";
import { QualityBars } from "./QualityBars";
import { CanvasStrip, mixSrgbTowardWhite, safeCanvasColor } from "./CanvasStrip";
import { NodeTodayTrafficPopover } from "./NodeTodayTrafficPopover";
import { TrafficQuotaLabel } from "./TrafficQuotaLabel";
import type { TrafficResetDisplay } from "@/matrix/utils/trafficReset";
import {
  pingEmptyLabels,
  TRAFFIC_SLIVER_RATIO,
} from "./nodeCardShared";
import { NodeCardMetadata } from "./NodeCardMetadata";
import { HealthBucketTooltip } from "./HealthBucketTooltip";
import { MultiPingStatus } from "./MultiPingStatus";
import { formatHealthBucketTooltip } from "./pingBucketText";
import { clsx } from "clsx";
import type { NodeInfo, NodeMetrics, PingOverviewBucket, PingOverviewItem, TrafficTrendSample } from "@/matrix/types/komari";
import type { ByteRateDisplay } from "@/matrix/utils/format";
import { formatReading } from "@/lib/liveTelemetry";
import { tsText } from "@/matrix/i18n/tsText";

type NodeCardNode = NodeInfo & NodeMetrics;
type DisplayStat = { value: string; unit: string };
type DisplayTag = { label: string; color: string };

export const NodeCard = memo(function NodeCard({
  uuid,
  showTodayTraffic = true,
  showCosts = true,
}: {
  uuid: string;
  showTodayTraffic?: boolean;
  showCosts?: boolean;
}) {
  const { resolvedAppearance } = usePreferences();
  // 自定义配色改动时 version 自增，拼进 redrawKey 让 canvas 进度条即时重画（含离线静态卡）。
  const colorsVersion = useMetricColorsVersion();
  const redrawKey = `${resolvedAppearance}:${colorsVersion}`;
  const themeSettings = useThemeSettings();
  const model = useNodeCardModel(uuid, { includeMultiPing: true });
  const failureId = useId();

  if (!model.node) {
    return (
      <div
        className="server-card animate-pulse"
        style={{ minHeight: 438 }}
        aria-busy
      />
    );
  }

  const {
    node,
    traffic,
    trafficReset,
    trafficTrend,
    ping,
    pingBuckets,
    homepagePingLines,
    compactFooterTags,
    subtitle,
    expire,
    expireColor,
    uptime,
    renewalPrice,
    latencyColor,
    lossColor,
    loadFraction,
    upRate,
    downRate,
    hasRealHomepagePingBinding,
    shouldRenderPingBars,
    pingLoading,
    pingError,
    isOnline,
    isOffline,
  } = model;
  const showConnections = themeSettings.isReady && themeSettings.showConnections;
  const limited = node.traffic_limit > 0;
  const showMultiPing = homepagePingLines.length === HOMEPAGE_MULTI_PING_TASK_COUNT;
  const canShowProbeIssue = themeSettings.showLatency && isOnline;
  const worstProbe = canShowProbeIssue && showMultiPing
    ? mostSevereProbeFailure(homepagePingLines, (line) =>
        confirmedProbeFailure(line.isAssigned && line.loadState === "ready", line.loss, line.buckets))
    : null;
  const singleFailure = canShowProbeIssue && !showMultiPing && hasRealHomepagePingBinding
    ? confirmedProbeFailure(ping.isAssigned && ping.loadState === "ready", ping.loss, pingBuckets)
    : null;

  return (
    <article
      className={clsx("server-card", isOffline && "is-offline")}
      data-node-uuid={uuid}
    >
      <div className="server-card-content">
        <NodeCardHeader
          node={node}
          isOffline={isOffline}
          subtitle={subtitle}
          showTodayTraffic={showTodayTraffic}
          tags={compactFooterTags}
          renewalPrice={showCosts ? renewalPrice : null}
          probeAnomaly={worstProbe ? (
            <ProbeAnomaly rate={worstProbe.rate} targetId={failureId} taskName={worstProbe.probe.taskName} />
          ) : singleFailure !== null ? <ProbeAnomaly rate={singleFailure} targetId={failureId} /> : null}
        />

        <div className="server-card-stack">
          <NodeMetricSection
            node={node}
            loadFraction={loadFraction}
            redrawKey={redrawKey}
          />

          <NodeTrafficSection
            node={node}
            upRate={upRate}
            downRate={downRate}
            trafficTrend={trafficTrend}
            isOnline={isOnline}
            redrawKey={redrawKey}
          />

          <NodeTrafficQuota
            litCount={limited ? trafficQuotaLitCount(traffic.fraction) : 0}
            remainingLabel={traffic.remainingLabel}
            detail={traffic.detail}
            typeLabel={traffic.typeLabel}
            reset={trafficReset}
          />

          {showConnections && (
            <div className="card-metric-section server-card-meta-grid">
              <FooterStat
                icon={<Network size={13} strokeWidth={2} />}
                label={tsText("TCP 连接")}
                value={node.connectionsTcp?.toLocaleString() ?? "—"}
                color="var(--ts-progress-network)"
              />
              <FooterStat
                icon={<Network size={13} strokeWidth={2} />}
                label={tsText("UDP 连接")}
                value={node.connectionsUdp?.toLocaleString() ?? "—"}
                color="var(--ts-progress-network)"
              />
            </div>
          )}

          {themeSettings.showLatency && (showMultiPing ? (
            <MultiPingStatus
              lines={homepagePingLines}
              density="large"
              className="card-metric-section"
              failureTaskId={worstProbe?.probe.taskId}
              failureTargetId={failureId}
            />
          ) : (
            <NodeHealthSection
              ping={ping}
              pingBuckets={pingBuckets}
              redrawKey={redrawKey}
              hasRealHomepagePingBinding={hasRealHomepagePingBinding}
              shouldRenderPingBars={shouldRenderPingBars}
              pingLoading={pingLoading}
              pingError={pingError}
              latencyColor={latencyColor}
              lossColor={lossColor}
              failureId={singleFailure !== null ? failureId : undefined}
            />
          ))}
        </div>

        <NodeCardFooter
          expire={expire}
          expireColor={expireColor}
          uptime={uptime}
        />
      </div>
    </article>
  );
});

function NodeCardHeader({
  node,
  isOffline,
  subtitle,
  showTodayTraffic,
  tags,
  renewalPrice,
  probeAnomaly,
}: {
  node: NodeCardNode;
  isOffline: boolean;
  subtitle: string;
  showTodayTraffic: boolean;
  tags: DisplayTag[];
  renewalPrice: string | null;
  probeAnomaly: ReactNode;
}) {
  return (
    <header className="server-card-header">
      <div className="server-card-title-row">
        <Flag region={node.region} size={15} />
        <Link
          to={`/node/${encodeURIComponent(node.uuid)}`}
          className="server-card-title-link"
          title={node.name}
        >
          {node.name}
        </Link>
        {isOffline && <span className="server-card-offline-label">{tsText("离线")}</span>}
      </div>
      <div className="server-card-actions">
        {showTodayTraffic && <NodeTodayTrafficPopover uuid={node.uuid} />}
        <span className="server-card-os">
          <OsLogo value={node.os} size={15} />
        </span>
      </div>
      <NodeCardMetadata
        subtitle={subtitle}
        ipv4={Boolean(node.ipv4)}
        ipv6={Boolean(node.ipv6)}
        tags={tags}
        renewalPrice={renewalPrice}
      />
      {probeAnomaly}
    </header>
  );
}

function NodeMetricSection({
  node,
  loadFraction,
  redrawKey,
}: {
  node: NodeCardNode;
  loadFraction: number;
  redrawKey: string;
}) {
  const capacity = (used: number | null, total: number | null) => `${formatReading(used, formatBytes)} / ${formatReading(total, formatBytes)}`;
  return (
    <div className="card-metric-section server-metric-grid">
      <MetricBar
        icon={<Cpu size={13} strokeWidth={2} />}
        label="CPU"
        valueText={node.cpuPct?.toFixed(1) ?? "—"}
        unit={node.cpuPct === null ? undefined : "%"}
        detailText={node.cpu_cores > 0 ? tsText("{0} 核", node.cpu_cores) : "—"}
        fraction={(node.cpuPct ?? 0) / 100}
        redrawKey={redrawKey}
        paint="var(--ts-progress-cpu)"
      />
      <MetricBar
        icon={<MemoryStick size={13} strokeWidth={2} />}
        label={tsText("内存")}
        valueText={node.ramPct?.toFixed(1) ?? "—"}
        unit={node.ramPct === null ? undefined : "%"}
        detailText={capacity(node.ramUsed, node.ramTotal)}
        fraction={(node.ramPct ?? 0) / 100}
        redrawKey={redrawKey}
        paint="var(--ts-progress-memory)"
      />
      <MetricBar
        icon={<HardDrive size={13} strokeWidth={2} />}
        label={tsText("磁盘")}
        valueText={node.diskPct?.toFixed(1) ?? "—"}
        unit={node.diskPct === null ? undefined : "%"}
        detailText={capacity(node.diskUsed, node.diskTotal)}
        fraction={(node.diskPct ?? 0) / 100}
        redrawKey={redrawKey}
        paint="var(--ts-progress-disk)"
      />
      <MetricBar
        icon={<Gauge size={13} strokeWidth={2} />}
        label={tsText("负载")}
        valueText={node.load1?.toFixed(2) ?? "—"}
        fraction={node.load1 !== null && node.cpu_cores > 0 ? loadFraction : 0}
        redrawKey={redrawKey}
        paint="var(--ts-progress-load)"
      />
    </div>
  );
}

function NodeTrafficSection({
  node,
  upRate,
  downRate,
  trafficTrend,
  isOnline,
  redrawKey,
}: {
  node: NodeCardNode;
  upRate: ByteRateDisplay;
  downRate: ByteRateDisplay;
  trafficTrend: { up: TrafficTrendSample[]; down: TrafficTrendSample[] };
  isOnline: boolean;
  redrawKey: string;
}) {
  return (
    <div className="card-metric-section server-traffic-section">
      <TrafficStat
        direction="上行"
        totalLabel="出站"
        rate={isOnline && node.netUp !== null ? upRate : null}
        total={formatReading(node.trafficUp, formatBytes)}
        samples={trafficTrend.up}
        live={isOnline}
        offline={node.online === false}
        active={(node.netUp ?? 0) > 0}
        redrawKey={redrawKey}
        color="var(--ts-traffic-up)"
        icon={<ArrowUp size={15} strokeWidth={2.4} />}
      />
      <TrafficStat
        direction="下行"
        totalLabel="入站"
        rate={isOnline && node.netDown !== null ? downRate : null}
        total={formatReading(node.trafficDown, formatBytes)}
        samples={trafficTrend.down}
        live={isOnline}
        offline={node.online === false}
        active={(node.netDown ?? 0) > 0}
        redrawKey={redrawKey}
        color="var(--ts-traffic-down)"
        icon={<ArrowDown size={15} strokeWidth={2.4} />}
      />
    </div>
  );
}

const TRAFFIC_QUOTA_SEGMENTS = 18;

// 每段的位置色是纯常量(trafficQuotaSegmentColor 只依赖位置、与主题无关),预计算一次,避免每
// ~1s metrics tick 为每个点亮段重跑 OKLCH 插值 + 字符串构造。
const TRAFFIC_QUOTA_SEGMENT_COLORS = Array.from(
  { length: TRAFFIC_QUOTA_SEGMENTS },
  (_, i) => trafficQuotaSegmentColor((i + 0.5) / TRAFFIC_QUOTA_SEGMENTS),
);

// 点亮段数:段 i 亮 ⇔ (i+0.5)/N <= fraction。抽成整数后传给 memo 化的 NodeTrafficQuota ——
// fraction 每 tick 微动,但 litCount 只在跨越 1/N 边界时才变,于是稳态下整棵配额条子树能跳过重渲染。
//
// 用量非零但连半段(0.5/18≈2.8%)都点不亮时,返回哨兵值 -1,而不是直接借用 1(点亮整段)——
// 借整段会把 0.01% 的用量夸张成 2.8%。NodeTrafficQuota 看到 -1 会把第 0 段画成"段内一道细边"
// (TRAFFIC_SLIVER_RATIO,与小卡共用同一比例语义),既提示"用过一点"又不失真。这仍是一个离散
// 哨兵值而非连续量,不会破坏上面说的"稳态跳过重渲染"。
function trafficQuotaLitCount(fraction: number) {
  let count = 0;
  for (let i = 0; i < TRAFFIC_QUOTA_SEGMENTS; i++) {
    if ((i + 0.5) / TRAFFIC_QUOTA_SEGMENTS <= fraction) count += 1;
    else break;
  }
  if (count === 0 && fraction > 0) return -1;
  return count;
}

// 流量阈值行:label + 剩余量(剩余量用中性色,不抢眼)、同行的 used / limit(弱化),
// 下面是 18 个独立 segment。每个 segment 按它的绝对位置上色(绿→黄→红,见 trafficQuotaSegmentColor
// / 上面预算好的色数组),只要 used fraction 到达就点亮,否则用中性轨道色 —— 于是点亮区段呈现整条
// 渐变,前沿就能看出离用满还有多远。memo + litCount:父卡片每 tick 重渲染,但只要点亮段数与文案没变
// 就整棵跳过。
const NodeTrafficQuota = memo(function NodeTrafficQuota({
  litCount,
  remainingLabel,
  detail,
  typeLabel,
  reset,
}: {
  litCount: number;
  remainingLabel: string;
  detail: string;
  typeLabel: string;
  reset: TrafficResetDisplay | null;
}) {
  return (
    <div
      className="card-metric-section traffic-quota"
      title={tsText("流量阈值 · {0}", typeLabel)}
    >
      <div className="traffic-quota-head">
        <TrafficQuotaLabel remainingLabel={remainingLabel} reset={reset} />
        <span className="traffic-quota-usage">{detail}</span>
      </div>
      <div className="traffic-quota-track" aria-hidden>
        {TRAFFIC_QUOTA_SEGMENT_COLORS.map((color, i) => {
          // litCount === -1:哨兵值,第 0 段画成段内一道细边(细边宽度 = TRAFFIC_SLIVER_RATIO),
          // 而不是点亮/熄灭一整段。见 trafficQuotaLitCount 顶部注释。
          const background =
            litCount === -1 && i === 0
              ? `linear-gradient(to right, ${color} 0, ${color} ${TRAFFIC_SLIVER_RATIO * 100}%, var(--ts-progress-bg) ${TRAFFIC_SLIVER_RATIO * 100}%, var(--ts-progress-bg) 100%)`
              : i < litCount
                ? color
                : "var(--ts-progress-bg)";
          return <span key={i} className="traffic-quota-segment" style={{ background }} />;
        })}
      </div>
    </div>
  );
});

// memo:父卡片每 ~1s 指标 tick 重渲染时,这里每个 prop 都是引用稳定的 —— ping 数据
// ~60s 才刷新一次 —— 所以 latency/loss 柱子这棵子树能跳过每个 tick 的工作。
// hover 状态收在本段内(两图互斥),悬停时不再重渲整张卡。
const NodeHealthSection = memo(function NodeHealthSection({
  ping,
  pingBuckets,
  redrawKey,
  hasRealHomepagePingBinding,
  shouldRenderPingBars,
  pingLoading,
  pingError,
  latencyColor,
  lossColor,
  failureId,
}: {
  ping: PingOverviewItem;
  pingBuckets: PingOverviewBucket[];
  redrawKey: string;
  hasRealHomepagePingBinding: boolean;
  shouldRenderPingBars: boolean;
  pingLoading: boolean;
  pingError: boolean;
  latencyColor: string;
  lossColor: string;
  failureId?: string;
}) {
  const { t } = useTranslation();
  const [hoveredLatencyIndex, setHoveredLatencyIndex] = useState<number | null>(null);
  const [hoveredLossIndex, setHoveredLossIndex] = useState<number | null>(null);
  const onLatencyHover = useCallback((index: number | null) => {
    setHoveredLatencyIndex(index);
    if (index != null) setHoveredLossIndex(null);
  }, []);
  const onLossHover = useCallback((index: number | null) => {
    setHoveredLossIndex(index);
    if (index != null) setHoveredLatencyIndex(null);
  }, []);
  const { title: emptyTitle, text: emptyText } = pingEmptyLabels(
    hasRealHomepagePingBinding,
    pingLoading,
    pingError,
  );
  const hoveredLatencyBucket =
    hoveredLatencyIndex == null ? null : (pingBuckets[hoveredLatencyIndex] ?? null);
  const hoveredLossBucket =
    hoveredLossIndex == null ? null : (pingBuckets[hoveredLossIndex] ?? null);
  const latencyTooltip = hoveredLatencyBucket
    ? formatHealthBucketTooltip(hoveredLatencyBucket, "latency")
    : null;
  const lossTooltip = hoveredLossBucket
    ? formatHealthBucketTooltip(hoveredLossBucket, "loss")
    : null;

  return (
    <div className="card-metric-section server-health-grid">
      <div className="server-health-block">
        <div className="server-health-head">
          <div className="server-health-label">
            <Clock3 size={13} strokeWidth={2} />
            <span>{t("mcard.latencyLabel")}</span>
          </div>
          <span
            className="server-health-value tabular"
            style={{ color: latencyColor }}
            title={
              pingError && ping.lastValue != null
                ? tsText("首页 Ping 刷新失败，显示上次数据")
                : undefined
            }
          >
            {ping.lastValue != null ? (
              <>
                {Math.round(ping.lastValue)}
                <span className="server-health-unit">ms</span>
              </>
            ) : (
              <span className="server-health-empty" title={emptyTitle}>
                {emptyText}
              </span>
            )}
          </span>
        </div>
        <div className="server-health-chart-wrap">
          {shouldRenderPingBars ? (
            <LatencyBars
              buckets={pingBuckets}
              redrawKey={redrawKey}
              onHoverIndex={onLatencyHover}
            />
          ) : (
            <div className="server-health-placeholder">{tsText("未配置首页 Ping")}</div>
          )}
          <HealthBucketTooltip
            text={latencyTooltip}
            index={hoveredLatencyIndex}
            count={pingBuckets.length}
          />
        </div>
      </div>
      <div
        className="server-health-block"
        id={failureId}
        tabIndex={failureId ? -1 : undefined}
        data-probe-anomaly-target={failureId ? "" : undefined}
        role={failureId ? "group" : undefined}
        aria-label={failureId && ping.loss !== null ? t("mcard.avgLoss", { value: `${ping.loss.toFixed(1)}%` }) : undefined}
      >
        <div className="server-health-head">
          <div className="server-health-label">
            <Unplug size={13} strokeWidth={2} />
            <span>
              <span className="sr-only">{t("chart.probeFailure")}</span>
              <span aria-hidden>{t("mcard.probeFailureLabel")}</span>
            </span>
          </div>
          <span
            className="server-health-value tabular"
            style={{ color: `color-mix(in srgb, ${lossColor} var(--ts-loss-signal-ink), var(--foreground))` }}
            title={
              pingError && ping.loss != null
                ? tsText("首页 Ping 刷新失败，显示上次数据")
                : undefined
            }
          >
            {ping.loss != null ? (
              <>
                {ping.loss.toFixed(1)}
                <span className="server-health-unit">%</span>
              </>
            ) : (
              <span className="server-health-empty" title={emptyTitle}>
                {emptyText}
              </span>
            )}
          </span>
        </div>
        <div className="server-health-chart-wrap">
          {shouldRenderPingBars ? (
            <QualityBars
              buckets={pingBuckets}
              redrawKey={redrawKey}
              onHoverIndex={onLossHover}
            />
          ) : (
            <div className="server-health-placeholder">{tsText("未配置首页 Ping")}</div>
          )}
          <HealthBucketTooltip
            text={lossTooltip}
            index={hoveredLossIndex}
            count={pingBuckets.length}
          />
        </div>
      </div>
    </div>
  );
});

function NodeCardFooter({
  expire,
  expireColor,
  uptime,
}: {
  expire: DisplayStat;
  expireColor: string;
  uptime: DisplayStat;
}) {
  const { t } = useTranslation();
  return (
    <div className="server-card-footer">
      <div className="server-card-meta-grid">
        <FooterStat
          icon={<RefreshCw size={13} strokeWidth={2} />}
          label={t("label.uptimeShort")}
          value={uptime.value}
          unit={uptime.unit}
          color="var(--ts-progress-cpu)"
        />
        <FooterStat
          icon={<Calendar size={13} strokeWidth={2} />}
          label={tsText("到期")}
          value={expire.value}
          unit={expire.unit}
          color={expireColor}
        />
      </div>
    </div>
  );
}

function TrafficStat({
  direction,
  totalLabel,
  rate,
  total,
  samples,
  live,
  offline,
  active,
  redrawKey,
  color,
  icon,
}: {
  direction: "下行" | "上行";
  totalLabel: "入站" | "出站";
  rate: ByteRateDisplay | null;
  total: string;
  samples: TrafficTrendSample[];
  live: boolean;
  offline: boolean;
  active: boolean;
  redrawKey: string;
  color: string;
  icon: ReactNode;
}) {
  // Keep the rate-dependent hues for the plot and current marker, not for functional text.
  const hasRate = live && rate !== null;
  const speedColor = rate ? speedRateColor(rate.unit) : "var(--ts-text-tertiary)";
  const readableColor = direction === "上行" ? "var(--ts-readable-up)" : "var(--ts-readable-down)";
  const last = samples[samples.length - 1];
  const historyColor = rate ? speedColor : last ? speedRateColor(formatByteRate(last.value).unit) : speedColor;
  const markerLabel = hasRate ? tsText(active ? "实时" : "空闲") : tsText(offline ? "离线" : "无样本");
  const peak = samples.length ? `${tsText("峰值速度")}: ${formatByteRateLabel(Math.max(...samples.map(s => s.value)))}` : undefined;
  return (
    <div className="traffic-stat">
      <div className="traffic-stat-head">
        <div className="traffic-stat-label">
          <span style={{ color }}>{icon}</span>
          <span style={{ color: readableColor }}>{tsText(direction)}</span>
        </div>
        <span className="traffic-stat-value tabular" style={{ color: hasRate ? readableColor : 'var(--muted-foreground)' }}>
          {rate?.value ?? "—"}
          <span className="traffic-stat-unit">{rate?.unit}</span>
        </span>
      </div>
      <div className="traffic-stat-trend" title={peak}>
        <TrafficDotStrip samples={samples} color={historyColor} redrawKey={redrawKey} />
        <span
          className="traffic-stat-live"
          data-live={hasRate ? "true" : "false"}
          title={markerLabel}
        >
          <span
            className="traffic-stat-live-dot"
            style={{
              background: speedColor,
            }}
          />
          <span className={hasRate ? undefined : "sr-only"}>{markerLabel}</span>
        </span>
      </div>
      <div className="traffic-stat-foot">
        <div className="traffic-stat-total-label">
          <GlobeArrow direction={totalLabel} color={color} />
          <span>{tsText(totalLabel)}</span>
        </div>
        <span className="tabular">{total}</span>
      </div>
    </div>
  );
}

function TrafficDotStrip({
  samples,
  color,
  redrawKey,
}: {
  samples: TrafficTrendSample[];
  color: string;
  redrawKey: string;
}) {
  // 除非 traffic samples(缓存的 store 快照)或 color 变了,否则保持稳定,
  // 这样 canvas 只在趋势真的变动时才重绘。
  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, width: number, height: number) => {
      if (samples.length === 0) return;
      const slotWidth = width / TRAFFIC_TREND_SAMPLE_COUNT;
      const firstSlot = TRAFFIC_TREND_SAMPLE_COUNT - samples.length;
      // 一次性归一化:safeCanvasColor 解析 var() 并把 hsl() 转成 rgb(),所以
      // baseColor/inactiveColor 对 canvas 安全,mixSrgbTowardWhite 的 hex 输出也是 ——
      // 下面循环里不需要再逐点归一化颜色。
      const baseColor = safeCanvasColor(color);
      const inactiveColor = safeCanvasColor("var(--ts-progress-bg)");

      samples.forEach((sample, index) => {
        const hasTraffic = sample.value > 0;
        const scale = hasTraffic ? 0.72 + sample.level * 0.82 : 0.46;
        const radius = 2 * scale;
        // 用 JS 做 sRGB 混色(不用 canvas 的 color-mix() 字符串,老 WebKit 不认)。
        const tone = hasTraffic
          ? mixSrgbTowardWhite(baseColor, (68 + sample.level * 20) / 100)
          : inactiveColor;
        const x = (firstSlot + index) * slotWidth + slotWidth / 2;
        const y = height / 2;

        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fillStyle = tone;
        ctx.globalAlpha = hasTraffic ? Math.min(1, sample.opacity + 0.05) : 0.46;
        ctx.fill();
      });

      ctx.globalAlpha = 1;
    },
    [samples, color],
  );

  return (
    <CanvasStrip
      className="traffic-dot-strip"
      height={10}
      redrawKey={redrawKey}
      draw={draw}
    />
  );
}

function GlobeArrow({
  direction,
  color,
}: {
  direction: "入站" | "出站";
  color: string;
}) {
  const isInbound = direction === "入站";
  return (
    <span
      className="relative inline-flex items-center justify-center"
      style={{
        width: 18,
        height: 18,
        color,
      }}
      aria-hidden
    >
      <Globe size={15} strokeWidth={1.9} />
      {isInbound ? (
        <ArrowDown
          size={9}
          strokeWidth={2.4}
          className="absolute -right-[2px] bottom-[-1px]"
        />
      ) : (
        <ArrowUp
          size={9}
          strokeWidth={2.4}
          className="absolute -right-[2px] bottom-[-1px]"
        />
      )}
    </span>
  );
}

function FooterStat({
  icon,
  label,
  value,
  unit,
  color,
}: {
  label: string;
  value: string;
  unit?: string;
  color: string;
  icon: ReactNode;
}) {
  return (
    <div className="server-card-meta">
      <div className="server-card-meta-label">
        {icon}
        <span>{label}</span>
      </div>
      <span className="server-card-meta-value tabular" style={{ color: `color-mix(in srgb, ${color} var(--ts-signal-ink, 100%), var(--foreground))` }}>
        {value}
        {unit && <span className="server-card-meta-unit">{unit}</span>}
      </span>
    </div>
  );
}