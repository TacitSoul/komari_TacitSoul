import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { expect, it } from 'vitest';
import en from '@/locales/en.json';
import { computeUptime } from '@/lib/uptime-utils';
import type { NodeWithStatus } from '@/services/api';
import { UptimeNodeRow } from './UptimeNodeRow';

const minute = 60_000;
const hour = 60 * minute;
const now = Date.parse('2026-01-02T00:00:00Z');
const reports = (times: number[]) => times.map(time => ({ time: new Date(time).toISOString() }));
const complete = computeUptime(reports([now - 10 * minute, now - 5 * minute]), 24, now - 10 * minute, now);
const incomplete = computeUptime(reports([now - 10 * minute, now - 5 * minute]), 24, now - hour, now);
const node: NodeWithStatus = {
  uuid: 'lab', name: 'Lab', cpu_name: '', virtualization: '', arch: '', cpu_cores: 1,
  os: '', gpu_name: '', region: '', mem_total: 0, swap_total: 0, disk_total: 0, weight: 0,
  price: 0, billing_cycle: 30, currency: '', expired_at: '', group: '', tags: '', created_at: '',
  updated_at: '', status: 'online',
};

async function render(overrides: Partial<ComponentProps<typeof UptimeNodeRow>> = {}) {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(MemoryRouter, null,
    createElement(UptimeNodeRow, { node, uptime: null, loading: false, failed: false, onRetry: () => {}, ...overrides }))));
}

it('keeps fully covered history without showing a 100% badge', async () => {
  expect(complete).toMatchObject({ observedMs: 10 * minute, unknownMs: 0 });
  const html = await render({ node: { ...node, status: 'offline' }, uptime: complete });
  expect(html).toContain('data-history-coverage="complete"');
  expect(html).toContain('data-status="online"');
  expect(html).toContain('role="slider"');
  expect(html).not.toMatch(/100\.00%|uptime-row-pct|uptime-row-incidents|data-live-state|Live: Offline|Full reporting coverage/i);
  expect(html.match(/data-status="unregistered"/g)).toHaveLength(23);
  expect(html).not.toContain('data-status="unknown"');
  expect(html).toContain('Counted from');
  expect(html).not.toContain('data-status="offline"');
});

it('distinguishes insufficient reports from periods before registration without a misleading percentage', async () => {
  expect(incomplete).toMatchObject({ observedMs: 10 * minute, unknownMs: 50 * minute });
  expect(incomplete.slots.filter(slot => slot.status === 'unknown')).toHaveLength(1);
  const html = await render({ uptime: incomplete });
  expect(html).toContain('data-history-coverage="partial"');
  expect(html).toContain('data-status="unknown"');
  expect(html).not.toMatch(/uptime-row-pct|uptime-row-history|Partial reporting coverage|No reports|data-status="offline"/);
});

it('distinguishes an empty response, pending history, and a first-load failure', async () => {
  const noReports = computeUptime([], 24, now - hour, now);
  const html = await render({ node: { ...node, liveState: 'stale' }, uptime: noReports });
  expect(html).toContain('data-history-coverage="none"');
  expect(html).toContain('role="slider"');
  expect(html).toContain(en.uptime.noReports);
  expect(html).not.toMatch(/data-live-state|uptime-row-history|<button/);
  expect(await render({ uptime: computeUptime([], 24, now, now) })).not.toContain(en.uptime.noReports);
  expect(await render()).not.toContain('data-history-coverage');
  const pending = await render({ loading: true });
  expect(pending).toContain('aria-busy="true"');
  expect(pending).toContain(en.uptime.loading);
  expect(pending).not.toMatch(/No reports|failed to load/);
  const failed = await render({ failed: true });
  expect(failed).toContain(en.uptime.loadFailed);
  expect(failed).toMatch(/<button[^>]*>Retry<\/button>/i);
  expect(failed).not.toMatch(/No reports|data-history-coverage/);
});

it('only announces a refresh failure when a real failed read retained accepted history', async () => {
  const failed = await render({ failed: true, uptime: incomplete });
  expect(failed).toContain(en.uptime.stale);
  expect(failed).toContain('role="slider"');
  expect(failed).toMatch(/<button[^>]*>Retry<\/button>/i);
  expect(await render({ uptime: incomplete })).not.toContain(en.uptime.stale);
});
