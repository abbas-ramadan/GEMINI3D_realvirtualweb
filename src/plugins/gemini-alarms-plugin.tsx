// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2025 realvirtual GmbH <https://realvirtual.io>

import { useMemo, useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import { AutoAwesome, WarningAmber } from '@mui/icons-material';
import type { RVViewerPlugin } from '../core/rv-plugin';
import type { UISlotEntry, UISlotProps } from '../core/rv-ui-plugin';
import type { RVViewer } from '../core/rv-viewer';
import { NavButton } from '../core/hmi/NavButton';
import { TileCard } from '../core/hmi/TileCard';
import { openPdfViewer } from '../core/hmi/pdf-viewer-store';
import { useSignalTick } from '../hooks/use-signal-tick';
import { toggleMessagePanel, useMessagePanelOpen } from '../core/hmi/message-panel-store';

type AlarmSeverity = 'error' | 'warning';

type GeminiAlarmDef = {
  id: string;
  signal: string;
  warningAbove: number;
  errorAbove?: number;
  title: string;
  componentPath: string;
  unit: string;
};

type ActiveAlarm = {
  id: string;
  severity: AlarmSeverity;
  title: string;
  subtitle: string;
  componentPath: string;
  signal: string;
  value: number;
  unit: string;
  threshold: number;
};

type AlarmDocument = {
  title: string;
  url: string;
};

const DOC_ROBOT: AlarmDocument = {
  title: 'ABB IRB 4600 - Robot Datasheet',
  url: `${import.meta.env.BASE_URL}pdf/gemini/ROBOT_ABB_IRB_4600.pdf`,
};

const DOC_EXTRUSION: AlarmDocument = {
  title: 'Extrusion Head - PL2402 Datasheet',
  url: `${import.meta.env.BASE_URL}pdf/gemini/TETE_EXTRUSION_PL2402-plaquette-vision-5D-FR.pdf`,
};

const DOC_CELL: AlarmDocument = {
  title: 'Cell Ambient Sensor - Temperature/Humidity',
  url: `${import.meta.env.BASE_URL}pdf/gemini/CELLULEcapteur_temperature_humidite.pdf`,
};

const ALARM_DEFS: readonly GeminiAlarmDef[] = [
  {
    id: 'temp-nozzle-1',
    signal: 'TEMP_NOZZLE_1',
    warningAbove: 255,
    errorAbove: 280,
    title: 'Nozzle 1 overtemperature',
    componentPath: 'GEMINI3D/ROBOT_ABB/BASE_ROBOT/LINK0/LINK1/LINK2/LINK3/LINK4/LINK5/LINK6/TETE_EXTRUSION',
    unit: 'C',
  },
  {
    id: 'temp-nozzle-2',
    signal: 'TEMP_NOZZLE_2',
    warningAbove: 255,
    errorAbove: 280,
    title: 'Nozzle 2 overtemperature',
    componentPath: 'GEMINI3D/ROBOT_ABB/BASE_ROBOT/LINK0/LINK1/LINK2/LINK3/LINK4/LINK5/LINK6/TETE_EXTRUSION',
    unit: 'C',
  },
  {
    id: 'temp-cellule',
    signal: 'TEMP_CELLULE',
    warningAbove: 35,
    errorAbove: 45,
    title: 'Cell temperature high',
    componentPath: 'GEMINI3D/SALLE_CELLULE',
    unit: 'C',
  },
  {
    id: 'humidity-cellule',
    signal: 'HUMIDITY_CELLULE',
    warningAbove: 65,
    errorAbove: 75,
    title: 'Cell humidity high',
    componentPath: 'GEMINI3D/SALLE_CELLULE',
    unit: '%',
  },
];

function formatValue(value: number, unit: string): string {
  return `${value.toFixed(1)} ${unit}`;
}

function getAskAiAdvice(alarm: ActiveAlarm): string[] {
  const over = alarm.value - alarm.threshold;

  if (alarm.signal.startsWith('TEMP_NOZZLE')) {
    return [
      `Measured nozzle temperature is ${formatValue(alarm.value, alarm.unit)} (${over.toFixed(1)} ${alarm.unit} above limit).`,
      'Check heater control loop: verify PID tuning and heater output command.',
      'Inspect thermocouple/PT100 wiring and sensor fixation on the extrusion head.',
      'Reduce extrusion speed temporarily and monitor temperature stabilization for 2-3 cycles.',
    ];
  }

  if (alarm.signal === 'TEMP_CELLULE') {
    return [
      `Cell ambient temperature is ${formatValue(alarm.value, alarm.unit)} (${over.toFixed(1)} ${alarm.unit} above limit).`,
      'Verify enclosure ventilation and fan status (airflow obstruction is common).',
      'Check nearby heat sources: heated bed duty cycle and nozzle standby temperature.',
      'If trend keeps rising, pause printing and wait for ambient recovery below warning threshold.',
    ];
  }

  return [
    `Cell humidity is ${formatValue(alarm.value, alarm.unit)} (${over.toFixed(1)} ${alarm.unit} above limit).`,
    'Check dehumidifier / HVAC setpoint and confirm door sealing of the cell.',
    'Inspect filament drying/storage conditions before continuing production.',
    'Keep monitoring humidity trend for at least 10 minutes before resuming nominal speed.',
  ];
}

function getDocumentForAlarm(alarm: ActiveAlarm): AlarmDocument | null {
  if (alarm.signal.startsWith('TEMP_NOZZLE')) return DOC_EXTRUSION;
  if (alarm.signal === 'TEMP_CELLULE' || alarm.signal === 'HUMIDITY_CELLULE') return DOC_CELL;
  if (alarm.componentPath.includes('/ROBOT_ABB')) return DOC_ROBOT;
  return null;
}

function GeminiAskAiDialog({
  alarm,
  open,
  onClose,
}: {
  alarm: ActiveAlarm | null;
  open: boolean;
  onClose: () => void;
}) {
  if (!alarm) return null;
  const advice = getAskAiAdvice(alarm);
  const doc = getDocumentForAlarm(alarm);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <AutoAwesome sx={{ color: '#ce93d8' }} />
        <span>Ask AI - {alarm.title}</span>
      </DialogTitle>

      <DialogContent dividers>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.25 }}>
          Signal: {alarm.signal}
        </Typography>
        {advice.map((line, idx) => (
          <Typography key={idx} variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
            {idx === 0 ? line : `${idx}. ${line}`}
          </Typography>
        ))}
      </DialogContent>

      <DialogActions>
        <Button
          onClick={() => {
            if (!doc) return;
            openPdfViewer(doc.title, { type: 'url', url: doc.url });
          }}
          disabled={!doc}
        >
          Open document
        </Button>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

