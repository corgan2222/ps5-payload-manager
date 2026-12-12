import { validatedIcons } from './repositoryIcons.js';
import { slug } from './versions.js';

// Homebrew packages (ZIP releases) from the PS5-Repository-List catalog.
// The development server serves a fixture under the same name (see mock-server.js);
// VITE_PACKAGE_CATALOG_URL at build time points a test build at a catalog that is not published yet.
export const PACKAGE_CATALOG_URL = import.meta.env?.VITE_PACKAGE_CATALOG_URL || (import.meta.env?.DEV
  ? '/package_all.json'
  : 'https://corgan2222.github.io/PS5-Repository-List/json/package_all.json');

// Catalog categories that are game title IDs get the game's name on screen;
// filtering keeps the real value.
export const TITLE_NAMES = { PPSA38500: 'GTA VI' };
export const categoryLabel = (category) => TITLE_NAMES[category] || category;

// Payloads without a group count as "Other", which a catalog may also name itself.
export const OTHER_GROUP = 'Other';
export const groupOf = (item) => (typeof item?.group === 'string' && item.group.trim()) || OTHER_GROUP;
// Group names are English catalog text; only "Other" is the manager's own word.
export const groupName = (t, group) => (group === OTHER_GROUP ? t('storage_hub.group_other', 'Other') : group);

/** [{ group, count }], largest first, "Other" last, ties by name. */
export function groupCounts(items) {
  const counts = new Map();
  for (const item of items) counts.set(groupOf(item), (counts.get(groupOf(item)) || 0) + 1);
  return [...counts].map(([group, count]) => ({ group, count }))
    .sort((a, b) => (a.group === OTHER_GROUP) - (b.group === OTHER_GROUP) || b.count - a.count || a.group.localeCompare(b.group));
}

/** { category: count } over a payload list. */
export function categoryCounts(items) {
  const counts = {};
  for (const item of items) if (item.category) counts[item.category] = (counts[item.category] || 0) + 1;
  return counts;
}

const repoOf = (pkg) => /github\.com\/([^/]+)\/([^/#?]+)/i.exec(pkg?.source || pkg?.url || '');

// The search box of Get Payloads, for apps: name, description, author or title ID.
export function filterPackages(items, search) {
  const q = String(search || '').trim().toLowerCase();
  if (!q) return items;
  return items.filter((p) => [p.name, p.description, p.author, p.title_id].some((v) => String(v || '').toLowerCase().includes(q)));
}

// The sort menu of Get Payloads, for apps: name, category (here the group), update time or stars.
export function sortPackages(items, mode) {
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });
  const order = {
    category: (a, b) => groupOf(a).localeCompare(groupOf(b)) || byName(a, b),
    update_time: (a, b) => String(b.last_update || '').localeCompare(String(a.last_update || '')) || byName(a, b),
    stars: (a, b) => (b.stars || 0) - (a.stars || 0) || byName(a, b),
  }[mode] || byName;
  return [...items].sort(order);
}

// Apps that need more than their own folder ship a setup guide instead of an install.
export const needsSetupGuide = (pkg) => {
  const repo = repoOf(pkg);
  return /^codex-ps5$/i.test(pkg?.name || '') ||
    Boolean(repo && repo[1].toLowerCase() === 'portablelle' && repo[2].replace(/\.git$/i, '').toLowerCase() === 'codex-ps5');
};

/**
 * What an app card offers, from GET /package_installed:
 * guide | install | installed | update (with from/to) | on_ps5 (a folder the manager did not install).
 */
export function packageState(pkg, installed) {
  if (needsSetupGuide(pkg)) return { state: 'guide' };
  const app = (installed?.apps || []).find((a) => a && a.title_id === pkg.title_id);
  if (app) {
    return app.version && pkg.version && app.version !== pkg.version
      ? { state: 'update', from: app.version, to: pkg.version }
      : { state: 'installed' };
  }
  // A folder in /data/homebrew, or a registered app (also one ShadowMountPlus mounts from an image).
  if ((installed?.homebrew || []).includes(pkg.title_id) || (installed?.registered || []).includes(pkg.title_id)) return { state: 'on_ps5' };
  return { state: 'install' };
}

/**
 * An app as the payload details view shows it: name, icon, version, author, description, the
 * repository (its README and releases) and the title ID in place of a file name. The details
 * view knows it installed when the app is on the PS5 in any form; an update shows as such.
 */
