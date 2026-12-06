import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { WifiOff } from 'lucide-react';
import { rpc2Client, RPC2ConnectionState } from '@/lib/rpc2';
import { wsService } from '../services/api';
import { useNodesContext } from '@/contexts/NodesContext';

export function WebSocketStatus() {
  const { t } = useTranslation();
  const { telemetry, sampledAt, sampledIds, nodes } = useNodesContext();
  const [transport, setTransport] = useState(rpc2Client.state);

  useEffect(() => {
    const check = () => setTransport(rpc2Client.state);
    check();
    const interval = setInterval(check, 1_000);
    return () => clearInterval(interval);
  }, []);

  const connected = transport === RPC2ConnectionState.CONNECTED;
  const connecting = transport === RPC2ConnectionState.CONNECTING || transport === RPC2ConnectionState.RECONNECTING;
  const disconnected = !connected && !connecting;
  const transportText = t(connected ? 'telemetry.connected' : connecting ? 'ws.connecting' : 'telemetry.disconnected');
  const partial = sampledIds && sampledIds.length < nodes.length;
  const sampleText = telemetry === 'stale' ? null : t(telemetry === 'fresh'
    ? partial ? 'telemetry.partialBadge' : 'telemetry.liveBadge' : 'telemetry.awaiting');
  const sampleTime = telemetry === 'fresh' && sampledAt ? new Date(sampledAt) : null;
  const timeLabel = sampleTime?.toLocaleString(undefined, { hourCycle: 'h23' });
  const title = [transportText, sampleText, timeLabel && t('telemetry.sampleTime', { time: timeLabel })]
    .filter(Boolean).join(' · ');
  const reconnect = () => {
    wsService.disconnect();
    rpc2Client.reconnect();
    wsService.connect();
  };

  return (
    <div className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap leading-none" title={title} data-sample-state={telemetry}>
      {disconnected && telemetry !== 'fresh' ? (
        <button type="button" className="inline-flex min-h-6 items-center gap-1 rounded-sm text-destructive focus-visible:ring-2 focus-visible:ring-ring"
          onClick={reconnect} aria-label={`${transportText} · ${t('action.retry')}`}><WifiOff className="h-3 w-3" aria-hidden />{transportText}</button>
      ) : <span className="text-muted-foreground" data-transport={transport}>{telemetry === 'fresh' && !connected ? 'HTTP' : transportText}</span>}
      {sampleText && <span className={telemetry === 'fresh' && !partial ? 'text-success' : 'text-foreground'} role="status">{sampleText}</span>}
      {sampleTime && <time dateTime={sampleTime.toISOString()} aria-label={t('telemetry.sampleTime', { time: timeLabel })}
        className="hidden sm:inline text-muted-foreground tabular-nums">{sampleTime.toLocaleTimeString(undefined, { hourCycle: 'h23' })}</time>}
    </div>
  );
}
