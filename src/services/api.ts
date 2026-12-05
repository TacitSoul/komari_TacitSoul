// API Service — communicates with Komari backend via RPC2

import { rpc2Client } from '@/lib/rpc2';
import { offlineCache } from '@/lib/offlineCache';
import { SAMPLE_FRESH_MS, metricPresence, reportedNumber, retainTrafficCounters, type NodeSample, type NodeLiveState, type ObservedNodeStatus, type TrafficCounters } from '@/lib/liveTelemetry';
import { sampleServerClock, statusClockNow } from '@/lib/statusClock';
import { sortNodesByAdminOrder } from '@/lib/nodeOrder';
import type {
  RPC2NodeData,
  RPC2NodeStatus,
  RPC2StatusRecord,
  RPC2PingRecord,
  RPC2BasicInfo,
  RPC2PingTask,
  RPC2PingStat,
} from '@/lib/rpc2';
import {
  normalizeLoadRecords,
  normalizeNodeEntries,
  normalizePingRecords,
  normalizeRpcTimestamp,
  readConnectionCounts,
  splitReportedConnections,
  validateLoadHistory,
} from '@/lib/komari-rpc-normalizers';

export interface NodeData {
  uuid: string;
  name: string;
  cpu_name: string;
  virtualization: string;
  arch: string;
  cpu_cores: number;
  os: string;
  gpu_name: string;
  region: string;
  mem_total: number;
  swap_total: number;
  disk_total: number;
  weight: number;
  price: number;
  billing_cycle: number;
  currency: string;
  expired_at: string;
  group: string;
  tags: string;
  created_at: string;
  updated_at: string;
  // Additional fields returned by backend
  kernel_version?: string;
  hidden?: boolean;
  auto_renewal?: boolean;
  traffic_limit?: number;
  traffic_limit_type?: string;
  public_remark?: string;
  ipv4?: string;
  ipv6?: string;
  remark?: string;
}

export interface MetricDefinition {
  name: string;
  description?: unknown;
  type?: string;
  unit?: string;
  retention_days: number;
  metadata?: Record<string, string>;
  created_at?: string;
  updated_at?: string;
}

function normalizeStringMetadata(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;

  const metadata = Object.fromEntries(
    Object.entries(value).filter(([, entry]) => typeof entry === 'string'),
  );
  return Object.keys(metadata).length > 0 ? metadata : undefined;
}

/**
 * Normalize the public:listMetricDefinitions result across Komari versions.
 *
 * v1.2.6 and v1.4.3 return a bare array. A few reverse proxies/wrappers may
 * expose the same RPC result under `definitions` or `data`, so accepting those
 * envelopes keeps the theme harmlessly compatible with them as well.
 */
export function normalizeMetricDefinitionsResponse(result: unknown): MetricDefinition[] {
  let rawDefinitions: unknown = result;
  if (result && typeof result === 'object' && !Array.isArray(result)) {
    const envelope = result as Record<string, unknown>;
    if (Array.isArray(envelope.definitions)) {
      rawDefinitions = envelope.definitions;
    } else if (Array.isArray(envelope.data)) {
      rawDefinitions = envelope.data;
    }
  }

  if (!Array.isArray(rawDefinitions)) return [];

  const definitions = rawDefinitions.flatMap(value => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    const raw = value as Record<string, unknown>;
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    const retentionDays = Number(raw.retention_days);
    if (!name || !Number.isFinite(retentionDays) || retentionDays < 0) return [];

    return [{
      name,
      description: raw.description,
      type: typeof raw.type === 'string' ? raw.type : undefined,
      unit: typeof raw.unit === 'string' ? raw.unit : undefined,
      retention_days: retentionDays,
      metadata: normalizeStringMetadata(raw.metadata),
      created_at: typeof raw.created_at === 'string' ? raw.created_at : undefined,
      updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
    } satisfies MetricDefinition];
  });

  // Definitions should be unique by name. Keep the first valid entry if an
  // older wrapper accidentally concatenates the same list more than once.
  const unique = new Map<string, MetricDefinition>();
  for (const definition of definitions) {
    if (!unique.has(definition.name)) unique.set(definition.name, definition);
  }
  return Array.from(unique.values());
}

