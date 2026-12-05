import { useState, useEffect, useCallback, useRef } from 'react';
import { apiService, wsService, type PingStat } from '../services/api';
import type { NodeWithStatus, NodeStats, WsMessage } from '../services/api';
import { pushFleetRate, resetFleetRateHistory } from '@/lib/fleetRateHistory';
import { readWireRate, retainTrafficCounters, type NodeSample } from '@/lib/liveTelemetry';

/**
 * Compare a stored, normalised `NodeStats` to the *raw* stats payload coming
 * off the wire. Designed to short-circuit the WS hot loop: if every value
 * the UI actually reads is unchanged, we keep the previous node reference,
 * which lets `React.memo` on NodeCard / NodeTable rows bail out cleanly.
 *
 * `prev` is normalised (no missing fields), `raw` is whatever the server
 * sent — fall back to 0 / '' so the comparison mirrors the normalisation
 * logic in the caller exactly.
 */
function pingStatsEqual(
  prev?: Record<string, PingStat>,
  next?: Record<string, PingStat>,
): boolean {
  if (!prev && !next) return true;
  if (!prev || !next) return false;
  const prevKeys = Object.keys(prev);
  const nextKeys = Object.keys(next);
  if (prevKeys.length !== nextKeys.length) return false;
  for (const key of prevKeys) {
    const a = prev[key];
    const b = next[key];
    if (!b) return false;
    if (a.latest !== b.latest || a.avg !== b.avg || a.loss !== b.loss) return false;
  }
  return true;
}

function rawStatsEqual(
  prev: NodeStats | undefined,
  raw: NodeStats | undefined,
): boolean {
  if (!prev && !raw) return true;
  if (!prev || !raw) return false;
  return (
    prev.cpu.usage === (raw.cpu?.usage || 0) &&
    prev.ram.used === (raw.ram?.used || 0) &&
    prev.ram.total === (raw.ram?.total || 0) &&
    prev.swap.used === (raw.swap?.used || 0) &&
    prev.swap.total === (raw.swap?.total || 0) &&
    prev.disk.used === (raw.disk?.used || 0) &&
    prev.disk.total === (raw.disk?.total || 0) &&
    prev.liveRateFields?.up === raw.liveRateFields?.up &&
    prev.liveRateFields?.down === raw.liveRateFields?.down &&
    prev.liveTotals?.up === raw.liveTotals?.up && prev.liveTotals?.down === raw.liveTotals?.down &&
    prev.liveMetricFields === raw.liveMetricFields &&
    prev.lastTraffic?.up?.value === raw.lastTraffic?.up?.value && prev.lastTraffic?.down?.value === raw.lastTraffic?.down?.value &&
    prev.network.up === (raw.network?.up || 0) &&
    prev.network.down === (raw.network?.down || 0) &&
    prev.network.totalUp === (raw.network?.totalUp || 0) &&
    prev.network.totalDown === (raw.network?.totalDown || 0) &&
    prev.load.load1 === (raw.load?.load1 || 0) &&
    prev.load.load5 === (raw.load?.load5 || 0) &&
    prev.load.load15 === (raw.load?.load15 || 0) &&
    prev.uptime === (raw.uptime || 0) &&
    prev.process === (raw.process || 0) &&
    prev.connections.tcp === (raw.connections?.tcp || 0) &&
    prev.connections.udp === (raw.connections?.udp || 0) &&
    prev.updated_at === (raw.updated_at || prev.updated_at) &&
    pingStatsEqual(prev.ping, raw.ping)
  );
}

/** Keep the UI model's live snapshot normalised in one place. Offline nodes
 * deliberately do not receive this value as `stats`; their previous snapshot
 * is retained separately as `lastStats` so it can never be mistaken for live
 * telemetry. */
function normalizeLiveStats(rawStats: NodeStats | undefined): NodeStats | undefined {
  if (!rawStats) return undefined;
  return {
    cpu: { usage: rawStats.cpu?.usage || 0 },
    ram: { total: rawStats.ram?.total || 0, used: rawStats.ram?.used || 0 },
    swap: { total: rawStats.swap?.total || 0, used: rawStats.swap?.used || 0 },
    disk: { total: rawStats.disk?.total || 0, used: rawStats.disk?.used || 0 },
    network: {
      up: rawStats.network?.up || 0,
      down: rawStats.network?.down || 0,
      totalUp: rawStats.network?.totalUp || 0,
      totalDown: rawStats.network?.totalDown || 0,
    },
    liveRateFields: rawStats.liveRateFields,
    liveTotals: rawStats.liveTotals,
    liveMetricFields: rawStats.liveMetricFields,
    lastTraffic: rawStats.lastTraffic,
    load: {
      load1: rawStats.load?.load1 || 0,
      load5: rawStats.load?.load5 || 0,
      load15: rawStats.load?.load15 || 0,
    },
    uptime: rawStats.uptime || 0,
    process: rawStats.process || 0,
    connections: { tcp: rawStats.connections?.tcp || 0, udp: rawStats.connections?.udp || 0 },
    message: rawStats.message || '',
    updated_at: rawStats.updated_at || '',
    ping: rawStats.ping,
  };
}

