import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanupCandidates } from '../src/utils/cleanup.js';
import { fwNumber, fwRange, fwSupported } from '../src/utils/firmware.js';

test('cleanup pairs local copies with catalog entries', () => {
  const items = [
    { kind: 'repo', id: 'smp', source_url: 'A', filename: 'ShadowMountPlus_1.7.elf' },
    { kind: 'local', slot: 'local/shadowmountplus', filename: 'shadowmountplus.elf' },
    { kind: 'local', slot: 'local/kstuff', filename: 'kstuff-1.15-test.elf' },
    { kind: 'local', slot: 'local/own', filename: 'my-own-tool.elf' },
  ];
  const catalog = { kstuff: { id: 'kstuff', version: '1.6', source_url: 'B' } };
  const found = cleanupCandidates(items, (f) => catalog[f.split('-')[0]] || null,
    (url, id) => (url === 'A' && id === 'smp' ? { id, version: '1.7', source_url: url } : null));
  assert.deepEqual(found.map((c) => [c.local.slot, c.entry.source_url, c.localNewer]),
    [['local/shadowmountplus', 'A', false], ['local/kstuff', 'B', true]]);
});

test('firmware range and support', () => {
  assert.equal(fwNumber('10.01'), 1001);
  assert.equal(fwRange({ fw_min: 403, fw_max: 1040 }), '4.03 – 10.40');
  assert.equal(fwRange({ fw_max: 760 }), '≤ 7.60');
  assert.equal(fwRange({}), '');
  assert.equal(fwSupported({ fw_min: 403, fw_max: 1040 }, '10.01'), true);
  assert.equal(fwSupported({ fw_max: 760 }, '10.01'), false);
  assert.equal(fwSupported({}, '10.01'), null);
  assert.equal(fwSupported({ fw_max: 760 }, ''), null);
});

test('starter packs pick installed or firmware-compatible alternatives', async () => {
  const { resolvePack } = await import('../src/utils/starterPacks.js');
  const catalog = { old: { id: 'old', fw_max: 760 }, cur: { id: 'cur' }, ftp: { id: 'ftp' } };
  const pack = resolvePack({ key: 'x', ids: [['old', 'cur'], 'ftp', 'gone'] }, (id) => catalog[id] || null,
    [{ kind: 'repo', id: 'ftp' }], '10.01');
  assert.deepEqual(pack.list.map((x) => [x.entry.id, x.installed]), [['cur', false], ['ftp', true]]);
  assert.deepEqual(pack.missing.map((e) => e.id), ['cur']);
  // the installed alternative wins even when another one is listed first
  assert.equal(resolvePack({ ids: [['cur', 'old']] }, (id) => catalog[id], [{ kind: 'repo', id: 'old' }], '5.00').list[0].entry.id, 'old');
});
