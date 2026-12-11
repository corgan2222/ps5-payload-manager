import test from 'node:test';
import assert from 'node:assert/strict';
import { webCandidates, webInterfaces } from '../src/utils/processPayload.js';

// PS Export Bridge runs with its web page on 9161 and screenshots and videos on 9162 (401, no title).
const bridge = { id: 'ps-export-bridge', name: 'ps-export-bridge', filename: 'ps5-export-bridge.elf', port: 9161, icon: 'data:bridge',
  ports: [{ port: 9162, name: 'screenshots and videos' }, { port: 9170, name: 'debug page' }] };
const describe = (proc) => (proc.name === 'ps5-export-bridge.e' ? { label: 'ps-export-bridge', payload: bridge } : { label: null, payload: null });
const running = [{ pid: 7, name: 'ps5-export-bridge.e', is_daemon: true }];
const scan = [{ port: 9161, title: 'PS Export Bridge' }, { port: 9162, title: '' }, { port: 9170, title: 'Bridge Debug' }, { port: 9999, title: '' }];
const rows = (processes, ports = scan) => webInterfaces(ports, webCandidates(processes, describe, 'ps5'), 'ps5')
  .map((w) => [w.port, w.name, Boolean(w.payload)]);

test('an untitled further port of a running payload gets its name and icon', () => {
  assert.deepEqual(rows(running).find((r) => r[0] === 9162), [9162, 'ps-export-bridge · screenshots and videos', true]);
});

test('a titled further port keeps its own title', () => {
  assert.deepEqual(rows(running).find((r) => r[0] === 9170), [9170, 'Bridge Debug', true]);
  // The main port keeps the payload's name, as before.
  assert.deepEqual(rows(running).find((r) => r[0] === 9161), [9161, 'ps-export-bridge', true]);
});

test('an untitled unknown port stays "Port N"', () => {
  assert.deepEqual(rows(running).find((r) => r[0] === 9999), [9999, 'Port 9999', false]);
});

test('payload not running: no name from its catalog entry', () => {
  assert.deepEqual(rows([]).find((r) => r[0] === 9162), [9162, 'Port 9162', false]);
});

test('a further port the scan did not find is not listed', () => {
  const ports = rows(running, [{ port: 9161, title: 'PS Export Bridge' }]).map((r) => r[0]);
  assert.deepEqual(ports, [9161]);
});
