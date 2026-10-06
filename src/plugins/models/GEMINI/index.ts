// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2025 realvirtual GmbH <https://realvirtual.io>

/**
 * Model plugins for GEMINI model variants.
 *
 * Enables the temperature chart button/overlay on GEMINI scenes.
 */

import type { RVViewer } from '../../../core/rv-viewer';
import type { ModelPluginModule } from '../../../core/rv-model-plugin-manager';
import { TemperatureChartPlugin } from '../../temperature-chart-plugin';
import { GcodePreviewPlugin } from '../../gcode-preview-plugin';
import { TrajectoryPlugin } from '../../trajectory-plugin';
import { AasLinkPlugin } from '../../aas-link-plugin';
import { GeminiAlarmsPlugin } from '../../gemini-alarms-plugin';
import { GeminiAssistantPlugin } from '../../gemini-assistant-plugin';

export const models = [
  'GEMINI',
  'gemini',
  'GEMINI--2',
  'gemini--2',
];

const registeredIds: string[] = [];

export function registerModelPlugins(viewer: RVViewer): void {
  const plugins = [
    new AasLinkPlugin(),
    new GeminiAssistantPlugin(),
    new GeminiAlarmsPlugin(),
    new TemperatureChartPlugin(),
    new GcodePreviewPlugin(),
    new TrajectoryPlugin(),
  ];

  for (const plugin of plugins) {
    viewer.use(plugin);
    registeredIds.push(plugin.id);
  }
}

export function unregisterModelPlugins(viewer: RVViewer): void {
  for (const id of registeredIds) {
    viewer.removePlugin(id);
  }
  registeredIds.length = 0;
}

export default { models, registerModelPlugins, unregisterModelPlugins } satisfies ModelPluginModule;
