import test from 'node:test';
import assert from 'node:assert/strict';
import { isNew, countNew, newKey, nextSeen, validState, loadSeen, saveSeen } from '../src/utils/catalogNew.js';
import { updateKey } from '../src/utils/updates.js';

const NG = 'https://corgan2222.github.io/PS5-Repository-List/json/payload_all.json';
const OTHER = 'https://example.test/payloads.json';
const state = { since: '2026-12-05T10:00:00Z', seen: [] };
const fresh = { id: 'ftpsrv', added: '2026-12-12T00:29:17Z' };
const old = { id: 'kstuff', added: '2026-11-01T00:00:00Z' };
const plain = { id: 'elfldr' };

test('catalog new: only entries added after "new since" and not seen', () => {
  assert.equal(isNew(fresh, NG, state), true);
  assert.equal(isNew(old, NG, state), false, 'added before new since');
  assert.equal(isNew(plain, NG, state), false, 'no added: never new');
  assert.equal(isNew({ id: 'x', added: 'soon' }, NG, state), false, 'unreadable added');
  assert.equal(isNew({ added: fresh.added }, NG, state), false, 'no id');
  assert.equal(isNew({ id: 'x', added: state.since }, NG, state), false, 'exactly new since');
  assert.equal(isNew(fresh, NG, null), false, 'state not loaded yet');
  assert.equal(isNew(fresh, NG, { since: 'bad', seen: [] }), false);
  const seen = { ...state, seen: [newKey(NG, fresh)] };
  assert.equal(isNew(fresh, NG, seen), false, 'seen');
  assert.equal(isNew(fresh, OTHER, seen), true, 'same id in another list stays separate');
});

test('catalog new: key is the skipped-updates key', () => {
  assert.equal(newKey(NG, fresh), updateKey({ url: NG }, fresh));
  assert.equal(newKey(NG, fresh), `${NG}|ftpsrv`);
});

test('catalog new: count for the filter chip', () => {
  const groups = [[NG, [fresh, old, plain, { id: 'b', added: '2026-12-10T00:00:00Z' }]], [OTHER, [fresh]]];
  assert.equal(countNew(groups, state), 3);
  assert.equal(countNew(groups, { ...state, seen: [newKey(NG, fresh)] }), 2);
  assert.equal(countNew(groups, null), 0);
  assert.equal(countNew([], state), 0);
});

test('catalog new: mark all as seen ("new since" now) leaves nothing new', () => {
  const groups = [[NG, [fresh, old]], [OTHER, [fresh]]];
  assert.equal(countNew(groups, { since: '2026-12-12T11:00:00Z', seen: [] }), 0);
});

test('catalog new: seen list keeps only entries that are still new', () => {
  const b = { id: 'b', added: '2026-12-10T00:00:00Z' };
  const before = { ...state, seen: [newKey(NG, b), newKey(NG, old), `${NG}|gone`, `${OTHER}|offline`] };
  const next = nextSeen(before, newKey(NG, fresh), [[NG, [fresh, b, old]]]);
  // old is no longer a candidate, "gone" left the catalog; OTHER is not loaded, so its key stays.
  assert.deepEqual(next, [newKey(NG, b), `${OTHER}|offline`, newKey(NG, fresh)]);
  assert.deepEqual(nextSeen({ ...state, seen: [newKey(NG, fresh)] }, newKey(NG, fresh), [[NG, [fresh]]]), [newKey(NG, fresh)], 'no duplicates');
});

test('catalog new: server state is checked', () => {
  assert.equal(validState(null), null);
  assert.equal(validState({ since: 1, seen: [] }), null);
  assert.deepEqual(validState({ since: state.since, seen: ['a', 2] }), { since: state.since, seen: ['a'] });
});

test('catalog new: load and save talk to the PS5 routes', async () => {
  const calls = [];
  const reply = (body, ok = true) => async (url, options) => { calls.push([url, options]); return { ok, json: async () => body }; };
  assert.deepEqual(await loadSeen(reply(state)), state);
  assert.equal(calls[0][0], '/catalog_seen');
  assert.equal(await loadSeen(reply(state, false)), null);
  await saveSeen({ all: true }, reply(state));
  assert.equal(calls[2][0], '/catalog_seen_set');
  assert.equal(calls[2][1].body, '{"all":true}');
});