export interface UserInfo {
  logged_in: boolean;
  username: string;
  uuid: string;
  '2fa_enabled': boolean;
  sso_id: string;
  sso_type: string;
}

export interface PingStat {
  name: string;
  latest: number;
  avg: number;
  tail: number;
  loss: number;
  min: number;
  max: number;
}

export interface NodeStats {
  cpu: { usage: number };
  ram: { total: number; used: number };
  swap: { total: number; used: number };
  disk: { total: number; used: number };
  network: { up: number; down: number; totalUp: number; totalDown: number };
  /** Whether each live field was actually reported rather than defaulted. */
  liveRateFields?: { up: boolean; down: boolean };
  liveTotals?: { up: boolean; down: boolean };
  liveMetricFields?: number;
  /** Latest verified counter for each direction, independently of live values. */
  lastTraffic?: TrafficCounters;
  load: { load1: number; load5: number; load15: number };
  uptime: number;
  process: number;
  connections: { tcp: number; udp: number };
  message: string;
  updated_at: string;
  ping?: Record<string, PingStat>;
}

export interface LoadHistoryOptions {
  /** Narrow payload to one metric family (common:getRecords load_type) */
  loadType?: string;
}

export interface HistoryWindow<T> {
  count: number;
  records: T[];
  from?: string;
  to?: string;
}

export interface NodeWithStatus extends NodeData {
  liveState?: NodeLiveState;
  /** The projection maps unconfirmed transport state to 'unknown' before rendering. */
  status: ObservedNodeStatus;
  /** Live telemetry. Present only while the node is currently online. */
  stats?: NodeStats;
  /** Most recent telemetry snapshot, retained so offline states can explain
   * what was last known without presenting it as current data. */
  lastStats?: NodeStats;
  /** Timestamp of the most recent successful telemetry report. */
  lastSeenAt?: string;
}

export interface ApiResponse<T> {
  status: 'success' | 'error';
  message: string;
  data: T;
}

// ============================================================
// Request deduplication: concurrent requests with the same key
// share one Promise
// ============================================================

const pendingCalls = new Map<string, Promise<unknown>>();

function dedup<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = pendingCalls.get(key);
  if (existing) return existing as Promise<T>;
  const promise = fn().finally(() => pendingCalls.delete(key));
  pendingCalls.set(key, promise);
  return promise;
}

const PUBLIC_NS_CACHE_KEY = 'komari.supportsPublicNamespace';

function isRpcMethodNotFound(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.message.includes('RPC Error -32601') || error.message.includes('method not found');
}

function loadMaxCountForHours(hours: number): number {
  if (hours <= 1) return 2000;
  if (hours <= 6) return 3000;
  return 4000;
}

/** Narrow load_type projection → full StatusRecord shape for chart adapters */
function adaptFlatLoadRecord(rec: Partial<RPC2StatusRecord> & { time: string; client?: string }): RPC2StatusRecord {
  return {
    client: rec.client || '',
    time: rec.time,
    cpu: rec.cpu ?? 0,
    gpu: rec.gpu ?? 0,
    ram: rec.ram ?? 0,
    ram_total: rec.ram_total ?? 0,
    swap: rec.swap ?? 0,
    swap_total: rec.swap_total ?? 0,
    load: rec.load ?? 0,
    load5: rec.load5 ?? 0,
    load15: rec.load15 ?? 0,
    temp: rec.temp ?? 0,
    disk: rec.disk ?? 0,
    disk_total: rec.disk_total ?? 0,
    net_in: rec.net_in ?? 0,
    net_out: rec.net_out ?? 0,
    net_total_up: rec.net_total_up ?? 0,
    net_total_down: rec.net_total_down ?? 0,
    process: rec.process ?? 0,
    connections: rec.connections ?? 0,
    connections_udp: rec.connections_udp ?? 0,
    uptime: rec.uptime,
    message: rec.message,
  };
}

function adaptPingStats(ping?: Record<string, RPC2PingStat>): Record<string, PingStat> | undefined {
  if (!ping || Object.keys(ping).length === 0) return undefined;
  const out: Record<string, PingStat> = {};
  for (const [key, stat] of Object.entries(ping)) {
    out[key] = {
      name: stat.name,
      latest: stat.latest,
      avg: stat.avg,
      tail: stat.tail,
      loss: stat.loss,
      min: stat.min,
      max: stat.max,
    };
  }
  return out;
}

