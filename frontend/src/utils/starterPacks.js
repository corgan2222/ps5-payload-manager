import { fwSupported } from './firmware.js';
import { getBaseName } from './helpers.js';
import { withoutConflicts } from './conflicts.js';

// Curated by hand; ids are catalog ids, a nested list means "one of these".
// ponytail: fixed in the frontend; move into the catalog when the packs need to change between releases
export const STARTER_PACKS = [
  { key: 'basis', ids: ['shadowmountplus', 'kstuff-ng', 'elfldr', ['nanodns', 'nanodns-nanodns'], 'onionhen', 'noupdate'] },
  { key: 'files', ids: ['ps5upload', ['pkg-manager', 'ps5-pkg-manager'], ['ps5-web-file-manager', 'ps5-web-file-manager-web-file-mgr-v1-15']] },
  { key: 'gta', ids: ['vi-patch', 'lpz-framegen', 'ps-patch-system', 'ps5-mvfg-auto-baseps5', 'ps-export-bridge'] },
  // In this order: ps5-mvfg's auto-launcher waits for the game by itself, so no pause follows it.
  { key: 'gta_radio', ids: ['ps5-mvfg-custom', 'gta6-free-radio-fm'] },
  { key: 'saves', ids: ['garlic-savemgr', 'ps5-app-dumper', 'ps5-patchdl'] },
  { key: 'comfort', ids: ['ps5-cooling-system-center-pro', 'ps5-cleanup'] },
  { key: 'developer', ids: [['klogsrv', 'klogsrv-klogsrv-ps5'], 'shsrv', ['gdbsrv', 'gdbsrv-gdbsrv-ps5'], 'ps5debug-ng'] },
];

/**
 * Resolves a starter pack against the catalogs and the installed payloads.
 * A pack item is a catalog id or a list of alternatives: the installed one wins,
 * else the first one the catalogs offer for this firmware. Unknown ids drop out.
 * Installed means: from a repository under that id, or any copy (other source,
 * uploaded, moved from USB) with the same base file name. `slot` is that copy.
 */
export function resolvePack(pack, findEntry, items = [], firmware = '') {
  const slotOf = (entry) => (items.find((i) => i.kind === 'repo' && i.id === entry.id) ||
    items.find((i) => getBaseName(i.filename) === getBaseName(entry.filename)))?.slot || null;
  const list = [];
  for (const item of pack.ids) {
    const entries = [].concat(item).map((id) => findEntry(id)).filter(Boolean);
    const entry = entries.find(slotOf) || entries.find((e) => fwSupported(e, firmware) !== false);
    if (entry) list.push({ entry, slot: slotOf(entry), installed: Boolean(slotOf(entry)) });
  }
  return { ...pack, list, missing: list.filter((x) => !x.installed).map((x) => x.entry) };
}

// Adds the pack's slots to the autoload group of that name (created without "load at startup").
// With entryOf (key -> catalog entry), the group never holds two payloads that conflict: the
// pack's own slots win over entries the group had before, the earlier pack slot over a later one.
export function withPackGroup(groups, name, slots, entryOf = null) {
  const clean = (entries) => {
    if (!entryOf) return entries;
    const ordered = [...slots.filter((s) => entries.includes(s)), ...entries.filter((e) => !slots.includes(e))];
    const keep = new Set(withoutConflicts(ordered, entryOf).entries);
    return entries.filter((e) => keep.has(e));
  };
  const known = groups.find((g) => g.name === name);
  if (!known) return [...groups, { name, autostart: false, entries: clean(slots) }];
  return groups.map((g) => (g === known ? { ...g, entries: clean([...g.entries, ...slots.filter((s) => !g.entries.includes(s))]) } : g));
}
