import test from 'node:test';
import assert from 'node:assert/strict';
import { conflictBetween, conflictPartners, sequenceConflicts, conflictsWithKey, withoutConflicts } from '../src/utils/conflicts.js';
import { declaredProcessOwner, runningPayloads, ambiguousFiles, norm } from '../src/utils/processPayload.js';
import { withPackGroup } from '../src/utils/starterPacks.js';

const NAMES = ['auto-ps5-mvfg.elf', 'ps5-mvfg.elf'];
const custom = { id: 'ps5-mvfg-custom', name: 'ps5-mvfg (custom)', filename: 'auto-mvfg120_custom_0.10.elf', process_names: NAMES,
  conflicts: [{ id: 'ps5-mvfg-auto-mvfg120', note: 'Both are ps5-mvfg builds; only one may run.' }, { id: 'ps5-mvfg-mvfg120' }] };
const upstream = { id: 'ps5-mvfg-auto-mvfg120', name: 'ps5-mvfg auto', filename: 'auto-mvfg120.elf', process_names: NAMES,
  source: 'https://github.com/someone/ps5-mvfg/releases' };
const plain = { id: 'ps5-mvfg-mvfg120', name: 'ps5-mvfg', filename: 'mvfg120.elf' };
const radio = { id: 'gta6-free-radio-fm', name: 'Free Radio FM', filename: 'gta6-free-radio-fm.elf' };
const catalog = [custom, upstream, plain, radio];
const daemon = (name) => ({ name, pid: name.length, is_daemon: true });

test('conflicts count both ways and by repo too', () => {
  assert.equal(conflictBetween(custom, upstream).note, 'Both are ps5-mvfg builds; only one may run.');
  assert.ok(conflictBetween(upstream, custom), 'the entry that declares nothing conflicts back');
  assert.equal(conflictBetween(radio, custom), null);
  assert.deepEqual(conflictPartners(upstream, catalog).map((p) => p.entry.id), ['ps5-mvfg-custom']);
  const byRepo = { id: 'x', filename: 'x.elf', conflicts: [{ repo: 'someone/ps5-mvfg', file: 'auto-*.elf' }] };
  assert.ok(conflictBetween(upstream, byRepo));
});

test('process names: one declaring entry takes the process, several give a neutral hint on all', () => {
  const procs = [daemon('auto-ps5-mvfg.elf'), daemon('ps5-mvfg.elf'), daemon('gta6-free-radio-fm')];
  // Two entries declare the names: nobody is claimed running, both get the hint, whichever
  // is installed (a build sent from outside runs under the same names).
  let run = runningPayloads(procs, catalog, [], declaredProcessOwner(catalog));
  assert.ok(!run.has(norm(custom.filename)) && !run.has(norm(upstream.filename)));
  const maybe = ambiguousFiles(run);
  assert.ok(maybe.has(norm(custom.filename)) && maybe.has(norm(upstream.filename)));
  assert.deepEqual(maybe.get(norm(custom.filename)).sort(), [...NAMES].sort());
  // The radio names itself like its file: matched without any declared names.
  assert.ok(run.has(norm(radio.filename)));
  // A single declaring entry needs no installed copy ("running, not installed").
  run = runningPayloads([daemon('ps5-mvfg.elf')], [custom, radio], [], declaredProcessOwner([custom, radio]));
  assert.ok(run.has(norm(custom.filename)));
});

test('autoload: a conflicting addition is found, a replace keeps the position, old pairs are listed', () => {
  const entryOf = (key) => ({ a: custom, b: radio, c: upstream, d: plain })[key] || null;
  assert.deepEqual(conflictsWithKey('c', ['b', 'a', '!2000'], entryOf), [{ key: 'a', note: 'Both are ps5-mvfg builds; only one may run.' }]);
  assert.deepEqual(conflictsWithKey('b', ['a'], entryOf), []);
  // A sequence from before this check: both rows of the pair are reported.
  assert.deepEqual(sequenceConflicts(['a', 'b', 'c'], entryOf).map((p) => [p.a, p.b]), [['a', 'c']]);
  assert.deepEqual(withoutConflicts(['b', 'c', 'a', 'd'], entryOf).entries, ['b', 'c', 'd']);
});

test('starter pack group never holds a conflicting pair; the pack slot wins over an older entry', () => {
  const entryOf = (key) => ({ 'repo/custom': custom, 'repo/radio': radio, 'repo/up': upstream })[key] || null;
  const groups = [{ name: 'GTAVI - Free Radio FM', autostart: false, entries: ['repo/up', '!2000'] }];
  const [group] = withPackGroup(groups, 'GTAVI - Free Radio FM', ['repo/custom', 'repo/radio'], entryOf);
  assert.deepEqual(group.entries, ['!2000', 'repo/custom', 'repo/radio']);
  const [fresh] = withPackGroup([], 'X', ['repo/custom', 'repo/up', 'repo/radio'], entryOf);
  assert.deepEqual(fresh.entries, ['repo/custom', 'repo/radio']);
  assert.equal(sequenceConflicts(fresh.entries, entryOf).length, 0);
});
