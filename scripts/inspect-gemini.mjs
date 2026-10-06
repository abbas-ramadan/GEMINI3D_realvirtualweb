// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2025 realvirtual GmbH <https://realvirtual.io>

// One-off GLB inspector for project-fit analysis (structure + rv_extras + naming conventions).
globalThis.self = globalThis;
globalThis.URL = globalThis.URL || (await import('node:url')).URL;
globalThis.document = { createElementNS: () => ({}), createElement: () => ({ getContext: () => null }) };

import { promises as fs } from 'node:fs';
import { resolve } from 'node:path';
import { Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const glbPath = resolve('public/models/GEMINI.glb');
const buf = await fs.readFile(glbPath);

const loader = new GLTFLoader();
loader.register(() => ({
  name: 'NoTextures',
  loadTexture: async () => null,
  loadTextureImage: async () => null,
  loadImageSource: async () => null,
}));

const gltf = await new Promise((resolvePromise, rejectPromise) => {
  loader.parse(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    '',
    resolvePromise,
    rejectPromise,
  );
});

const stats = {
  nodes: 0,
  meshes: 0,
  skinnedMeshes: 0,
  bones: 0,
  cameras: 0,
  lights: 0,
  withRvExtras: 0,
  rvKeys: {},
  driveNamingConvention: 0,
  sensorNamingConvention: 0,
  transportNamingConvention: 0,
  robotLikeNames: 0,
  extruderLikeNames: 0,
};

const samples = {
  driveConvention: [],
  sensorConvention: [],
  transportConvention: [],
  robotLike: [],
  extruderLike: [],
  rvNodes: [],
  topNodes: [],
  driveNodes: [],
  sensorNodes: [],
  plcInputFloatNodes: [],
  plcOutputFloatNodes: [],
};

const driveConventionRe = /^Drive-(Lin|Rot)-[XYZ]$/i;
const sensorConventionRe = /^Sensor(?:-.+)?(?:_\(\d+\)|\(\d+\))?$/i;
const transportConventionRe = /^Transport-[XYZ]$/i;
const robotLikeRe = /(abb|robot|irb|joint|axis)/i;
const extruderLikeRe = /(extrud|nozzle|head|print)/i;

for (const c of gltf.scene.children) {
  samples.topNodes.push(c.name || '<noname>');
}

gltf.scene.traverse((n) => {
  stats.nodes++;
  const name = n.name || '';

  if (n.isMesh) stats.meshes++;
  if (n.isSkinnedMesh) stats.skinnedMeshes++;
  if (n.isBone) stats.bones++;
  if (n.isCamera) stats.cameras++;
  if (n.isLight) stats.lights++;

  if (driveConventionRe.test(name)) {
    stats.driveNamingConvention++;
    if (samples.driveConvention.length < 25) samples.driveConvention.push(name);
  }
  if (sensorConventionRe.test(name)) {
    stats.sensorNamingConvention++;
    if (samples.sensorConvention.length < 25) samples.sensorConvention.push(name);
  }
  if (transportConventionRe.test(name)) {
    stats.transportNamingConvention++;
    if (samples.transportConvention.length < 25) samples.transportConvention.push(name);
  }

  if (robotLikeRe.test(name)) {
    stats.robotLikeNames++;
    if (samples.robotLike.length < 25) samples.robotLike.push(name);
  }
  if (extruderLikeRe.test(name)) {
    stats.extruderLikeNames++;
    if (samples.extruderLike.length < 25) samples.extruderLike.push(name);
  }

  const rv = n.userData?.realvirtual;
  if (rv && typeof rv === 'object') {
    stats.withRvExtras++;
    const keys = Object.keys(rv);
    if (samples.rvNodes.length < 40) {
      samples.rvNodes.push({ name, keys });
    }
    for (const k of keys) {
      stats.rvKeys[k] = (stats.rvKeys[k] || 0) + 1;
    }

    if (rv.Drive && samples.driveNodes.length < 50) {
      samples.driveNodes.push({
        name,
        driveKeys: Object.keys(rv.Drive),
        drivePreview: {
          Name: rv.Drive?.Name,
          Direction: rv.Drive?.Direction,
          CurrentPosition: rv.Drive?.CurrentPosition,
          TargetPosition: rv.Drive?.TargetPosition,
          TargetSpeed: rv.Drive?.TargetSpeed,
          JogForward: rv.Drive?.JogForward,
          JogBackward: rv.Drive?.JogBackward,
          IsRunning: rv.Drive?.IsRunning,
        },
      });
    }

    if (rv.Sensor && samples.sensorNodes.length < 80) {
      samples.sensorNodes.push({
        name,
        sensorKeys: Object.keys(rv.Sensor),
      });
    }

    if (rv.PLCInputFloat && samples.plcInputFloatNodes.length < 120) {
      const plc = rv.PLCInputFloat;
      samples.plcInputFloatNodes.push({
        name,
        plcName: plc?.Name,
        hasStatus: !!plc?.Status,
      });
    }

    if (rv.PLCOutputFloat && samples.plcOutputFloatNodes.length < 200) {
      const plc = rv.PLCOutputFloat;
      samples.plcOutputFloatNodes.push({
        name,
        plcName: plc?.Name,
        hasStatus: !!plc?.Status,
      });
    }
  }
});

const bbox = new Box3().setFromObject(gltf.scene);
const size = new Vector3();
bbox.getSize(size);

console.log(JSON.stringify({
  file: 'public/models/GEMINI.glb',
  stats,
  bbox: {
    min: { x: bbox.min.x, y: bbox.min.y, z: bbox.min.z },
    max: { x: bbox.max.x, y: bbox.max.y, z: bbox.max.z },
    size: { x: size.x, y: size.y, z: size.z },
  },
  samples,
}, null, 2));
