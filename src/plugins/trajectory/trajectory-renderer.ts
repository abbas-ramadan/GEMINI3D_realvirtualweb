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
  
  // Plus besoin de deux tableaux, un seul suffit
  private positions: Float32Array | null = null;
  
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

    this.geom = new BufferGeometry();
    this.positions = new Float32Array(this.maxPoints * 3);

    const positionAttribute = new Float32BufferAttribute(this.positions, 3);
    // Indiquer à Three.js que ce buffer va être mis à jour fréquemment
    positionAttribute.setUsage(35048); // THREE.DynamicDrawUsage

    this.geom.setAttribute('position', positionAttribute);
    this.geom.setDrawRange(0, 0);

    this.material = new LineBasicMaterial({ color: 0x8440bf }); //3388ff
    
    this.line = new Line(this.geom, this.material);
    this.line.name = 'trajectory-line';

    this.root = new Group();
    this.root.name = 'trajectory-root';
    this.root.add(this.line);

    this.viewer?.scene.add(this.root);
    this.viewer?.markRenderDirty();
  }

sample(x: number, y: number, z: number): void {
    if (!this.viewer) return;
    this.ensureObjects();
    if (!this.positions || !this.geom) return;

    const posAttr = this.geom.attributes.position as Float32BufferAttribute;
    const array = posAttr.array as Float32Array;
    
    let updateOffset = 0;
    let updateCount = 0;

    if (this.count < this.maxPoints) {
      // Phase 1 : Remplissage du buffer
      const i = this.count * 3;
      array[i] = x;
      array[i + 1] = z; // Conversion Z up -> Y up
      array[i + 2] = y;

      this.count++;
      
      // Optimisation GPU : On n'envoie que le nouveau point à la carte graphique
      updateOffset = Math.max(0, (this.count - 2) * 3);
      updateCount = 6; 
    } else {
      // Phase 2 : Le buffer est plein (FIFO)
      // Ultra-rapide : copie native C++ (memmove) qui décale tout vers la gauche
      array.copyWithin(0, 3);

      // Ajout du nouveau point à la toute fin
      const lastIdx = (this.maxPoints - 1) * 3;
      array[lastIdx] = x;
      array[lastIdx + 1] = z;
      array[lastIdx + 2] = y;

      // Le buffer entier a été décalé, on doit tout renvoyer au GPU
      updateOffset = 0;
      updateCount = this.maxPoints * 3;
    }

    // --- CORRECTION DU BUG DE VERSION THREE.JS ---
    // Les versions récentes (r159+) utilisent addUpdateRange
    if (typeof posAttr.addUpdateRange === 'function') {
      posAttr.clearUpdateRanges();
      posAttr.addUpdateRange(updateOffset, updateCount);
    } 
    // Les anciennes versions utilisent la propriété updateRange
    else if ((posAttr as any).updateRange) {
      (posAttr as any).updateRange.offset = updateOffset;
      (posAttr as any).updateRange.count = updateCount;
    }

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
    this.count = 0;
    this.viewer?.markRenderDirty();
  }
}