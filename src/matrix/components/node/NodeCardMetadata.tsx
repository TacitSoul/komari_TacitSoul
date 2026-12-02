import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CircleDollarSign } from 'lucide-react';
import { Popover } from 'radix-ui';
import { tsText } from '@/matrix/i18n/tsText';
import { fitMetadataItems, isMetadataPriceClipped } from './fitMetadataItems';

interface Tag { label: string; color: string }
type MetaItem = { id: string; kind: 'remark' | 'ip' | 'tag'; label: string; color?: string };
interface FitLayout { visible: number[]; priceClipped: boolean }
const EMPTY_LAYOUT: FitLayout = { visible: [], priceClipped: false };

// One observer shared by all mounted matrix metadata rows. Only metadata or size
// changes trigger measurements; periodic CPU/network samples do not relayout chips.
const sizeListeners = new Map<Element, () => void>();
let metadataResizeObserver: ResizeObserver | undefined;
function watchMetadataSize(targets: Element[], measure: () => void) {
  if (typeof ResizeObserver === 'undefined') {
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }
  metadataResizeObserver ??= new ResizeObserver(entries => {
    const callbacks = new Set<() => void>();
    for (const entry of entries) {
      const callback = sizeListeners.get(entry.target);
      if (callback) callbacks.add(callback);
    }
    callbacks.forEach(callback => callback());
  });
  for (const target of targets) {
    sizeListeners.set(target, measure);
    metadataResizeObserver.observe(target);
  }
  return () => {
    for (const target of targets) {
      sizeListeners.delete(target);
      metadataResizeObserver?.unobserve(target);
    }
    if (sizeListeners.size === 0) {
      metadataResizeObserver?.disconnect();
      metadataResizeObserver = undefined;
    }
  };
}

function MetaChip({ item }: { item: MetaItem }) {
  if (item.kind === 'remark') return <span className="server-card-subtitle" data-meta-item title={item.label}>{item.label}</span>;
  if (item.kind === 'ip') return <span className="ip-stack-badge" data-tag="green" data-meta-item>{item.label}</span>;
  return <span className="dstatus-tag-chip" data-tag={item.color} data-meta-item style={{ background: 'var(--ts-tag-bg)', color: 'var(--ts-tag-fg)' }}>{item.label}</span>;
}

/** Always reserve the same second header line. Price is laid out before the
 * flexible chip rail, and no chip can push another metric section downward. */
export const NodeCardMetadata = memo(function NodeCardMetadata({ subtitle, ipv4, ipv6, tags, renewalPrice }: {
  subtitle: string;
  ipv4: boolean;
  ipv6: boolean;
  tags: readonly Tag[];
  renewalPrice: string | null;
}) {
  const items = useMemo<MetaItem[]>(() => [
    ...(subtitle ? [{ id: 'remark', kind: 'remark' as const, label: subtitle }] : []),
    ...(ipv4 ? [{ id: 'ipv4', kind: 'ip' as const, label: 'V4' }] : []),
    ...(ipv6 ? [{ id: 'ipv6', kind: 'ip' as const, label: 'V6' }] : []),
    ...tags.map((tag, i) => ({ id: `tag-${i}`, kind: 'tag' as const, label: tag.label, color: tag.color })),
  ], [subtitle, ipv4, ipv6, tags]);
  const railRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const priceRef = useRef<HTMLSpanElement>(null);
  const [layout, setLayout] = useState<FitLayout>(EMPTY_LAYOUT);
  const hasMetadata = items.length > 0 || Boolean(renewalPrice);

  useLayoutEffect(() => {
    const rail = railRef.current, ruler = measureRef.current;
    if (!rail || !ruler) return;
    const measure = () => {
      const sample = ruler.querySelector<HTMLElement>('[data-meta-more-sample]');
      if (!sample) return;
      const widths = Array.from(ruler.querySelectorAll<HTMLElement>('[data-meta-item]'), chip => chip.getBoundingClientRect().width);
      const price = priceRef.current;
      const priceClipped = Boolean(price && isMetadataPriceClipped(price.scrollWidth, price.clientWidth));
      const gap = Number.parseFloat(getComputedStyle(rail).columnGap) || 0;
      const visible = fitMetadataItems(rail.getBoundingClientRect().width, widths, sample.getBoundingClientRect().width, gap, priceClipped);
      setLayout(previous => previous.priceClipped === priceClipped && previous.visible.length === visible.length && previous.visible.every((index, i) => index === visible[i]) ? previous : { visible, priceClipped });
    };
    measure();
    return watchMetadataSize([rail, ruler, ...(priceRef.current ? [priceRef.current] : [])], measure);
  }, [items, renewalPrice]);

  const visible = layout.visible.filter(index => index < items.length);
  const hiddenCount = items.length - visible.length + (renewalPrice && layout.priceClipped ? 1 : 0);
  const completeTitle = [...items.map(item => item.label), ...(renewalPrice ? [renewalPrice] : [])].join(' · ');

  return (
    <div className="server-card-subtitle-row">
      {hasMetadata && <>
        <div className="matrix-meta-rail" ref={railRef}>
          {visible.map(index => <MetaChip key={items[index].id} item={items[index]} />)}
          {hiddenCount > 0 && <Popover.Root>
            <Popover.Trigger asChild>
              <button type="button" className="matrix-meta-more" title={completeTitle} aria-label={tsText('查看节点信息（{0} 项未完整显示）', hiddenCount)}>+{hiddenCount}</button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content className="matrix-meta-popover" side="bottom" align="start" sideOffset={6} collisionPadding={8} aria-label={tsText('节点信息')}>
                <div className="matrix-meta-popover-title">{tsText('节点信息')}</div>
                <div className="matrix-meta-popover-list">
                  {items.map(item => <MetaChip key={item.id} item={item} />)}
                  {renewalPrice && <span className="dstatus-price-chip matrix-meta-full-price"><CircleDollarSign size={11} strokeWidth={2.2} aria-hidden />{renewalPrice}</span>}
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>}
        </div>
        {renewalPrice && <span className="dstatus-price-chip matrix-meta-price" title={tsText('续费价格 {0}', renewalPrice)}>
          <CircleDollarSign size={11} strokeWidth={2.2} aria-hidden />
          <span className="matrix-meta-price-text" ref={priceRef}>{renewalPrice}</span>
        </span>}
        <div className="matrix-meta-measure" ref={measureRef} aria-hidden="true">
          {items.map(item => <MetaChip key={item.id} item={item} />)}
          <span className="matrix-meta-more" data-meta-more-sample>+{items.length + (renewalPrice ? 1 : 0)}</span>
        </div>
      </>}
    </div>
  );
});
