import { describe, expect, it } from 'vitest';
import type { NodeWithStatus } from '@/services/api';
import { buildEarthRegions, buildHubArcs, hubRegionCode } from '@/components/earth/earthRegions';
import { initialIslandCamera, markerClassName, regionCardPosition, regionsKey, type RegionCardLayout } from './globeState';
import { projectLatLng } from './cobeProjection';

function node(uuid: string, region: string, status: 'online' | 'offline' = 'online'): NodeWithStatus {
  return { uuid, name: uuid, region, status } as NodeWithStatus;
}

describe('Island opening camera', () => {
  it('centres the configured hub even when distant regions pull the mean towards the pole', () => {
    const regions = buildEarthRegions(['DE', 'CA', 'CN', 'FR', 'JP', 'MY', 'US'].map(code => node(code, code)));
    for (const code of ['CN', 'DE', 'MY']) {
      const { lat, lng } = regions.find(region => region.code === code)!;
      const camera = initialIslandCamera(regions, hubRegionCode(regions, code))!;
      const point = projectLatLng(lat, lng, { ...camera, size: 600, scale: 1 });
      expect(point.x).toBeCloseTo(300, 6);
      expect(point.y).toBeCloseTo(300, 6);
      expect(point.z).toBeCloseTo(1, 6);
    }
  });

  it('uses the cluster when the configured hub cannot be mapped', () => {
    const regions = buildEarthRegions(['JP', 'DE', 'AU'].map(code => node(code, code)));
    expect(initialIslandCamera(regions, 'XX')).toEqual(initialIslandCamera(regions, null));
    expect(initialIslandCamera([], 'CN')).toBeNull();
  });

  it('waits for coordinates and opens toward the actual region cluster', () => {
    expect(initialIslandCamera([], null)).toBeNull();
    const regions = buildEarthRegions(['DE', 'JP', 'FI', 'SG', 'AU', 'HK'].map(code => node(code, code)));
    const camera = initialIslandCamera(regions, null)!;
    const view = { ...camera, size: 600, scale: 1 };
    for (const { lat, lng } of regions) expect(projectLatLng(lat, lng, view).z).toBeGreaterThan(.08);
  });

  it('averages across the date line and prefers the hub in a tie', () => {
    const west = { code: 'A', lat: 0, lng: -170 };
    const east = { code: 'B', lat: 0, lng: 170 };
    const camera = initialIslandCamera([west, east], null)!;
    expect(projectLatLng(0, 180, { ...camera, size: 600, scale: 1 }).z).toBeCloseTo(1);
    const opposite = { code: 'C', lat: 0, lng: 10 };
    for (const hub of ['C', null]) {
      const fallback = initialIslandCamera([west, opposite], hub)!;
      const lng = hub ? opposite.lng : west.lng;
      expect(projectLatLng(0, lng, { ...fallback, size: 600, scale: 1 }).z).toBeCloseTo(1);
    }
  });
});

describe('globe region cache', () => {
  it('invalidates equal-size regions when members swap, so the hub and arcs move', () => {
    const before = buildEarthRegions([node('hub', 'SG'), node('other', 'JP')]);
    const after = buildEarthRegions([node('hub', 'JP'), node('other', 'SG')]);
    expect(regionsKey(after)).not.toBe(regionsKey(before));
    expect(hubRegionCode(after, 'hub')).toBe('JP');
    expect(buildHubArcs(after, 'hub')[0]).toMatchObject({
      id: 'SG', endLat: after.find((region) => region.code === 'JP')!.lat,
    });
  });

  it('invalidates online counts even when the region stays mixed with the same members', () => {
    const before = buildEarthRegions([node('a', 'SG'), node('b', 'SG', 'offline'), node('c', 'SG', 'offline')]);
    const after = buildEarthRegions([node('a', 'SG'), node('b', 'SG'), node('c', 'SG', 'offline')]);
    expect(before[0].status).toBe(after[0].status);
    expect(regionsKey(after)).not.toBe(regionsKey(before));
    expect(after[0].online).toBe(2);
  });

  it('ignores traffic and display-name updates that do not affect markers or hub resolution', () => {
    const regions = buildEarthRegions([node('hub', 'SG')]);
    const updated = regions.map((region) => ({
      ...region, up: 100, down: 200, nodes: region.nodes.map((member) => ({ ...member, name: 'renamed' })),
    }));
    expect(regionsKey(updated)).toBe(regionsKey(regions));
  });
});

describe('rebuilt globe markers', () => {
  it('preserves selected and hub classes through status and style rebuilds', () => {
    for (const status of ['online', 'offline'] as const) {
      const region = buildEarthRegions([node('hub', 'SG', status)])[0];
      for (const style of ['rich', 'calm', 'lite'] as const) {
        const classes = markerClassName(region, style, 'SG', 'SG').split(' ');
        expect(classes).toContain('is-selected');
        expect(classes).toContain('is-hub');
        expect(classes).toContain(`status-${status}`);
        expect(classes.includes('is-lite')).toBe(style === 'lite');
        expect(classes.includes('is-rich')).toBe(style === 'rich');
      }
    }
  });

  it('does not highlight unrelated regions', () => {
    const region = buildEarthRegions([node('other', 'JP')])[0];
    expect(markerClassName(region, 'calm', 'SG', 'US')).toBe('dot-marker status-online');
  });
});

describe('region card projection', () => {
  const layout: RegionCardLayout = {
    slotWidth: 900, slotHeight: 600, globeSize: 600,
    markerWidth: 30, markerHeight: 20, cardWidth: 210, cardHeight: 160,
  };

  it('follows the projected flag, including the centred host offset and selected scale', () => {
    expect(regionCardPosition(300, 300, layout)).toEqual({ left: 487, top: 275 });
  });

  it('flips to the left of the flag near the right edge', () => {
    expect(regionCardPosition(580, 300, layout)).toEqual({ left: 484, top: 275 });
  });

  it('keeps the card inside the vertical margins', () => {
    expect(regionCardPosition(0, 0, layout).top).toBe(8);
    expect(regionCardPosition(300, 590, layout).top).toBe(432);
  });
});
