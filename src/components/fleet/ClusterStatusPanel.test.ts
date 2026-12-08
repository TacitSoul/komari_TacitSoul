import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it } from 'vitest';
import type { NodeWithStatus } from '@/services/api';
import en from '@/locales/en.json';
import hans from '@/locales/zh-Hans.json';
import hant from '@/locales/zh-Hant.json';
import { ClusterStatusPanel } from './ClusterStatusPanel';
import { pushFleetRate, resetFleetRateHistory } from '@/lib/fleetRateHistory';
import { FleetStatusCounts } from './FleetStatusCounts';

const languages = [
  { lng: 'zh-Hans', resource: hans, expand: '展开趋势', status: '节点状态' },
  { lng: 'zh-Hant', resource: hant, expand: '展開趨勢', status: '節點狀態' },
  { lng: 'en', resource: en, expand: 'Show trends', status: 'Node status' },
] as const;

type Language = typeof languages[number];

function node(uuid: string, status: 'online' | 'offline', up: number, down: number): NodeWithStatus {
  return {
    uuid, name: uuid, status, cpu_name: '', virtualization: '', arch: '', cpu_cores: 1,
    os: 'Linux', gpu_name: '', region: 'US', mem_total: 1, swap_total: 0, disk_total: 1,
    weight: 0, price: 0, billing_cycle: 30, currency: '', expired_at: '', group: '', tags: '',
    created_at: '', updated_at: '',
    stats: {
      cpu: { usage: 0 }, ram: { used: 0, total: 1 }, swap: { used: 0, total: 0 },
      disk: { used: 0, total: 1 }, network: { up, down, totalUp: 0, totalDown: 0 },
      load: { load1: 0, load5: 0, load15: 0 }, uptime: 1, process: 1,
      connections: { tcp: 0, udp: 0 }, message: '', updated_at: '',
    },
  };
}

async function panel(nodes: NodeWithStatus[], language: Language = languages[2], onOpenAssetStats?: () => void) {
  const i18n = createInstance();
  await i18n.init({ lng: language.lng, fallbackLng: false, resources: { [language.lng]: { translation: language.resource } } });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(ClusterStatusPanel, {
    nodes, onOpenAssetStats,
  })));
}

describe.each(languages)('whole-fleet status strip: $lng', (language) => {
  it('keeps the counts and controls visible without repeating the fleet heading', async () => {
    const html = await panel([node('first', 'online', 42, 77)], language);
    expect(html).toContain(language.expand);
    expect(html).toContain(`aria-label="${language.status} · ${language.resource.fleet.siteScope}"`);
    expect(html).not.toContain('cluster-title-wrap');
    expect(html).not.toContain('class="cluster-scope"');
    expect(html).toContain('<strong>1/1</strong>');
    expect(html).toMatch(/aria-expanded="false"[^>]*aria-controls="([^"]+)"/);
    const controls = html.match(/aria-controls="([^"]+)"/)?.[1];
    expect(html).toContain(`id="${controls}"`);
    expect(html).not.toContain('<canvas');
  });
});

it('counts offline nodes but excludes their stale bytes from live bandwidth', async () => {
  const html = await panel([node('first', 'online', 42, 77), node('old', 'offline', 999, 999)]);
  expect(html).toContain('<strong>1/2</strong>');
  expect(html).toContain('1 offline');
  expect(html).toContain('42 B/s');
  expect(html).toContain('77 B/s');
  expect(html).not.toContain('999');
});

it('does not report a healthy fleet or live rates for an empty list', async () => {
  const html = await panel([]);
  expect(html).toContain('No nodes yet');
  expect(html).not.toMatch(/is-healthy|0 B\/s/);
});

it('shows unknown instead of reporting a 0% online rate or a traffic reading for an empty fleet', async () => {
  const html = await panel([]);
  expect(html).not.toContain('>0%<');
  expect(html).not.toContain('0 B/s');
  expect(html).toContain('—');
});

it('separates a fleet without live network samples from an online node reporting zero traffic', async () => {
  const offline = node('old', 'offline', 500, 300);
  const noSample = await panel([offline]);
  expect(noSample).not.toContain('0 B/s');
  expect(noSample).toContain('—');
  const genuineZero = await panel([node('idle', 'online', 0, 0)]);
  expect(genuineZero).toContain('0 B/s');
});

it('retains the collapsed default even when trends already have samples', async () => {
  pushFleetRate(3, 5);
  try {
    const html = await panel([node('old', 'offline', 0, 0)]);
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('<canvas');
    expect(html).not.toContain('0 B/s');
  } finally { resetFleetRateHistory(); }
});

it('can omit only the zero offline count from the globe roster header', async () => {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  const counts = (online: number) => renderToStaticMarkup(createElement(I18nextProvider, { i18n },
    createElement(FleetStatusCounts, { online, total: 2, showZeroOffline: false })));
  expect(counts(2)).toContain('<strong>2/2</strong>');
  expect(counts(2)).not.toContain('0 offline');
  expect(counts(1)).toContain('1 offline');
});

it('keeps a named optional asset action', async () => {
  const html = await panel([node('first', 'online', 42, 77)], languages[2], () => {});
  expect(html).toContain('class="cluster-action-btn"');
  expect(html).toContain(`aria-label="${en.assetStats.title}"`);
});

it('keeps the fleet quiet when all registered nodes are unknown', async () => {
  const expired = { ...node('expired', 'online', 42, 77), status: 'unknown' as const };
  const html = await panel([expired]);
  expect(html).toContain('data-unknown="1"');
  expect(html).not.toContain('<strong>0/1</strong>');
  expect(html).not.toContain('0 offline');
  expect(html).not.toContain('42 B/s');
});
