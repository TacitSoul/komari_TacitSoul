import { memo, useCallback, useMemo, type CSSProperties, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { ChartLine, Folder, MessageSquareText } from 'lucide-react';
import dayjs from 'dayjs';
import type { NodeWithStatus } from '@/services/api';
import { FlagIcon } from '@/components/FlagIcon';
import { useIsIsland } from '@/hooks/useTheme';
import { useAppConfig } from '@/hooks/useAppConfig';
import { IslandSticker } from '@/island/IslandSticker';
import { chooseSticker, visibleStickerTags } from '@/island/sticker';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn, formatUptime, getRegionDisplayName } from '@/lib/utils';
import { formatBytes } from '@/matrix/utils/format';
import { parseTagList, type TagColor } from '@/lib/parseTags';
import { OsLogo, resolveOsInfo } from '@/matrix/components/ui/OsLogo';
import { useMinuteClock } from '@/matrix/hooks/useClock';
import { useNodeLatency } from '@/matrix/hooks/useNodeLatency';
import { formatPriceLabel } from './billing';
import {
  daysUntil,
  expireStatus,
  expireTone,
  normalizeLimitType,
  trafficBar,
  usageStatus,
  type UsageStatus,
} from './cardFormat';
import { PingSummary } from './PingSummary';
import { formatReading, measuredTrafficUsed, readCapacity, readMetric, readNodeTotal, readWireRate } from '@/lib/liveTelemetry';
import { formatResourceUsage } from '@/lib/resourceUsage';

/*
 *   header      flag + name · latency-chart button + OS logo
 *   resources   CPU (with load 1/5/15), memory, disk, traffic in a 2×2 grid of capsule bars
 *   ping        last-hour latency / probe-failure curves + live upload / download
 *   tags        node tags, group, remark (on hover), expiry and price chips
 *   offline     overlay with name, last-online time and tags; hover reveals the last snapshot
 */

export interface TacitCardOptions {
  /** Price chip visible (logged in, or the "show price to visitors" setting). */
  showPrice: boolean;
  /** Group chip on the card. */
  showGroup: boolean;
  /** 2×2 or single-column resource bars. */
  singleColumn: boolean;
  /** Upload / download coloured separately in the traffic hint. */
  splitTrafficColor: boolean;
  /** Logged-in visitors also see the private remark in the hover hint. */
  isLoggedIn: boolean;
}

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

const EXPIRE_TONE = {
  bad: 'var(--ts-readable-error)',
  warn: 'var(--ts-readable-warning)',
  ok: 'var(--ts-readable-success)',
  muted: 'var(--muted-foreground)',
} as const;

interface Chip {
  key: string;
  text: string;
  color?: string;
  icon?: 'group' | 'remark';
  title?: string;
}

const bytes = (value: number | null) => formatReading(value, formatBytes);

function Bar({ pct, status }: { pct: number | null; status: UsageStatus }) {
  return (
    <div className="mcard-bar" role="presentation">
      {pct !== null && <div
        className={`mcard-bar-fill is-end is-${status}${pct > 0 ? ' is-min' : ''}`}
        style={{ width: `${Math.min(Math.max(pct, 0), 100)}%` }}
      />}
    </div>
  );
}

function ChipList({ chips }: { chips: Chip[] }) {
  return (
    <span className="mcard-tags">
      {chips.map((chip) => (
        <span
          key={chip.key}
          className={chip.color ? 'mcard-chip' : 'mcard-chip is-neutral'}
          style={chip.color ? ({ '--chip': chip.color } as CSSProperties) : undefined}
          title={chip.title ?? chip.text}
        >
          {chip.icon === 'group' && <Folder size={14} aria-hidden />}
          {chip.icon === 'remark' && <MessageSquareText size={14} aria-hidden />}
          <span>{chip.text}</span>
        </span>
      ))}
    </span>
  );
}