// ============================================================
// Data format adapters
// ============================================================

/** RPC2 Client object → existing NodeData format */
function adaptNodeData(uuid: string, client: RPC2NodeData): NodeData {
  return {
    uuid: client.uuid || uuid,
    name: client.name,
    cpu_name: client.cpu_name,
    virtualization: client.virtualization,
    arch: client.arch,
    cpu_cores: client.cpu_cores,
    os: client.os,
    gpu_name: client.gpu_name,
    region: client.region,
    mem_total: client.mem_total,
    swap_total: client.swap_total,
    disk_total: client.disk_total,
    weight: client.weight,
    price: client.price,
    billing_cycle: client.billing_cycle,
    currency: client.currency,
    expired_at: client.expired_at,
    group: client.group,
    tags: client.tags,
    created_at: client.created_at,
    updated_at: client.updated_at,
    kernel_version: client.kernel_version,
    hidden: client.hidden,
    auto_renewal: client.auto_renewal,
    traffic_limit: client.traffic_limit,
    traffic_limit_type: client.traffic_limit_type,
    public_remark: client.public_remark,
    ipv4: client.ipv4,
    ipv6: client.ipv6,
    remark: client.remark,
  };
}

/**
 * RPC2 flat StatusRecord → existing nested NodeStats format.
 * Direction: the server fills `net_out` from the agent's upload rate and `net_in` from its
 * download rate (web/rpc/jsonrpc/common.go at 1.6.1), so up ← net_out and down ← net_in.
 */
export function adaptStatusRecord(record: RPC2StatusRecord): NodeStats {
  return adaptNodeStatus({ ...record, load5: record.load5 ?? Number.NaN, load15: record.load15 ?? Number.NaN, online: true });
}

/** RPC2 flat NodeStatus → existing nested NodeStats format */
export function adaptNodeStatus(status: RPC2NodeStatus): NodeStats {
  const connections = splitReportedConnections(status.connections, status.connections_udp);
  const valid = (value: unknown) => reportedNumber(value) !== null;
  const number = (value: unknown) => reportedNumber(value) ?? 0;
  const liveRateFields = { up: valid(status.net_out), down: valid(status.net_in) };
  const observedConnections = readConnectionCounts(status.connections, status.connections_udp);
  return {
    cpu: { usage: number(status.cpu) },
    ram: { total: number(status.ram_total), used: number(status.ram) },
    swap: { total: number(status.swap_total), used: number(status.swap) },
    disk: { total: number(status.disk_total), used: number(status.disk) },
    network: {
      up: liveRateFields.up ? status.net_out : 0,
      down: liveRateFields.down ? status.net_in : 0,
      totalUp: number(status.net_total_up),
      totalDown: number(status.net_total_down),
    },
    liveRateFields,
    liveTotals: { up: valid(status.net_total_up), down: valid(status.net_total_down) },
    liveMetricFields: metricPresence({ cpu: status.cpu, ramUsed: status.ram, ramTotal: status.ram_total,
      diskUsed: status.disk, diskTotal: status.disk_total, swapUsed: status.swap, swapTotal: status.swap_total,
      load1: status.load, load5: status.load5, load15: status.load15, uptime: status.uptime, process: status.process,
      ...observedConnections }),
    load: { load1: number(status.load), load5: number(status.load5), load15: number(status.load15) },
    uptime: number(status.uptime),
    process: number(status.process),
    connections,
    message: status.message || '',
    updated_at: normalizeRpcTimestamp(status.time) ?? '',
    ping: adaptPingStats(status.ping),
  };
}

// ============================================================
// ApiService — calls via RPC2
// ============================================================

class ApiService {
  // Fetch all nodes
  async getNodes(): Promise<NodeData[]> {
    return (await this.getNodeRoster()).nodes;
  }

