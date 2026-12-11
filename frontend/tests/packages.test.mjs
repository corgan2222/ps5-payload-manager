import test from 'node:test';
import assert from 'node:assert/strict';
import {
  categoryLabel, categoryCounts, groupCounts, groupOf, packageState, packagePayloads, downloadProgress,
  installStep, installRequest, needsSetupGuide, loadPackageCatalog, filterPackages, sortPackages, appDetail,
} from '../src/utils/packages.js';

test('title-ID categories show the game name, everything else stays', () => {
  assert.equal(categoryLabel('PPSA38500'), 'GTA VI');
  assert.equal(categoryLabel('Loaders'), 'Loaders');
  assert.deepEqual(categoryCounts([{ category: 'PPSA38500' }, { category: 'PPSA38500' }, { category: 'Games' }, {}]),
    { PPSA38500: 2, Games: 1 });
});

test('groups: largest first, ties by name, "Other" (missing, empty or named) last', () => {
  const items = [
    { group: 'Saves' }, { group: 'File managers' }, { group: 'File managers' }, {}, { group: ' ' },
    { group: 'Other' }, { group: 'Audio' }, { group: 'Saves' }, { group: 'Saves' }, { group: 'Cheats' },
  ];
  assert.deepEqual(groupCounts(items), [
    { group: 'Saves', count: 3 },
    { group: 'File managers', count: 2 },
    { group: 'Audio', count: 1 },
    { group: 'Cheats', count: 1 },
    { group: 'Other', count: 3 },
  ]);
  assert.equal(groupOf({ group: '  DNS ' }), 'DNS');
  // A catalog without groups yields a single group, so no second row.
  assert.equal(groupCounts([{}, { category: 'x' }]).length, 1);
});

test('package card state from /package_installed', () => {
  const pkg = { id: 'ps5lm', title_id: 'PPSA99575', version: 'v0.11.0', source: 'https://github.com/someone/PS5LM' };
  assert.deepEqual(packageState(pkg, null), { state: 'install' });
  assert.deepEqual(packageState(pkg, { apps: [{ title_id: 'PPSA99575', version: 'v0.11.0' }], homebrew: ['PPSA99575'] }), { state: 'installed' });
  assert.deepEqual(packageState(pkg, { apps: [{ title_id: 'PPSA99575', version: 'v0.10.0' }] }), { state: 'update', from: 'v0.10.0', to: 'v0.11.0' });
  assert.deepEqual(packageState(pkg, { apps: [{ title_id: 'PPSA99575', version: '' }] }), { state: 'installed' });
  assert.deepEqual(packageState(pkg, { apps: [], homebrew: ['PPSA99575'] }), { state: 'on_ps5' });
  // Mounted from an image by ShadowMountPlus: no folder in /data/homebrew, but registered.
  assert.deepEqual(packageState(pkg, { apps: [], homebrew: [], registered: ['PPSA99575'] }), { state: 'on_ps5' });
  assert.deepEqual(packageState({ ...pkg, name: 'Anything', source: 'https://github.com/Portablelle/Codex-PS5' }, null), { state: 'guide' });
  assert.equal(needsSetupGuide({ name: 'Codex-PS5' }), true);
  assert.equal(needsSetupGuide({ name: 'Codex', source: 'https://github.com/portablelle/other' }), false);
});

test('ZIP packages with ELFs become payload cards, one per ELF', () => {
  const zip = { id: 'pad', kind: 'payloads', name: 'Pad', elfs: ['pad.elf', 'pad-stop.elf'], url: 'u', version: 'v1', category: 'C', group: 'G' };
  const single = { id: 'fan', kind: 'payloads', name: 'Fan', elfs: ['fan.elf'], url: 'v' };
  const cards = packagePayloads([zip, single, { id: 'app', kind: 'app', elfs: [], url: 'w' }]);
  assert.deepEqual(cards.map((c) => [c.id, c.name, c.filename, c.elf]), [
    ['pad-pad', 'Pad (pad.elf)', 'pad.elf', 'pad.elf'],
    ['pad-pad-stop', 'Pad (pad-stop.elf)', 'pad-stop.elf', 'pad-stop.elf'],
    ['fan', 'Fan', 'fan.elf', 'fan.elf'],
  ]);
  assert.equal(cards[0].package, zip);
  assert.equal(cards[0].group, 'G');
  assert.deepEqual(installRequest(zip, 'pad.elf'), {
    id: 'pad', kind: 'payloads', url: 'u', sha256: null, version: 'v1', name: 'Pad', title_id: '', elf: 'pad.elf',
    installed_size: undefined, size: undefined,
  });
});