export function useNodes() {
  const [nodes, setNodes] = useState<NodeWithStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rosterSource, setRosterSource] = useState<'live' | 'cache' | 'error' | null>(null);
  const [sample, setSample] = useState({ at: 0, fromCache: false, unverifiable: false, ids: [] as string[],
    nodeSamples: new Map() as ReadonlyMap<string, NodeSample> });
  const nodesRef = useRef<NodeWithStatus[]>([]);
  const rosterRef = useRef('');

  // Fetch node list
  const fetchNodes = useCallback(async () => {
    // Background metadata refreshes must not replace the live list with skeletons.
    setLoading(nodesRef.current.length === 0);
    try {
      const roster = await apiService.getNodeRoster();
      const nodeData = roster.nodes;
      const available = roster.source === 'live';
      setError(available ? null : 'roster');
      if (!available && nodesRef.current.length > 0) { setRosterSource('cache'); return; }
      setRosterSource(roster.source);
      if (roster.source === 'error') return;
      const key = JSON.stringify(nodeData.map(n => n.uuid).sort());
      const rosterChanged = key !== rosterRef.current;
      if (rosterChanged) {
        rosterRef.current = key;
        resetFleetRateHistory();
        setSample({ at: 0, fromCache: false, unverifiable: false, ids: [], nodeSamples: new Map() });
      }
      const observed = wsService.getSampledNodeIds();
      const knownIds = nodeData.filter(n => observed.has(n.uuid)).map(n => n.uuid);
      const wireOnline = new Set(wsService.getOnlineNodes());

      // Preserve the live snapshot while refreshing static node metadata. This
      // avoids throwing away the last-known state before the next WS tick.
      const previousByUuid = new Map(nodesRef.current.map(node => [node.uuid, node]));
      const nodesWithStatus: NodeWithStatus[] = nodeData.map(node => {
        const previous = previousByUuid.get(node.uuid);
        const known = observed.has(node.uuid);
        const isOnline = known ? wireOnline.has(node.uuid) : previous?.status === 'online';
        const lastStats = previous?.lastStats ?? wsService.getNodeData(node.uuid);
        return {
          ...node,
          status: isOnline ? 'online' : 'offline',
          stats: isOnline ? (known ? wsService.getNodeData(node.uuid) : previous?.stats) : undefined,
          lastStats,
          lastSeenAt: previous?.lastSeenAt ?? lastStats?.updated_at,
        };
      });
      
      nodesRef.current = nodesWithStatus;
      setNodes(nodesWithStatus);
      if (rosterChanged && knownIds.length) setSample({ at: wsService.getLastUpdatedAt(), fromCache: !wsService.hasFreshData(), unverifiable: wsService.hasUnverifiableReports(), ids: knownIds, nodeSamples: wsService.getNodeSamples() });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch node data');
      setRosterSource(nodesRef.current.length > 0 ? 'cache' : 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  // Refresh node data
  const refreshNodes = useCallback(async () => {
    await fetchNodes();
  }, [fetchNodes]);

  // Re-read metadata/order when returning from the admin list, and periodically
  // while visible. Live status ticks alone never carry updated server weights.
  useEffect(() => {
    const refreshIfVisible = () => {
      if (!document.hidden) void fetchNodes();
    };
    void fetchNodes();
    window.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);
    const interval = setInterval(refreshIfVisible, 30_000);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', refreshIfVisible);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [fetchNodes]);

  // Subset status polling to known nodes once the list is loaded
  const rosterKey = JSON.stringify(nodes.map(n => n.uuid).sort());
  useEffect(() => { wsService.setPollUuids(JSON.parse(rosterKey)); }, [rosterKey]);

  // Set up WebSocket listener
  useEffect(() => {
    const handleWebSocketData = (data: WsMessage) => {
      if (data.online && data.data) {
        const prevNodes = nodesRef.current;
        const onlineSet = new Set(data.online);
        const covered = new Set(data.sampledIds ?? Object.keys(data.data));
        const ids = prevNodes.filter(n => covered.has(n.uuid)).map(n => n.uuid);
        const complete = ids.length > 0 && ids.length === prevNodes.length;
        if (ids.length > 0) {
          const at = data.sampledAt ?? wsService.getLastUpdatedAt();
          setSample(old => ({ at, fromCache: data.sampledAt === undefined, unverifiable: !!data.unverifiable, nodeSamples: data.nodeSamples ?? wsService.getNodeSamples(),
            ids: old.ids.length === ids.length && old.ids.every((id, i) => id === ids[i]) ? old.ids : ids }));
        }
        if (data.trendAt && prevNodes.length > 0) {
          const sum = (dir: 'up' | 'down') => {
            if (!complete) return null;
            const online = prevNodes.filter(n => onlineSet.has(n.uuid));
            if (online.length === 0) return null;
            return online.reduce<number | null>((acc, n) => {
              const rate = readWireRate(data.data[n.uuid], dir);
              return acc !== null && rate !== null ? acc + rate : null;
            }, 0);
          };
          pushFleetRate(sum('up'), sum('down'), data.trendAt);
        }
        let changed = false;
        const nextNodes = prevNodes.map(node => {
          if (!covered.has(node.uuid)) return node;
          const isOnline = onlineSet.has(node.uuid);
          const newStatus: 'online' | 'offline' = isOnline ? 'online' : 'offline';
          const rawStats = data.data[node.uuid];

          // Fast path: when both status and the raw stats payload are
          // equivalent to what we already hold, return the previous node
          // reference unchanged. This is the hot loop for every WS tick, so
          // skipping the spread + new-object allocation here is what makes
          // memoised NodeCards actually bail out of re-render.
          if (node.status === newStatus && rawStatsEqual(node.stats, rawStats)) {
            return node;
          }

          const newStats = normalizeLiveStats(rawStats);
          const previousLastStats = node.lastStats ?? (node.status === 'online' ? node.stats : undefined);
          const reportAt = Date.parse(newStats?.updated_at ?? '');
          const previousAt = Date.parse(previousLastStats?.updated_at ?? '');
          const nextLastStats = newStats && reportAt > 0 && (!Number.isFinite(previousAt) || reportAt > previousAt)
            ? retainTrafficCounters(newStats, previousLastStats) : previousLastStats;
          const nextLastSeenAt = nextLastStats?.updated_at ?? node.lastSeenAt;

          changed = true;
          return {
            ...node,
            status: newStatus,
            stats: isOnline ? newStats : undefined,
            lastStats: nextLastStats,
            lastSeenAt: nextLastSeenAt,
          };
        });

        if (changed) {
          nodesRef.current = nextNodes;
          setNodes(nextNodes);
        }
      }
    };

    // Subscribe to WebSocket data
    const unsubscribe = wsService.subscribe(handleWebSocketData);
    
    // Connect WebSocket
    wsService.connect();

    // Set up timer to request data every 2 seconds.
    //
    // Skip the request when the page is hidden — the user can't see anything
    // anyway, and on tabs left open in the background this single change
    // takes the network/CPU floor of this hook close to zero. The next
    // visible tick will resync state because the WebSocket is still
    // connected and the next `send('get')` will deliver fresh stats.
    const intervalId = setInterval(() => {
      if (document.hidden) return;
      wsService.send('get');
    }, 2000);

    // Cleanup function
    return () => {
      clearInterval(intervalId);
      unsubscribe();
      // Don't disconnect WebSocket here, as other components may also need it
    };
  }, []);

  // Get details for a specific node
  const getNodeDetails = useCallback(async (uuid: string) => {
    try {
      const [recentStats, loadHistory, pingHistory] = await Promise.all([
        apiService.getNodeRecentStats(uuid),
        apiService.getLoadHistory(uuid, 24),
        apiService.getPingHistory(uuid, 24)
      ]);

      return {
        recentStats,
        loadHistory,
        pingHistory
      };
    } catch (err) {
      console.error('Failed to fetch node details:', err);
      return null;
    }
  }, []);

  // Get nodes by group
  const getNodesByGroup = useCallback((group: string) => {
    return nodes.filter(node => node.group === group);
  }, [nodes]);

  // Get all groups
  const getGroups = useCallback(() => {
    return Array.from(new Set(nodes.map(node => node.group).filter(Boolean)));
  }, [nodes]);

  // Get online node count
  const getOnlineCount = useCallback(() => {
    return nodes.filter(node => node.status === 'online').length;
  }, [nodes]);

  // Get offline node count
  const getOfflineCount = useCallback(() => {
    return nodes.filter(node => node.status === 'offline').length;
  }, [nodes]);

  return {
    nodes,
    loading,
    error,
    rosterSource,
    sample,
    refreshNodes,
    getNodeDetails,
    getNodesByGroup,
    getGroups,
    getOnlineCount,
    getOfflineCount
  };
}