  async getNodeRoster(): Promise<{ nodes: NodeData[]; source: 'live' | 'cache' | 'error' }> {
    const fallback = () => {
      const cached = offlineCache.getNodes();
      return cached ? { nodes: cached.data, source: 'cache' as const } : { nodes: [], source: 'error' as const };
    };
    return dedup('getNodeRoster', async () => {
      try {
        const [result, orderedNodes] = await Promise.all([
          rpc2Client.call<undefined, Record<string, RPC2NodeData>>('common:getNodes'),
          // Unlike the UUID-keyed common result, this read-only RPC preserves
          // the admin list's underlying array order. Older backends may not
          // expose it; its failure must not discard live authorized metadata.
          rpc2Client.call<undefined, unknown>('public:getNodesInformation', undefined, { timeout: 5_000 }).catch(() => undefined),
        ]);
        if (!result || typeof result !== 'object') return fallback();
        const nodes = sortNodesByAdminOrder(
          normalizeNodeEntries(result).map(([uuid, client]) => adaptNodeData(uuid, client)),
          orderedNodes,
        );
        if (Object.keys(result).length > 0 && nodes.length === 0) return fallback();
        offlineCache.setNodes(nodes);
        return { nodes, source: 'live' as const };
      } catch (error) {
        console.error('RPC2 getNodes failed:', error);
        return fallback();
      }
    });
  }

  // Fetch recent stats for a specific node
  async getNodeRecentStats(uuid: string, options?: { throwOnError?: boolean }): Promise<NodeStats[]> {
    return dedup(`getNodeRecentStats:${uuid}${options?.throwOnError ? ':throw' : ''}`, async () => {
      try {
        const result = await rpc2Client.call<{ uuid: string }, { count: number; records: unknown }>(
          'common:getNodeRecentStatus',
          { uuid }
        );
        if (!result) {
          if (options?.throwOnError) throw new Error('Empty recent status response');
          return [];
        }
        if (!result.records) return [];
        const records = normalizeLoadRecords(result.records, uuid);
        return records.map(adaptStatusRecord);
      } catch (error) {
        console.error('RPC2 getNodeRecentStats failed:', error);
        if (options?.throwOnError) throw error;
        return [];
      }
    });
  }

  // Fetch load history records
  async getLoadHistory(
    uuid: string,
    hours: number = 24,
    options?: LoadHistoryOptions & { throwOnError?: boolean; deduplicate?: boolean; strictRecords?: boolean },
  ): Promise<HistoryWindow<RPC2StatusRecord> | null> {
    const loadType = options?.loadType;
    const dedupKey = `getLoadHistory:${uuid}:${hours}:${loadType ?? 'all'}:${options?.throwOnError ? 'throw' : 'null'}:${options?.strictRecords ? 'strict' : 'normal'}`;
    const request = async () => {
      try {
        const params: {
          type: string;
          uuid: string;
          hours: number;
          maxCount: number;
          load_type?: string;
        } = {
          type: 'load',
          uuid,
          hours,
          maxCount: loadMaxCountForHours(hours),
        };
        if (loadType) params.load_type = loadType;

        const result = await rpc2Client.call<
          typeof params,
          { count: number; records: unknown; from: string; to: string }
        >(
          'common:getRecords',
          params
        );
        if (!result) {
          if (options?.throwOnError) throw new Error('Empty load history response');
          return null;
        }

        if (options?.strictRecords) validateLoadHistory(result.records, result.count);
        const rawRecords = normalizeLoadRecords(result.records, uuid);
        const records = loadType
          ? rawRecords.map(r => adaptFlatLoadRecord(r))
          : rawRecords;

        return {
          count: records.length,
          records,
          from: result.from,
          to: result.to,
        };
      } catch (error) {
        console.error('RPC2 getLoadHistory failed:', error);
        if (options?.throwOnError) throw error;
        return null;
      }
    };
    // An explicit refresh must not reuse an older generation's in-flight response.
    return options?.deduplicate === false ? request() : dedup(dedupKey, request);
  }

