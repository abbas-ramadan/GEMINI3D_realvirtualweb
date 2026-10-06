// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2025 realvirtual GmbH <https://realvirtual.io>

import { DeviceThermostat } from '@mui/icons-material';
import type { RVViewerPlugin } from '../core/rv-plugin';
import type { UISlotEntry, UISlotProps } from '../core/rv-ui-plugin';
import { NavButton } from '../core/hmi/NavButton';
import { useTemperatureChartOpen } from '../hooks/use-temperature-chart';
import { TemperatureChartOverlay } from './demo/TemperatureChartOverlay';

function TemperatureButton({ viewer }: UISlotProps) {
  const open = useTemperatureChartOpen();

  return (
    <>
      <NavButton
        icon={<DeviceThermostat />}
        label="Temp"
        active={open}
        onClick={() => viewer.toggleTemperatureChart()}
      />
      <TemperatureChartOverlay />
    </>
  );
}

export class TemperatureChartPlugin implements RVViewerPlugin {
  readonly id = 'temperature-chart';

  readonly slots: UISlotEntry[] = [
    { slot: 'button-group', component: TemperatureButton, order: 30 },
  ];
}