function useGeminiAlarms(viewer: RVViewer): ActiveAlarm[] {
  useSignalTick(viewer.signalStore, 250);

  return useMemo(() => {
    const store = viewer.signalStore;
    if (!store) return [];

    const alarms: ActiveAlarm[] = [];
    for (const def of ALARM_DEFS) {
      const raw = store.get(def.signal);
      if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;

      const severity: AlarmSeverity | null =
        def.errorAbove !== undefined && raw >= def.errorAbove
          ? 'error'
          : raw >= def.warningAbove
            ? 'warning'
            : null;

      if (!severity) continue;

      const lim = severity === 'error' ? (def.errorAbove ?? def.warningAbove) : def.warningAbove;
      alarms.push({
        id: def.id,
        severity,
        title: def.title,
        subtitle: `${def.signal}: ${formatValue(raw, def.unit)} (limit ${lim} ${def.unit})`,
        componentPath: def.componentPath,
        signal: def.signal,
        value: raw,
        unit: def.unit,
        threshold: lim,
      });
    }

    // Show critical alarms first.
    alarms.sort((a, b) => {
      const rankA = a.severity === 'error' ? 0 : 1;
      const rankB = b.severity === 'error' ? 0 : 1;
      return rankA - rankB;
    });

    return alarms;
  }, [viewer, viewer.signalStore?.version]);
}

function GeminiAlarmsButton({ viewer }: UISlotProps) {
  const open = useMessagePanelOpen();
  const alarms = useGeminiAlarms(viewer);

  return (
    <NavButton
      icon={<WarningAmber />}
      label="Alarms"
      badge={alarms.length || undefined}
      active={open}
      onClick={() => toggleMessagePanel()}
    />
  );
}

function GeminiAlarmsPanel({ viewer }: UISlotProps) {
  const alarms = useGeminiAlarms(viewer);
  const [askOpen, setAskOpen] = useState(false);
  const [selected, setSelected] = useState<ActiveAlarm | null>(null);

  if (alarms.length === 0) return null;

  return (
    <>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        {alarms.map((a) => (
          <TileCard
            key={a.id}
            title={a.title}
            subtitle={a.subtitle}
            severity={a.severity}
            icon="warning"
            timestamp="Live"
            componentPath={a.componentPath}
            actions={
              <Button
                variant="contained"
                size="small"
                startIcon={<AutoAwesome sx={{ fontSize: 16 }} />}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelected(a);
                  setAskOpen(true);
                }}
              >
                Ask AI
              </Button>
            }
          />
        ))}
      </Box>

      <GeminiAskAiDialog
        alarm={selected}
        open={askOpen}
        onClose={() => setAskOpen(false)}
      />
    </>
  );
}

export class GeminiAlarmsPlugin implements RVViewerPlugin {
  readonly id = 'gemini-alarms';

  readonly slots: UISlotEntry[] = [
    { slot: 'button-group', component: GeminiAlarmsButton, order: 42 },
    { slot: 'messages', component: GeminiAlarmsPanel, order: 8 },
  ];
}
