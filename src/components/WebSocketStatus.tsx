import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { WifiOff } from 'lucide-react';
import { rpc2Client, RPC2ConnectionState } from '@/lib/rpc2';
import { wsService } from '../services/api';
import { useNodesContext } from '@/contexts/NodesContext';

export function WebSocketStatus() {
  const { t, i18n } = useTranslation();
  const { telemetry, sampledAt, sampledIds, nodes } = useNodesContext();
  const [transport, setTransport] = useState(rpc2Client.state);
  const sampleClock = useMemo(() => new Intl.DateTimeFormat(i18n.language, {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }), [i18n.language]);

  useEffect(() => {
    const check = () => setTransport(rpc2Client.state);
    check();
    const interval = setInterval(check, 1_000);
    return () => clearInterval(interval);
  }, []);

  const connected = transport === RPC2ConnectionState.CONNECTED;
  const connecting = transport === RPC2ConnectionState.CONNECTING || transport === RPC2ConnectionState.RECONNECTING;
  const disconnected = !connected && !connecting;
  const fresh = telemetry === 'fresh';
  const transportText = t(connected ? 'telemetry.connected' : connecting ? 'ws.connecting' : 'telemetry.disconnected');
  const partial = sampledIds && sampledIds.length < nodes.length;
  const sampleText = telemetry === 'stale' ? null : t(fresh
    ? partial ? 'telemetry.partialBadge' : 'telemetry.liveBadge' : 'telemetry.awaiting');
  const sampleTime = fresh && sampledAt !== undefined && sampledAt > 0 ? new Date(sampledAt) : null;
  const timeLabel = sampleTime && Number.isFinite(sampleTime.getTime()) ? sampleClock.format(sampleTime) : null;
  const reconnect = () => {
    wsService.disconnect();
    rpc2Client.reconnect();
    wsService.connect();
  };

  return (
    <div className="footer-connection inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1" data-sample-state={telemetry}>
      {disconnected && !fresh ? (
        <button type="button" className="inline-flex min-h-6 items-center gap-1 rounded-sm text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          onClick={reconnect} aria-label={`${transportText} · ${t('action.retry')}`}><WifiOff className="h-3 w-3 shrink-0" aria-hidden />{transportText}</button>
      ) : <span data-transport={transport}>{fresh && !connected ? 'HTTP' : transportText}</span>}
      {sampleText && <span className={fresh && !partial ? 'text-success' : 'text-foreground'} role="status">{sampleText}</span>}
      {sampleTime && timeLabel && (
        <time dateTime={sampleTime.toISOString()} className="tabular-nums">
          {t('footer.sampledAt', { defaultValue: 'Sampled at {{time}}', time: timeLabel })}
        </time>
      )}
    </div>
  );
}
