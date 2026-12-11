import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReach, reachHost, usableReach, BAD_PORTS } from '../src/utils/webReach.js';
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
  processOwners(processes, describe), usableReach(reach, 8084)).map((w) => [w.port, w.name, Boolean(w.unchecked)]);
const scan = { source: 'scan',
  ports: [{ port: 8084, title: 'Payload Manager' }, { port: 9160, title: 'Inside Only' }, { port: 9161, title: 'PS Export Bridge' },
    { port: 9797, title: 'Home Screen Manager' }, { port: 10101, title: 'ShadowMount+ Library' }, { port: 6000, title: 'X Page' }],
  other: [{ port: 9180 }, { port: 9120 }, { port: 9295 }] };
const before = rows(scan, null);

test('a browser that blocks every other port: the list stays as before the check', async () => {
  const blocked = async (url) => { if (new URL(url).port !== '8084') throw new TypeError('net::ERR_BLOCKED_BY_CLIENT'); return {}; };
  const reach = await checkReach([8084, 9160, 9161, 9180, 9797, 10101, 9120, 9295, 6000], 'ps5.example', { fetcher: blocked });
  assert.equal(usableReach(reach, 8084), null);
  assert.deepEqual(rows(scan, reach), before);
  assert.deepEqual(before.map((r) => [r[0], r[1]]).sort((a, b) => a[0] - b[0]), [[6000, 'X Page'], [8084, 'Payload Manager'], [9160, 'Inside Only'],
    [9161, 'PS Export Bridge'], [9180, 'Free Radio FM'], [9797, 'Home Screen Manager'], [10101, 'ShadowMount+ Library']]);
});

test('a working check drops the loopback-only page and keeps the rest', () => {
  const reach = new Map([[8084, 'yes'], [9160, 'no'], [9161, 'yes'], [9180, 'yes'], [9797, 'yes'], [10101, 'yes'], [9120, 'no'], [9295, 'yes'], [6000, 'blocked']]);
  const listed = rows(scan, reach);
  assert.equal(listed.some((r) => r[0] === 9160), false);
  assert.deepEqual(listed.filter((r) => r[0] === 9180), [[9180, 'Free Radio FM', false]]);
  // Reachable, no page on loopback, no catalog entry: the check adds nothing (Remote Play).
  assert.equal(listed.some((r) => r[0] === 9295 || r[0] === 9120), false);
  assert.deepEqual(listed.find((r) => r[0] === 6000), [6000, 'X Page', true]);
  assert.equal(listed.length, before.length - 1);
});
