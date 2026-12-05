/** One return point for the current page runtime. Do not persist query text or node IDs. */
export type RosterPosition = { uuid: string; top: number };

type RosterReturn = {
  homeKey: string;
  detailUuid: string;
  mobile: boolean;
  query: string;
  position: RosterPosition;
};

let pending: RosterReturn | null = null;

export function rememberGlobeRoster(value: RosterReturn) {
  pending = value;
}

export function readGlobeRoster(homeKey: string, mobile: boolean): RosterReturn | null {
  return pending?.homeKey === homeKey && pending.mobile === mobile ? pending : null;
}

export function clearGlobeRoster(homeKey: string, mobile: boolean) {
  if (readGlobeRoster(homeKey, mobile)) pending = null;
}

export function canReturnToGlobeRoster(state: unknown, detailUuid: string | undefined) {
  if (!pending || detailUuid !== pending.detailUuid || !state || typeof state !== 'object') return false;
  return (state as { globeRosterHome?: unknown }).globeRosterHome === pending.homeKey;
}

// A fresh tab or direct link cannot use this in-memory proof of a real previous detail entry.
let networkFrom: { uuid: string; key: string } | null = null;

export function rememberNetworkOrigin(uuid: string, key: string) {
  networkFrom = { uuid, key };
}

export function canReturnToNodeDetail(state: unknown, uuid: string) {
  return networkFrom?.uuid === uuid && !!state && typeof state === 'object' &&
    (state as { fromNodeDetail?: unknown }).fromNodeDetail === networkFrom.key;
}
