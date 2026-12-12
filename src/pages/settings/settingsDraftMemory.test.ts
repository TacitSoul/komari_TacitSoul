import { afterEach, describe, expect, it } from 'vitest';
import { draftFromSettings } from './settingsModel';
import { clearSettingsDraft, keepSettingsDraft, readSettingsDraft, retireSavedDraft, syncSettingsDraftOwner } from './settingsDraftMemory';

const baseline = draftFromSettings({});
const pending = { baseline, draft: { ...baseline, custom_footer: 'not saved' }, multiSlots: [1, null], resetDayInputs: {} };

afterEach(() => clearSettingsDraft());

describe('settings draft retention', () => {
  it('restores both unsaved appearance choices and their original values', () => {
    const draft = draftFromSettings({ default_theme: 'island', default_tone: 'clock' });
    keepSettingsDraft('operator', { ...pending, draft });
    expect(readSettingsDraft('operator')).toMatchObject({
      baseline: { default_theme: 'default', default_tone: 'light' },
      draft: { default_theme: 'island', default_tone: 'clock' },
    });
  });

  it('only puts draft in memory for the active account and clears it on a session change', () => {
    keepSettingsDraft('operator', pending);
    syncSettingsDraftOwner('operator');
    expect(readSettingsDraft('operator')).toBe(pending);
    expect(readSettingsDraft('other')).toBeUndefined();
    syncSettingsDraftOwner('');
    expect(readSettingsDraft('operator')).toBeUndefined();
  });

  it('does not drop a newer draft when the previous save completes', () => {
    const newer = { ...pending, draft: { ...baseline, custom_footer: 'newer' } };
    keepSettingsDraft('operator', newer);
    retireSavedDraft('operator', pending);
    expect(readSettingsDraft('operator')).toBe(newer);
    retireSavedDraft('operator', newer);
    expect(readSettingsDraft('operator')).toBeUndefined();
  });
});