  // Fetch ping history records
  async getPingHistory(uuid: string, hours: number = 24, options?: { throwOnError?: boolean }): Promise<HistoryWindow<RPC2PingRecord> & { tasks: { id: number; name: string; interval: number; loss: number; type?: string; avg?: number; latest?: number; max?: number; min?: number; p50?: number; p99?: number; p99_p50_ratio?: number; total?: number }[] } | null> {
    return dedup(`getPingHistory:${uuid}:${hours}${options?.throwOnError ? ':throw' : ''}`, async () => {
      try {
        const result = await rpc2Client.call<
          { type: string; uuid: string; hours: number; maxCount: number },
          { count: number; records: unknown; basic_info: RPC2BasicInfo[]; tasks?: RPC2PingTask[]; from: string; to: string }
        >(
          'common:getRecords',
          { type: 'ping', uuid, hours, maxCount: loadMaxCountForHours(hours) }
        );
        if (!result) {
          if (options?.throwOnError) throw new Error('Empty ping history response');
          return null;
        }

        // RPC2 may return an object map instead of array; ensure records is always an array
        const recordsArray = normalizePingRecords(result.records, uuid);

        // Use tasks from backend response if available; otherwise fallback to building from records
        let tasks: { id: number; name: string; interval: number; loss: number; type?: string; avg?: number; latest?: number; max?: number; min?: number; p50?: number; p99?: number; p99_p50_ratio?: number; total?: number }[];
        const rawTasks = result.tasks;
        if (Array.isArray(rawTasks) && rawTasks.length > 0) {
          tasks = rawTasks.map(t => ({
            id: t.id,
            name: t.name,
            interval: t.interval,
            loss: t.loss ?? 0,
            type: t.type,
            avg: t.avg,
            latest: t.latest,
            max: t.max,
            min: t.min,
            p50: t.p50,
            p99: t.p99,
            p99_p50_ratio: t.p99_p50_ratio,
            total: t.total,
          }));
        } else {
          // Fallback: extract unique task_id set from records
          const taskIds = new Set<number>();
          for (const rec of recordsArray) {
            if (rec.task_id !== undefined) {
              taskIds.add(rec.task_id);
            }
          }
          tasks = Array.from(taskIds).map(id => ({
            id,
            name: `Ping #${id}`,
            interval: 30,
            loss: 0,
          }));
        }

        return {
          count: recordsArray.length,
          records: recordsArray,
          tasks,
          from: result.from,
          to: result.to,
        };
      } catch (error) {
        console.error('RPC2 getPingHistory failed:', error);
        if (options?.throwOnError) throw error;
        return null;
      }
    });
  }

  // Fetch public settings (public:* on 1.2.5+, fallback to common:getPublicInfo)
  async getPublicSettings(): Promise<Record<string, unknown> | null> {
    return dedup('getPublicSettings', async () => {
      const fetchCommon = () =>
        rpc2Client.call<undefined, Record<string, unknown>>('common:getPublicInfo');

      try {
        let result: Record<string, unknown> | undefined;
        let cachedSupport: string | null = null;
        try { cachedSupport = sessionStorage.getItem(PUBLIC_NS_CACHE_KEY); } catch { /* Optional cache. */ }

        if (cachedSupport !== 'false') {
          try {
            result = await rpc2Client.call<undefined, Record<string, unknown>>('public:getPublicSettings');
            try { sessionStorage.setItem(PUBLIC_NS_CACHE_KEY, 'true'); } catch { /* Optional cache. */ }
          } catch (error) {
            if (isRpcMethodNotFound(error)) {
              try { sessionStorage.setItem(PUBLIC_NS_CACHE_KEY, 'false'); } catch { /* Optional cache. */ }
              result = await fetchCommon();
            } else {
              throw error;
            }
          }
        } else {
          result = await fetchCommon();
        }

        if (result && Object.keys(result).length > 0) {
          offlineCache.setPublicInfo(result);
          return result;
        }
        return offlineCache.getPublicInfo()?.data ?? result ?? null;
      } catch (error) {
        console.error('RPC2 getPublicSettings failed:', error);
        return offlineCache.getPublicInfo()?.data ?? null;
      }
    });
  }

