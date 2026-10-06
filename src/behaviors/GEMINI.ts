// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2025 realvirtual GmbH <https://realvirtual.io>

import { Vector3 } from 'three';
import type { BindContextDrive } from '../core/behavior-runtime';
import { defineBehavior } from '../core/behaviors';
import { RVDrive, DriveDirection } from '../core/engine/rv-drive';

/**
 * GEMINI axis feedback binding:
 * maps MQTT-fed axis signals (J1..J6) to robot drive nodes (LINK1..LINK6).
 */
export default defineBehavior({
  models: ['GEMINI'],

  bind(rv) {
    interface ViewerWithAnimateCamera {
      animateCameraTo(position: Vector3, target: Vector3, duration?: number): void;
    }

    interface ViewerWithDrives {
      drives: RVDrive[];
    }

    interface DriveRuntime extends BindContextDrive {
      positionOverwrite: boolean;
      targetPosition: number;
    }

    interface DoorDriveRuntime extends DriveRuntime {
      targetSpeed?: number;
      TargetSpeed: number;
      UseAcceleration?: boolean;
      Acceleration?: number;
      LowerLimit?: number;
      UpperLimit?: number;
    }
    type CompleteDrive = RVDrive & BindContextDrive & {
  positionOverwrite?: boolean;
  targetPosition?: number;
};

    const mappings = [
      { driveName: 'LINK1', signalName: 'J1', direction: DriveDirection.RotationY, lowerLimit: -180, upperLimit: 180, speed: 175, acceleration: 175 },
      { driveName: 'LINK2', signalName: 'J2', direction: DriveDirection.RotationZ, lowerLimit: -90, upperLimit: 150, speed: 175, acceleration: 175 },
      { driveName: 'LINK3', signalName: 'J3', direction: DriveDirection.RotationZ, lowerLimit: -180, upperLimit: 75, speed: 175, acceleration: 175 },
      { driveName: 'LINK4', signalName: 'J4', direction: DriveDirection.RotationY, lowerLimit: -400, upperLimit: 400, speed: 175, acceleration: 250 },
      { driveName: 'LINK5', signalName: 'J5', direction: DriveDirection.RotationY, lowerLimit: -125, upperLimit: 120, speed: 175, acceleration: 250 },
      { driveName: 'LINK6', signalName: 'J6', direction: DriveDirection.RotationY, lowerLimit: -400, upperLimit: 400, speed: 175, acceleration: 360 },
    ];

    const viewerWithDrives = rv.viewer as unknown as ViewerWithDrives;
    const hasAnyAxisDrive = mappings.some(({ driveName }) => rv.drives.get(driveName) !== null);
    console.log(`[GEMINI] Axis drive binding: ${hasAnyAxisDrive ? 'found existing drives' : 'creating new drives'}`);
    
    if (!hasAnyAxisDrive) {
      for (const axis of mappings) {
        const node = rv.find(axis.driveName);
        if (!node) continue;

        node.matrixAutoUpdate = true;

        const drive = new RVDrive(node);
        drive.Direction = axis.direction;
        if (axis.driveName === 'LINK1' || axis.driveName === 'LINK4'|| axis.driveName === 'LINK6'){
          drive.ReverseDirection = true;
        } else {
          drive.ReverseDirection = false;
        }
        drive.Offset = 0;
        drive.StartPosition = 0;
        drive.TargetSpeed = axis.speed;
        drive.Acceleration = axis.acceleration;
        drive.UseAcceleration = true;
        drive.UseLimits = true;
        drive.LowerLimit = axis.lowerLimit;
        drive.UpperLimit = axis.upperLimit;
        drive.initDrive();

        viewerWithDrives.drives.push(drive);
      }
    }

    const controlledAxes: Array<{ driveName: string; signalName: string; drive: DriveRuntime }> = [];
    const missingAxes: string[] = [];
    const lastCommandedBySignal = new Map<string, number>();

    for (const { driveName, signalName } of mappings) {
      const drive = rv.drives.get(driveName);
      if (!drive) {
        missingAxes.push(driveName);
        continue;
      }

      const runtimeDrive = drive as unknown as DriveRuntime;
      controlledAxes.push({ driveName, signalName, drive: runtimeDrive });

      const applyFeedback = (raw: boolean | number) => {
        const pos = typeof raw === 'number' ? raw : Number(raw);
        if (!Number.isFinite(pos)) return;

        // Smooth mode: let RVDrive move toward the PLC target using its speed/accel.
        runtimeDrive.positionOverwrite = false;
        const last = lastCommandedBySignal.get(signalName);
        if (last !== undefined && Math.abs(last - pos) < 0.001) return;
        if (Math.abs(runtimeDrive.targetPosition - pos) < 0.001) {
          lastCommandedBySignal.set(signalName, pos);
          return;
        }
        lastCommandedBySignal.set(signalName, pos);
        runtimeDrive.moveTo(pos);        
      };

      const initial = rv.signals.get(signalName);
      if (typeof initial === 'number') {
        applyFeedback(initial);
      }

      rv.signals.on(signalName, applyFeedback);
    }

    if (missingAxes.length > 0) {
      console.warn(`[GEMINI] Missing drives: ${missingAxes.join(', ')}`);
    }
    if (controlledAxes.length === 0) {
      console.warn('[GEMINI] No axis drives bound. Check drive names LINK1..LINK6 in GLB.');
    }

    // ==========================================
    // GESTION DE LA PORTE (PORTE_2)
    // ==========================================

    const doorName = 'PORTE_2';
    const doorSignalName = 'OUVERTURE_PORTE';
    const positionFermee = 1.136;
    const positionOuverte = 0.136;

    const DoorDrive = rv.drives.get(doorName) !== null;
    
    if (!DoorDrive) {
      const DoorNode = rv.find(doorName);
      
      if (DoorNode) {
        DoorNode.matrixAutoUpdate = true;
        const extraDrive = new RVDrive(DoorNode);
        
        extraDrive.Direction = DriveDirection.RotationY;
        extraDrive.ReverseDirection = false;
        extraDrive.Offset = 0;
        extraDrive.StartPosition = positionFermee;
        extraDrive.TargetSpeed = 0.8;
        extraDrive.Acceleration = 1.5;
        extraDrive.UseAcceleration = true;
        extraDrive.UseLimits = true;
        extraDrive.LowerLimit = positionFermee;
        extraDrive.UpperLimit = positionOuverte;
        
        extraDrive.initDrive();
        viewerWithDrives.drives.push(extraDrive);
      }
    }


    const extraDriveObj = rv.drives.get(doorName);
    
    if (extraDriveObj) {
      const runtimeExtraDrive = extraDriveObj as unknown as DriveRuntime;
      let lastCommandedExtraPos: number | undefined = undefined;

      const applyExtraFeedback = (raw: number) => {
        const val = typeof raw === 'number' ? raw : Number(raw);
        if (!Number.isFinite(val)) return;
        

        runtimeExtraDrive.positionOverwrite = false;

        let targetPos = positionFermee;

        if (val === 1) {
          targetPos = positionOuverte; // Cible à -1m
        } else if (val === 0) {
          targetPos = positionFermee;  // Cible à 0m (Initiale)
        } else {
          return;
        }
        lastCommandedExtraPos = targetPos;
        runtimeExtraDrive.moveTo(targetPos);        
      };

      const initialExtra = rv.signals.get(doorSignalName);
      if (typeof initialExtra === 'number') {
        applyExtraFeedback(initialExtra);
      }

      rv.signals.on(doorSignalName, (val) => {
        if (typeof val === 'number') {
          applyExtraFeedback(val);
        }
      });
    }

    // Camera position and target for initial view
    const cameraPosition = new Vector3();
    const cameraTarget = new Vector3();
    let cameraFocused = false;

    rv.onFixedUpdate(() => {
      if (cameraFocused) return;

      cameraPosition.set(3, 3, -0.5,);

      cameraTarget.set(1, 0, 0,);

      if (cameraPosition.distanceToSquared(cameraTarget) < 1e-6) return;

      (rv.viewer as unknown as ViewerWithAnimateCamera).animateCameraTo(cameraPosition, cameraTarget, 0.6);
      cameraFocused = true;
    });
  },
});
