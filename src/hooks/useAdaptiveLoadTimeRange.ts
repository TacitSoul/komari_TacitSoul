import { useState, useEffect, useMemo } from 'react';
import { buildLoadChartTimeRanges, defaultOfflineLoadTimeRange, type LoadTimeRangeId } from '@/lib/chart-time-ranges';

/** Compute the default from the most recent confirmed state. A deliberate choice is not a default. */
export function useAdaptiveLoadTimeRange(
  isOnline: boolean | undefined,
  recordPreserveTime?: number,
  nodeUuid?: string,
): [LoadTimeRangeId, (value: LoadTimeRangeId) => void] {
  const [lastKnown, setLastKnown] = useState({ uuid: nodeUuid, online: isOnline });
  const [chosen, setChosen] = useState<{ uuid?: string; range: LoadTimeRangeId }>();
  const ranges = useMemo(() => buildLoadChartTimeRanges(recordPreserveTime), [recordPreserveTime]);
  const offlineDefault = useMemo(() => defaultOfflineLoadTimeRange(recordPreserveTime), [recordPreserveTime]);

  useEffect(() => {
    if (isOnline !== undefined) setLastKnown({ uuid: nodeUuid, online: isOnline });
  }, [nodeUuid, isOnline]);

  const online = isOnline ?? (lastKnown.uuid === nodeUuid ? lastKnown.online : undefined);
  const manual = chosen?.uuid === nodeUuid ? chosen?.range : undefined;
  const automatic = online === false ? offlineDefault : 'realtime';
  const range = manual !== undefined && ranges.some(option => option.id === manual) ? manual : automatic;
  return [range, value => setChosen({ uuid: nodeUuid, range: value })];
}
