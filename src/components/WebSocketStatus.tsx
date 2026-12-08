import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { WifiOff } from 'lucide-react';
import { rpc2Client, RPC2ConnectionState } from '@/lib/rpc2';
import { wsService } from '../services/api';
import { useNodesContext } from '@/contexts/NodesContext';

/** A quiet footer: keep exceptions and their recovery action, not the healthy readout. */
export function WebSocketStatus() {
  const { t } = useTranslation();
  const { telemetry, sampledIds, nodes } = useNodesContext();
  const [transport, setTransport] = useState(rpc2Client.state);

  useEffect(() => {
    const check = () => setTransport(rpc2Client.state);
    check();
    const interval = setInterval(check, 1_000);
    return () => clearInterval(interval);
  }, []);

  const connected = transport === RPC2ConnectionState.CONNECTED;
  const connecting = transport === RPC2ConnectionState.CONNECTING || transport === RPC2ConnectionState.RECONNECTING;
  const fresh = telemetry === 'fresh';
  const canRetry = !fresh && !connected && !connecting;
  const statusKey = fresh
    ? sampledIds && sampledIds.length < nodes.length ? 'telemetry.partialBadge' : null
    : connecting ? 'ws.connecting' : telemetry === 'waiting' ? 'telemetry.awaiting' : null;

  if (!canRetry && !statusKey) return null;

  const reconnect = () => {
    wsService.disconnect();
    rpc2Client.reconnect();
    wsService.connect();
  };

  return (
    <div className="footer-connection inline-flex min-w-0 flex-wrap items-center" data-sample-state={telemetry}>
      {canRetry ? (
        <button type="button" className="inline-flex min-h-6 items-center gap-1 rounded-sm text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          onClick={reconnect} aria-label={`${t('telemetry.disconnected')} · ${t('action.retry')}`}><WifiOff className="h-3 w-3 shrink-0" aria-hidden />{t('telemetry.disconnected')}</button>
      ) : statusKey && <span role="status">{t(statusKey)}</span>}
    </div>
  );
}