test('download progress: percent and rate between two samples', () => {
  const first = downloadProgress({ bytes: 1000, total: 4000 }, null, 0);
  assert.deepEqual(first, { bytes: 1000, total: 4000, percent: 25, rate: 0 });
  const second = downloadProgress({ bytes: 3000, total: 4000 }, { bytes: 1000, at: 0 }, 500);
  assert.equal(second.percent, 75);
  assert.equal(second.rate, 4000);
  assert.equal(downloadProgress({ bytes: 5, total: 0 }, null, 0).percent, 0);
  assert.equal(downloadProgress({ bytes: 9, total: 3 }, null, 0).percent, 100);
  // A restarted download never shows a negative rate.
  assert.equal(downloadProgress({ bytes: 10, total: 100 }, { bytes: 50, at: 0 }, 500).rate, 0);
});

test('backend states map onto the dialog steps', () => {
  assert.deepEqual(['idle', 'space', 'download', 'verify', 'check', 'unpack', 'done', 'odd'].map(installStep),
    [0, 0, 1, 2, 2, 3, 5, 0]);
});

test('catalog loads, resolves icons_url relative to it and falls back to the GitHub avatar', async () => {
  const icon = 'data:image/png;base64,AAAA';
  const requests = [];
  const transport = async (url) => {
    requests.push(url);
    const body = url.endsWith('package_all.json')
      ? { icons_url: '../icons/package_icons.json', packages: [
        { id: 'a', url: 'https://x/a.zip', kind: 'app', icon_key: 'a', source: 'https://github.com/owner/a' },
        { id: 'b', url: 'https://x/b.zip', kind: 'app', source: 'https://github.com/other/b' },
        { id: '', url: 'https://x/c.zip' },
      ] }
      : { icons: { a: icon, bad: 'https://example.com/x.png' } };
    return { ok: true, json: async () => body };
  };
  const list = await loadPackageCatalog('https://host/list/json/package_all.json', transport);
  assert.deepEqual(requests, ['https://host/list/json/package_all.json', 'https://host/list/icons/package_icons.json']);
  assert.deepEqual(list.map((p) => [p.id, p.icon]), [['a', icon], ['b', 'https://avatars.githubusercontent.com/other?s=96']]);
  await assert.rejects(loadPackageCatalog('https://host/x.json', async () => ({ ok: false, status: 404 })));
});

test('apps follow the search box and the sort menu of Get Payloads', () => {
  const items = [
    { name: 'beta', description: 'emulator', stars: 5, last_update: '2026-12-01', group: 'Emulators', title_id: 'PPSA00002' },
    { name: 'Alpha', description: 'chat', stars: 9, last_update: '2026-11-01', group: 'AI', title_id: 'PPSA00001' },
    { name: 'gamma', description: '', stars: 9, last_update: '2026-12-05', title_id: 'PPSA00003' },
  ];
  assert.deepEqual(filterPackages(items, '  EMU ').map((p) => p.name), ['beta']);
  assert.deepEqual(filterPackages(items, 'ppsa00003').map((p) => p.name), ['gamma']);
  assert.equal(filterPackages(items, ''), items);
  assert.deepEqual(sortPackages(items, 'name').map((p) => p.name), ['Alpha', 'beta', 'gamma']);
  assert.deepEqual(sortPackages(items, 'category').map((p) => p.name), ['Alpha', 'beta', 'gamma']);
  assert.deepEqual(sortPackages(items, 'update_time').map((p) => p.name), ['gamma', 'beta', 'Alpha']);
  assert.deepEqual(sortPackages(items, 'stars').map((p) => p.name), ['Alpha', 'gamma', 'beta']);
});

test('an app opens the payload details with what its entry has', () => {
  const pkg = { id: 'media-box', kind: 'app', name: 'Media Box', title_id: 'PPSA90002', version: 'v1.13.0', author: 'mock-media',
    description: 'Plays videos.', source: 'https://github.com/mock-media/media-box/releases', icon: 'data:x', category: 'Media', size: 5 };
  const fresh = appDetail(pkg, { apps: [], homebrew: [] });
  assert.deepEqual(fresh.payload, { id: 'media-box', name: 'Media Box', icon: 'data:x', version: 'v1.13.0', author: 'mock-media',
    description: 'Plays videos.', category: 'Media', source: 'https://github.com/mock-media/media-box/releases', filename: 'PPSA90002', last_update: '' });
  assert.equal(fresh.isInstalled, false);
  const old = appDetail(pkg, { apps: [{ title_id: 'PPSA90002', version: 'v1.12.0' }] });
  assert.ok(old.isUpdate && !old.isInstalled && old.state.from === 'v1.12.0');
  assert.ok(appDetail(pkg, { homebrew: ['PPSA90002'] }).isInstalled, 'a folder on the PS5 counts as installed');
});
