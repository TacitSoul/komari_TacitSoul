import { formatReading, presentWireRate, readCapacity, readMetric, readNodeTotal, readWireRate } from '@/lib/liveTelemetry';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowDownUp, ArrowUp, MessageSquareText } from 'lucide-react';
import { Popover } from 'radix-ui';
import {
  createColumnHelper,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type Header,
  type SortingState,
  type Table,
} from '@tanstack/react-table';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import dayjs from 'dayjs';
import type { NodeWithStatus } from '@/services/api';
import { FlagIcon } from '@/components/FlagIcon';

import { useAppConfig } from '@/hooks/useAppConfig';
import { useIsMobile } from '@/hooks/useIsMobile';
import { formatExpiryRelative, formatUptime, getExpiryTimestamp, getRegionDisplayName } from '@/lib/utils';
import { parseTagList, type TagColor } from '@/lib/parseTags';
import { OsLogo } from '@/matrix/components/ui/OsLogo';
import { useMinuteClock } from '@/matrix/hooks/useClock';
import { usePingStoreVersion } from '@/matrix/hooks/usePingOverview';
import {
  readNodeLatestLatency,
  resolveLatencySource,
  readNodeLatencyItem,
  readNodeLoss,
  useLatencyFeed,
  useNodeLatency,
  type NodeLatencySummary,
} from '@/matrix/hooks/useNodeLatency';
import { useThemeSettings } from '@/matrix/hooks/useThemeSettings';
import { formatLatency, formatLoss, latencyHeatColor, lossHeatColor } from '@/matrix/utils/latencyScale';
import { isIcmpTask, shortTaskName } from '@/matrix/utils/pingTasks';
import { formatBytes } from '@/matrix/utils/format';
import { canViewCosts } from '@/matrix/utils/themeSettings';
import { formatPriceLabel } from '@/components/cards/billing';
import { expireStatus, formatCompactRate, hasExpiry } from '@/components/cards/cardFormat';
import {
  LATENCY_BLOCKS,
  SEGMENTS,
  capacityTier,
  cpuTier,
  filledSegments,
  groupProbeRows,
  osArchLabel,
  trafficCell,
  type MetricTier,
} from './tableFormat';
import './tacit-table.css';

/*
 * tags), system + uptime, CPU / memory / disk as 10-segment bracketed bars, latency with history
 * blocks, live transfer rate, traffic with its limit-type badge, expiry. Stacked and wide rows
 * share the same sort state, accessors and row model. Latency comes from the shared probe store.
 */

const TAG_TONE: Record<TagColor, string> = {
  red: 'var(--tag-red-fg)',
  amber: 'var(--tag-amber-fg)',
  green: 'var(--tag-green-fg)',
  cyan: 'var(--tag-cyan-fg)',
  blue: 'var(--tag-blue-fg)',
  violet: 'var(--tag-violet-fg)',
  pink: 'var(--tag-pink-fg)',
  gray: 'var(--tag-gray-fg)',
};

interface RowOptions {
  showLatency: boolean;
  showExpiry: boolean;
  showPrice: boolean;
  isLoggedIn: boolean;
  now: number;
}

const segmentIndexes = Array.from({ length: SEGMENTS }, (_, i) => i);

function MetricBar({ pct, tier }: { pct: number; tier: MetricTier }) {
  const filled = filledSegments(pct);
  const tierClass = tier === 'normal' ? '' : ` is-${tier}`;
  return (
    <span className="ztable-metric">
      <span className={`ztable-metric-value${tierClass}`}>{Math.max(0, Math.min(100, pct)).toFixed(1)}%</span>
      <span className="ztable-track" aria-hidden>
        <span className="ztable-segments" style={{ gridTemplateColumns: `repeat(${SEGMENTS}, minmax(0, 1fr))` }}>
          {segmentIndexes.map((i) => (
            <span key={i} className={`ztable-seg${i < filled ? ` is-on${tierClass}` : ''}`} />
          ))}
        </span>
      </span>
    </span>
  );
}

function clock(ms: number | null) {
  return ms == null ? '' : dayjs(ms).format('HH:mm');
}

