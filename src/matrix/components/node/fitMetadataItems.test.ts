import { describe, expect, it } from 'vitest';
import { fitMetadataItems, isMetadataPriceClipped } from './fitMetadataItems';

describe('one-row metadata fitting', () => {
  it('offers the full price even if it is clipped by only one pixel', () => {
    expect(isMetadataPriceClipped(101, 100)).toBe(true);
    expect(isMetadataPriceClipped(100, 100)).toBe(false);
  });
  it('keeps every chip when the row can hold them, without wasting space on an indicator', () => {
    expect(fitMetadataItems(100, [30, 34, 24], 30, 6)).toEqual([0, 1, 2]);
  });
  it('reserves actual space for the +N button before admitting a chip', () => {
    expect(fitMetadataItems(100, [36, 36, 36], 30, 6)).toEqual([0]);
    expect(fitMetadataItems(114, [36, 36, 36], 30, 6)).toEqual([0, 1]);
  });
  it('does not let a long remark hide smaller chips that actually fit', () => {
    expect(fitMetadataItems(130, [320, 26, 25, 30], 30, 6)).toEqual([1, 2, 3]);
  });
  it('stays conservative with unmeasured or very narrow rows', () => {
    expect(fitMetadataItems(0, [24], 30, 6)).toEqual([]);
    expect(fitMetadataItems(30, [24], 30, 6, true)).toEqual([]);
    expect(fitMetadataItems(90, [0, 20, Infinity], 30, 6)).toEqual([1]);
  });
  it('keeps a button available to inspect a truncated price even if all labels otherwise fit', () => {
    expect(fitMetadataItems(60, [25, 25], 28, 6)).toEqual([0, 1]);
    expect(fitMetadataItems(60, [25, 25], 28, 6, true)).toEqual([0]);
  });
  it('does not overshoot the measured width', () => {
    expect(fitMetadataItems(99.9, [28, 37, 25], 29, 6)).toEqual([0, 2]);
  });
});
