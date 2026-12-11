import { getPayloadStatus, isRepositoryPayloadVisible } from './payloadStatus.js';
import { compareVersions } from './versions.js';
import { parsePayloadName } from './helpers.js';
import { norm } from './processPayload.js';

// Updates the user chose to skip: { "<source url>|<payload id>": "<skipped version>" }, per browser.
// A newer version than the skipped one shows up again.
// ponytail: localStorage, so the PS5 browser and a PC keep separate lists; move to the backend config if that matters.
export const IGNORED_KEY = 'ignoredUpdates';

export const updateKey = (src, payload) => `${src.url}|${payload.id}`;

export function loadIgnored(storage = globalThis.localStorage) {
  try {
    const value = JSON.parse(storage?.getItem(IGNORED_KEY) || '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

export function isIgnored(ignored, src, payload) {
  return Boolean(payload?.version) && ignored[updateKey(src, payload)] === payload.version;
}

/**
 * Every catalog payload that is newer than what is installed from the same source, as in Get Payloads'
 * "Update all": hidden system payloads and conflicts (same payload from another source) left out,
 * skipped versions too. `from` is the installed version.
 */
export function listUpdates(sources = [], items = [], self = null, ignored = {}) {
  const out = [];
  for (const src of sources || []) {
    for (const payload of src?.payloads || []) {
      if (!isRepositoryPayloadVisible(payload, src.url)) continue;
      const status = getPayloadStatus({ payload, srcUrl: src.url, items, self, sources });
      if (!status.isUpdate || status.hasConflict || isIgnored(ignored, src, payload)) continue;
      out.push({ payload, src, from: status.installedSlot?.version || '', key: updateKey(src, payload) });
    }
  }
  return out;
}

/**
 * What the dashboard's "Updates available" section shows. It appears only when something can be
 * updated or installed (an installed update, a USB file without an installed copy) or skipped
 * versions can be brought back ("Show N skipped"). USB rows that are information only ("older
 * than your installed copy") ride along when it appears anyway and otherwise stay on their USB
 * cards. "Update all" covers installed updates only.
 */
export function updatesSectionState(updates = [], usbUpdates = [], skipped = 0) {
  const usbOffers = (usbUpdates || []).filter((u) => !u.installed).length;
  const installed = (updates || []).length;
  return { show: installed > 0 || usbOffers > 0 || skipped > 0, updateAll: installed > 0, installed, usbOffers };
}

/**
 * USB files the catalog has a newer version of. The dashboard's USB cards take their "Newer"
 * hint from this list, so the card and the updates section always agree. The version comes
 * from the file name. `installed` is an installed repository copy with the same base name; its
 * catalog entry (`entryOf`) then wins, because several catalog entries can share a file name
 * (kstuff.elf: kstuff-ng and kstuff-lite) and the user's copy says which one is meant. Without
 * one, `entry` is the newest catalog entry with that base name (`findEntry`). With an installed
 * copy the USB file is only information: installing the catalog version would duplicate it.
 * Pre-releases follow compareVersions like every other update: "v0.9.1-pre-x" is newer than
 * "0.8.4" and older than "0.9.1".
 */
export function listUsbUpdates(usbPaths = [], findEntry = () => null, items = [], entryOf = () => null) {
  const out = [];
  for (const path of usbPaths || []) {
    const filename = String(path || '').split('/').pop();
    const sameFile = (items || []).find((it) => it?.kind === 'repo' && norm(it.filename) === norm(filename)) || null;
    const entry = (sameFile && entryOf(sameFile)) || findEntry(filename);
    const version = parsePayloadName(filename).version;
    if (!entry?.version || !version || compareVersions(entry.version, version) <= 0) continue;
    // The manager updates itself from its own catalog; a copy on USB is not an update offer.
    if (entry.id === 'pldmgr' || !isRepositoryPayloadVisible(entry, entry.source_url)) continue;
    const installed = sameFile || (items || []).find((it) => it?.kind === 'repo' && entry.id && it.id === entry.id) || null;
    out.push({ path, filename, version, entry, installed, key: `usb|${path}` });
  }
  return out;
}
