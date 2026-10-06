// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2025 realvirtual GmbH <https://realvirtual.io>

import { useState } from 'react';
import { UploadFile } from '@mui/icons-material';
import {
  Box3,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Object3D,
  Vector3,
} from 'three';
import type { RVViewerPlugin } from '../core/rv-plugin';
import type { RVViewer } from '../core/rv-viewer';
import type { UISlotEntry, UISlotProps } from '../core/rv-ui-plugin';
import { NavButton } from '../core/hmi/NavButton';
import type { LoadResult } from '../core/engine/rv-scene-loader';

type GcodePoint = { x: number; y: number; z: number; e: number };

type ParsedGcode = {
  segmentsMm: number[];
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
};

const MM_TO_METERS = 0.001;
const TABLE_NODE_NAME = 'TABLE_IMPRESSION_2';
const PREVIEW_GROUP_NAME = 'gcode-preview-group';

function stripComment(line: string): string {
  const semicolon = line.indexOf(';');
  return semicolon >= 0 ? line.slice(0, semicolon) : line;
}

function readWord(tokens: string[], key: string): number | null {
  for (const t of tokens) {
    if (t.startsWith(key)) {
      const n = Number.parseFloat(t.slice(1));
      return Number.isFinite(n) ? n : null;
    }
  }
  return null;
}

function parseGcode(text: string): ParsedGcode | null {
  const lines = text.split(/\r?\n/);

  let absolutePos = true;
  let absoluteExtrusion = true;
  let current: GcodePoint = { x: 0, y: 0, z: 0, e: 0 };

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  const segmentsMm: number[] = [];

  for (const raw of lines) {
    const line = stripComment(raw).trim();
    if (!line) continue;

    const tokens = line.split(/\s+/);
    const cmd = tokens[0]?.toUpperCase();
    if (!cmd) continue;

    if (cmd === 'G90') {
      absolutePos = true;
      continue;
    }
    if (cmd === 'G91') {
      absolutePos = false;
      continue;
    }
    if (cmd === 'M82') {
      absoluteExtrusion = true;
      continue;
    }
    if (cmd === 'M83') {
      absoluteExtrusion = false;
      continue;
    }

    if (cmd !== 'G0' && cmd !== 'G1') continue;

    const xRaw = readWord(tokens, 'X');
    const yRaw = readWord(tokens, 'Y');
    const zRaw = readWord(tokens, 'Z');
    const eRaw = readWord(tokens, 'E');

    const next: GcodePoint = {
      x: xRaw === null ? current.x : (absolutePos ? xRaw : current.x + xRaw),
      y: yRaw === null ? current.y : (absolutePos ? yRaw : current.y + yRaw),
      z: zRaw === null ? current.z : (absolutePos ? zRaw : current.z + zRaw),
      e: eRaw === null ? current.e : (absoluteExtrusion ? eRaw : current.e + eRaw),
    };

    const extruding = next.e > current.e + 1e-9;
    if (extruding) {
      segmentsMm.push(current.x, current.y, current.z, next.x, next.y, next.z);

      minX = Math.min(minX, current.x, next.x);
      minY = Math.min(minY, current.y, next.y);
      minZ = Math.min(minZ, current.z, next.z);
      maxX = Math.max(maxX, current.x, next.x);
      maxY = Math.max(maxY, current.y, next.y);
      maxZ = Math.max(maxZ, current.z, next.z);
    }

    current = next;
  }

  if (segmentsMm.length === 0) return null;

  return {
    segmentsMm,
    bounds: { minX, maxX, minY, maxY, minZ, maxZ },
  };
}

