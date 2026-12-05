import type { SettingsDraft } from './settingsModel';

type Snapshot = {
  draft: SettingsDraft;
  baseline: SettingsDraft;
  multiSlots: (number | null)[];
  resetDayInputs: Record<string, string>;
};

// Per-tab memory only. Do not write administrator settings to either browser storage or the server.
let retained: { owner: string; snapshot: Snapshot } | undefined;
function promptOnPageExit(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = '';
}

export function readSettingsDraft(owner: string) {
  return owner && retained?.owner === owner ? retained.snapshot : undefined;
}

export function keepSettingsDraft(owner: string, snapshot: Snapshot) {
  if (!owner) return;
  if (!retained && typeof window !== 'undefined') window.addEventListener('beforeunload', promptOnPageExit);
  retained = { owner, snapshot };
}

export function clearSettingsDraft(owner?: string) {
  if (!retained || (owner !== undefined && retained.owner !== owner)) return;
  retained = undefined;
  if (typeof window !== 'undefined') window.removeEventListener('beforeunload', promptOnPageExit);
}

export function syncSettingsDraftOwner(owner: string) {
  if (retained && retained.owner !== owner) clearSettingsDraft();
}

export function retireSavedDraft(owner: string, values: Pick<Snapshot, 'draft' | 'multiSlots' | 'resetDayInputs'>) {
  const saved = readSettingsDraft(owner);
  if (saved && saved.draft === values.draft && saved.multiSlots === values.multiSlots && saved.resetDayInputs === values.resetDayInputs) {
    clearSettingsDraft(owner);
  }
}