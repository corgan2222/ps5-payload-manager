import test from 'node:test';
import assert from 'node:assert/strict';
import { portBorrower } from '../src/utils/portBorrow.js';
import { webCandidates, webInterfaces, webPortList, processOwners } from '../src/utils/processPayload.js';

// The official mirror lists ps5upload without a port; the NG catalog has it, under another file name.
const official = { id: 'ps5upload', name: 'ps5upload', filename: 'ps5upload_v13.1.28.elf', source: 'https://github.com/phantomptr/ps5upload/releases' };
const ng = { id: 'ps5upload', name: 'ps5upload', filename: 'ps5upload-13.1.29.elf', source: 'https://github.com/phantomptr/ps5upload/releases',
  port: 9120, port_protocol: 'tcp', ports: [{ port: 9115, name: 'package installer', protocol: 'tcp' }] };

test('the official entry borrows port, protocol and further ports from the NG entry of the same file', () => {
  const borrow = portBorrower([official, ng]);
  assert.deepEqual(borrow(official), { port: 9120, port_protocol: 'tcp', ports: [{ port: 9115, name: 'package installer', protocol: 'tcp' }] });
  // Its own values stay: a port of its own brings no borrowed protocol, own further ports stay.
  assert.deepEqual(borrow({ ...official, port: 7000, ports: [{ port: 7001, name: 'x' }] }), { port: 7000 });
  // Another repository or another file borrows nothing.
  assert.deepEqual(borrow({ ...official, source: 'https://github.com/other/ps5upload' }), { port: 0 });
  assert.deepEqual(borrow({ ...official, filename: 'ps5upload-helper.elf' }), { port: 0 });
});

test('borrowed tcp keeps ps5upload 9120 out of the web interfaces', () => {
  const entry = { ...official, ...portBorrower([official, ng])(official) };
  const describe = (proc) => (proc.name === 'ps5upload.elf' ? { label: 'ps5upload', payload: entry } : { label: null, payload: null });
  const procs = [{ pid: 40, name: 'ps5upload.elf', is_daemon: true }];
  const ports = webPortList({ source: 'bind', ports: [], other: [{ port: 9120 }, { port: 9115 }] });
  assert.deepEqual(webInterfaces(ports, webCandidates(procs, describe, 'ps5'), 'ps5', processOwners(procs, describe)), []);
});
