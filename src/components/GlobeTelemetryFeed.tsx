import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, WifiOff } from 'lucide-react';
import type { NodeWithStatus } from '@/services/api';
import { observeGlobeTransitions, type ConfirmedNodeStatus, type GlobeTransition } from '@/lib/globeTransitions';

const EVENT_VISIBILITY_MS = 8500;

/** Exceptions only. Mounted inside the absolute overlay, not in the stage flow. */
export function GlobeNodeEvents({ nodes }: { nodes: readonly NodeWithStatus[] }) {
  const { t } = useTranslation();
  const previous = useRef(new Map<string, ConfirmedNodeStatus>());
  const [events, setEvents] = useState<GlobeTransition[]>([]);

  useEffect(() => {
    const next = observeGlobeTransitions(previous.current, nodes);
    previous.current = next.confirmed;
    if (!next.events.length) return;
    setEvents(current => {
      const changed = new Set(next.events.map(event => event.uuid));
      return [...next.events, ...current.filter(event => !changed.has(event.uuid))].slice(0, 3);
    });
  }, [nodes]);

  useEffect(() => {
    if (!events.length) return;
    const timeout = window.setTimeout(() => setEvents([]), EVENT_VISIBILITY_MS);
    return () => window.clearTimeout(timeout);
  }, [events]);

  return (
    <div className="globe-stage-events" role="status" aria-atomic="true" data-globe-events>
      {events.map(({ uuid, name, status }) => (
        <span key={uuid} className={`globe-stage-notice is-${status}`} data-globe-event={status} title={name}>
          {status === 'offline' ? <WifiOff size={12} aria-hidden /> : <Check size={12} aria-hidden />}
          {status === 'offline' ? t('hud.nodeWentOffline', { name }) : t('hud.nodeReturned', { name })}
        </span>
      ))}
    </div>
  );
}