  /**
   * Fetch per-metric retention policies exposed by Komari 1.2.6+.
   * v1.4.3 no longer exposes one global metric_retention_days value, so the
   * app config uses this list to calculate safe load and ping windows.
   */
  async getMetricDefinitions(): Promise<MetricDefinition[]> {
    return dedup('getMetricDefinitions', async () => {
      try {
        const result = await rpc2Client.call<undefined, unknown>('public:listMetricDefinitions');
        return normalizeMetricDefinitionsResponse(result);
      } catch (error) {
        // Older compatible servers may not expose metric definitions. The
        // caller will fall back to the legacy public retention fields.
        console.warn('RPC2 listMetricDefinitions unavailable:', error);
        return [];
      }
    });
  }

  // Fetch version info
  async getVersion(): Promise<{ version: string; hash: string }> {
    return dedup('getVersion', async () => {
      try {
        const result = await rpc2Client.call<undefined, { version: string; hash: string }>(
          'common:getVersion'
        );
        return result || { version: 'unknown', hash: 'unknown' };
      } catch (error) {
        console.error('RPC2 getVersion failed:', error);
        return { version: 'unknown', hash: 'unknown' };
      }
    });
  }

  // Fetch user info
  async getUserInfo(): Promise<UserInfo | null> {
    return dedup('getUserInfo', async () => {
      try {
        return await rpc2Client.call<undefined, UserInfo>('common:getMe');
      } catch (error) {
        console.error('RPC2 getUserInfo failed:', error);
        return null;
      }
    });
  }
}

// Create API service instance
export const apiService = new ApiService();

// ============================================================
// WebSocketService — polls common:getNodesLatestStatus via RPC2
// ============================================================

export interface WsMessage {
  online: string[];
  data: Record<string, NodeStats>;
  /** Missing for persisted cache replays, which must not be added to live history. */
  sampledAt?: number;
  sampledIds?: readonly string[];
  /** True when a response cannot establish the age of all its online reports. */
  unverifiable?: boolean;
  /** Newest source sample in an advancing, fresh response; absent on replay. */
  trendAt?: number;
  nodeSamples?: ReadonlyMap<string, NodeSample>;
}

export class WebSocketService {
  private listeners: Set<(data: WsMessage) => void> = new Set();
  private onlineNodes: Set<string> = new Set();
  private nodeData: Map<string, NodeStats> = new Map();
  private pollInFlight: AbortController | null = null;
  /** Visible node UUIDs for subset polling; null = fetch all */
  private pollUuids: string[] | null = null;
  /** Remember the actual subset that needed a full poll, not its array identity. */
  private failedSubset: Set<string> | null = null;
  /** True once we've delivered at least one *fresh* snapshot from the
   *  backend. Used to decide whether an offline-cache replay is still
   *  useful (we don't want to overwrite live data with stale data). */
  private hasFreshSnapshot = false;
  /** Time of the newest accepted wire or cached snapshot; 0 means none. */
  private lastUpdatedAt = 0;
  private lastSampledIds = new Set<string>();
  private lastSourceByNode = new Map<string, number>();
  private lastFreshAtByNode = new Map<string, number>();
  private nodeSamples = new Map<string, NodeSample>();
  private unverifiable = false;

  /** Limit status polls to known visible nodes (merged into existing state). */
  setPollUuids(uuids: string[] | null) {
    this.pollUuids = uuids && uuids.length > 0 ? uuids : null;
    if (this.pollUuids) {
      const visible = new Set(this.pollUuids);
      for (const uuid of this.lastSourceByNode.keys()) if (!visible.has(uuid)) {
        this.lastSourceByNode.delete(uuid);
        this.lastFreshAtByNode.delete(uuid);
      }
      for (const uuid of this.nodeData.keys()) if (!visible.has(uuid)) this.nodeData.delete(uuid);
      for (const uuid of this.onlineNodes) if (!visible.has(uuid)) this.onlineNodes.delete(uuid);
      for (const uuid of this.nodeSamples.keys()) if (!visible.has(uuid)) this.nodeSamples.delete(uuid);
      for (const uuid of this.lastSampledIds) if (!visible.has(uuid)) this.lastSampledIds.delete(uuid);
    }
  }

