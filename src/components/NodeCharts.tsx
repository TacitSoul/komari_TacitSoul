import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCw } from 'lucide-react';
import { HudSpinner } from './HudSpinner';
import { apiService } from '../services/api';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useNodeRealtimeLoadRecords } from '@/hooks/useNodeRealtimeLoadRecords';
import type { LoadTimeRangeId } from '@/lib/chart-time-ranges';
import {
  CpuUsageLineChart,
  SystemLoadLineChart,
  MemoryLineChart,
  DiskUsageLineChart,
  ConnectionsLineChart,
  ProcessLineChart,
  NetworkTrafficAreaChart,
} from '@/components/metric-charts';
import {
  chartContainerClass,
  transformLoadRecords,
  createChartRequestGuard,
  type LoadRecord,
  type ChartDataPoint,
} from '@/lib/chart-utils';

interface NodeChartsProps {
  nodeUuid: string;
  timeRange: LoadTimeRangeId;
  refreshKey?: number;
}

export function NodeCharts({ nodeUuid, timeRange, refreshKey = 0 }: NodeChartsProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const isRealtime = timeRange === 'realtime';

  const [historicalData, setHistoricalData] = useState<LoadRecord[] | null>(null);
  const [historicalLoading, setHistoricalLoading] = useState(false);
  const [historicalError, setHistoricalError] = useState<string | null>(null);
  const historicalRequest = useRef(createChartRequestGuard());

  const {
    records: realtimeRecords,
    loading: realtimeLoading,
    error: realtimeError,
    refresh: refreshRealtime,
  } = useNodeRealtimeLoadRecords(nodeUuid, isRealtime);

  const fetchHistorical = useCallback(() => {
    if (!nodeUuid || isRealtime || typeof timeRange !== 'number') return;
    const isCurrent = historicalRequest.current.start();
    setHistoricalLoading(true);
    setHistoricalError(null);
    setHistoricalData(null);
    apiService.getLoadHistory(nodeUuid, timeRange, { throwOnError: true })
      .then(loadHistory => {
        if (!isCurrent()) return;
        if (loadHistory?.records) {
          const records = (loadHistory.records || []) as LoadRecord[];
          records.sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());
          setHistoricalData(records);
        } else {
          setHistoricalData([]);
        }
        setHistoricalLoading(false);
      })
      .catch(() => {
        if (!isCurrent()) return;
        setHistoricalError(t('chart.fetchError'));
        setHistoricalLoading(false);
      });
  }, [nodeUuid, timeRange, isRealtime, t]);

  useEffect(() => {
    const guard = historicalRequest.current;
    if (!isRealtime) fetchHistorical();
    return () => guard.invalidate();
  }, [fetchHistorical, isRealtime, refreshKey]);

  useEffect(() => {
    if (isRealtime && refreshKey > 0) {
      refreshRealtime();
    }
  }, [isRealtime, refreshKey, refreshRealtime]);

  const loading = isRealtime ? realtimeLoading : historicalLoading;
  const error = isRealtime ? realtimeError : historicalError;
  const loadData = isRealtime ? realtimeRecords : historicalData;

  const chartData: ChartDataPoint[] = useMemo(() => {
    if (!loadData?.length) return [];
    return transformLoadRecords(loadData, isRealtime);
  }, [loadData, isRealtime]);

  const retry = isRealtime ? refreshRealtime : fetchHistorical;

  const chartProps = { chartData, mode: 'detail' as const, isMobile, containerClassName: chartContainerClass };
  if (loading) {
    return <div className="node-detail-chart-message" role="status"><HudSpinner size="md" /></div>;
  }
  if (error) {
    return (
      <div className="node-detail-chart-message">
        <p role="status" className="text-sm text-destructive">{error}</p>
        <button type="button" onClick={retry} className="node-detail-chart-retry inline-flex items-center gap-1.5 rounded px-2 text-sm text-primary hover:bg-muted">
          <RotateCw className="h-3.5 w-3.5" aria-hidden />{t('action.retry')}
        </button>
      </div>
    );
  }
  if (!chartData.length) {
    return <p className="node-detail-chart-message text-sm text-muted-foreground" role="status">{t('chart.noData')}</p>;
  }

  const charts = [
    { key: 'cpu', title: t('chart.cpuUsage'), plot: <CpuUsageLineChart {...chartProps} showReferenceLine /> },
    { key: 'load', title: t('chart.systemLoad'), plot: <SystemLoadLineChart {...chartProps} /> },
    { key: 'memory', title: t('chart.memory'), plot: <MemoryLineChart {...chartProps} showReferenceLine /> },
    { key: 'disk', title: t('chart.diskUsage'), plot: <DiskUsageLineChart {...chartProps} showReferenceLine /> },
    { key: 'connections', title: t('chart.connections'), plot: <ConnectionsLineChart {...chartProps} /> },
    { key: 'process', title: t('chart.process'), plot: <ProcessLineChart {...chartProps} /> },
    { key: 'traffic', title: t('chart.networkTraffic'), plot: <NetworkTrafficAreaChart {...chartProps} /> },
  ];
  return (
    <div className="node-detail-chart-grid">
      {charts.map(({ key, title, plot }) => (
        <section key={key} className="node-detail-chart" data-detail-chart={key} aria-labelledby={`node-detail-chart-${key}`}>
          <h3 id={`node-detail-chart-${key}`}>{title}</h3>
          {plot}
        </section>
      ))}
    </div>
  );
}
