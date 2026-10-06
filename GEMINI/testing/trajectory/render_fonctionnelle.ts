// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2025 realvirtual GmbH <https://realvirtual.io>

import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
} from 'three';
import type { RVViewer } from '../../core/rv-viewer';

const DEFAULT_MAX_POINTS = 20000;

export class TrajectoryRenderer {
  private viewer: RVViewer | null = null;
  private root: Group | null = null;
  private line: Line | null = null;
  private material: LineBasicMaterial | null = null;
  private geom: BufferGeometry | null = null;
  
  private positions: Float32Array | null = null;
  private orderedPositions: Float32Array | null = null;
  
  private head = 0;
  private count = 0;
  private maxPoints = DEFAULT_MAX_POINTS;

  constructor(maxPoints = DEFAULT_MAX_POINTS) {
    this.maxPoints = maxPoints;
  }

  bindViewer(viewer: RVViewer) {
    this.viewer = viewer;
  }

  onModelLoaded(): void {
    if (!this.viewer) return;
    this.clear();
  }

  dispose(): void {
    this.clear();
    this.viewer = null;
  }

  private ensureObjects(): void {
    if (this.line && this.geom) return;

    // Initialisation des buffers une seule fois
    this.geom = new BufferGeometry();
    this.positions = new Float32Array(this.maxPoints * 3);
    this.orderedPositions = new Float32Array(this.maxPoints * 3);

    this.geom.setAttribute('position', new Float32BufferAttribute(this.orderedPositions, 3));
    this.geom.setDrawRange(0, 0);

    // Une seule couleur fixe pour simplifier
    this.material = new LineBasicMaterial({ color: 0x3388ff });
    
    this.line = new Line(this.geom, this.material);
    this.line.name = 'trajectory-line';

    this.root = new Group();
    this.root.name = 'trajectory-root';
    this.root.add(this.line);

    // Le root reste à (0,0,0). Les points en repère mondial s'afficheront au bon endroit.
    this.viewer?.scene.add(this.root);
    this.viewer?.markRenderDirty();
  }

  sample(x: number, y: number, z: number): void {
    if (!this.viewer) return;
    this.ensureObjects();
    if (!this.positions || !this.orderedPositions || !this.geom) return;

    // Conversion du repère d'entrée (Z up) vers Three.js (Y up)
    const i = (this.head % this.maxPoints) * 3;
    this.positions[i] = x;
    this.positions[i + 1] = z;
    this.positions[i + 2] = y;

    this.head = (this.head + 1) % this.maxPoints;
    if (this.count < this.maxPoints) this.count++;

    // Réorganisation circulaire rapide sans recréer de Float32Array
    for (let k = 0; k < this.count; k++) {
      const src = ((this.head - this.count + k + this.maxPoints) % this.maxPoints) * 3;
      const dest = k * 3;
      this.orderedPositions[dest] = this.positions[src];
      this.orderedPositions[dest + 1] = this.positions[src + 1];
      this.orderedPositions[dest + 2] = this.positions[src + 2];
    }

    // Mise à jour de l'attribut de position existant
    const posAttr = this.geom.attributes.position as Float32BufferAttribute;
    posAttr.array.set(this.orderedPositions);
    posAttr.needsUpdate = true;

    this.geom.setDrawRange(0, this.count);
    this.viewer.markRenderDirty();
  }

  clear(): void {
    if (this.root) {
      this.root.removeFromParent();
    }
    if (this.geom) {
      this.geom.dispose();
    }
    if (this.material) {
      this.material.dispose();
    }
    this.root = null;
    this.line = null;
    this.geom = null;
    this.material = null;
    this.positions = null;
    this.orderedPositions = null;
    this.head = 0;
    this.count = 0;
    this.viewer?.markRenderDirty();
  }
}