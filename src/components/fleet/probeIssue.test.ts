import { describe, expect, it } from 'vitest';
import { confirmedProbeFailure, mostSevereProbeFailure, probeFailureSeverity } from './probeIssue';

describe('probe anomaly evidence', () => {
  it.each([null, 0, -1, NaN, Infinity, 101])('ignores a missing, normal or invalid rate (%s)', loss => {
    expect(confirmedProbeFailure(true, loss, [{ lost: 1 }])).toBeNull();
  });

  it('does not turn unresolved assignments or empty/healthy buckets into an alarm', () => {
    expect(confirmedProbeFailure(false, 99, [{ lost: 1 }])).toBeNull();
    expect(confirmedProbeFailure(true, 99, [])).toBeNull();
    expect(confirmedProbeFailure(true, 99, [{ lost: 0 }])).toBeNull();
  });

  it('keeps the existing 5% boundary and chooses the greatest rate, breaking ties by task order', () => {
    expect(probeFailureSeverity(5)).toBe('degraded');
    expect(probeFailureSeverity(5.01)).toBe('critical');
    const probes = [{ id: 1, rate: 3 }, { id: 2, rate: 12 }, { id: 3, rate: 12 }, { id: 4, rate: null }];
    expect(mostSevereProbeFailure(probes, probe => probe.rate)).toEqual({ probe: probes[1], rate: 12 });
  });
});