// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2025 realvirtual GmbH <https://realvirtual.io>

import type { RVViewerPlugin } from '../core/rv-plugin';
import type { RVViewer } from '../core/rv-viewer';
import { TrajectoryRenderer } from './trajectory/trajectory-renderer';

// Default signal names for PLCOutputFloat streams
const X_PATH = 'x';
const Y_PATH = 'y'; 
const Z_PATH = 'z';
let extruding = false;

export class TrajectoryPlugin implements RVViewerPlugin {
  readonly id = 'trajectory';
  private runtime = new TrajectoryRenderer(8000);
  private unsubs: Array<() => void> = [];
  private lastX = 0;
  private lastY = 0;
  private lastZ = 0;

  onModelLoaded(_result?: unknown, viewer?: RVViewer): void {
    if (!viewer) return;
    this.runtime.bindViewer(viewer);
    this.runtime.onModelLoaded();

    const ss = viewer.signalStore;
    if (!ss) return;

    // Initialize from current values
    this.lastX = ss.getFloatByPath(X_PATH);
    this.lastY = ss.getFloatByPath(Y_PATH);
    this.lastZ = ss.getFloatByPath(Z_PATH);


    const MM_TO_M = 0.001;
    const pushSample = () => {
      const xm = this.lastX * MM_TO_M + 1.067;
      const ym = (this.lastY * MM_TO_M  - 0.668 ) * -1; // Invert Y to match Three.js coordinate system 
      const zm = this.lastZ * MM_TO_M + 0.005;
      if (extruding == false && zm < 0.005) {
        extruding = true;
      }
      console.log('[trajectory] pushSample raw', { x: this.lastX, y: this.lastY, z: this.lastZ }, 'm', { x: xm, y: ym, z: zm }, 'extruding', extruding);
      if (extruding) {
        this.runtime.sample(xm, ym, zm);
      }
    };

    // Subscribe to x/y/z updates — each update emits a sample with latest trio
    this.unsubs.push(ss.subscribe(X_PATH, (v) => { this.lastX = typeof v === 'number' ? v : Number(v);  pushSample(); }));
    this.unsubs.push(ss.subscribe(Y_PATH, (v) => { this.lastY = typeof v === 'number' ? v : Number(v);  pushSample(); }));
    this.unsubs.push(ss.subscribe(Z_PATH, (v) => { this.lastZ = typeof v === 'number' ? v : Number(v);  pushSample(); }));
  }

  onModelCleared(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    this.runtime.clear();
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    this.runtime.dispose();
  }
}
