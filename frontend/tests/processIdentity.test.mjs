import test from 'node:test';
import assert from 'node:assert/strict';
import { runningPayloads, runningCards, declaredProcessOwner, processIdentities, norm } from '../src/utils/processPayload.js';

// A PS5 after a Payload Manager restart: the launch records were kept, so the two payload.elf
// processes are known by the file each came from.
const custom = { id: 'ps5-mvfg-custom', name: 'ps5-mvfg custom (for Free Radio FM)', filename: 'auto-mvfg120_custom_0.10.elf', version: 'v0.10',
  process_names: ['auto-ps5-mvfg.elf', 'ps5-mvfg.elf'] };
const upstream = { id: 'ps5-mvfg-auto-mvfg120', name: 'ps5-mvfg (auto-mvfg120.elf)', filename: 'auto-mvfg120.elf', process_names: ['auto-ps5-mvfg.elf', 'ps5-mvfg.elf'] };
const noupdate = { id: 'noupdate', name: 'NoUpdate', filename: 'NoUpdate_v1.0.0.elf', version: 'v1.0.0' };
const ng = { id: 'kstuff-ng', name: 'kstuff-ng', filename: 'kstuff.elf', version: 'v1.04' };
const catalog = [custom, upstream, noupdate, ng];
const items = [
  { key: 'local/gta6-statlog', slot: 'local/gta6-statlog', kind: 'local', filename: 'gta6-statlog.elf', name: 'gta6-statlog', path: '/data/pldmgr/payloads/local/gta6-statlog/gta6-statlog.elf' },
  { key: 'repo/noupdate@x', slot: 'repo/noupdate@x', kind: 'repo', id: 'noupdate', filename: 'NoUpdate_v1.0.0.elf', version: 'v1.0.0', path: '/data/pldmgr/payloads/repo/noupdate@x/NoUpdate_v1.0.0.elf' },
  { key: 'repo/ps5-mvfg-custom@x', slot: 'repo/ps5-mvfg-custom@x', kind: 'repo', id: custom.id, filename: custom.filename, version: 'v0.10' },
  { key: 'repo/ps5-mvfg-auto-mvfg120@x', slot: 'repo/ps5-mvfg-auto-mvfg120@x', kind: 'repo', id: upstream.id, filename: upstream.filename },
  { key: 'repo/kstuff-ng@e8', slot: 'repo/kstuff-ng@e8', kind: 'repo', id: 'kstuff-ng', filename: 'kstuff-ng_v1.04.elf', version: 'v1.04' },
];
const entryOf = (d) => catalog.find((e) => e.id === d.id) || null;
const entries = [...catalog, { filename: 'gta6-statlog.elf', name: 'gta6-statlog' }];
const processes = [
  { pid: 10, name: 'payload.elf', is_daemon: true, launched_path: '/data/pldmgr/payloads/local/gta6-statlog/gta6-statlog.elf' },
  { pid: 11, name: 'payload.elf', is_daemon: true, launched_path: '/data/pldmgr/payloads/repo/noupdate@x/NoUpdate_v1.0.0.elf' },
  { pid: 12, name: 'auto-ps5-mvfg.elf', is_daemon: true },
  { pid: 13, name: 'ps5-mvfg.elf', is_daemon: true },
  { pid: 14, name: 'kstuff.elf', is_daemon: true },
];
const autoload = ['repo/noupdate@x', 'local/gta6-statlog', 'repo/kstuff-ng@e8', 'repo/ps5-mvfg-custom@x'];

// What the dashboard shows: the card each running payload marks, and that card's name.
function dashboardNames(declared) {
  const running = runningPayloads(processes, entries, [], declared);
  const cards = runningCards(items, running, [], autoload, entryOf);
  const names = new Map();
  for (const [key, run] of cards) {
    const item = items.find((d) => d.key === key);
    for (const pid of run.pids) names.set(pid, entryOf(item)?.name || item.name);
  }
  return names;
}

test('two payload.elf processes from different files get a card each', () => {
  const running = runningPayloads(processes.slice(0, 2), entries, []);
  assert.equal(running.size, 2);
  const cards = runningCards(items, running, [], autoload, entryOf);
  assert.deepEqual([...cards.keys()].sort(), ['local/gta6-statlog', 'repo/noupdate@x']);
  assert.notEqual(running.get(norm('gta6-statlog.elf')), running.get(norm('NoUpdate_v1.0.0.elf')));
});

test('Active Processes names every process like the dashboard does', () => {
  for (const inSequence of [(e) => autoload.includes(`repo/${e.id}@x`), () => false]) {
    const declared = declaredProcessOwner(catalog, inSequence);
    const dashboard = dashboardNames(declared);
    const ids = processIdentities(processes, { entries, history: [], declared, items, autoload, entryOf });
    for (const [pid, name] of dashboard) assert.equal(ids.get(pid).name, name, `pid ${pid}`);
    assert.equal(ids.get(10).name, 'gta6-statlog');
    assert.equal(ids.get(11).name, 'NoUpdate');
    assert.equal(ids.get(14).name, 'kstuff-ng');
    assert.equal(ids.get(14).item.version, 'v1.04');
  }
  // mvfg: the custom build is in the autoload sequence, so both processes are it ...
  let ids = processIdentities(processes, { entries, declared: declaredProcessOwner(catalog, (e) => e.id === custom.id), items, autoload, entryOf });
  assert.equal(ids.get(12).name, custom.name);
  assert.equal(ids.get(13).entry.id, custom.id);
  // ... and with neither in it, both pages say "May be" with the same two names.
  ids = processIdentities(processes, { entries, declared: declaredProcessOwner(catalog), items, autoload, entryOf });
  assert.deepEqual(ids.get(13).candidates, [custom.name, upstream.name]);
  assert.equal(ids.get(13).name, '');
});