function LatencyCell({ uuid, online, stacked = false }: { uuid: string; online: boolean; stacked?: boolean }) {
  const { t } = useTranslation();
  const latency = useNodeLatency(uuid, LATENCY_BLOCKS);
  if (!latency.configured || !online) {
    const blank = <span className="ztable-dim">—</span>;
    return stacked ? null : <><td>{blank}</td><td>{blank}</td></>;
  }

  const { latest, loss, taskName, taskType } = latency;
  const icmp = isIcmpTask(taskType);
  const lossLabel = t(icmp ? 'chart.icmpLoss' : 'chart.probeFailure');
  const historyWindow = t('mcard.lastHour');
  const placeholder = t(latency.loading ? 'mcard.loading' : latency.error ? 'mcard.loadFailed' :
    latency.loss === 100 ? 'mcard.unreachable' : 'mcard.noSamples');
  const prefix = taskName ? `${taskName} · ` : '';
  const target = taskName && <span className="ztable-target" title={taskName}>{shortTaskName(taskName)}</span>;
  const value = latest == null ? <span className="ztable-dim">{placeholder}</span> : (
    <span
      className="ztable-latency-value"
      data-latency-source="latest"
      style={{ '--tt-value': latencyHeatColor(latest) } as CSSProperties}
      title={`${prefix}${t('chart.latestProbeLatency')}`}
    >
      {formatLatency(latest)}
    </span>
  );
  const failures = (
    <span
      className={loss == null ? 'ztable-dim' : 'ztable-latency-value'}
      style={loss == null ? undefined : ({ '--tt-value': lossHeatColor(loss) } as CSSProperties)}
      title={`${prefix}${lossLabel} · ${historyWindow}`}
    >
      {formatLoss(loss)}
    </span>
  );
  if (stacked) return (
    <span className="ztable-item-metric ztable-item-probe">
      {target}
      <span className="ztable-probe-readings">
        <span><span className="ztable-item-label">{t('ztable.latency')}</span> {value}</span>
        <span><span className="ztable-item-label">{t(icmp ? 'mcard.packetLossLabel' : 'mcard.probeFailureLabel')}</span> {failures}</span>
      </span>
      <LatencyHistory latency={latency} />
    </span>
  );

  return <>
    <td>
      <span className="ztable-probe">
        <span className="ztable-probe-readings">{target}{value}</span>
        <LatencyHistory latency={latency} />
      </span>
    </td>
    <td>{failures}</td>
  </>;
}

function LatencyHistory({ latency }: { latency: NodeLatencySummary }) {
  const { t } = useTranslation();
  const lossLabel = t(isIcmpTask(latency.taskType) ? 'chart.icmpLoss' : 'chart.probeFailure');
  const withData = latency.buckets.filter((bucket) => bucket.value != null).length;
  const historyWindow = t('mcard.lastHour');
  const label = `${t('ztable.latencyHistory', { count: withData })} · ${historyWindow}`;
  return (
    <span className="ztable-track ztable-blocks" role="img" aria-label={label} title={latency.taskName ? `${latency.taskName} · ${historyWindow}` : historyWindow}>
      <span className="ztable-segments" style={{ gridTemplateColumns: `repeat(${LATENCY_BLOCKS}, minmax(0, 1fr))` }}>
        {latency.buckets.map((bucket) => {
          const has = bucket.value != null;
          const title = [
            `${clock(bucket.startAt)}–${clock(bucket.endAt)}`,
            has ? formatLatency(bucket.value) : null,
            bucket.loss != null ? `${lossLabel} ${formatLoss(bucket.loss)}` : null,
          ].filter(Boolean).join(' · ');
          return (
            <span key={bucket.index} className="ztable-seg-slot" title={has || bucket.loss != null ? title : undefined}>
              <span
                className={`ztable-block${has ? ' has-data' : ''}`}
                style={has ? ({ '--tt-block': latencyHeatColor(bucket.value) } as CSSProperties) : undefined}
              />
            </span>
          );
        })}
      </span>
    </span>
  );
}