export function appDetail(pkg, installed) {
  const state = packageState(pkg, installed);
  return {
    payload: {
      id: pkg.id, name: pkg.name, icon: pkg.icon || null, version: pkg.version || '', author: pkg.author || '',
      description: pkg.description || '', category: pkg.category || '', source: pkg.source || '',
      filename: pkg.title_id || '', last_update: pkg.last_update || '',
    },
    state,
    isInstalled: state.state === 'installed' || state.state === 'on_ps5',
    isUpdate: state.state === 'update',
  };
}

/**
 * Packages of kind "payloads" as payload-list entries: one per ELF, named like
 * the payload catalog names multi-asset repositories ("Name (file.elf)").
 */
export function packagePayloads(packages) {
  return packages.filter((pkg) => pkg.kind === 'payloads' && Array.isArray(pkg.elfs)).flatMap((pkg) => {
    const elfs = pkg.elfs.filter((elf) => typeof elf === 'string' && elf);
    return elfs.map((elf) => ({
      id: elfs.length > 1 ? `${pkg.id}-${slug(elf.replace(/\.elf$/i, ''))}` : pkg.id,
      name: elfs.length > 1 ? `${pkg.name} (${elf})` : pkg.name,
      filename: elf,
      url: pkg.url,
      version: pkg.version,
      last_update: pkg.last_update,
      description: pkg.description,
      author: pkg.author,
      stars: pkg.stars,
      category: pkg.category,
      group: pkg.group,
      added: pkg.added,
      source: pkg.source,
      icon: pkg.icon,
      package: pkg,
      elf,
    }));
  });
}

/**
 * Download progress from two GET /package_status samples ({ bytes, at } in ms):
 * percent 0..100 and bytes per second (0 until a second sample exists).
 */
export function downloadProgress(status, previous, now) {
  const bytes = Number(status?.bytes) || 0;
  const total = Number(status?.total) || 0;
  const seconds = previous ? (now - previous.at) / 1000 : 0;
  return {
    bytes,
    total,
    percent: total > 0 ? Math.min(100, Math.round((bytes / total) * 1000) / 10) : 0,
    rate: seconds > 0 && bytes >= previous.bytes ? (bytes - previous.bytes) / seconds : 0,
  };
}

// Dialog steps; "verify" (SHA-256) belongs to checking the contents.
export const INSTALL_STEPS = ['space', 'download', 'check', 'unpack', 'home'];
const STEP_OF_STATE = { idle: 0, space: 0, download: 1, verify: 2, check: 2, unpack: 3, done: 5 };
/** Index of the running step; every step before it is done. */
export const installStep = (state) => STEP_OF_STATE[state] ?? 0;

/** Install request body for POST /package_install. */
export const installRequest = (pkg, elf = '') => ({
  id: pkg.id, kind: pkg.kind, url: pkg.url, sha256: pkg.sha256 ?? null, version: pkg.version,
  name: pkg.name, title_id: pkg.title_id || '', elf, installed_size: pkg.installed_size, size: pkg.size,
});

/**
 * Reads the package catalog: { icons_url, packages: [...] } (a bare array or
 * "payloads" also work). Icons resolve like payload catalogs: icon_key in the
 * separate icons_url file, else the GitHub owner's avatar.
 */
export async function loadPackageCatalog(url = PACKAGE_CATALOG_URL, transport = fetch) {
  const response = await transport(url, { cache: 'no-cache' });
  if (!response.ok) throw Error(`Package catalog unavailable (${response.status})`);
  const data = await response.json();
  const list = Array.isArray(data) ? data : Array.isArray(data?.packages) ? data.packages : Array.isArray(data?.payloads) ? data.payloads : [];
  let icons = {};
  if (typeof data?.icons_url === 'string' && data.icons_url) {
    try {
      const base = new URL(url, globalThis.location?.href || 'http://localhost/');
      const iconsUrl = new URL(data.icons_url, base);
      // An HTTPS catalog never loads its icons over HTTP.
      if (base.protocol === 'https:' && iconsUrl.protocol !== 'https:') throw Error('Insecure icon catalog');
      const iconsResponse = await transport(iconsUrl.href);
      if (iconsResponse.ok) icons = validatedIcons((await iconsResponse.json()).icons);
    } catch { /* Cards fall back to the generated icon. */ }
  }
  return list.filter((pkg) => pkg && typeof pkg === 'object' && pkg.id && pkg.url).map((pkg) => {
    const repo = repoOf(pkg);
    return {
      ...pkg,
      icon: icons[pkg.icon_key] || (repo ? `https://avatars.githubusercontent.com/${encodeURIComponent(repo[1])}?s=96` : null),
    };
  });
}

let cached = null;
/** The catalog once per page load; a failed load is retried on the next call. */
export function packageCatalog(force = false) {
  if (force || !cached) cached = loadPackageCatalog().catch((error) => { cached = null; throw error; });
  return cached;
}
