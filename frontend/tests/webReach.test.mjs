import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReach, reachHost, BAD_PORTS } from '../src/utils/webReach.js';
import { webCandidates, webInterfaces, webPortList, processOwners } from '../src/utils/processPayload.js';

// The PS5 as a PC on the network sees it: pages, a 401, a 403 with no body; silent ports and a
// port that answers without an HTTP status line fail; loopback-only ports are closed.
const network = new Map([[8084, 'page'], [9161, 'page'], [9162, '401'], [9180, 'page'], [9295, '403'], [9797, 'page'],
  [9115, 'no-http'], [9120, 'silent'], [9121, 'silent'], [41800, 'silent']]);
const asked = [];
const fetcher = async (url, signal) => {
  const port = Number(new URL(url).port);
  asked.push(port);
  const kind = network.get(port);
  if (kind === 'silent') return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  if (!kind || kind === 'no-http') throw new TypeError('Failed to fetch');
  return { type: 'opaque' };
};

test('checkReach: HTTP answers reach, network errors and silence do not, bad ports are not asked', async () => {
  asked.length = 0;
  const reach = await checkReach([8084, 9115, 9120, 9160, 9162, 9180, 9295, 6000, 9021], 'ps5.example', { fetcher, timeout: 50 });
  assert.equal(reach.get(8084), 'yes');
  assert.equal(reach.get(9162), 'yes');
  assert.equal(reach.get(9295), 'yes');
  assert.equal(reach.get(9115), 'no');
  assert.equal(reach.get(9120), 'no');
  assert.equal(reach.get(9160), 'no');
  assert.equal(reach.get(6000), 'blocked');
  assert.equal(reach.has(9021), false);
  assert.equal(asked.includes(6000) || asked.includes(9021), false);
  assert.ok(BAD_PORTS.has(10080) && BAD_PORTS.has(6667) && BAD_PORTS.has(21));
});

test('checkReach: at most `limit` requests at a time', async () => {
  let open = 0, most = 0;
  const slow = async () => { open++; most = Math.max(most, open); await new Promise((r) => setTimeout(r, 5)); open--; };
  await checkReach(Array.from({ length: 20 }, (_, i) => 9500 + i), 'ps5.example', { fetcher: slow, limit: 6 });
  assert.equal(most, 6);
});

test('reachHost: the page host when a PC opened it, else the reported address', () => {
  assert.equal(reachHost('192.0.2.5', 'ps5.example'), 'ps5.example');
  assert.equal(reachHost('192.0.2.5', 'localhost'), '192.0.2.5');
  assert.equal(reachHost('0.0.0.0', '127.0.0.1'), '');
});

// The listing rule with the reach map.
const radio = { id: 'radio', name: 'Free Radio FM', filename: 'gta6-free-radio-fm.elf', port: 9180, icon: 'data:radio' };
const describe = (proc) => (proc.name === 'gta6-free-radio-f' ? { label: 'Free Radio FM', payload: radio } : { label: null, payload: null });
const processes = [{ pid: 30, name: 'gta6-free-radio-f', is_daemon: true }];
const rows = (answer, reach) => webInterfaces(webPortList(answer), webCandidates(processes, describe, 'ps5'), 'ps5',
  processOwners(processes, describe), reach).map((w) => [w.port, w.name, Boolean(w.unchecked)]);
const scan = { source: 'scan', ports: [{ port: 9160, title: 'Inside Only' }, { port: 9797, title: 'Home Screen Manager' }, { port: 6000, title: 'X Page' }],
  other: [{ port: 9180 }, { port: 9120 }, { port: 9295 }] };
const reach = new Map([[9160, 'no'], [9797, 'yes'], [9180, 'yes'], [9120, 'no'], [9295, 'yes'], [6000, 'blocked']]);

test('9180: 403 on loopback, reachable, the radio runs: listed once with the catalog name', () => {
  assert.deepEqual(rows(scan, reach).filter((r) => r[0] === 9180), [[9180, 'Free Radio FM', false]]);
});

test('a loopback-only page and a silent port are not listed; a reachable page is', () => {
  const ports = rows(scan, reach).map((r) => r[0]);
  assert.equal(ports.includes(9160), false);
  assert.equal(ports.includes(9120), false);
  assert.deepEqual(rows(scan, reach).find((r) => r[0] === 9797), [9797, 'Home Screen Manager', false]);
  // Reachable without a page on loopback and without a catalog entry: listed by its number.
  assert.deepEqual(rows(scan, reach).find((r) => r[0] === 9295), [9295, 'Port 9295', false]);
});

test('a bad port is listed as before, marked as not checked', () => {
  assert.deepEqual(rows(scan, reach).find((r) => r[0] === 6000), [6000, 'X Page', true]);
});

test('without a reach map the loopback rule stays', () => {
  const ports = rows(scan, null).map((r) => r[0]);
  assert.ok(ports.includes(9160) && ports.includes(9180) && !ports.includes(9295));
});
