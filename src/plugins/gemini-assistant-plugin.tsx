// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2025 realvirtual GmbH <https://realvirtual.io>

import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
} from '@mui/material';
import { AutoAwesome } from '@mui/icons-material';
import type { RVViewerPlugin } from '../core/rv-plugin';
import type { UISlotEntry, UISlotProps } from '../core/rv-ui-plugin';
import type { RVViewer } from '../core/rv-viewer';
import { NavButton } from '../core/hmi/NavButton';
import { useSignalTick } from '../hooks/use-signal-tick';

type ChatRole = 'user' | 'assistant';

type ChatMessage = {
  id: number;
  role: ChatRole;
  text: string;
};

function readSignal(store: RVViewer['signalStore'], name: string): number | null {
  if (!store) return null;
  const v = store.get(name);
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function buildRuntimeSummary(viewer: RVViewer): string {
  const store = viewer.signalStore;
  if (!store) return 'No model/signals loaded yet. Load a model first for live diagnostics.';

  const t1 = readSignal(store, 'TEMP_NOZZLE_1');
  const t2 = readSignal(store, 'TEMP_NOZZLE_2');
  const tc = readSignal(store, 'TEMP_CELLULE');
  const hc = readSignal(store, 'HUMIDITY_CELLULE');

  const parts: string[] = [];
  if (t1 !== null) parts.push(`Nozzle1 ${t1.toFixed(1)} C`);
  if (t2 !== null) parts.push(`Nozzle2 ${t2.toFixed(1)} C`);
  if (tc !== null) parts.push(`Cell temp ${tc.toFixed(1)} C`);
  if (hc !== null) parts.push(`Humidity ${hc.toFixed(1)} %`);

  return parts.length > 0 ? parts.join(' | ') : 'No monitored GEMINI signals currently available.';
}

function buildAssistantReply(question: string, viewer: RVViewer): string {
  const q = question.toLowerCase();
  const summary = buildRuntimeSummary(viewer);

  if (q.includes('status') || q.includes('etat') || q.includes('state')) {
    return `Live status: ${summary}.`;
  }

  if (q.includes('temperature') || q.includes('temp')) {
    return `Temperature check: ${summary}. If a nozzle is above 255 C, review heater PID and sensor mounting.`;
  }

  if (q.includes('humidity') || q.includes('humidite')) {
    return `Humidity check: ${summary}. Above 65% humidity, verify HVAC/dehumidifier and filament storage.`;
  }

  if (q.includes('alarm') || q.includes('alarme')) {
    return `Use the Alarms panel on the right for active threshold alerts. Current snapshot: ${summary}.`;
  }

  if (q.includes('gcode')) {
    return 'Use the GCode button in the left toolbar to load a .gcode file and preview the printed path on TABLE_IMPRESSION_2.';
  }

  if (q.includes('pdf') || q.includes('document')) {
    return 'Open component documents by hovering/selecting Robot, Salle Cellule, or Tete Extrusion and using the PDF entries in the tooltip.';
  }

  return `I can help with diagnostics, temperatures, humidity, alarms, GCode preview, and documents. Current snapshot: ${summary}.`;
}

function GeminiAssistantButton({ viewer }: UISlotProps) {
  useSignalTick(viewer.signalStore, 250);

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [seq, setSeq] = useState(3);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 1, role: 'assistant', text: 'Hello. I am your GEMINI assistant.' },
    { id: 2, role: 'assistant', text: 'You can ask about status, temperatures, humidity, alarms, GCode, or documents.' },
  ]);

  const canSend = input.trim().length > 0;

  const titleText = useMemo(() => `Ask AI (${messages.length})`, [messages.length]);

  const send = () => {
    const q = input.trim();
    if (!q) return;

    const userMsg: ChatMessage = { id: seq, role: 'user', text: q };
    const assistantMsg: ChatMessage = {
      id: seq + 1,
      role: 'assistant',
      text: buildAssistantReply(q, viewer),
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setSeq((s) => s + 2);
    setInput('');
  };

  return (
    <>
      <NavButton
        icon={<AutoAwesome />}
        label="Ask AI"
        active={open}
        onClick={() => setOpen(true)}
      />

      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <AutoAwesome sx={{ color: '#ce93d8' }} />
          <span>{titleText}</span>
        </DialogTitle>

        <DialogContent dividers>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, minHeight: 300, maxHeight: 460, overflowY: 'auto', pr: 0.5 }}>
            {messages.map((m) => (
              <Box
                key={m.id}
                sx={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '82%',
                  px: 1.25,
                  py: 0.9,
                  borderRadius: 1.2,
                  bgcolor: m.role === 'user' ? 'rgba(79,195,247,0.18)' : 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.08)',
                }}
              >
                <Typography variant="body2" sx={{ color: 'text.secondary', whiteSpace: 'pre-wrap' }}>
                  {m.text}
                </Typography>
              </Box>
            ))}
          </Box>

          <Box sx={{ mt: 1.25, display: 'flex', gap: 1 }}>
            <TextField
              fullWidth
              size="small"
              label="Ask anything about GEMINI"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <Button variant="contained" onClick={send} disabled={!canSend}>Send</Button>
          </Box>
        </DialogContent>

        <DialogActions>
          <Button onClick={() => setMessages([
            { id: 1, role: 'assistant', text: 'Hello. I am your GEMINI assistant.' },
            { id: 2, role: 'assistant', text: 'You can ask about status, temperatures, humidity, alarms, GCode, or documents.' },
          ])}>
            Clear chat
          </Button>
          <Button onClick={() => setOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export class GeminiAssistantPlugin implements RVViewerPlugin {
  readonly id = 'gemini-assistant';

  readonly slots: UISlotEntry[] = [
    { slot: 'button-group', component: GeminiAssistantButton, order: 41 },
  ];
}
