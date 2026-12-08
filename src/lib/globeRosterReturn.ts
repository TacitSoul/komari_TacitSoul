// A fresh tab or direct link cannot use this in-memory proof of a real previous detail entry.
let networkFrom: { uuid: string; key: string } | null = null;

export function rememberNetworkOrigin(uuid: string, key: string) {
  networkFrom = { uuid, key };
}

export function canReturnToNodeDetail(state: unknown, uuid: string) {
  return networkFrom?.uuid === uuid && !!state && typeof state === 'object' &&
    (state as { fromNodeDetail?: unknown }).fromNodeDetail === networkFrom.key;
}