  connect() {
    // Ensure RPC2 client is connected
    if (rpc2Client.state === 'disconnected') {
      rpc2Client.connect().catch(() => {});
    }
    if (import.meta.env.DEV) {
      console.info('[Komari] WebSocket (RPC2) connected');
    }
    // Warm the UI with the most recent persisted snapshot — this avoids
    // an empty dashboard for the first ~RTT after a cold load and is
    // the primary "offline data" experience: when the backend is truly
    // unreachable the live fetch below will fail and we'll keep this
    // pre-rendered state on screen instead of showing nothing.
    this.replayFromCache();
    // Initial data fetch
    void this.pollLatestStatus();
  }

  /** One snapshot at a time, including any subset-to-full retry. */
  private async pollLatestStatus() {
    if (this.pollInFlight) return;
    const poll = new AbortController();
    this.pollInFlight = poll;
    try {
      const clock = sampleServerClock();
      await this.fetchLatestStatus(poll.signal, false, clock);
    } finally {
      if (this.pollInFlight === poll) this.pollInFlight = null;
    }
  }

  /** Fetch latest node status via RPC2 */
  private async fetchLatestStatus(signal: AbortSignal, forceFull = false, clock = Promise.resolve()): Promise<void> {
    const uuids = forceFull ? null : this.pollUuids;
    const failed = this.failedSubset;
    const sameFailedSubset = uuids && failed && new Set(uuids).size === failed.size
      && uuids.every(uuid => failed.has(uuid));
    const params = uuids && !sameFailedSubset ? { uuids } : undefined;

    try {
      const result = await rpc2Client.call<
        { uuids: string[] } | undefined,
        Record<string, RPC2NodeStatus>
      >(
        'common:getNodesLatestStatus',
        params,
        { signal },
      );
      await clock;
      if (signal.aborted || !result || typeof result !== 'object' || Array.isArray(result)) return;
      const visible = this.pollUuids ? new Set(this.pollUuids) : null;
      const received = Object.entries(result).filter(([uuid, status]) => (!visible || visible.has(uuid)) && typeof status?.online === 'boolean');

      if (params) {
        if (received.length === 0) {
          this.failedSubset = new Set(params.uuids);
          return this.fetchLatestStatus(signal, true);
        }
        this.failedSubset = null;
      }

      // No observed states is not evidence that registered nodes just went offline.
      if (received.length === 0) return;
      const onlineSet = new Set(this.onlineNodes);
      const dataMap: Record<string, NodeStats> = Object.fromEntries(this.nodeData);
      const receipt = statusClockNow();
      const nodeSamples = new Map<string, NodeSample>();
      const observedOnline: number[] = [];
      const advanced: number[] = [];
      let unverifiable = false;
      for (const [uuid, status] of received) {
        const oldReport = this.nodeData.get(uuid);
        const parsed = Date.parse(normalizeRpcTimestamp(status.time) ?? '');
        const sourceValid = Number.isFinite(parsed) && parsed > 0 && parsed <= receipt + 5_000;
        const previous = this.lastSourceByNode.get(uuid);
        if (!status.online) {
          onlineSet.delete(uuid); // An explicit server-side status remains valid even when last telemetry is old.
          nodeSamples.set(uuid, { at: receipt, online: false, fromCache: false });
          const previousAt = Date.parse(oldReport?.updated_at ?? '');
          if (sourceValid && (!Number.isFinite(previousAt) || parsed > previousAt)) {
            dataMap[uuid] = retainTrafficCounters(adaptNodeStatus(status), oldReport);
            this.lastSourceByNode.set(uuid, parsed);
          }
          continue;
        }
        // A replay of the report preceding a confirmed disconnect cannot re-establish the link.
        if (!sourceValid || (previous !== undefined && parsed <= previous && !this.onlineNodes.has(uuid))) {
          unverifiable = true;
          nodeSamples.set(uuid, { at: 0, online: true, fromCache: false, unverifiable: true });
          continue;
        }
        onlineSet.add(uuid);
        const effective = Math.min(receipt, parsed);
        if (previous === undefined || parsed > previous) {
          this.lastSourceByNode.set(uuid, parsed);
          this.lastFreshAtByNode.set(uuid, effective);
          dataMap[uuid] = retainTrafficCounters(adaptNodeStatus(status), oldReport);
          advanced.push(effective);
        }
        const sourceAt = this.lastFreshAtByNode.get(uuid) ?? effective;
        observedOnline.push(sourceAt);
        nodeSamples.set(uuid, { at: sourceAt, online: true, fromCache: false });
      }
      const onlineList = Array.from(onlineSet);
      // A fleet total is as fresh as the oldest contributing online sample.
      const sampledAt = observedOnline.length ? Math.min(...observedOnline) : unverifiable ? this.lastUpdatedAt : receipt;
      const trendAt = !unverifiable && sampledAt > 0 && receipt - sampledAt < SAMPLE_FRESH_MS && advanced.length
        ? Math.max(...advanced) : undefined;
      this.onlineNodes = onlineSet;
      this.nodeData = new Map(Object.entries(dataMap));
      this.hasFreshSnapshot = true;
      this.unverifiable = unverifiable;
      this.lastSampledIds = new Set(received.map(([uuid]) => uuid));
      this.lastUpdatedAt = sampledAt;
      this.nodeSamples = nodeSamples;

      if (!unverifiable) offlineCache.setStatuses(onlineList.filter(uuid => Object.hasOwn(dataMap, uuid)), dataMap);
      this.listeners.forEach(listener => listener({
        online: onlineList, data: dataMap, sampledAt, sampledIds: received.map(([uuid]) => uuid), unverifiable, trendAt, nodeSamples,
      }));
    } catch (error) {
      if (signal.aborted) return;
      if (params) {
        this.failedSubset = new Set(params.uuids);
        return this.fetchLatestStatus(signal, true);
      }
      console.error('RPC2 fetchLatestStatus failed:', error);
      this.replayFromCache();
    }
  }