function buildPreviewObject(parsed: ParsedGcode): Group {
  const { segmentsMm, bounds } = parsed;

  const centerX = 1.06716 ; // (bounds.minX + bounds.maxX) * 0.5;
  const centerY = -0.6680 ; // (bounds.minY + bounds.maxY) * 0.5;
  const baseZ = 0.005; //bounds.minZ;

  const positionsMeters: number[] = [];
  for (let i = 0; i < segmentsMm.length; i += 3) {
    const gx = segmentsMm[i] + centerX;
    const gy = segmentsMm[i + 1] + centerY;
    const gz = segmentsMm[i + 2] + baseZ;

    // GCode coordinates: X/Y on bed, Z up.
    // Scene coordinates: X/Z on table, Y up.
    positionsMeters.push(
      gx * MM_TO_METERS,
      gz * MM_TO_METERS,
      gy * MM_TO_METERS,
    );
  }

  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(positionsMeters, 3));

  const material = new LineBasicMaterial({
    color: 0x22c55e,
    transparent: true,
    opacity: 0.95,
  });

  const lines = new LineSegments(geom, material);
  lines.name = 'gcode-preview-lines';

  const root = new Group();
  root.name = PREVIEW_GROUP_NAME;
  root.add(lines);
  return root;
}

function disposeObject(root: Object3D | null): void {
  if (!root) return;
  root.traverse((n) => {
    const mesh = n as unknown as { geometry?: BufferGeometry; material?: LineBasicMaterial | LineBasicMaterial[] };
    mesh.geometry?.dispose?.();
    if (Array.isArray(mesh.material)) {
      for (const m of mesh.material) m.dispose?.();
    } else {
      mesh.material?.dispose?.();
    }
  });
  root.removeFromParent();
}

class GcodePreviewRuntime {
  private viewer: RVViewer | null = null;
  private tableNode: Object3D | null = null;
  private previewRoot: Group | null = null;

  bindViewer(viewer: RVViewer): void {
    this.viewer = viewer;
  }

  onModelLoaded(_result: LoadResult, viewer: RVViewer): void {
    this.viewer = viewer;
    this.tableNode = this.findTableNode();
    this.clearPreview();
  }

  onModelCleared(): void {
    this.tableNode = null;
    this.clearPreview();
  }

  dispose(): void {
    this.clearPreview();
    this.tableNode = null;
    this.viewer = null;
  }

  async loadFromFile(file: File): Promise<boolean> {
    const text = await file.text();
    const parsed = parseGcode(text);
    if (!parsed) return false;

    const table = this.tableNode ?? this.findTableNode();
    if (!table || !this.viewer) return false;

    this.clearPreview();

    const preview = buildPreviewObject(parsed);

    // Anchor preview to the top center of TABLE_IMPRESSION_2 in world space.
    const box = new Box3().setFromObject(table);
    const center = box.getCenter(new Vector3());
    preview.position.set(center.x, box.max.y + 0.002, center.z);

    this.viewer.scene.add(preview);
    this.previewRoot = preview;

    this.viewer.markRenderDirty();
    this.viewer.fitToNodes([table, preview]);
    return true;
  }

  private clearPreview(): void {
    if (!this.previewRoot) return;
    disposeObject(this.previewRoot);
    this.previewRoot = null;
    this.viewer?.markRenderDirty();
  }

  private findTableNode(): Object3D | null {
    return this.viewer?.registry?.getNode(TABLE_NODE_NAME) ?? null;
  }
}

const runtime = new GcodePreviewRuntime();

function openFileDialog(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.gcode,.nc,.txt';
    input.onchange = () => {
      const file = input.files?.[0] ?? null;
      resolve(file);
    };
    input.click();
  });
}

function GcodeLoadButton({ viewer }: UISlotProps) {
  const [busy, setBusy] = useState(false);

  const handleClick = async () => {
    if (busy) return;
    setBusy(true);
    try {
      runtime.bindViewer(viewer);
      const file = await openFileDialog();
      if (!file) return;
      await runtime.loadFromFile(file);
    } finally {
      setBusy(false);
    }
  };

  return (
    <NavButton
      icon={<UploadFile />}
      label={busy ? 'Loading...' : 'GCode'}
      active={busy}
      onClick={() => { void handleClick(); }}
    />
  );
}

export class GcodePreviewPlugin implements RVViewerPlugin {
  readonly id = 'gcode-preview';

  readonly slots: UISlotEntry[] = [
    { slot: 'button-group', component: GcodeLoadButton, order: 32 },
  ];

  onModelLoaded(result: LoadResult, viewer: RVViewer): void {
    runtime.onModelLoaded(result, viewer);
  }

  onModelCleared(): void {
    runtime.onModelCleared();
  }

  dispose(): void {
    runtime.dispose();
  }
}
