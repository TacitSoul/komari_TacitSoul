// A fresh tab or direct link cannot use this in-memory proof of a real previous detail entry.
let networkFrom: { uuid: string; key: string } | null = null;

export function rememberNetworkOrigin(uuid: string, key: string) {
  networkFrom = { uuid, key };
}

export function canReturnToNodeDetail(state: unknown, uuid: string) {
  return networkFrom?.uuid === uuid && !!state && typeof state === 'object' &&
    (state as { fromNodeDetail?: unknown }).fromNodeDetail === networkFrom.key;
}

// One preview, scoped to the exact dashboard history entry. Never persist node IDs.
let preview: { key: string; uuid: string } | null = null;
export function rememberGlobeReturn(key: string, uuid: string) { preview = { key, uuid }; }
export function readGlobeReturn(key: string) { return preview?.key === key ? preview.uuid : null; }
export function forgetGlobeReturn() { preview = null; }
