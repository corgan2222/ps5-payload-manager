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

test('starter packs: alternatives, installed copies of any kind, autoload group', async () => {
  const { resolvePack, withPackGroup } = await import('../src/utils/starterPacks.js');
  const catalog = { old: { id: 'old', filename: 'old.elf', fw_max: 760 }, cur: { id: 'cur', filename: 'cur.elf' },
    ftp: { id: 'ftp', filename: 'ftp_v1.elf' }, vi: { id: 'vi', filename: 'vi-patch.elf' } };
  const find = (id) => catalog[id] || null;
  const items = [{ kind: 'repo', id: 'ftp', slot: 'repo/ftp@1', filename: 'ftp_v1.elf' }, { kind: 'local', slot: 'local/vi-patch', filename: 'vi-patch.elf' }];
  const pack = resolvePack({ key: 'x', ids: [['old', 'cur'], 'ftp', 'vi', 'gone'] }, find, items, '10.01');
  assert.deepEqual(pack.list.map((x) => [x.entry.id, x.slot]), [['cur', null], ['ftp', 'repo/ftp@1'], ['vi', 'local/vi-patch']]);
  assert.deepEqual(pack.missing.map((e) => e.id), ['cur']);
  // the installed alternative wins even when another one is listed first
  assert.equal(resolvePack({ ids: [['cur', 'old']] }, find, [{ kind: 'repo', id: 'old', slot: 's', filename: 'old.elf' }], '5.00').list[0].entry.id, 'old');
  // new group never loads at startup; an existing one keeps its setting and order
  assert.deepEqual(withPackGroup([], 'GTA VI', ['a', 'b']), [{ name: 'GTA VI', autostart: false, entries: ['a', 'b'] }]);
  assert.deepEqual(withPackGroup([{ name: 'GTA VI', autostart: true, entries: ['b', '!2000'] }], 'GTA VI', ['a', 'b']),
    [{ name: 'GTA VI', autostart: true, entries: ['b', '!2000', 'a'] }]);
});

test('starter pack "GTAVI - Free Radio FM": ps5-mvfg custom first, then the radio, no pause', async () => {
  const { STARTER_PACKS, resolvePack, withPackGroup } = await import('../src/utils/starterPacks.js');
  const pack = STARTER_PACKS.find((p) => p.key === 'gta_radio');
  assert.deepEqual(pack.ids, ['ps5-mvfg-custom', 'gta6-free-radio-fm']);
  const catalog = { 'ps5-mvfg-custom': { id: 'ps5-mvfg-custom', filename: 'auto-mvfg120_custom_0.10.elf' },
    'gta6-free-radio-fm': { id: 'gta6-free-radio-fm', filename: 'gta6-free-radio-fm.elf', port: 9180 } };
  const resolved = resolvePack(pack, (id) => catalog[id] || null, [], '10.01');
  assert.deepEqual(resolved.missing.map((e) => e.filename), ['auto-mvfg120_custom_0.10.elf', 'gta6-free-radio-fm.elf']);
  assert.deepEqual(withPackGroup([], 'GTAVI - Free Radio FM', ['repo/ps5-mvfg-custom@1', 'repo/gta6-free-radio-fm@1']),
    [{ name: 'GTAVI - Free Radio FM', autostart: false, entries: ['repo/ps5-mvfg-custom@1', 'repo/gta6-free-radio-fm@1'] }]);
});
