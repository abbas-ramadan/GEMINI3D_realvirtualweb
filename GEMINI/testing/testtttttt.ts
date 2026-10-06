// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2025 realvirtual GmbH <https://realvirtual.io>

import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  Vector3,
  Box3,
  Object3D,
} from 'three';
import type { RVViewer } from '../../core/rv-viewer';

const DEFAULT_MAX_POINTS = 200000;
const TABLE_NODE_NAME = 'TABLE_IMPRESSION_2';

export class TrajectoryRenderer {
  private viewer: RVViewer | null = null;
  private root: Group | null = null;
  private line: Line | null = null;
  private geom: BufferGeometry | null = null;
  private positions: Float32Array | null = null;
  private colors: Float32Array | null = null;
  private head = 0;
  private count = 0;
  private maxPoints = DEFAULT_MAX_POINTS;
  private tableNode: Object3D | null = null;
  private tableOriginWorld: Vector3 | null = null;
  private lastPos = new Vector3();

  constructor(maxPoints = DEFAULT_MAX_POINTS) {
    this.maxPoints = maxPoints;
  }

  bindViewer(viewer: RVViewer) {
    this.viewer = viewer;
  }

  onModelLoaded(): void {
    if (!this.viewer) return;
    this.tableNode = this.viewer.registry?.getNode(TABLE_NODE_NAME) ?? null;
    this.clear();
  }

  dispose(): void {
    this.clear();
    this.viewer = null;
    this.tableNode = null;
  }

  private ensureObjects(): void {
    if (this.line && this.geom) return;
    this.geom = new BufferGeometry();
    this.positions = new Float32Array(this.maxPoints * 3);
    this.colors = new Float32Array(this.maxPoints * 3);
    this.geom.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    this.geom.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    this.geom.setDrawRange(0, 0);

    const mat = new LineBasicMaterial({ vertexColors: true, linewidth: 2 });
    this.line = new Line(this.geom, mat);
    this.line.name = 'trajectory-line';

    this.root = new Group();
    this.root.name = 'trajectory-root';
    this.root.add(this.line);

    if (this.viewer && this.tableNode) {
      // Compute table top origin in world space and anchor root there.
      const box = new Box3().setFromObject(this.tableNode);
      const center = box.getCenter(new Vector3());
      const topY = box.max.y;
      const origin = new Vector3(center.x, topY, center.z);
      console.log('[trajectory-renderer] table origin world', origin);
      this.tableOriginWorld = origin.clone();
      // Place root at the table origin so incoming coordinates expressed
      // relative to the table origin map naturally into root-local space
      this.root.position.copy(origin);
      console.log('[trajectory-renderer] root position', this.root.position);
    }

    this.viewer?.scene.add(this.root);
    this.viewer?.markRenderDirty();
  }

  sample(x: number, y: number, z: number, extruding = false): void {
    if (!this.viewer) return;
    this.ensureObjects();
    if (!this.positions || !this.colors || !this.geom) return;

    // Incoming numbers are coordinates relative to the table origin (in metres).
    // If we computed the table origin, add the incoming local offset to it
    // to produce a world-space position, then convert to root-local.
    let worldPos = new Vector3(x, y, z);
    if (this.tableOriginWorld) {
      worldPos = this.tableOriginWorld.clone().add(new Vector3(x, y, z));
      console.debug('[trajectory-renderer] sample world pos', worldPos, 'from local', { x, y, z });
    }
    if (this.root) {
      this.root.worldToLocal(worldPos);
    }
    const px = worldPos.x;
    const py = worldPos.y;
    const pz = worldPos.z;

    const i = (this.head % this.maxPoints) * 3;
    this.positions[i] = px;
    this.positions[i + 1] = py;
    this.positions[i + 2] = pz;

    const color = extruding ? [0.85, 0.2, 0.2] : [0.2, 0.5, 0.95];
    this.colors[i] = color[0];
    this.colors[i + 1] = color[1];
    this.colors[i + 2] = color[2];

    this.head = (this.head + 1) % this.maxPoints;
    if (this.count < this.maxPoints) this.count++;

    // Rebuild contiguous positions buffer for drawRange (simple approach)
    // We make a temporary typed array view and copy points in order.
    const ordered = new Float32Array(this.count * 3);
    const orderedColors = new Float32Array(this.count * 3);
    for (let k = 0; k < this.count; k++) {
      const src = ((this.head - this.count + k + this.maxPoints) % this.maxPoints) * 3;
      ordered[k * 3] = this.positions[src];
      ordered[k * 3 + 1] = this.positions[src + 1];
      ordered[k * 3 + 2] = this.positions[src + 2];
      orderedColors[k * 3] = this.colors[src];
      orderedColors[k * 3 + 1] = this.colors[src + 1];
      orderedColors[k * 3 + 2] = this.colors[src + 2];
    }

    this.geom.setAttribute('position', new Float32BufferAttribute(ordered, 3));
    this.geom.setAttribute('color', new Float32BufferAttribute(orderedColors, 3));
    this.geom.setDrawRange(0, this.count);
    this.geom.attributes.position.needsUpdate = true;
    this.geom.attributes.color.needsUpdate = true;

    this.viewer.markRenderDirty();
    // Lightweight debug: show when a point was added (throttled by ring buffer)
    // Use console.debug to avoid noisy stdout in production dev consoles.
    console.debug('[trajectory-renderer] sample added', { px, py, pz, extruding, count: this.count });
  }

  clear(): void {
    if (this.root) {
      this.root.removeFromParent();
    }
    if (this.geom) {
      this.geom.dispose();
    }
    this.root = null;
    this.line = null;
    this.geom = null;
    this.positions = null;
    this.colors = null;
    this.head = 0;
    this.count = 0;
    this.viewer?.markRenderDirty();
  }
}
