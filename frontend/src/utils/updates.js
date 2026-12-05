import { getPayloadStatus, isRepositoryPayloadVisible } from './payloadStatus.js';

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
