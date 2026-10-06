// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2025 realvirtual GmbH <https://realvirtual.io>

const m = await import('mqtt');
console.log('module keys:', Object.keys(m));
console.log('typeof connectAsync:', typeof m.connectAsync);
console.log('typeof connect:', typeof m.connect);
console.log('typeof default:', typeof m.default);
if (m.default && typeof m.default === 'object') {
  console.log('default keys:', Object.keys(m.default));
}
