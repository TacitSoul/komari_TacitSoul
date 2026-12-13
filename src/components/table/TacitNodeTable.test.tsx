import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import type { PingOverviewItem } from '@/matrix/types/komari';
import type { NodeWithStatus } from '@/services/api';
import TacitNodeTable from './TacitNodeTable';

const state = vi.hoisted(() => ({ stacked: false, prices: false, sample: null as PingOverviewItem | null }));
afterEach(() => { state.sample = null; });
vi.mock('@/matrix/hooks/usePingOverview', async importOriginal => {
  const actual = await importOriginal<typeof import('@/matrix/hooks/usePingOverview')>();
  return {
    ...actual,
    useNodePingOverview: (uuid: string) => state.sample?.client === uuid ? state.sample : actual.readPingSnapshot(uuid).single,
    readPingSnapshot: (uuid: string) => state.sample?.client === uuid ? { single: state.sample, lines: [] } : actual.readPingSnapshot(uuid),
  };
});
vi.mock('@/lib/rpc2', () => ({ rpc2Client: {} }));
vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => state.stacked }));
vi.mock('@/hooks/useAppConfig', () => ({
  useAppConfig: () => ({
    isLoggedIn: false, loaded: true,
    themeSettingsRaw: { homepagePingBindings: { '7': ['bound'] }, showCostsToGuests: state.prices },
  }),
}));
vi.mock('@tanstack/react-virtual', () => ({
  useWindowVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: index, end: index + 1 })),
    getTotalSize: () => count,
  }),
}));

const bare: NodeWithStatus = {
  uuid: 'bare', name: 'Plain', status: 'online', os: 'Linux', region: 'JP', group: '', tags: '',
  cpu_name: '', cpu_cores: 1, arch: '', virtualization: '', gpu_name: '', mem_total: 8192,
  disk_total: 16384, swap_total: 0, weight: 0, price: 0, currency: '$', billing_cycle: 30,
  expired_at: '0001-01-01T00:00:00Z', created_at: '', updated_at: '',
};
const bound = { ...bare, uuid: 'bound', name: 'Bound', expired_at: '2020-01-01T00:00:00Z' };
function render(nodes: NodeWithStatus[], prices = false) {
  state.prices = prices;
  return renderToStaticMarkup(<MemoryRouter>
    <TacitNodeTable nodes={nodes} allNodes={[bare, bound]} />
  </MemoryRouter>);
}

describe.each([false, true])('optional table columns (stacked=%s)', stacked => {
  it('omits empty columns and sort controls for the current group', () => {
    state.stacked = stacked;
    const html = render([{ ...bare, price: 123 }]);
    expect(html).not.toMatch(/Latency|Expiry|Price|Not configured|\$123|ztable-billing/);
  });

  it('keeps the configured probe, even while waiting, and distinguishes expired nodes', () => {
    state.stacked = stacked;
    const html = render([bare, bound]);
    expect(html).toContain('Latency');
    expect(html).toContain('Expiry');
    expect(html).toContain('Expired');
    expect(html).toContain('Loading');
    expect(html).not.toMatch(/Not configured|0 days/);
    expect(html.match(/class="ztable-billing/g)).toHaveLength(1);
    if (!stacked) expect(html.match(/<td>/g)?.length).toBe(2 * (html.match(/<th /g)?.length ?? 0));
  });

  it('distinguishes a target without samples from one that failed every probe', () => {
    state.stacked = stacked;
    state.sample = {
      taskId: 7, taskName: 'Home', taskType: 'tcp', client: 'bound', isAssigned: true,
      loadState: 'ready', lastValue: null, max: 1, loss: null, samples: [],
    };
    const html = render([bound]);
    expect(html).toContain('No samples');
    expect(html).not.toContain('Unreachable');
  });

  it.each([['icmp', 'Packet loss'], ['tcp', 'Failure rate']])('shows the measured %s summary, target and latest latency', (taskType, heading) => {
    state.stacked = stacked;
    const now = Date.now();
    state.sample = {
      taskId: 7, taskName: '家庭 PVE (TCP 443)', taskType, client: 'bound', isAssigned: true,
      loadState: 'ready', lastValue: 13, max: 101, loss: null,
      samples: [{ time: now - 200_000, value: 101 }, { time: now - 150_000, value: -1 }, { time: now - 110_000, value: 13 }],
    };
    const html = render([bare, bound]);
    expect(html).toContain('class="ztable-target" title="家庭 PVE (TCP 443)">家庭 PVE</span>');
    expect(html).toContain('data-latency-source="latest"');
    expect(html).toContain('>13 ms</span>');
    expect(html).not.toContain('>57 ms</span>');
    expect(html).toContain(heading);
    expect(html).toContain('>33%</span>');
    if (!stacked) expect(html.match(/<td>/g)?.length).toBe(2 * (html.match(/<th /g)?.length ?? 0));
  });

  it('retains complete failure and never substitutes an older average for an absent latest value', () => {
    state.stacked = stacked;
    state.sample = {
      taskId: 7, taskName: 'PVE', taskType: 'icmp', client: 'bound', isAssigned: true,
      loadState: 'ready', lastValue: null, max: 0, loss: 100,
      samples: [{ time: Date.now() - 100_000, value: -1 }],
    };
    const html = render([bound]);
    expect(html).toContain('>100%</span>');
    expect(html).toContain('Unreachable');
    expect(html).not.toContain('data-latency-source="latest"');
  });

  it('keeps an authorized price without adding an empty expiry column', () => {
    state.stacked = stacked;
    const html = render([{ ...bare, price: 123 }], true);
    expect(html).toContain('Price');
    expect(html).toContain('$123');
    expect(html).not.toContain('Expiry');
  });
});