function TagLine({ tags, max = 2 }: { tags: string; max?: number }) {
  const list = parseTagList(tags);
  if (list.length === 0) return null;
  const shown = list.slice(0, max);
  const hidden = list.slice(max);
  return (
    <div className="ztable-tags">
      {shown.map((tag, index) => (
        <span key={`${index}-${tag.label}`} style={{ display: 'contents' }}>
          {index > 0 && (
            <span className="ztable-tag-sep" aria-hidden>
              /
            </span>
          )}
          <span
            className="ztable-tag"
            title={tag.label}
            style={tag.color ? ({ '--tt-tag': TAG_TONE[tag.color] } as CSSProperties) : undefined}
          >
            {tag.label}
          </span>
        </span>
      ))}
      {hidden.length > 0 && (
        <span className="ztable-tag-more" title={hidden.map((tag) => tag.label).join(' / ')}>
          +{hidden.length}
        </span>
      )}
    </div>
  );
}

function Remark({ node, isLoggedIn }: { node: NodeWithStatus; isLoggedIn: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const lines = [
    node.public_remark ? `${t('label.remark')}: ${node.public_remark}` : null,
    isLoggedIn && node.remark ? `${t('label.privateRemark')}: ${node.remark}` : null,
  ].filter((line): line is string => Boolean(line));
  if (lines.length === 0) return null;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild {...(!open && { 'aria-controls': undefined })}>
        <button
          type="button"
          className="ztable-remark"
          aria-label={t('ztable.openRemark', { name: node.name })}
          onClick={(event) => event.stopPropagation()}
        >
          <MessageSquareText size={14} aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side="bottom" align="start" sideOffset={6} collisionPadding={12}
          className="ztable-remark-popover" aria-label={t('ztable.openRemark', { name: node.name })}
          onClick={event => event.stopPropagation()}>
          <div className="ztable-remark-body">{lines.join('\n')}</div>
          <Popover.Close className="ztable-remark-close">{t('ztable.closeRemark')}</Popover.Close>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function NameCell({ node, isLoggedIn, linked = false }: { node: NodeWithStatus; isLoggedIn: boolean; linked?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="ztable-name">
      <div className="ztable-name-line">
        <FlagIcon region={node.region} size={14} className="ztable-flag" title={getRegionDisplayName(node.region) || undefined} />
        {linked ? <Link className="ztable-name-text" to={`/node/${node.uuid}`} title={node.name} onClick={event => event.stopPropagation()}>{node.name}</Link>
          : <span className="ztable-name-text" title={node.name}>{node.name}</span>}
        {node.status === 'offline' && <span className="ztable-offline-badge">▲ {t('mcard.offlineShort')}</span>}
        <Remark node={node} isLoggedIn={isLoggedIn} />
      </div>
      <TagLine tags={node.tags} />
    </div>
  );
}

function SystemCell({ node }: { node: NodeWithStatus }) {
  const { t } = useTranslation();
  const uptime = formatReading(readMetric(node.stats, 'uptime'), n => formatUptime(n, 'minute'));
  return (
    <div className="ztable-sys">
      <span className="ztable-sys-line">
        <OsLogo value={node.os} size={16} />
        <span>{osArchLabel(node.os, node.arch)}</span>
      </span>
      <span className="ztable-caption">
        {t('ztable.uptime')}: {uptime}
      </span>
    </div>
  );
}

function nodeTrafficCell(node: NodeWithStatus) {
  return trafficCell(readNodeTotal(node, 'up'), readNodeTotal(node, 'down'), node.traffic_limit, node.traffic_limit_type);
}

function TrafficValue({ node }: { node: NodeWithStatus }) {
  const cell = nodeTrafficCell(node);
  if (!cell.badge) {
    return (
      <span className="ztable-bw">
        <span>↓ {formatReading(readNodeTotal(node, 'down'), formatBytes)}</span>
        <span>↑ {formatReading(readNodeTotal(node, 'up'), formatBytes)}</span>
      </span>
    );
  }
  return (
    <span className="ztable-traffic">
      <span>{cell.text}</span>
      <span className={`ztable-badge is-${cell.type}`}>{cell.badge}</span>
    </span>
  );
}

function BillingCell({ node, options, stacked = false }: { node: NodeWithStatus; options: RowOptions; stacked?: boolean }) {
  const { t } = useTranslation();
  const status = expireStatus(node.expired_at, options.now);
  const price = options.showPrice ? formatPriceLabel(node.price, node.currency, node.billing_cycle, t) : null;
  if (status === 'none' && !price) return stacked ? null : <span className="ztable-dim">—</span>;

  const urgent = status === 'expired' || status === 'critical';
  const main = formatExpiryRelative(node.expired_at, options.now, t);
  const date = getExpiryTimestamp(node.expired_at);
  return (
    <span className={`ztable-billing${urgent ? ' is-urgent' : ''}`} title={date === null ? undefined : dayjs(date).format('YYYY-MM-DD HH:mm')}>
      {main && <span>{main}</span>}
      {price && <span>{price}</span>}
    </span>
  );
}

const columnHelper = createColumnHelper<NodeWithStatus>();

function usage(node: NodeWithStatus, kind: 'cpu' | 'ram' | 'disk'): number | undefined {
  if (kind === 'cpu') return readMetric(node.stats, 'cpu') ?? undefined;
  return readCapacity(node.stats, kind, kind === 'ram' ? node.mem_total : node.disk_total).percent ?? undefined;
}

function liveRateSortValue(node: NodeWithStatus): number | undefined {
  const up = readWireRate(node.stats, 'up');
  const down = readWireRate(node.stats, 'down');
  return up === null || down === null ? undefined : up + down;
}

function priceSortValue(node: NodeWithStatus): number | undefined {
  if (node.price === -1) return 0;
  return Number.isFinite(node.price) && node.price > 0 ? node.price : undefined;
}

function onRowKey(event: KeyboardEvent<HTMLElement>, open: () => void) {
  if (event.target !== event.currentTarget) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    open();
  }
}

const TableRow = memo(function TableRow({
  node,
  options,
  onOpen,
}: {
  node: NodeWithStatus;
  options: RowOptions;
  onOpen: (uuid: string) => void;
}) {
  const online = node.status === 'online';
  const cpu = usage(node, 'cpu');
  const ram = usage(node, 'ram');
  const disk = usage(node, 'disk');
  const open = () => onOpen(node.uuid);
  return (
    <tr
      data-node-uuid={node.uuid}
      className={`ztable-row${node.status === 'offline' ? ' is-offline' : ''}`}
      tabIndex={0}
      onClick={open}
      onKeyDown={(event) => onRowKey(event, open)}
    >
      <td>
        <NameCell node={node} isLoggedIn={options.isLoggedIn} />
      </td>
      <td>
        <SystemCell node={node} />
      </td>
      <td>{cpu != null ? <MetricBar pct={cpu} tier={cpuTier(cpu)} /> : '—'}</td>
      <td>{ram != null ? <MetricBar pct={ram} tier={capacityTier(ram)} /> : '—'}</td>
      <td>{disk != null ? <MetricBar pct={disk} tier={capacityTier(disk)} /> : '—'}</td>
      {options.showLatency && <LatencyCell uuid={node.uuid} online={online} />}
      <td>
        {online && node.stats ? (
          <span className="ztable-bw">
            <span>↓ {presentWireRate(node.stats, 'down', formatCompactRate)}</span>
            <span>↑ {presentWireRate(node.stats, 'up', formatCompactRate)}</span>
          </span>
        ) : (
          '—'
        )}
      </td>
      <td><TrafficValue node={node} /></td>
      {(options.showExpiry || options.showPrice) && <td><BillingCell node={node} options={options} /></td>}
    </tr>
  );
});

const ListItem = memo(function ListItem({
  node,
  options,
  onOpen,
}: {
  node: NodeWithStatus;
  options: RowOptions;
  onOpen: (uuid: string) => void;
}) {
  const { t } = useTranslation();
  const online = node.status === 'online';
  const cpu = usage(node, 'cpu');
  const ram = usage(node, 'ram');
  const disk = usage(node, 'disk');
  const open = () => onOpen(node.uuid);
  return (
    <div
      data-node-uuid={node.uuid}
      className={`ztable-item${node.status === 'offline' ? ' is-offline' : ''}`}
      onClick={open}
    >
      <div className="ztable-item-head">
        <NameCell node={node} isLoggedIn={options.isLoggedIn} linked />
        {(options.showExpiry || options.showPrice) && <BillingCell node={node} options={options} stacked />}
      </div>
      {online ? (
        <div className="ztable-item-metrics">
          <span className="ztable-item-metric">
            <span className="ztable-item-label">CPU</span>
            {cpu != null ? <MetricBar pct={cpu} tier={cpuTier(cpu)} /> : '—'}
          </span>
          <span className="ztable-item-metric">
            <span className="ztable-item-label">{t('mcard.memory')}</span>
            {ram != null ? <MetricBar pct={ram} tier={capacityTier(ram)} /> : '—'}
          </span>
          <span className="ztable-item-metric">
            <span className="ztable-item-label">{t('mcard.disk')}</span>
            {disk != null ? <MetricBar pct={disk} tier={capacityTier(disk)} /> : '—'}
          </span>
          {options.showLatency && <LatencyCell uuid={node.uuid} online={online} stacked />}
        </div>
      ) : null}
      <div className="ztable-item-foot">
        <SystemCell node={node} />
        {online && node.stats && (
          <span className="ztable-bw">
            <span>↓ {presentWireRate(node.stats, 'down', formatCompactRate)}</span>
            <span>↑ {presentWireRate(node.stats, 'up', formatCompactRate)}</span>
          </span>
        )}
        <TrafficValue node={node} />
      </div>
    </div>
  );
});

function SortHeader({
  label,
  sorted,
  onToggle,
  hint,
}: {
  label: string;
  sorted: false | 'asc' | 'desc';
  onToggle?: (event: unknown) => void;
  hint?: string;
}) {
  const hintId = useId();
  return (
    <th scope="col" aria-sort={sorted ? (sorted === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        className={`ztable-sort${sorted ? ' is-active' : ''}`}
        aria-describedby={hint ? hintId : undefined}
        title={hint}
        onClick={onToggle}
      >
        {label}
        <span className="ztable-sort-mark" aria-hidden>
          {sorted ? ` ${sorted === 'asc' ? '▲' : '▼'}` : ' ·'}
        </span>
      </button>
      {hint && <span className="sr-only" id={hintId}>{hint}</span>}
    </th>
  );
}

function sortLabel(header: Header<NodeWithStatus, unknown>) {
  const label = header.column.columnDef.header;
  return String(typeof label === 'function' ? label(header.getContext()) : label ?? '');
}

type SortHints = Partial<Record<string, string>>;

function StackedSort({ table, sortHints }: { table: Table<NodeWithStatus>; sortHints: SortHints }) {
  const { t } = useTranslation();
  const id = useId();
  const headers = table.getFlatHeaders().filter(header => header.column.getCanSort());
  const current = table.getState().sorting.find(sort => headers.some(header => header.column.id === sort.id));
  const hint = current && sortHints[current.id];

  return (
    <div className="ztable-stacked-sort">
      <label htmlFor={id}>{t('filter.sortShort')}</label>
      <select
        id={id}
        value={current?.id ?? ''}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={event => {
          const selected = event.currentTarget.value;
          if (!selected) table.resetSorting(true);
          else table.getColumn(selected)?.toggleSorting(undefined, false);
        }}
      >
        <option value="">{t('ztable.sortDefault', { defaultValue: 'Default order' })}</option>
        {headers.map(header => <option key={header.id} value={header.column.id}>{sortLabel(header)}</option>)}
      </select>
      <button
        type="button"
        aria-label={t('ztable.sortDescending', { defaultValue: 'Descending order' })}
        aria-pressed={current?.desc ?? false}
        disabled={!current}
        onClick={() => table.setSorting(old => old.map(sort => sort.id === current?.id ? { ...sort, desc: !sort.desc } : sort))}
      >
        {!current ? <ArrowDownUp size={16} aria-hidden /> : current.desc ? <ArrowDown size={16} aria-hidden /> : <ArrowUp size={16} aria-hidden />}
      </button>
      {hint && <span id={`${id}-hint`} className="sr-only">{hint}</span>}
    </div>
  );
}

export default function TacitNodeTable({ nodes, allNodes }: { nodes: NodeWithStatus[]; allNodes: NodeWithStatus[] }) {
  useLatencyFeed(allNodes);
  const { t } = useTranslation();
  const navigate = useNavigate();
  const settings = useThemeSettings();
  const { isLoggedIn } = useAppConfig();
  const now = useMinuteClock();
  // The full table needs ≈1240 px of content width (a 1366 px screen); narrower screens get stacked rows.
  const stacked = useIsMobile(1366);
  const [sorting, setSorting] = useState<SortingState>([]);

  // Check configuration for the current group, independently of the current telemetry sample.
  const showLatency = settings.showLatency && nodes.some(node => resolveLatencySource(node.uuid, settings).configured);
  const showExpiry = nodes.some(node => hasExpiry(node.expired_at));
  const showPrice = canViewCosts(settings, isLoggedIn) && nodes.some(node => priceSortValue(node) != null);
  const options = useMemo<RowOptions>(
    () => ({ showLatency, showExpiry, showPrice, isLoggedIn, now }),
    [showLatency, showExpiry, showPrice, isLoggedIn, now],
  );

  const sortingByPing = showLatency && sorting.some(sort => sort.id === 'latency' || sort.id === 'loss');
  const pingVersion = usePingStoreVersion(showLatency);
  const icmpOnly = showLatency && nodes.every(node =>
    !resolveLatencySource(node.uuid, settings).configured ||
    isIcmpTask(readNodeLatencyItem(node.uuid, settings)?.taskType),
  );
  // TanStack caches accessor values on the row model. Invalidate on fresh readings,
  // a changed target or when samples age out of the one-hour loss window.
  const tableData = useMemo(
    () => sortingByPing ? nodes.slice() : nodes,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nodes, sortingByPing, pingVersion, settings, now],
  );
  const sortHints: SortHints = {
    latency: t('ztable.sortLatencyHint'),
    loss: t('ztable.sortLossHint'),
    bandwidth: t('ztable.sortLiveRateHint', { defaultValue: 'Sort uses upload + download.' }),
  };

  const columns = useMemo(
    () => [
      columnHelper.accessor('name', { id: 'name', header: () => t('ztable.name') }),
      columnHelper.accessor((node) => osArchLabel(node.os, node.arch), { id: 'os', header: () => t('ztable.system') }),
      columnHelper.accessor((node) => usage(node, 'cpu'), { id: 'cpu', header: () => 'CPU', sortUndefined: 'last' }),
      columnHelper.accessor((node) => usage(node, 'ram'), { id: 'ram', header: () => t('mcard.memory'), sortUndefined: 'last' }),
      columnHelper.accessor((node) => usage(node, 'disk'), { id: 'disk', header: () => t('mcard.disk'), sortUndefined: 'last' }),
      ...(showLatency
        ? [
            columnHelper.accessor((node) => (node.status === 'online' ? readNodeLatestLatency(node.uuid, settings) : undefined), {
              id: 'latency',
              header: () => t('ztable.latency'),
              sortDescFirst: false,
              sortUndefined: 'last',
            }),
            columnHelper.accessor((node) => (node.status === 'online' ? readNodeLoss(node.uuid, settings, now) : undefined), {
              id: 'loss',
              header: () => t(icmpOnly ? 'mcard.packetLossLabel' : 'mcard.probeFailureLabel'),
              sortDescFirst: false,
              sortUndefined: 'last',
            }),
          ]
        : []),
      columnHelper.accessor(liveRateSortValue, { id: 'bandwidth', header: () => t('ztable.liveRate', { defaultValue: 'Live rate' }), sortUndefined: 'last' }),
      columnHelper.accessor(
        (node) => nodeTrafficCell(node).sortValue,
        { id: 'traffic', header: () => t('mcard.traffic'), sortUndefined: 'last' },
      ),
      ...(showExpiry
        ? [columnHelper.accessor(node => getExpiryTimestamp(node.expired_at) ?? undefined, { id: 'expiry', header: () => t('ztable.expiry'), sortUndefined: 'last' })]
        : showPrice
          ? [columnHelper.accessor(priceSortValue, { id: 'price', header: () => t('ztable.price'), sortUndefined: 'last' })]
          : []),
    ],
    [settings, showLatency, showExpiry, showPrice, icmpOnly, now, t],
  );

  const table = useReactTable({
    data: tableData,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  const sortedRows = table.getRowModel().rows;
  const primarySort = sorting[0]?.id;
  const rows = useMemo(() => {
    if (!showLatency || (primarySort !== 'latency' && primarySort !== 'loss')) return sortedRows;
    const targets = new Map<string, number>();
    for (const node of allNodes) {
      const { taskId } = resolveLatencySource(node.uuid, settings);
      if (taskId != null) targets.set(node.uuid, taskId);
    }
    return groupProbeRows(sortedRows, targets);
  }, [allNodes, primarySort, settings, showLatency, sortedRows]);

  const bodyRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  const updateScrollMargin = useCallback(() => {
    if (!bodyRef.current) return;
    const top = bodyRef.current.getBoundingClientRect().top + window.scrollY;
    setScrollMargin((prev) => (prev === top ? prev : top));
  }, []);
  useEffect(() => {
    updateScrollMargin();
    const observer = new ResizeObserver(updateScrollMargin);
    if (bodyRef.current) {
      observer.observe(bodyRef.current);
      // The sort hint can change the body offset without resizing the body itself.
      if (bodyRef.current.parentElement) observer.observe(bodyRef.current.parentElement);
    }
    window.addEventListener('resize', updateScrollMargin);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateScrollMargin);
    };
  }, [updateScrollMargin]);

  const virtualizer = useWindowVirtualizer({
    count: rows.length,
    estimateSize: () => (stacked ? 168 : 66),
    overscan: stacked ? 5 : 10,
    scrollMargin,
  });
  useEffect(() => {
    virtualizer.measure();
  }, [stacked, virtualizer]);

  const items = virtualizer.getVirtualItems();
  const first = items[0];
  const last = items[items.length - 1];
  const topPad = first ? Math.max(0, first.start - scrollMargin) : 0;
  const bottomPad = last ? Math.max(0, virtualizer.getTotalSize() - (last.end - scrollMargin)) : 0;
  const openNode = useCallback((uuid: string) => navigate(`/node/${uuid}`), [navigate]);
  const colCount = table.getVisibleLeafColumns().length;

  return (
    <div className="ztable">
      {stacked && rows.length > 0 && <StackedSort table={table} sortHints={sortHints} />}
      <div ref={bodyRef}>
        {stacked ? (
          <div className="ztable-list">
            {topPad > 0 && <div aria-hidden style={{ height: topPad }} />}
            {items.map((item) => {
              const row = rows[item.index];
              if (!row) return null;
              return (
                <div key={row.id} ref={virtualizer.measureElement} data-index={item.index}>
                  <ListItem node={row.original} options={options} onOpen={openNode} />
                </div>
              );
            })}
            {bottomPad > 0 && <div aria-hidden style={{ height: bottomPad }} />}
            {rows.length === 0 && <div className="ztable-empty">{t('node.noNodesAvailable')}</div>}
          </div>
        ) : (
          <div className="ztable-scroll">
            <table>
              <thead>
                {table.getHeaderGroups().map((group) => (
                  <tr key={group.id}>
                    {group.headers.map((header) => (
                      <SortHeader
                        key={header.id}
                        label={sortLabel(header)}
                        sorted={header.column.getIsSorted()}
                        onToggle={header.column.getToggleSortingHandler()}
                        hint={sortHints[header.column.id]}
                      />
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {topPad > 0 && (
                  <tr aria-hidden>
                    <td colSpan={colCount} style={{ height: topPad, padding: 0 }} />
                  </tr>
                )}
                {items.map((item) => {
                  const row = rows[item.index];
                  if (!row) return null;
                  return <TableRow key={row.id} node={row.original} options={options} onOpen={openNode} />;
                })}
                {bottomPad > 0 && (
                  <tr aria-hidden>
                    <td colSpan={colCount} style={{ height: bottomPad, padding: 0 }} />
                  </tr>
                )}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={colCount} className="ztable-empty">
                      {t('node.noNodesAvailable')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