export const TacitNodeCard = memo(function TacitNodeCard({
  node,
  options,
  onOpenChart,
}: {
  node: NodeWithStatus;
  options: TacitCardOptions;
  onOpenChart?: (uuid: string, name: string) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const island = useIsIsland();
  const { themeConfig } = useAppConfig();
  const showSticker = island && themeConfig.island_stickers;
  const sticker = useMemo(() => showSticker ? chooseSticker(node.uuid, node.tags) : null, [showSticker, node.uuid, node.tags]);
  const now = useMinuteClock();
  const latency = useNodeLatency(node.uuid);

  const offline = node.status === 'offline';
  const stats = node.status === 'online' ? node.stats : undefined;
  const cpu = readMetric(stats, 'cpu');
  const ram = readCapacity(stats, 'ram', node.mem_total);
  const disk = readCapacity(stats, 'disk', node.disk_total);
  const uptime = readMetric(stats, 'uptime');
  const load = (['load1', 'load5', 'load15'] as const).map(field => readMetric(stats, field));
  const up = readNodeTotal(node, 'up');
  const down = readNodeTotal(node, 'down');
  const limit = node.traffic_limit ?? 0;
  const limitType = normalizeLimitType(node.traffic_limit_type, limit > 0 ? 'max' : 'sum');
  const used = measuredTrafficUsed(up, down, limitType);
  const hasLimit = limit > 0;
  const bar = used !== null && hasLimit ? trafficBar(up ?? 0, down ?? 0, limit, limitType) : null;

  const chips = useMemo<Chip[]>(() => {
    const list: Chip[] = visibleStickerTags(parseTagList(node.tags), sticker).map((tag, index) => ({
      key: `tag-${index}`,
      text: tag.label,
      color: tag.color ? TAG_TONE[tag.color] : undefined,
    }));
    if (options.showGroup && node.group) list.push({ key: 'group', text: node.group, icon: 'group' });
    const status = expireStatus(node.expired_at, now);
    if (status !== 'none' && (node.price !== 0 || options.isLoggedIn)) {
      const color = EXPIRE_TONE[expireTone(status)];
      const text =
        status === 'expired'
          ? t('mcard.expired')
          : status === 'long_term'
            ? t('mcard.longTerm')
            : t('mcard.daysLeft', { count: daysUntil(node.expired_at, now) });
      list.push({ key: 'expiry', text, color, title: dayjs(node.expired_at).format('YYYY-MM-DD') });
    }
    if (options.showPrice) {
      const price = formatPriceLabel(node.price, node.currency, node.billing_cycle, t);
      if (price) list.push({ key: 'price', text: price, color: 'var(--primary)' });
    }
    return list;
  }, [node.tags, node.group, node.expired_at, node.price, node.currency, node.billing_cycle, options, now, t, sticker]);

  const os = resolveOsInfo(node.os);
  const detailLines = [
    `${os.name}${node.arch ? ` / ${node.arch}` : ''}${node.virtualization ? ` · ${node.virtualization}` : ''}`,
    node.cpu_name ? `${node.cpu_name}${node.cpu_cores ? ` (${node.cpu_cores}C)` : ''}` : null,
    uptime !== null ? `${t('label.uptime')}: ${formatUptime(uptime, 'minute')}` : null,
    node.public_remark ? `${t('label.remark')}: ${node.public_remark}` : null,
    options.isLoggedIn && node.remark ? `${t('label.privateRemark')}: ${node.remark}` : null,
  ].filter((line): line is string => Boolean(line));

  const detailPath = `/node/${encodeURIComponent(node.uuid)}`;
  const openChart = useCallback(
    (event: MouseEvent) => {
      event.stopPropagation();
      onOpenChart?.(node.uuid, node.name);
    },
    [node.name, node.uuid, onOpenChart],
  );

  const lastOnline = node.lastSeenAt ?? node.lastStats?.updated_at;
  const regionName = getRegionDisplayName(node.region) || undefined;

  return (
    <div
      data-node-uuid={node.uuid}
      className={`mcard is-${node.status}`}
      onClick={() => navigate(detailPath)}
    >
      <header className="mcard-head">
        <div className="mcard-identity">
          {sticker && <IslandSticker sticker={sticker} />}
          <FlagIcon region={node.region} size={island ? 16 : 22} className="mcard-flag" title={regionName} />
          <h2 className="mcard-name" title={node.name}>
            <Link to={detailPath} onClick={event => event.stopPropagation()}>{node.name}</Link>
          </h2>
          {island && (
            <span className={`island-badge is-${node.status}`}>
              {node.status === 'unknown' ? t('telemetry.awaiting') : t(`legend.${node.status}`)}
            </span>
          )}
        </div>
        <div className="mcard-actions">
          {onOpenChart && (
            <button
              type="button"
              className="mcard-icon-btn"
              title={t('mcard.latencyChart')}
              aria-label={t('mcard.latencyChart')}
              onClick={openChart}
            >
              <ChartLine size={20} aria-hidden />
            </button>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="mcard-os" onClick={(event) => event.stopPropagation()}>
                <OsLogo value={node.os} size={26} />
              </span>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="mcard-tip max-w-xs text-xs">
              {detailLines.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </TooltipContent>
          </Tooltip>
        </div>
      </header>

      <div className="mcard-content">
        {offline && (
          <div className="mcard-offline" aria-hidden>
            <div className="mcard-offline-content">
              <div className="mcard-offline-title">
                <FlagIcon region={node.region} size={18} className="mcard-flag" />
                <span>{node.name}</span>
              </div>
              <strong>{t('mcard.offline')}</strong>
              <span className="mcard-num">
                {lastOnline
                  ? t('mcard.lastOnline', { time: dayjs(lastOnline).format('YYYY-MM-DD HH:mm:ss') })
                  : t('mcard.neverOnline')}
              </span>
              {chips.length > 0 && <ChipList chips={chips} />}
            </div>
          </div>
        )}

        <div className="mcard-body">
          <div className={`mcard-resources${options.singleColumn ? ' is-single' : ''}`}>
            <div className="mcard-res">
              <div className="mcard-res-head">
                <span className="mcard-label">CPU</span>
                <span className="mcard-num">{formatResourceUsage(cpu, 1)}</span>
              </div>
              <Bar pct={cpu} status={usageStatus(cpu ?? 0)} />
              <span className="mcard-hint mcard-num" title={t('mcard.loadTitle')}>
                {load.every(value => value === null) ? '—' : load.map(value => formatReading(value, n => n.toFixed(2))).join(', ')}
              </span>
            </div>

            <div className="mcard-res">
              <div className="mcard-res-head">
                <span className="mcard-label">{t('mcard.memory')}</span>
                <span className="mcard-num">{formatResourceUsage(ram.percent, 1)}</span>
              </div>
              <Bar pct={ram.percent} status={usageStatus(ram.percent ?? 0)} />
              <span className="mcard-hint mcard-num">
                {bytes(ram.used)} / {bytes(ram.total)}
              </span>
            </div>

            <div className="mcard-res">
              <div className="mcard-res-head">
                <span className="mcard-label">{t('mcard.disk')}</span>
                <span className="mcard-num">{formatResourceUsage(disk.percent, 1)}</span>
              </div>
              <Bar pct={disk.percent} status={usageStatus(disk.percent ?? 0)} />
              <span className="mcard-hint mcard-num">
                {bytes(disk.used)} / {bytes(disk.total)}
              </span>
            </div>

            <div className="mcard-res">
              <div className="mcard-res-head">
                <span className="mcard-label">{t('mcard.traffic')}</span>
                <span className="mcard-num">{hasLimit ? bar ? `${bar.totalPct.toFixed(1)}%` : '—' : '∞'}</span>
              </div>
              <div className="mcard-bar" role="presentation">
                {bar && (bar.dual ? (
                  <>
                    <div className={`mcard-bar-fill is-up${bar.upPct > 0 ? ' is-min' : ''}`} style={{ width: `${bar.upPct}%` }} />
                    <div
                      className={`mcard-bar-fill is-down is-end${bar.downPct > 0 ? ' is-min' : ''}`}
                      style={{ width: `${bar.downPct}%` }}
                    />
                  </>
                ) : (
                  <div
                    className={`mcard-bar-fill is-end is-${bar.singleColor}${bar.totalPct > 0 ? ' is-min' : ''}`}
                    style={{ width: `${bar.totalPct}%` }}
                  />
                ))}
              </div>
              <span className="mcard-hint mcard-num">
                {hasLimit ? (
                  `${bytes(used)} / ${formatBytes(limit)}`
                ) : (
                  <>
                    <span className={cn('mcard-dir', options.splitTrafficColor && 'is-up')}>↑ {bytes(up)}</span>
                    <span className="mcard-split" />
                    <span className={cn('mcard-dir', options.splitTrafficColor && 'is-down')}>↓ {bytes(down)}</span>
                  </>
                )}
              </span>
            </div>
          </div>

          <PingSummary
            latency={latency}
            up={readWireRate(stats, 'up')}
            down={readWireRate(stats, 'down')}
          />

          {chips.length > 0 && (
            <div className="mcard-row is-tags" aria-label={t('mcard.tags')}>
              <ChipList chips={chips} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
