import { updateKey } from './updates.js';
import { mutationFetch, apiFetch } from './mutationRequest.js';

// "New" marks for catalog entries. The PS5 keeps { since, seen } (GET /catalog_seen): an entry is new
// when the catalog's `added` (when it first appeared there) is after `since` and its key is not in
// `seen`. Entries without `added` (other catalogs) are never new. Keys are the ones skipped updates
// use, "<source url>|<entry id>", so the same id in two lists stays separate.
export const newKey = (srcUrl, entry) => updateKey({ url: srcUrl }, entry);

const time = (value) => (typeof value === 'string' && value ? Date.parse(value) : NaN);

/** Added after "new since", whether seen or not. */
export function isNewCandidate(entry, state) {
  const added = time(entry?.added);
  const since = time(state?.since);
  return Boolean(entry?.id) && !isNaN(added) && !isNaN(since) && added > since;
}

export function isNew(entry, srcUrl, state) {
  return isNewCandidate(entry, state) && !(state.seen || []).includes(newKey(srcUrl, entry));
}

/** [[srcUrl, entries]] → number of new entries. */
export function countNew(groups, state) {
  let count = 0;
  for (const [srcUrl, entries] of groups) for (const entry of entries || []) if (isNew(entry, srcUrl, state)) count++;
  return count;
}

/**
 * The seen list after opening `key`. Keys of entries that are no longer new drop out, so the list
 * stays short; keys of a list that is not loaded right now stay, or a failed download would bring
 * its entries back as new.
 */
export function nextSeen(state, key, groups) {
  const candidates = new Set();
  const loaded = new Set();
  for (const [srcUrl, entries] of groups) {
    loaded.add(srcUrl);
    for (const entry of entries || []) if (isNewCandidate(entry, state)) candidates.add(newKey(srcUrl, entry));
  }
  const sourceOf = (k) => k.slice(0, k.lastIndexOf('|'));
  const kept = (state?.seen || []).filter((k) => k !== key && (candidates.has(k) || !loaded.has(sourceOf(k))));
  return [...kept, key];
}

export function validState(data) {
  return data && typeof data.since === 'string' && Array.isArray(data.seen)
    ? { since: data.since, seen: data.seen.filter((k) => typeof k === 'string') }
    : null;
}

export async function loadSeen(transport = apiFetch) {
  const response = await transport('/catalog_seen');
  return response.ok ? validState(await response.json()) : null;
}

/** body: { seen: [...] } or { all: true }. The PS5's new state, or null. */
export async function saveSeen(body, transport = mutationFetch) {
  const response = await transport('/catalog_seen_set', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return response.ok ? validState(await response.json()) : null;
}
