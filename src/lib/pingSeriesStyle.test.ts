import { describe, expect, it } from 'vitest';
import { chartColors, pingSeriesStyle } from './chart-utils';

describe('probe chart series identity', () => {
  it('preserves the first palette and differentiates repeated colors by line pattern', () => {
    const lines = Array.from({ length: 40 }, (_, index) => pingSeriesStyle(index));
    expect(lines.slice(0, chartColors.length).map(x => x.color)).toEqual(chartColors);
    expect(lines.slice(0, chartColors.length).every(x => x.strokeDasharray === undefined)).toBe(true);
    expect(lines[9]).toEqual({ color: lines[0].color, strokeDasharray: '6 3' });
    expect(new Set(lines.map(x => `${x.color}:${x.strokeDasharray}`)).size).toBe(lines.length);
  });
});
