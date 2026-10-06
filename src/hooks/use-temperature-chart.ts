// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2025 realvirtual GmbH <https://realvirtual.io>

/**
 * React hook for the temperature chart overlay open/close state.
 */

import { useViewer } from './use-viewer';
import { useViewerEvent } from './use-viewer-event';

/** Returns whether the temperature chart overlay is open. */
export function useTemperatureChartOpen(): boolean {
  const viewer = useViewer();
  return useViewerEvent('temperature-chart-toggle', viewer.temperatureChartOpen, d => d.open);
}
