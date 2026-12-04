import { fwSupported } from './firmware.js';

// Curated by hand; ids are catalog ids, a nested list means "one of these".
// ponytail: fixed in the frontend; move into the catalog when the packs need to change between releases
export const STARTER_PACKS = [
  // kernel patches, game mounting, file access; EchoStretch's kstuff-lite is the build that covers 1.00-13.60
  { key: 'essentials', ids: [['echostretch-kstuff-lite', 'kstuff-lite'], 'shadowmountplus', ['ftpsrv', 'ps5-payload-dev-ftpsrv-ftpsrv-ps5'], 'websrv',
    ['ps5-web-file-manager', 'ps5-web-file-manager-web-file-mgr-v1-15']] },
  { key: 'saves', ids: ['garlic-savemgr', 'ps5-app-dumper', 'ps5upload', 'ps5-patchdl'] },
  { key: 'comfort', ids: ['ps5-cooling-system-center-pro', 'noupdate', 'ps5-cleanup', ['nanodns', 'nanodns-nanodns']] },
  { key: 'developer', ids: [['klogsrv', 'klogsrv-klogsrv-ps5'], 'shsrv', ['gdbsrv', 'gdbsrv-gdbsrv-ps5'], 'ps5debug-ng'] },
];

/**
 * Resolves a starter pack against the catalogs and the installed payloads.
 * A pack item is a catalog id or a list of alternatives: the installed one wins,
 * else the first one the catalogs offer for this firmware. Unknown ids drop out.
 */
export function resolvePack(pack, findEntry, items = [], firmware = '') {
  const isInstalled = (id) => items.some((i) => i.kind === 'repo' && i.id === id);
  const list = [];
  for (const item of pack.ids) {
    const entries = [].concat(item).map((id) => findEntry(id)).filter(Boolean);
    const entry = entries.find((e) => isInstalled(e.id)) || entries.find((e) => fwSupported(e, firmware) !== false);
    if (entry) list.push({ entry, installed: isInstalled(entry.id) });
  }
  return { ...pack, list, missing: list.filter((x) => !x.installed).map((x) => x.entry) };
}
