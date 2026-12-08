import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { Dialog } from 'radix-ui';
import { ArrowUpRight, List, Search, X } from 'lucide-react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { NodeWithStatus } from '@/services/api';
import { clearGlobeRoster, readGlobeRoster, rememberGlobeRoster, type RosterPosition } from '@/lib/globeRosterReturn';
import { nodeRegionCode } from '../earth/earthRegions';
import { FlagIcon } from '../FlagIcon';
import './desktop-globe-roster.css';

interface RosterProps {
  nodes: readonly NodeWithStatus[];
  loading: boolean;
  selectedNodeId: string | null;
  onLocate: (uuid: string) => void;
}

/** A locator, not a second monitoring view. Mount its rows only on demand. */
export function DesktopGlobeRoster({ nodes, loading, selectedNodeId, onLocate }: RosterProps) {
  const { t } = useTranslation();
  const { key: homeKey } = useLocation();
  const navigate = useNavigate();
  const [returned] = useState(() => readGlobeRoster(homeKey, false));
  const [open, setOpen] = useState(() => returned != null);
  const [query, setQuery] = useState(() => returned?.query ?? '');
  const [position, setPosition] = useState(() => returned?.position ?? null);
  const search = useRef<HTMLInputElement>(null);

  const onRestored = useCallback(() => {
    clearGlobeRoster(homeKey, false);
    setPosition(null);
  }, [homeKey]);

  return (
    <Dialog.Root modal={false} open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild {...(!open && { 'aria-controls': undefined })}>
        <button type="button" className="globe-roster-trigger">
          <List size={16} aria-hidden />
          {t('fleet.locator')}
        </button>
      </Dialog.Trigger>
      <Dialog.Content
        className="globe-roster-drawer"
        aria-describedby={undefined}
        onOpenAutoFocus={event => {
          event.preventDefault();
          if (!position) search.current?.focus({ preventScroll: true });
        }}
      >
        <header className="globe-roster-drawer-head">
          <Dialog.Title>{t('fleet.roster')}</Dialog.Title>
          <Dialog.Close asChild>
            <button type="button" className="globe-roster-close" aria-label={t('action.close')}>
              <X size={18} aria-hidden />
            </button>
          </Dialog.Close>
        </header>
        <DesktopRosterList
          nodes={nodes}
          loading={loading}
          selectedNodeId={selectedNodeId}
          query={query}
          setQuery={setQuery}
          search={search}
          position={position}
          onRestored={onRestored}
          onChoose={(uuid, locatable, top) => {
            setOpen(false);
            if (locatable) {
              onLocate(uuid);
            } else {
              rememberGlobeRoster({ homeKey, detailUuid: uuid, mobile: false, query, position: { uuid, top } });
              navigate(`/node/${encodeURIComponent(uuid)}`, { state: { globeRosterHome: homeKey } });
            }
          }}
        />
      </Dialog.Content>
    </Dialog.Root>
  );
}

function DesktopRosterList({ nodes, loading, selectedNodeId, query, setQuery, search, position, onRestored, onChoose }:
  Omit<RosterProps, 'onLocate'> & {
    query: string;
    setQuery: (value: string) => void;
    search: { current: HTMLInputElement | null };
    position: RosterPosition | null;
    onRestored: () => void;
    onChoose: (uuid: string, locatable: boolean, scrollTop: number) => void;
  }) {
  const { t } = useTranslation();
  const list = useRef<HTMLDivElement>(null);
  const needle = query.trim().toLocaleLowerCase();
  const matches = useMemo(() => nodes.flatMap(node => {
    const region = nodeRegionCode(node);
    return !needle || [node.name, node.region, node.group, region].some(value => value?.toLocaleLowerCase().includes(needle))
      ? [{ node, region }] : [];
  }), [nodes, needle]);
  const virtual = matches.length > 200;
  const rows = useVirtualizer({
    count: matches.length,
    getScrollElement: () => list.current,
    getItemKey: i => matches[i]?.node.uuid ?? i,
    estimateSize: () => 48,
    initialOffset: position?.top ?? 0,
    overscan: 8,
    enabled: virtual,
  });

  useLayoutEffect(() => {
    if (!position || !list.current) return;
    const el = list.current;
    el.scrollTop = position.top;
    let frame = 0;
    let remaining = 8;
    const restore = () => {
      const button = el.querySelector<HTMLButtonElement>(`button[data-node-uuid="${CSS.escape(position.uuid)}"]`);
      if (!button && virtual && remaining-- > 0) {
        frame = requestAnimationFrame(restore);
        return;
      }
      if (document.activeElement === document.body || document.activeElement?.closest('.globe-roster-trigger')) {
        (button ?? search.current)?.focus({ preventScroll: true });
      }
      onRestored();
    };
    frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [position, search, virtual, onRestored]);

  const choose = ({ node, region }: typeof matches[number]) => onChoose(node.uuid, region !== null, list.current?.scrollTop ?? 0);
  const item = (entry: typeof matches[number]) => {
    const { node, region } = entry;
    return (
      <button
        type="button" key={node.uuid} className="globe-roster-item" data-node-uuid={node.uuid}
        aria-current={node.uuid === selectedNodeId ? 'true' : undefined}
        onClick={() => choose(entry)}
      >
        {region && <span aria-hidden><FlagIcon region={region} size={16} /></span>}
        <span className="globe-roster-item-name">{node.name}</span>
        {!region && <><ArrowUpRight size={15} aria-hidden /><span className="sr-only"> · {t('action.detail')}</span></>}
      </button>
    );
  };

  return (
    <>
      <div className="globe-roster-search">
        <Search size={16} aria-hidden />
        <input
          type="search" ref={search} value={query} aria-label={t('placeholder.filterNodes')}
          placeholder={t('placeholder.filterNodes')}
          onChange={event => {
            setQuery(event.target.value);
            if (list.current) list.current.scrollTop = 0;
          }}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && matches.length === 1) {
              event.preventDefault();
              choose(matches[0]);
            }
          }}
        />
      </div>
      <div className="globe-roster-list" ref={list} aria-busy={loading && nodes.length === 0 || undefined}>
        {matches.length === 0 ? (
          <p role="status">{t(loading ? 'telemetry.acquiring' : needle ? 'filter.noMatchingNodes' : 'node.noNodesAvailable')}</p>
        ) : virtual ? (
          <div className="relative w-full" style={{ height: rows.getTotalSize() }}>
            {rows.getVirtualItems().map(row => (
              <div key={row.key} ref={rows.measureElement} data-index={row.index} className="absolute inset-x-0 top-0"
                style={{ transform: `translateY(${row.start}px)` }}>
                {item(matches[row.index])}
              </div>
            ))}
          </div>
        ) : matches.map(item)}
      </div>
    </>
  );
}
