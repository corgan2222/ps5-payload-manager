// Dependencies between catalog entries: "requires" (does not work without it) and
// "recommends" (useful, optional). A dependency names its target by catalog `id`,
// or by GitHub `repo` ("owner/name") with an optional `file` glob. Targets are looked
// up only among the entries of the user's enabled sources, so a dependency never
// brings in a download of its own.
import { compareVersions } from './versions.js';
import { normalizeUrl } from './payloadStatus.js';
import { fwSupported } from './firmware.js';
import { getBaseName, parsePayloadName } from './helpers.js';

export const MAX_DEPENDENCIES = 8;
export const MAX_DEPTH = 3;
const LEVELS = ['requires', 'recommends'];

// The entry's dependencies, requires first, at most 8, malformed items left out.
export function dependenciesOf(entry) {
  const list = [];
  for (const level of LEVELS) {
    for (const dep of Array.isArray(entry?.[level]) ? entry[level] : []) {
      if (!dep || typeof dep !== 'object' || (!dep.id && !dep.repo)) continue;
      if (list.length < MAX_DEPENDENCIES) list.push({ ...dep, level, order: dep.order === 'after' ? 'after' : 'before' });
    }
  }
  return list;
}

export const githubRepo = (entry) => {
  for (const url of [entry?.source, entry?.source_direct, entry?.url]) {
    const m = /github\.com\/([^/#?]+)\/([^/#?]+)/i.exec(url || '');
    if (m) return `${m[1]}/${m[2].replace(/\.git$/i, '')}`.toLowerCase();
  }
  return '';
};

export function globMatch(pattern, name) {
  const source = String(pattern).split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(`^${source}$`, 'i').test(String(name || ''));
}

const withSource = (entry, src) => ({ ...entry, source_id: src.id, source_url: src.url, source_name: src.name });

// The catalog entry a dependency points to: the dependent's own source first, then the
// other sources in their order. null when no enabled source offers it.
export function findTarget(dep, from, sources = []) {
  const own = sources.filter((s) => normalizeUrl(s.url) === normalizeUrl(from?.source_url));
  const ordered = [...own, ...sources.filter((s) => !own.includes(s))];
  const repo = String(dep.repo || '').toLowerCase();
  for (const src of ordered) {
    for (const entry of src.payloads || []) {
      const hit = dep.id ? entry.id === dep.id
        : githubRepo(entry) === repo && (!dep.file || globMatch(dep.file, entry.filename));
      if (hit) return withSource(entry, src);
    }
  }
  return null;
}

export const targetKey = (entry) => `${normalizeUrl(entry.source_url)}|${entry.id}`;

// Installed copies of a target: repository slots with its id (any source), and uploaded or
// imported copies that are byte-identical or share its base file name.
export function installedCopies(target, items = []) {
  const sum = String(target.checksum || '').toLowerCase();
  const base = getBaseName(target.filename);
  return items.filter((it) => it && it.slot && (it.kind === 'repo'
    ? it.id === target.id
    : it.kind === 'local' && ((sum && String(it.checksum || '').toLowerCase() === sum) || (base && getBaseName(it.filename) === base))));
}

const copyVersion = (copy, target) => {
  if (copy.kind === 'repo') return copy.version || '';
  if (target.checksum && String(copy.checksum || '').toLowerCase() === String(target.checksum).toLowerCase()) return target.version || '';
  return parsePayloadName(copy.filename).version || '';
};

/**
 * State of one dependency against what is installed:
 * - installed:    a copy from the target's own catalog meets min_version. Nothing to do.
 * - other_source: a copy from another source, uploaded or imported meets min_version
 *                 (or its version is unknown). Offered: replace it and switch its source.
 * - outdated:     the only copies are older than min_version. Offered: replace.
 * - install:      nothing installed. Offered: install.
 * - unavailable:  no enabled source offers the target.
 */
export function dependencyState(dep, target, items = []) {
  if (!target) return { state: 'unavailable', copy: null, copyVersion: '' };
  const min = dep.min_version || '';
  const meets = (v) => !min || (v ? compareVersions(v, min) >= 0 : null);
  const copies = installedCopies(target, items).map((copy) => ({ copy, version: copyVersion(copy, target) }));
  const catalogBelowMin = Boolean(min && compareVersions(target.version || '', min) < 0);
  if (!copies.length) return { state: 'install', copy: null, copyVersion: '', catalogBelowMin };
  const sameSource = (c) => c.copy.kind === 'repo' && normalizeUrl(c.copy.source_url) === normalizeUrl(target.source_url);
  const own = copies.find(sameSource);
  if (own && meets(own.version)) return { state: 'installed', copy: own.copy, copyVersion: own.version, catalogBelowMin };
  const fine = copies.find((c) => meets(c.version) !== false);
  if (fine) return { state: 'other_source', copy: fine.copy, copyVersion: fine.version, catalogBelowMin, versionUnknown: !fine.version };
  const old = own || copies[0];
  return { state: 'outdated', copy: old.copy, copyVersion: old.version, catalogBelowMin };
}

/**
 * Everything an entry needs, dependencies first (the order to install them in).
 * Followed transitively up to MAX_DEPTH levels; a cycle is cut where it closes; a target
 * reached twice is listed once (required wins over recommended, the higher min_version
 * wins). Below a recommended item everything counts as recommended.
 * Each item: { key, level, dep, target, state, copy, copyVersion, depth, neededBy, fw }.
 */
export function resolvePlan(entry, { sources = [], items = [], firmware = '' } = {}) {
  const found = new Map();
  const order = [];
  const rootKey = entry?.id ? targetKey(entry) : '';
  const walk = (from, depth, path, parentLevel) => {
    for (const dep of dependenciesOf(from)) {
      const target = findTarget(dep, from, sources);
      const key = target ? targetKey(target) : `missing|${dep.id || `${dep.repo}/${dep.file || ''}`}`;
      if (key === rootKey || path.includes(key)) continue; // cycle: cut here
      const level = parentLevel === 'recommends' ? 'recommends' : dep.level;
      const known = found.get(key);
      if (known) {
        if (level === 'requires') known.level = 'requires';
        if (dep.min_version && compareVersions(dep.min_version, known.dep.min_version || '') > 0) {
          known.dep = { ...known.dep, min_version: dep.min_version };
          Object.assign(known, dependencyState(known.dep, target, items));
        }
        if (!known.neededBy.includes(from.name)) known.neededBy.push(from.name);
        continue;
      }
      const item = { key, level, dep, target, depth, neededBy: [from.name || from.id], fw: target ? fwSupported(target, firmware) : null,
        ...dependencyState(dep, target, items) };
      found.set(key, item);
      if (target && depth < MAX_DEPTH) walk(target, depth + 1, [...path, key], level);
      order.push(item);
    }
  };
  if (entry) walk(entry, 1, [], 'requires');
  return order;
}

// Whether to ask before installing: on a first install anything not yet in place; on an
// update only what the new version needs beyond what is installed (a raised min_version,
// a new required item). Recommendations the user passed on before are not asked again.
export function planToAsk(plan, isUpdate = false) {
  return plan.filter((it) => (isUpdate
    ? it.state === 'outdated' || (it.level === 'requires' && it.state === 'install')
    : it.state !== 'installed'));
}

// What the dialog starts with: required and recommended items ticked, an outdated copy
// replaced, a working copy from another source kept.
export const defaultChoice = (it) => {
  if (it.state === 'outdated') return 'replace';
  if (it.state === 'other_source') return 'keep';
  return it.state === 'install' ? 'install' : 'skip';
};

// Catalog entries that declare `target` as a dependency.
export function neededBy(target, sources = []) {
  const result = [];
  for (const src of sources) {
    for (const entry of src.payloads || []) {
      const from = withSource(entry, src);
      if (dependenciesOf(from).some((dep) => {
        const t = findTarget(dep, from, sources);
        return t && targetKey(t) === targetKey(target);
      })) result.push(from);
    }
  }
  return result;
}

/**
 * Installed dependency copies that only `removedSlot` needs: offered for removal with it.
 * entryOf(item) gives an installed item's catalog entry.
 */
export function orphanedDependencies(removedSlot, items, entryOf, sources = []) {
  const removed = items.find((it) => it.slot === removedSlot);
  const entry = removed && entryOf(removed);
  if (!entry) return [];
  const slotsOf = (e) => resolvePlan(e, { sources, items }).map((it) => it.copy?.slot).filter(Boolean);
  const candidates = [...new Set(slotsOf(entry))].filter((slot) => slot !== removedSlot);
  const stillNeeded = new Set();
  for (const it of items) {
    if (it.slot === removedSlot || candidates.includes(it.slot)) continue;
    const e = entryOf(it);
    if (e) for (const slot of slotsOf(e)) stillNeeded.add(slot);
  }
  return candidates.filter((slot) => !stillNeeded.has(slot)).map((slot) => items.find((it) => it.slot === slot));
}

/**
 * Adds dependency slots to an autoload group's entries around `slot`: "before" ones just
 * ahead of it, "after" ones just behind it. Slots already in the group stay where they are.
 */
export function placeInGroup(entries, slot, deps) {
  const next = entries.filter(Boolean);
  let at = next.indexOf(slot);
  if (at < 0) { next.push(slot); at = next.length - 1; }
  const fresh = deps.filter((d) => d.slot && d.slot !== slot && !next.includes(d.slot));
  const before = fresh.filter((d) => d.order !== 'after').map((d) => d.slot);
  const after = fresh.filter((d) => d.order === 'after').map((d) => d.slot);
  next.splice(at + 1, 0, ...after);
  next.splice(at, 0, ...before);
  return next;
}

// Installed dependency slots of an entry for an autoload group, with their order.
export const groupDependencies = (entry, { sources = [], items = [] } = {}) =>
  resolvePlan(entry, { sources, items })
    .filter((it) => it.copy)
    .map((it) => ({ slot: it.copy.slot, order: it.dep.order, name: it.target?.name || it.copy.name }));

// Texts for the dialog and the details view; t is i18next's translate function.
export const vText = (v) => (v ? (/^v/i.test(v) ? v : `v${v}`) : '');

// Where an installed copy came from, as the user knows it.
export function copySource(copy, sourceName, t) {
  if (!copy) return '';
  if (copy.kind === 'local') return copy.origin === 'usb' ? t("deps.from_usb", "a USB import") : t("deps.from_upload", "a manual upload");
  return sourceName(copy);
}

// One line about a dependency's state, shared by the dialog and the details view.
export function stateText(item, sourceName, t) {
  const version = vText(item.copyVersion) || t("deps.version_unknown", "unknown version");
  const source = copySource(item.copy, sourceName, t);
  switch (item.state) {
    case 'installed': return t("deps.state_installed", "Installed");
    case 'outdated': return t("deps.state_outdated", "Installed {{version}} from {{source}}, needs {{min}} or newer", { version, source, min: vText(item.dep.min_version) });
    case 'other_source': return t("deps.state_other", "Installed {{version}} from {{source}}", { version, source });
    case 'unavailable': return t("deps.state_unavailable", "Not available in your lists");
    default: return t("deps.state_install", "Will be installed");
  }
}
