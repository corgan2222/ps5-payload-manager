import test from 'node:test';
import assert from 'node:assert/strict';
import { killProcess, killErrorText } from '../src/utils/processKill.js';
import { runningPayloads } from '../src/utils/processPayload.js';

const t = (key, fallback, values = {}) => fallback.replace(/{{(\w+)}}/g, (_, k) => values[k]);
const answer = (status, body) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('a process that outlived SIGKILL: no success, the message names its state', async () => {
  const result = await killProcess(50, answer(409, { ok: false, message: 'Still there, state stop', state: 'stop' }));
  assert.deepEqual(result, { ok: false, state: 'stop', message: 'Still there, state stop' });
  assert.equal(killErrorText(t, 'payload', result), 'payload did not end: still there, state stop');
});

test('a plain failure and a success', async () => {
  const failed = await killProcess(1, answer(500, { ok: false, message: 'Failed to kill' }));
  assert.equal(failed.ok, false);
  assert.equal(killErrorText(t, 'x', failed), 'Failed to kill x');
  assert.equal((await killProcess(1, answer(200, { ok: true, message: 'Killed' }))).ok, true);
  // An answer that is no JSON is no success.
  assert.equal((await killProcess(1, async () => ({ ok: false, status: 502, json: async () => { throw Error('html'); } }))).ok, false);
});

test('a running payload knows the states of its processes', () => {
  const run = runningPayloads([{ pid: 50, name: 'payload.elf', is_daemon: true, state: 'stop' }], [], []);
  assert.deepEqual([...run.values()][0].states, ['stop']);
});
