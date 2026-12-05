import { getBaseName, parsePayloadName } from './helpers.js';
import { compareVersions } from './versions.js';

/**
 * Local copies (uploaded or moved from USB) that a catalog also offers. The
 * repository copy is checksum-verified and gets updates, a local file never does.
 * Prefers the source the payload is already installed from, else the newest entry.
 * `localNewer` marks copies whose file name carries a higher version than the catalog.
 */
export function cleanupCandidates(items = [], findByBaseName, getRepoEntry) {
  const out = [];
  for (const local of items) {
    if (local?.kind !== 'local') continue;
    const base = getBaseName(local.filename);
    const installed = items.find((i) => i.kind === 'repo' && getBaseName(i.filename) === base) || null;
    const entry = (installed && getRepoEntry(installed.source_url, installed.id)) || findByBaseName(local.filename);
    if (!entry) continue;
    const localVersion = parsePayloadName(local.filename).version || '';
    out.push({
      local,
      entry,
      installed,
      localVersion,
      localNewer: Boolean(localVersion && entry.version && compareVersions(localVersion, entry.version) > 0),
    });
  }
  return out;
}
