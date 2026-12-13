import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import '@/i18n';
import { TacitNodeCard } from '@/components/cards/TacitNodeCard';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ThemeProvider } from '@/hooks/useTheme';
import { metricPresence } from '@/lib/liveTelemetry';
import type { NodeWithStatus, NodeStats } from '@/services/api';
import { getNodeTrafficTrendSnapshot, resetMatrixNodeStore, syncMatrixNodes } from '@/matrix/services/nodeStore';
import { NodeCard } from './NodeCard';

vi.mock('@/lib/rpc2', () => ({ rpc2Client: {} }));
const fixture: NodeWithStatus = {
  uuid: 'test-node', name: 'Classic node', status: 'offline', group: '', region: 'JP', os: 'Linux',
  cpu_name: '', cpu_cores: 2, arch: '', virtualization: '', gpu_name: '', mem_total: 8192,
  disk_total: 16384, swap_total: 0, weight: 0, price: 0, billing_cycle: 0, currency: '',
  expired_at: '', tags: '', created_at: '', updated_at: '',
};
const reading: NodeStats = {
  cpu: { usage: 37.25 }, ram: { used: 0, total: 8192 }, disk: { used: 256, total: 16384 },
  swap: { total: 0, used: 0 }, network: { up: 0, down: 2048, totalUp: 4096, totalDown: 8192 },
  load: { load1: 0.6, load5: 0.1, load15: 0.1 }, uptime: 1800, process: 32,
  connections: { tcp: 5, udp: 0 }, message: '', updated_at: '2025-01-15T12:15:00Z',
};
function render(overrides: Partial<NodeWithStatus> = {}, showCosts = true) {
  syncMatrixNodes([{ ...fixture, ...overrides }]);
  return renderToStaticMarkup(<MemoryRouter><NodeCard uuid={fixture.uuid} showTodayTraffic={false} showCosts={showCosts} /></MemoryRouter>);
}

function renderGridCard(overrides: Partial<NodeWithStatus> = {}) {
  return renderToStaticMarkup(<MemoryRouter><TooltipProvider>
    <TacitNodeCard node={{ ...fixture, status: 'online', stats: reading, ...overrides }} options={{
      showPrice: false, showGroup: true, singleColumn: false, splitTrafficColor: false, isLoggedIn: false,
    }} onOpenChart={() => undefined} />
  </TooltipProvider></MemoryRouter>);
}
const text = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const rates = (html: string) => [...html.matchAll(/<span class="traffic-stat-value tabular"[^>]*>([\s\S]*?)<\/span>\s*<\/span>/g)].map(m => text(m[1]));
const history = () => getNodeTrafficTrendSnapshot(fixture.uuid);

afterEach(resetMatrixNodeStore);

it('pairs CPU with load, then memory with disk, and keeps longer load windows in a tooltip', () => {
  const html = render({ status: 'online', stats: reading });
  expect(text(html)).toMatch(/CPU .*Load 0\.60 .*Memory .*Disk /);
  expect(html).toContain('title="1 min 0.60 · 5 min 0.10 · 15 min 0.10"');
  expect(text(html)).not.toContain('5 min');
});

it('keeps real zero load readings and omits unreported and offline averages', () => {
  const stats = { ...reading, load: { ...reading.load, load1: 0 }, liveMetricFields: metricPresence({ load1: 0, load15: 0.1 }) };
  expect(render({ status: 'online', stats })).toContain('title="1 min 0.00 · 15 min 0.10"');
  expect(render({ status: 'offline', lastStats: stats })).not.toContain('title="1 min');
});

it('keeps an empty traffic track and direction totals for an unlimited grid card', () => {
  const html = renderGridCard();
  expect(html.match(/class="mcard-bar"/g)).toHaveLength(4);
  expect(html).toContain('<span class="mcard-num">∞</span></div><div class="mcard-bar" role="presentation"></div>');
  expect(html).toContain('↑ 4.00 KB');
  expect(html).toContain('↓ 8.00 KB');
  expect(html).toContain('aria-label="Monitoring charts"');
  expect(html).not.toMatch(/mcard-tags|data-ping-metric/);
  const capped = renderGridCard({ traffic_limit: 65536 });
  expect(capped).toContain('<span class="mcard-num">12.5%</span></div><div class="mcard-bar" role="presentation"><div class="mcard-bar-fill is-end is-down is-min"');
});

it('shows a configured expiry independently of a hidden or unset price on both card views', () => {
  const expired_at = '2020-01-01T00:00:00Z';
  expect(renderGridCard({ expired_at })).toContain('Expired');
  expect(render({ expired_at })).toContain('Expired');
});

