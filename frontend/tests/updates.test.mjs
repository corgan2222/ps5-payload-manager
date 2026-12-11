import test from 'node:test';
import assert from 'node:assert/strict';
import { listUpdates, listUsbUpdates, updatesSectionState, isIgnored, updateKey, loadIgnored } from '../src/utils/updates.js';

const NG = 'https://corgan2222.github.io/PS5-Repository-List/json/payload_all.json';
const sources = [{
  id: 'ng', url: NG, name: 'PS5 Payloads (NG)',
  payloads: [
    { id: 'ps5-netdis', name: 'NetDis', filename: 'NetDis.elf', version: 'v1.1.0' },
    { id: 'ps5-homeassistant', name: 'ps5-homeassistant', filename: 'ps5-homeassistant.elf', version: 'v0.3.0' },
    { id: 'elfldr', name: 'elfldr', filename: 'elfldr.elf', version: 'v0.30' },
  ],
}];
const items = [
  { kind: 'repo', id: 'ps5-netdis', source_url: NG, version: 'v1.0.0', slot: 'repo/ps5-netdis@x' },
  { kind: 'repo', id: 'ps5-homeassistant', source_url: NG, version: 'v0.3.0', slot: 'repo/ps5-homeassistant@x' },
  { kind: 'local', filename: 'elfldr.elf', slot: 'local/elfldr' },
];

test('updates: only newer versions of payloads installed from that source', () => {
  const u = listUpdates(sources, items, null, {});
  assert.deepEqual(u.map((x) => [x.payload.id, x.from, x.payload.version]), [['ps5-netdis', 'v1.0.0', 'v1.1.0']]);
});

test('updates: a skipped version is hidden until a newer one appears', () => {
  const ignored = { [updateKey(sources[0], sources[0].payloads[0])]: 'v1.1.0' };
  assert.equal(listUpdates(sources, items, null, ignored).length, 0);
  assert.equal(isIgnored(ignored, sources[0], { ...sources[0].payloads[0], version: 'v1.2.0' }), false);
});

test('usb updates: a newer catalog version is an offer unless an installed copy exists', () => {
  const catalog = {
    'ps5-webkit-autoloader': { id: 'ps5-webkit-autoloader', filename: 'ps5-webkit-autoloader.elf', version: 'v0.9.1-pre-8736bec', source_url: NG },
    'kstuff-ng': { id: 'kstuff-ng', filename: 'kstuff-ng.elf', version: 'v1.04', source_url: NG },
    netdis: { id: 'ps5-netdis', filename: 'NetDis.elf', version: 'v1.1.0', source_url: NG },
  };
  const find = (file) => catalog[file.replace(/[-_]v?\d.*$/i, '').toLowerCase()] || null;
  const usb = ['/mnt/usb0/ps5-webkit-autoloader-V0.8.4.elf', '/mnt/usb0/kstuff-ng-1.03.elf', '/mnt/usb0/netdis-1.1.0.elf'];
  const installed = [{ kind: 'repo', id: 'kstuff-ng', filename: 'kstuff-ng.elf', version: 'v1.04', source_url: NG, slot: 'repo/kstuff-ng@x' }];
  const list = listUsbUpdates(usb, find, installed);
  // The pre-release counts as newer than 0.8.4; the same version on USB is no update.
  assert.deepEqual(list.map((x) => [x.entry.id, x.version, Boolean(x.installed)]),
    [['ps5-webkit-autoloader', 'V0.8.4', false], ['kstuff-ng', '1.03', true]]);
  // A pre-release is older than the stable version of the same number.
  assert.equal(listUsbUpdates(['/mnt/usb0/ps5-webkit-autoloader-0.9.1.elf'], find, []).length, 0);
});

test('usb updates: an installed copy with the same file name decides which catalog entry is meant', () => {
  const lite = { id: 'kstuff-lite', filename: 'kstuff.elf', version: 'v1.11', source_url: NG };
  const ng = { id: 'kstuff-ng', filename: 'kstuff.elf', version: 'v1.04', source_url: NG };
  const installed = [{ kind: 'repo', id: 'kstuff-ng', filename: 'kstuff.elf', version: 'v1.04', source_url: NG }];
  const [hint] = listUsbUpdates(['/mnt/usb0/kstuff-1.03.elf'], () => lite, installed, (it) => (it.id === 'kstuff-ng' ? ng : null));
  assert.equal(hint.entry.id, 'kstuff-ng');
  assert.equal(hint.installed.version, 'v1.04');
});

test('updates section: shown only when something can be updated or installed', () => {
  const info = { installed: { version: 'v1.04' } };
  const offer = { installed: null };
  const update = { key: 'x' };
  // Only information rows: no section; they stay on the USB cards.
  assert.deepEqual(updatesSectionState([], [info, info]), { show: false, updateAll: false, installed: 0, usbOffers: 0 });
  // Only a USB offer: the section, without "Update all".
  assert.deepEqual(updatesSectionState([], [offer, info]), { show: true, updateAll: false, installed: 0, usbOffers: 1 });
  // Mixed: both counts, "Update all" for the installed ones.
  assert.deepEqual(updatesSectionState([update], [offer, info]), { show: true, updateAll: true, installed: 1, usbOffers: 1 });
  assert.equal(updatesSectionState([], []).show, false);
  // Only skipped versions: the section stays, for "Show N skipped", without "Update all".
  assert.deepEqual(updatesSectionState([], [info], 2), { show: true, updateAll: false, installed: 0, usbOffers: 0 });
});

test('updates: a broken ignore list is treated as empty', () => {
  assert.deepEqual(loadIgnored({ getItem: () => 'not json' }), {});
  assert.deepEqual(loadIgnored({ getItem: () => null }), {});
});
