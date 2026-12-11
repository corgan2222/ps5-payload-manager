import test from 'node:test';
import assert from 'node:assert/strict';
import { runSelfRestart, pendingRestartVersion, bareVersion, reloadIntoNewBuild } from '../src/utils/selfRestart.js';

// A fake clock: sleep advances it, nothing really waits.
function clock() {
  let t = 0;
  return { now: () => t, sleep: async (ms) => { t += ms; } };
}
const accepted = async () => ({ status: 200, data: { ok: true, version: '0.7.9' } });

test('success: the new version answers, the page may reload', async () => {
  const c = clock();
  const states = [];
  const answers = [null, '0.7.8', null, '0.7.9 DEV 2026-12-11 11:52 UTC'];
  const result = await runSelfRestart({ version: 'v0.7.9', request: accepted, getVersion: async () => answers.shift(),
    getSelf: async () => ({ restart: 'restarting' }), ...c, onState: (s) => states.push(s.phase) });
  assert.deepEqual(result, { phase: 'done', version: '0.7.9', message: '' });
  assert.equal(states[0], 'restarting');
  assert.equal(states.at(-1), 'done');
});

test('timeout: nothing answers within 60 seconds', async () => {
  const c = clock();
  const result = await runSelfRestart({ version: '0.7.9', request: accepted, getVersion: async () => { throw Error('offline'); },
    getSelf: async () => null, ...c });
  assert.equal(result.phase, 'timeout');
  assert.ok(c.now() >= 60000 && c.now() <= 61000, c.now());
});

test('failure: the old version keeps answering and reports a failed handoff', async () => {
  const c = clock();
  let selfChecks = 0;
  const result = await runSelfRestart({ version: '0.7.9', request: accepted, getVersion: async () => '0.7.8',
    getSelf: async () => { selfChecks++; return { restart: 'failed' }; }, ...c });
  assert.equal(result.phase, 'failed');
  assert.equal(selfChecks, 1);
  assert.ok(c.now() < 10000);
});

test('failure: the route refuses (nothing pending, DEV build)', async () => {
  for (const message of ['No newer Payload Manager is waiting', 'A test build never replaces itself']) {
    let polled = false;
    const result = await runSelfRestart({ version: '0.7.9', request: async () => ({ status: 409, data: { ok: false, message } }),
      getVersion: async () => { polled = true; return '0.7.8'; }, getSelf: async () => null, ...clock() });
    assert.deepEqual(result, { phase: 'failed', version: '0.7.9', message });
    assert.equal(polled, false);
  }
  const offline = await runSelfRestart({ version: '0.7.9', request: async () => { throw Error('offline'); },
    getVersion: async () => null, getSelf: async () => null, ...clock() });
  assert.equal(offline.phase, 'failed');
});

test('pending from an older version: offer "Restart now" only for a newer, idle pending version', () => {
  assert.equal(pendingRestartVersion({ running_version: '0.7.8', pending_version: '0.7.9', restart: '' }), '0.7.9');
  // Downloaded by 0.7.7, which knows no restart field.
  assert.equal(pendingRestartVersion({ running_version: '0.7.8', pending_version: '0.7.9' }), '0.7.9');
  assert.equal(pendingRestartVersion({ running_version: '0.7.8', pending_version: '0.7.9', restart: 'failed' }), '0.7.9');
  assert.equal(pendingRestartVersion({ running_version: '0.7.8', pending_version: '0.7.9', restart: 'restarting' }), '');
  assert.equal(pendingRestartVersion({ running_version: '0.7.9', pending_version: '0.7.9' }), '');
  assert.equal(pendingRestartVersion({ running_version: '0.7.8', pending_version: '' }), '');
  assert.equal(pendingRestartVersion(null), '');
  assert.equal(bareVersion('v0.7.9 DEV 2026-12-11'), '0.7.9');
});

test('reload: waits for the new cache manifest, then reloads once', () => {
  const listeners = {};
  let reloads = 0, swaps = 0, updates = 0;
  const cache = { UPDATEREADY: 4, status: 0, addEventListener: (name, fn) => { listeners[name] = fn; },
    update: () => { updates++; }, swapCache: () => { swaps++; } };
  let timer = null;
  const win = { applicationCache: cache, location: { reload: () => { reloads++; } }, setTimeout: (fn) => { timer = fn; } };
  reloadIntoNewBuild(win);
  assert.equal(updates, 1);
  assert.equal(reloads, 0);
  cache.status = 4;
  listeners.updateready();
  listeners.noupdate();
  timer();
  assert.deepEqual([swaps, reloads], [1, 1]);
  let plain = 0;
  reloadIntoNewBuild({ location: { reload: () => { plain++; } } });
  assert.equal(plain, 1);
});