it.each([
  [30 * 60, '&lt;1 hr', '30 min'],
  [18 * 3600 + 37 * 60, '18 hr', '18 hr 37 min'],
  [27 * 3600, '1 day', '1 day 3 hr'],
])('shows one uptime unit for %s seconds and retains the detailed tooltip', (uptime, short, detail) => {
  const html = render({ status: 'online', stats: { ...reading, uptime } });
  expect(html).toContain(`title="${detail}">${short}</span>`);
});

it('keeps the default leading flag and node link in both Island card headers', ({ onTestFinished }) => {
  syncMatrixNodes([fixture]);
  onTestFinished(() => { vi.unstubAllGlobals(); });
  const headers = (skin: string) => {
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'tacitsoul:skin' ? skin : null });
    const html = renderToStaticMarkup(
      <ThemeProvider>
        <MemoryRouter>
          <NodeCard uuid={fixture.uuid} showTodayTraffic={false} />
          <TooltipProvider>
            <TacitNodeCard node={fixture} options={{
              showPrice: false, showGroup: true, singleColumn: false, splitTrafficColor: false, isLoggedIn: false,
            }} />
          </TooltipProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );
    return html.match(/<header\b.*?<\/header>/gs) ?? [];
  };
  const island = headers('island');
  expect(island).toEqual(headers('default'));
  expect(island[0]).toMatch(/class="server-card-title-row"><span[^>]*height:15px[^>]*><img src="\/assets\/flags\/JP\.svg"[^>]*><\/span><a /);
  expect(island[1]).toMatch(/class="mcard-identity"><img src="\/assets\/flags\/JP\.svg"[^>]*height="22"[^>]*><h2 /);
});

it('omits the metadata row when there is no label, IP or price', () => {
  const empty = render();
  const paid = render({ price: 10, currency: '$', billing_cycle: 30 });
  expect(empty).not.toContain('class="server-card-subtitle-row"');
  expect(paid).toContain('class="server-card-subtitle-row"');
  expect(empty).not.toContain('dstatus-price-chip');
  expect(paid).toContain('class="dstatus-price-chip');
});

it('does not leak hidden cost data or real IPs through metadata measurement or overflow titles', () => {
  const html = render({ price: 9876, currency: '$', billing_cycle: 30, ipv4: '192.0.2.123', ipv6: '2001:db8::123', tags: 'edge<blue>' }, false);
  expect(html).not.toContain('dstatus-price-chip');
  expect(html).not.toContain('9,876');
  expect(html).not.toContain('192.0.2.123');
  expect(html).not.toContain('2001:db8::123');
  expect(html).toContain('V4');
  expect(html).toContain('V6');
  expect(html).toContain('matrix-meta-more');
});

it('distinguishes missing samples from an actually reported zero without changing the original card layout', () => {
  const html = render();
  expect(html).toContain('class="server-card is-offline"');
  expect(html).toContain('class="card-metric-section server-metric-grid"');
  expect(html.match(/metric-track-canvas/g)).toHaveLength(4);
  expect(html.match(/traffic-dot-strip/g)).toHaveLength(2);
  expect(text(html)).toContain('— / 8.00 KB');
  expect(rates(html)).toEqual(['—', '—']);
  expect(history()).toEqual({ up: [], down: [] });
  const online = render({ status: 'online', stats: reading });
  expect(rates(online)).toEqual(['0 B/s', '2.00 KB/s']);
  expect(text(online)).toContain('0.0 %');
  expect(history().up.map(p => p.value)).toEqual([0]);
});

it('keeps recorded peaks and totals but withholds current CPU after disconnect', () => {
  render({ status: 'online', stats: reading });
  const lastStats = { ...reading, updated_at: '2025-01-15T12:15:02Z', network: { ...reading.network, up: 128, down: 1024 } };
  render({ status: 'online', stats: lastStats });
  const html = render({ lastStats });
  expect(history().up.map(p => p.value)).toEqual([0, 128]);
  expect(history().down.map(p => p.value)).toEqual([2048, 1024]);
  expect(rates(html)).toEqual(['—', '—']);
  expect(html).not.toContain('data-live="true"');
  expect(html).toContain('Peak speed: 2.00 KB/s');
  expect(text(html)).not.toContain('37.25 %');
  expect(text(html)).toContain('4.00 KB');
});

it('does not turn an online node without a report into measured idle traffic', () => {
  const html = render({ status: 'online' });
  expect(rates(html)).toEqual(['—', '—']);
  expect(html).not.toContain('data-live="true"');
  expect(history()).toEqual({ up: [], down: [] });
});

it('leaves capacity percentage and quota usage unknown when the needed report is missing', () => {
  const missing = render({ traffic_limit: 4096 });
  expect(text(missing)).toContain('— / 4.00 KB');
  expect(text(missing)).not.toContain('0 B / 4.00 KB');
  const html = render({ status: 'online', mem_total: 0, stats: { ...reading, ram: { used: 128, total: 0 } } });
  expect(text(html)).toContain('128 B / —');
  expect(text(html)).toMatch(/Memory\s+—/);
});
