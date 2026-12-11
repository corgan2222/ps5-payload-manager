import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogByChecksum, recognisedEntry, localCardFacts, metaRequest } from '../src/utils/localPayload.js';
import { processNameMatches, resolveProcessPayload, runningPayloads, runningCards } from '../src/utils/processPayload.js';

const SUM = 'a'.repeat(64);
const catalog = [
  { id: 'mvfg', name: 'ps5-mvfg', filename: 'auto-mvfg120_custom_0.10.elf', version: '0.10', checksum: SUM.toUpperCase(), icon: 'data:image/png;base64,AA==', port: 0 },
  { id: 'radio', name: 'PS5 GTA VI Free Radio FM', filename: 'gta6-free-radio-fm.elf', version: '1.0', checksum: '', port: 9180 },
];

test('an uploaded file with a catalog checksum is recognised as that entry', () => {
  const map = catalogByChecksum(catalog);
  assert.equal(map.size, 1, 'entries without a full checksum are left out');
  assert.equal(recognisedEntry({ checksum: SUM }, map).id, 'mvfg');
  assert.equal(recognisedEntry({ checksum: 'b'.repeat(64) }, map), null);
  assert.equal(recognisedEntry({ checksum: '' }, map), null);
  assert.equal(recognisedEntry({ checksum: 'a'.repeat(63) }, map), null);
});

test('card facts: the user first, then the recognised entry, then the file name', () => {
  const parsed = { displayName: 'my tool', version: '1.2' };
  assert.deepEqual(localCardFacts({ filename: 'my_tool-1.2.elf' }, null, parsed),
    { name: 'my tool', icon: null, catalogIcon: null, version: '1.2', port: 0, url: '', recognised: '' });
  const facts = localCardFacts({ filename: 'x.elf' }, catalog[0], parsed);
  assert.equal(facts.name, 'ps5-mvfg'); assert.equal(facts.version, '0.10'); assert.equal(facts.recognised, 'ps5-mvfg');
  const own = localCardFacts({ filename: 'x.elf', display_name: 'Mine', icon: 'radio', port: 8080, url: 'https://example.org' }, catalog[1], parsed);
  assert.equal(own.name, 'Mine'); assert.equal(own.icon, 'radio'); assert.equal(own.port, 8080); assert.equal(own.url, 'https://example.org');
  assert.equal(localCardFacts({}, catalog[1], parsed).port, 9180);
});

test('edit form: port and link are checked, texts trimmed and capped', () => {
  assert.deepEqual(metaRequest('local/x', { name: ' A ', port: '9180', url: 'https://example.org/a' }).body,
    { slot: 'local/x', name: 'A', description: '', icon: '', port: 9180, url: 'https://example.org/a' });
  assert.equal(metaRequest('local/x', { port: '70000' }).error, 'port');
  assert.equal(metaRequest('local/x', { port: '12a' }).error, 'port');
  assert.equal(metaRequest('local/x', { url: 'javascript:alert(1)' }).error, 'url');
  assert.equal(metaRequest('local/x', { port: '' }).body.port, 0);
  assert.equal(metaRequest('local/x', { icon: '../x' }).body.icon, '');
  assert.equal(metaRequest('local/x', { name: 'n'.repeat(100) }).body.name.length, 40);
});

test('self-given process names: exact, with or without .elf, and cut at 19 characters', () => {
  assert.equal(processNameMatches('gta6-free-radio-fm', 'gta6-free-radio-fm.elf'), true);
  assert.equal(processNameMatches('ps5-mvfg.elf', 'ps5-mvfg'), true);
  assert.equal(processNameMatches('auto-mvfg120_custom', 'auto-mvfg120_custom_0.10.elf'), true, '19 characters: a cut name');
  assert.equal(processNameMatches('auto-mvfg120_cust', 'auto-mvfg120_custom_0.10.elf'), false, 'shorter: not cut, must be equal');
  assert.equal(processNameMatches('payload.elf', 'gta6-free-radio-fm.elf'), false);
  assert.equal(processNameMatches('', 'x.elf'), false);
  assert.equal(resolveProcessPayload('gta6-free-radio-fm', catalog).payload.id, 'radio');
  assert.equal(resolveProcessPayload('SceShellUI', catalog), null);
});

test('a process Payload Manager started maps to the sent file, whatever its name', () => {
  const sent = '/data/pldmgr/payloads/local/my-tool/my_tool-1.2.elf';
  const match = resolveProcessPayload('payload.elf', catalog, [], sent);
  assert.deepEqual(match, { payload: null, file: 'my_tool-1.2.elf', name: 'my tool', launched: true });
  const processes = [{ pid: 7, name: 'payload.elf', is_daemon: true, start: 1000, launched_path: sent },
    { pid: 8, name: 'payload.elf', is_daemon: true, start: 900 }];
  const running = runningPayloads(processes, catalog, []);
  const cards = runningCards([{ key: 'local/my-tool', filename: 'my_tool-1.2.elf' }], running, []);
  assert.deepEqual(cards.get('local/my-tool').pids, [7]);
  // The other one stays unknown, with its pid and start time.
  const unknown = [...running.values()].find((run) => run.pids.includes(8));
  assert.deepEqual([unknown.names, unknown.starts, unknown.launched], [['payload.elf'], [900], false]);
});
