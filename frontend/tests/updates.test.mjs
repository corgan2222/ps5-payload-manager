import test from 'node:test';
import assert from 'node:assert/strict';
import { listUpdates, isIgnored, updateKey, loadIgnored } from '../src/utils/updates.js';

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

test('updates: a broken ignore list is treated as empty', () => {
  assert.deepEqual(loadIgnored({ getItem: () => 'not json' }), {});
  assert.deepEqual(loadIgnored({ getItem: () => null }), {});
});
