import { getBaseName, parsePayloadName } from './helpers.js';

const norm = (file) => getBaseName(file).replace(/[^a-z0-9]/g, '');

// Which payload does a running "<name>.elf" process belong to? Payloads often run
// helper processes under other names (OnionHEN -> onion_daemon.elf), so after an
// exact match the first word of the process name is tried as a prefix. Launch
// history (most recent first) wins over the catalog: it is what actually ran.
export function resolveProcessPayload(procName, entries = [], history = []) {
  if (!/\.(elf|bin)$/i.test(procName || '')) return null;
  const full = norm(procName);
  const token = getBaseName(procName).split(/[^a-z0-9]+/)[0] || '';
  const prefix = (file) => token.length >= 4 && norm(file).startsWith(token);

  const launched = history.find((path) => norm(path) === full) || history.find(prefix);
  if (launched) {
    const file = launched.split('/').pop();
    const payload = entries.find((e) => e.filename === file) || entries.find((e) => norm(e.filename) === norm(file)) || null;
    return { payload, name: payload?.name || parsePayloadName(file).displayName };
  }

  let payload = entries.find((e) => norm(e.filename) === full);
  if (!payload) {
    const candidates = entries.filter((e) => prefix(e.filename));
    // Only an unambiguous prefix counts: "kstuff" must not pick one of several kstuff variants.
    if (new Set(candidates.map((e) => norm(e.filename))).size === 1) payload = candidates[0];
  }
  return payload ? { payload, name: payload.name || parsePayloadName(payload.filename).displayName } : null;
}
