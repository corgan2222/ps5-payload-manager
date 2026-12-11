import test from 'node:test';
import assert from 'node:assert/strict';
import { webCandidates, webInterfaces, webPortList, processOwners, assignPorts, runningPayloads } from '../src/utils/processPayload.js';

// /web_ports from the socket table: pages with their owner, and reachable ports without a page ("other").
const radio = { id: 'radio', name: 'Free Radio FM', filename: 'gta6-free-radio-fm.elf', port: 9180, icon: 'data:radio',
  ports: [{ port: 9181, name: 'player' }] };
const bridge = { id: 'bridge', name: 'ps-export-bridge', filename: 'ps5-export-bridge.elf', port: 9161 };
const describe = (proc) => proc.name === 'gta6-free-radio-f' ? { label: 'Free Radio FM', payload: radio }
  : proc.name === 'ps5-export-bridge.e' ? { label: 'ps-export-bridge', payload: bridge } : { label: null, payload: null };
const processes = [
  { pid: 30, name: 'gta6-free-radio-f', is_daemon: true },
  { pid: 31, name: 'ps5-export-bridge.e', is_daemon: true },
  { pid: 32, name: 'tool.elf', is_daemon: true },
];
const answer = {
  source: 'sockets',
  ports: [{ port: 9161, title: 'PS Export Bridge', pid: 31, name: 'ps5-export-bridge.e' },
    { port: 9500, title: '', pid: 32, name: 'tool.elf' }],
  // 9180: a loopback-only listener of another program answered 403; 9181 a further port without a page;
  // 9120 a binary protocol nobody declares.
  other: [{ port: 9180, pid: 30, name: 'gta6-free-radio-f' }, { port: 9181, pid: 30, name: 'gta6-free-radio-f' },
    { port: 9120, pid: 32, name: 'tool.elf' }],
};
const list = (ports = webPortList(answer), procs = processes) =>
  webInterfaces(ports, webCandidates(procs, describe, 'ps5'), 'ps5', processOwners(procs, describe)).map((w) => [w.port, w.name, Boolean(w.payload)]);

test('a catalog port without a page on loopback is listed once, with the catalog name', () => {
  const rows = list();
  assert.deepEqual(rows.filter((r) => r[0] === 9180), [[9180, 'Free Radio FM', true]]);
  assert.deepEqual(rows.find((r) => r[0] === 9181), [9181, 'Free Radio FM · player', true]);
  // Nobody declares 9120: no page, not listed.
  assert.equal(rows.some((r) => r[0] === 9120), false);
});

test('the owner names a port without title; a catalog port of another process does not', () => {
  assert.deepEqual(list().find((r) => r[0] === 9500), [9500, 'tool.elf', false]);
  // 9161 is owned by pid 99, not by the bridge (pid 31): the page title names it.
  const ports = webPortList({ ports: [{ port: 9161, title: 'Other Page', pid: 99, name: 'other.elf' }] });
  assert.deepEqual(list(ports).find((r) => r[0] === 9161), [9161, 'Other Page', false]);
  // Without pid (the connect scan) the catalog still names it, as before.
  assert.deepEqual(list(webPortList({ ports: [{ port: 9161, title: 'Other Page' }] })).find((r) => r[0] === 9161), [9161, 'ps-export-bridge', true]);
});

test('connect scan: a port without a page is listed only as a catalog port of a running payload', () => {
  // No pids: 9180 answered 403 JSON on loopback, 9120 a binary protocol.
  const scan = webPortList({ source: 'scan', ports: [{ port: 9161, title: 'PS Export Bridge' }], other: [{ port: 9180 }, { port: 9120 }] });
  const rows = list(scan);
  assert.deepEqual(rows.filter((r) => r[0] === 9180), [[9180, 'Free Radio FM', true]]);
  assert.equal(rows.some((r) => r[0] === 9120), false);
  // Radio not running: 9180 is not listed.
  assert.equal(list(scan, processes.slice(1)).some((r) => r[0] === 9180), false);
});

test('the old answer without "other" reads as before', () => {
  assert.deepEqual(webPortList({ ports: [{ port: 1, title: 'a' }] }), [{ port: 1, title: 'a' }]);
  assert.deepEqual(webPortList(null), []);
});

test('assignPorts takes the port the process owns before a title match', () => {
  const running = runningPayloads([{ pid: 32, name: 'tool.elf', is_daemon: true }], [], []);
  const ports = webPortList({ ports: [{ port: 9300, title: 'tool' }, { port: 9500, title: 'x', pid: 32 }], other: [{ port: 9120, pid: 32 }] });
  assignPorts(running, ports, 8084);
  assert.equal([...running.values()][0].port, 9500);
});

test('a port without a page is listed only when its catalog protocol is http', () => {
  const upload = { id: 'ps5upload', name: 'ps5upload', filename: 'ps5upload.elf', port: 9120, port_protocol: 'tcp',
    ports: [{ port: 9115, name: 'package installer', protocol: 'tcp' }] };
  const describeUpload = (proc) => proc.name === 'ps5upload.elf' ? { label: 'ps5upload', payload: upload } : describe(proc);
  const procs = [...processes, { pid: 40, name: 'ps5upload.elf', is_daemon: true }];
  const ports = webPortList({ source: 'bind', ports: [], other: [{ port: 9120 }, { port: 9115 }, { port: 9180 }] });
  const rows = webInterfaces(ports, webCandidates(procs, describeUpload, 'ps5'), 'ps5', processOwners(procs, describeUpload)).map((w) => [w.port, w.name]);
  assert.deepEqual(rows, [[9180, 'Free Radio FM']]);
});

test('a stopped payload names no port and claims none', () => {
  const stopped = processes.map((p) => (p.pid === 30 ? { ...p, state: 'stop' } : p));
  const ports = webPortList({ source: 'bind', ports: [], other: [{ port: 9180 }] });
  assert.deepEqual(list(ports, stopped), []);
  const running = runningPayloads([{ pid: 30, name: 'gta6-free-radio-f', is_daemon: true, state: 'stop' }], [radio], []);
  assignPorts(running, webPortList({ ports: [{ port: 9180, title: 'Free Radio FM', pid: 30 }] }), 8084);
  assert.equal([...running.values()][0].port, 0);
});
