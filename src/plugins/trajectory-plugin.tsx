// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2025 realvirtual GmbH <https://realvirtual.io>

import type { RVViewerPlugin } from '../core/rv-plugin';
import type { RVViewer } from '../core/rv-viewer';
import { TrajectoryRenderer } from './trajectory/trajectory-renderer';

const X_PATH = 'x';
const Y_PATH = 'y';
const Z_PATH = 'z';

const MM_TO_M = 0.001;
// Pré-calcul des constantes d'offset pour éviter de les recréer à chaque tick
const OFFSET_X = 1.067;
const OFFSET_Y = 0.668;
const OFFSET_Z = 0.005;

export class TrajectoryPlugin implements RVViewerPlugin {
  readonly id = 'trajectory';
  private runtime = new TrajectoryRenderer(8000);
  private unsubs: Array<() => void> = [];
  
  private lastX = 0;
  private lastY = 0;
  private lastZ = 0;
  
  // Correction : L'état d'extrusion doit être lié à l'instance, pas global
  private extruding = false;
  // Flag pour grouper les mises à jour (batching)
  private updatePending = false;

  onModelLoaded(_result?: unknown, viewer?: RVViewer): void {
    if (!viewer) return;

    this.runtime.bindViewer(viewer);
    this.runtime.onModelLoaded();

    const ss = viewer.signalStore;
    if (!ss) return;

    // Initialisation des valeurs en forçant le type Number
    this.lastX = Number(ss.getFloatByPath(X_PATH)) || 0;
    this.lastY = Number(ss.getFloatByPath(Y_PATH)) || 0;
    this.lastZ = Number(ss.getFloatByPath(Z_PATH)) || 0;
    this.extruding = false; // Réinitialisation au chargement

    const pushSample = () => {
      this.updatePending = false;

      const xm = this.lastX * MM_TO_M + OFFSET_X;
      const ym = -(this.lastY * MM_TO_M - OFFSET_Y); // Inversion Y optimisée
      const zm = this.lastZ * MM_TO_M + OFFSET_Z;

      if (!this.extruding && zm < OFFSET_Z) {
        this.extruding = true;
      }
      if (this.extruding && xm ===0 && zm === 0 && ym === 0) {
        this.extruding = false;
      }

      // NOTE: Le console.log a été retiré. Le logger à haute fréquence (ex: 60fps) 
      // détruit les performances de l'application et sature la mémoire.

      //console.debug(`Trajectory sample: x=${xm.toFixed(3)}, y=${ym.toFixed(3)}, z=${zm.toFixed(3)}, extruding=${this.extruding}`);
      
      if (this.extruding) {
        this.runtime.sample(xm, ym, zm);
      }
    };

    // Optimisation : Batching avec queueMicrotask
    // Si X, Y et Z sont mis à jour simultanément par le PLC, 
    // pushSample ne sera appelé qu'une seule fois au lieu de trois.
    const scheduleUpdate = () => {
      if (this.updatePending) return;
      this.updatePending = true;
      queueMicrotask(pushSample);
    };

    // Simplification du parsing avec Number(v) natif
    this.unsubs.push(
      ss.subscribe(X_PATH, (v) => { this.lastX = Number(v); scheduleUpdate(); }),
      ss.subscribe(Y_PATH, (v) => { this.lastY = Number(v); scheduleUpdate(); }),
      ss.subscribe(Z_PATH, (v) => { this.lastZ = Number(v); scheduleUpdate(); })
    );
  }

  onModelCleared(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    this.runtime.clear();
    this.updatePending = false;
  }

  dispose(): void {
    this.onModelCleared(); // Évite la duplication de code
    this.runtime.dispose();
  }
}