// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2025 realvirtual GmbH <https://realvirtual.io>

/**
 * TemperatureChartOverlay — Floating panel with a real-time ECharts chart
 * for process temperatures and optional humidity.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { useViewer } from '../../hooks/use-viewer';
import { useEChart } from '../../hooks/use-echart';
import { useTemperatureChartOpen } from '../../hooks/use-temperature-chart';
import { useMaintenanceMode } from '../../hooks/use-maintenance-mode';
import { BOTTOM_BAR_HEIGHT } from '../../core/hmi/layout-constants';
import { ChartPanel } from '../../core/hmi/ChartPanel';
import {
  type TimePeriod,
  PERIOD_OPTIONS,
  CHART_DEFAULT_WIDTH,
  CHART_REFRESH_INTERVAL,
} from '../../core/hmi/chart-constants';
import { compactToggleGroupSx } from '../../core/hmi/shared-sx';
import {
  DARK_TEXT_STYLE,
  DARK_TITLE_STYLE,
  DARK_AXIS_LINE,
  DARK_AXIS_LABEL,
  DARK_SPLIT_LINE,
  DARK_TOOLTIP_BASE,
} from '../../core/hmi/chart-theme';

const DEFAULT_H = 320;
const BOTTOM_MARGIN = BOTTOM_BAR_HEIGHT + 12;
const MAX_HISTORY_SECONDS = Math.max(...PERIOD_OPTIONS) + 15;

type SeriesDef = {
  signal: string;
  label: string;
  unit: 'C' | '%';
  yAxisIndex: 0 | 1;
  color: string;
};

type SamplePoint = { t: number; v: number };

const SERIES_DEFS: readonly SeriesDef[] = [
  { signal: 'TEMP_NOZZLE_1', label: 'Nozzle 1', unit: 'C', yAxisIndex: 0, color: '#ef5350' },
  { signal: 'TEMP_NOZZLE_2', label: 'Nozzle 2', unit: 'C', yAxisIndex: 0, color: '#ffa726' },
  { signal: 'TEMP_TOP', label: 'Top', unit: 'C', yAxisIndex: 0, color: '#ffee58' },
  { signal: 'TEMP_BOTTOM', label: 'Bottom', unit: 'C', yAxisIndex: 0, color: '#4fc3f7' },
  { signal: 'TEMP_MARBRE', label: 'Marbre', unit: 'C', yAxisIndex: 0, color: '#42a5f5' },
  { signal: 'TEMP_CELLULE', label: 'Cellule', unit: 'C', yAxisIndex: 0, color: '#66bb6a' },
  { signal: 'HUMIDITY_CELLULE', label: 'Humidity', unit: '%', yAxisIndex: 1, color: '#ab47bc' },
] as const;

function toNumber(value: boolean | number | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readPlcTimeSeconds(getSignal: (name: string) => boolean | number | undefined): number | null {
  const sec = toNumber(getSignal('TIME_SEC'));
  const usec = toNumber(getSignal('TIME_USEC'));
  if (sec === null || usec === null) return null;
  if (sec < 0 || usec < 0) return null;
  return sec + (usec / 1_000_000);
}

export function TemperatureChartOverlay() {
  const viewer = useViewer();
  const open = useTemperatureChartOpen();
  const maintenanceState = useMaintenanceMode();
  const suppressed = maintenanceState.mode !== 'idle';

  const [period, setPeriod] = useState<TimePeriod>(60);
  const [soloLegend, setSoloLegend] = useState(false);
  const dataRef = useRef<Record<string, SamplePoint[]>>({});
  const fallbackStartRef = useRef<number | null>(null);
  const plcStartRef = useRef<number | null>(null);
  const lastTimeSecRef = useRef<number>(0);
  const lastLocalNowRef = useRef<number | null>(null);

  const { containerRef: chartRef, chartInstance } = useEChart({
    open,
    enableWindowResize: true,
  });

  useEffect(() => {
    if (!open) return;

    const update = () => {
      const chart = chartInstance.current;
      const store = viewer.signalStore;
      if (!chart || !store) return;

      const plcNowSec = readPlcTimeSeconds((name) => store.get(name));
      const localNowSec = performance.now() / 1000;

      if (fallbackStartRef.current === null) fallbackStartRef.current = localNowSec;
      if (plcNowSec !== null && plcStartRef.current === null) plcStartRef.current = plcNowSec;
      if (lastLocalNowRef.current === null) lastLocalNowRef.current = localNowSec;

      // Normalize both clocks so X-axis starts near 0 and remains human-readable.
      let nowSec = plcNowSec !== null
        ? plcNowSec - (plcStartRef.current ?? plcNowSec)
        : localNowSec - (fallbackStartRef.current ?? localNowSec);

      // Keep chart time strictly monotonic; PLC clocks can stall, reset, or disappear.
      if (nowSec <= lastTimeSecRef.current) {
        const localDelta = Math.max(0.001, localNowSec - (lastLocalNowRef.current ?? localNowSec));
        nowSec = lastTimeSecRef.current + localDelta;
      }
      lastTimeSecRef.current = nowSec;
      lastLocalNowRef.current = localNowSec;
      const earliestKeep = nowSec - MAX_HISTORY_SECONDS;

      for (const def of SERIES_DEFS) {
        const value = toNumber(store.get(def.signal));
        if (value === null) continue;

        const bucket = (dataRef.current[def.signal] ??= []);
        bucket.push({ t: nowSec, v: value });

        let pruneCount = 0;
        while (pruneCount < bucket.length && bucket[pruneCount].t < earliestKeep) {
          pruneCount++;
        }
        if (pruneCount > 0) bucket.splice(0, pruneCount);
      }

      const minX = nowSec - period;
      const maxX = nowSec;
      const legendData: string[] = [];
      let hasHumidity = false;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const series: any[] = [];
      for (const def of SERIES_DEFS) {
        const points = dataRef.current[def.signal] ?? [];
        const visiblePoints = points.filter((p) => p.t >= minX);
        if (visiblePoints.length === 0) continue;

        legendData.push(def.label);
        if (def.unit === '%') hasHumidity = true;

        series.push({
          type: 'line',
          name: def.label,
          yAxisIndex: def.yAxisIndex,
          data: visiblePoints.map((p) => [p.t, p.v]),
          legendHoverLink: false,
          showSymbol: false,
          symbol: 'none',
          lineStyle: { width: 1.8, color: def.color },
          itemStyle: { color: def.color },
          emphasis: { lineStyle: { width: 3 } },
          smooth: false,
          tooltip: {
            valueFormatter: (v: number) => `${v.toFixed(1)} ${def.unit}`,
          },
        });
      }

      chart.setOption(
        {
          backgroundColor: 'transparent',
          textStyle: DARK_TEXT_STYLE,
          title: {
            text: 'Temperature Curves',
            left: 8,
            top: 2,
            textStyle: DARK_TITLE_STYLE,
          },
          legend: {
            data: legendData,
            bottom: 0,
            selectedMode: soloLegend ? 'single' : 'multiple',
            textStyle: { color: 'rgba(255,255,255,0.55)', fontSize: 10 },
            pageTextStyle: { color: 'rgba(255,255,255,0.55)' },
            pageIconColor: 'rgba(255,255,255,0.45)',
            pageIconInactiveColor: 'rgba(255,255,255,0.12)',
            type: 'scroll',
            itemWidth: 14,
            itemHeight: 8,
          },
          tooltip: {
            ...DARK_TOOLTIP_BASE,
            trigger: 'axis',
            axisPointer: { type: 'cross', lineStyle: { color: 'rgba(255,255,255,0.14)' } },
          },
          grid: { left: 56, right: hasHumidity ? 56 : 14, top: 24, bottom: 42 },
          xAxis: {
            type: 'value',
            min: minX,
            max: maxX,
            axisLine: DARK_AXIS_LINE,
            axisLabel: {
              ...DARK_AXIS_LABEL,
              formatter: (value: number) => `${Math.max(0, Math.round(maxX - value))}s`,
            },
            splitLine: { show: false },
          },
          yAxis: [
            {
              type: 'value',
              name: 'Temperature (C)',
              nameTextStyle: { color: 'rgba(255,255,255,0.35)', fontSize: 10 },
              axisLine: DARK_AXIS_LINE,
              axisLabel: {
                ...DARK_AXIS_LABEL,
                formatter: (value: number) => `${value.toFixed(0)} C`,
              },
              splitLine: DARK_SPLIT_LINE,
            },
            {
              type: 'value',
              name: 'Humidity (%)',
              nameTextStyle: { color: 'rgba(255,255,255,0.35)', fontSize: 10 },
              axisLine: DARK_AXIS_LINE,
              axisLabel: {
                ...DARK_AXIS_LABEL,
                formatter: (value: number) => `${value.toFixed(0)} %`,
              },
              splitLine: { show: false },
              show: hasHumidity,
            },
          ],
          series,
        },
        { notMerge: true, lazyUpdate: true },
      );
    };

    update();
    const interval = setInterval(update, CHART_REFRESH_INTERVAL);
    return () => clearInterval(interval);
  }, [open, viewer, period, soloLegend]);

  const presentSignals = useMemo(() => {
    const store = viewer.signalStore;
    if (!store) return 0;
    let count = 0;
    for (const def of SERIES_DEFS) {
      if (typeof store.get(def.signal) === 'number') count++;
    }
    return count;
  }, [viewer, open]);

  const toolbar = (
    <>
      <ToggleButtonGroup
        value={period}
        exclusive
        onChange={(_, v) => { if (v) setPeriod(v as TimePeriod); }}
        size="small"
        sx={compactToggleGroupSx('#ef5350', '239,83,80', { ml: 'auto' })}
      >
        {PERIOD_OPTIONS.map((p) => (
          <ToggleButton key={p} value={p}>
            {p >= 60 ? `${p / 60}m` : `${p}s`}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>

      <ToggleButtonGroup size="small" sx={compactToggleGroupSx('#4fc3f7', '79,195,247')}>
        <ToggleButton
          value="solo"
          selected={soloLegend}
          onChange={() => setSoloLegend((v) => !v)}
        >
          Solo
        </ToggleButton>
      </ToggleButtonGroup>
    </>
  );

  return (
    <ChartPanel
      open={open && !suppressed}
      onClose={() => viewer.toggleTemperatureChart(false)}
      title="Temperature Monitor"
      titleColor="#ef5350"
      subtitle={`${presentSignals} signals`}
      defaultWidth={CHART_DEFAULT_WIDTH}
      defaultHeight={DEFAULT_H}
      defaultPosition={{ x: 64, y: window.innerHeight - DEFAULT_H - BOTTOM_MARGIN }}
      zIndex={1500}
      toolbar={toolbar}
    >
      <Box ref={chartRef} sx={{ flex: 1, minHeight: 0 }} />
    </ChartPanel>
  );
}