  /**
   * Restore the most recent persisted snapshot into in-memory state and
   * notify listeners. Cheap & idempotent — the sets/maps are simply
   * rebuilt; if the cache is empty this is a no-op. We deliberately do
   * NOT mark `hasFreshSnapshot` here so that a successful fetch can still
   * overwrite us with live data.
   */
  private replayFromCache() {
    // Disk writes are throttled; reconnecting must not roll live data back.
    if (this.hasFreshSnapshot) return;
    const cached = offlineCache.getStatuses();
    if (!cached || cached.data.online.length === 0 && Object.keys(cached.data.data).length === 0) {
      return;
    }
    const { online, data } = cached.data;
    this.onlineNodes = new Set(online);
    this.nodeData = new Map(Object.entries(data));
    this.lastSampledIds = new Set(Object.keys(data));
    this.lastUpdatedAt = cached.capturedAt;
    this.nodeSamples = new Map(Object.keys(data).map(uuid => [uuid, { at: cached.capturedAt, online: this.onlineNodes.has(uuid), fromCache: true }]));
    this.listeners.forEach(listener => listener({ online, data, nodeSamples: this.nodeSamples }));
  }

  send(data: string) {
    if (data === 'get') {
      void this.pollLatestStatus();
    }
  }

  subscribe(listener: (data: WsMessage) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  disconnect() {
    this.pollInFlight?.abort();
    this.pollInFlight = null;
    // A new connection can recover from a transient subset failure.
    this.failedSubset = null;
  }

  hasSampleFor(uuids: readonly string[]) {
    return this.lastUpdatedAt > 0 && uuids.length > 0 && uuids.every(uuid => this.lastSampledIds.has(uuid));
  }

  getNodeSamples() { return this.nodeSamples; }

  getSampledNodeIds() {
    return this.lastSampledIds;
  }

  getOnlineNodes(): string[] {
    return Array.from(this.onlineNodes);
  }

  getNodeData(uuid: string): NodeStats | undefined {
    return this.nodeData.get(uuid);
  }

  /** Time of the newest accepted snapshot, including a cache replay. */
  getLastUpdatedAt(): number {
    return this.lastUpdatedAt;
  }

  /** True once at least one fresh snapshot has been delivered this session. */
  hasFreshData(): boolean {
    return this.hasFreshSnapshot;
  }

  hasUnverifiableReports(): boolean {
    return this.unverifiable;
  }

  /** Expose ws property for WebSocketStatus component compatibility */
  get ws(): WebSocket | null {
    return rpc2Client.ws;
  }
}

// Create WebSocket service instance
export const wsService = new WebSocketService();