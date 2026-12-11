// Payloads that must not run together ("conflicts" in a catalog entry): two frame generation
// builds on one game, two kstuff variants. A conflict names the other entry like a dependency
// does, by catalog `id` or by GitHub `repo` with an optional `file` glob, and may carry a `note`.
// It counts both ways: when A names B, B conflicts with A too.
import { githubRepo, globMatch } from './dependencies.js';

export const MAX_CONFLICTS = 8;

export function conflictRefs(entry) {
  return (Array.isArray(entry?.conflicts) ? entry.conflicts : [])
    .filter((ref) => ref && typeof ref === 'object' && (ref.id || ref.repo))
    .slice(0, MAX_CONFLICTS);
}

export function refMatches(ref, entry) {
  if (!ref || !entry) return false;
  if (ref.id) return entry.id === ref.id;
  return githubRepo(entry) === String(ref.repo || '').toLowerCase() && (!ref.file || globMatch(ref.file, entry.filename));
}

const sameEntry = (a, b) => (a.id && b.id ? a.id === b.id : a.filename === b.filename);

// Whether a and b conflict, either way round: { note } (note may be '') or null.
export function conflictBetween(a, b) {
  if (!a || !b || sameEntry(a, b)) return null;
  const ref = conflictRefs(a).find((r) => refMatches(r, b)) || conflictRefs(b).find((r) => refMatches(r, a));
  return ref ? { note: ref.note || '' } : null;
}

// Catalog entries `entry` conflicts with, either way round: [{ entry, note }].
export function conflictPartners(entry, catalog = []) {
  const out = [];
  for (const other of catalog) {
    const hit = conflictBetween(entry, other);
    if (hit && !out.some((o) => sameEntry(o.entry, other))) out.push({ entry: other, note: hit.note });
  }
  return out;
}

/**
 * Conflicting pairs among the keys of one sequence (slots, USB paths; delays are skipped).
 * entryOf(key) gives a key's catalog entry or null. Returns [{ a, b, note }] with a before b.
 */
export function sequenceConflicts(keys = [], entryOf = () => null) {
  const known = keys.filter((k) => k && !String(k).startsWith('!')).map((key) => ({ key, entry: entryOf(key) })).filter((x) => x.entry);
  const pairs = [];
  for (let i = 0; i < known.length; i++) {
    for (let j = i + 1; j < known.length; j++) {
      const hit = conflictBetween(known[i].entry, known[j].entry);
      if (hit) pairs.push({ a: known[i].key, b: known[j].key, note: hit.note });
    }
  }
  return pairs;
}

// Keys of `keys` that conflict with `key`: [{ key, note }].
export function conflictsWithKey(key, keys = [], entryOf = () => null) {
  return sequenceConflicts([key, ...keys.filter((k) => k !== key)], entryOf)
    .filter((p) => p.a === key || p.b === key)
    .map((p) => ({ key: p.a === key ? p.b : p.a, note: p.note }));
}

// The entries without the later half of every conflicting pair: the first one in order stays.
export function withoutConflicts(keys = [], entryOf = () => null) {
  const kept = [];
  const dropped = [];
  for (const key of keys) {
    const clash = conflictsWithKey(key, kept, entryOf)[0];
    if (clash) dropped.push({ key, partner: clash.key, note: clash.note });
    else kept.push(key);
  }
  return { entries: kept, dropped };
}
