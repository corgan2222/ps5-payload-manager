import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveProcessPayload } from '../src/utils/processPayload.js';

const entries = [
  { name: 'ftpsrv', filename: 'ftpsrv_v0.20.elf' },
  { name: 'ftpsrv (drakmor)', filename: 'ftpsrv-drakmor_1.16-ng-stable.elf' },
  { name: 'OnionHEN', filename: 'onionHEN_v1.0.0-beta2.elf' },
  { name: 'kstuff', filename: 'kstuff.elf' },
  { name: 'kstuff-lite', filename: 'kstuff-lite_1.0.elf' },
];

test('helper processes resolve to their payload by an unambiguous first-word prefix', () => {
  assert.equal(resolveProcessPayload('onion_daemon.elf', entries).name, 'OnionHEN');
  assert.equal(resolveProcessPayload('onion_elfldr.elf', entries).name, 'OnionHEN');
  assert.equal(resolveProcessPayload('kstuff.elf', entries).name, 'kstuff');
  assert.equal(resolveProcessPayload('kstuff_helper.elf', entries), null, 'two kstuff variants: ambiguous');
  assert.equal(resolveProcessPayload('abc_x.elf', entries), null, 'short words never prefix-match');
  assert.equal(resolveProcessPayload('SceShellUI', entries), null);
});

test('launch history wins over the catalog and works without a catalog entry', () => {
  const history = ['/data/pldmgr/payloads/repo/ftpsrv-drakmor@e8/ftpsrv-drakmor_1.16-ng-stable.elf', '/mnt/usb0/my_tool-1.2.elf'];
  assert.equal(resolveProcessPayload('ftpsrv.elf', entries, history).name, 'ftpsrv (drakmor)');
  assert.equal(resolveProcessPayload('ftpsrv.elf', entries).name, 'ftpsrv');
  assert.deepEqual(resolveProcessPayload('my_tool.elf', entries, history), { payload: null, name: 'my tool' });
});
