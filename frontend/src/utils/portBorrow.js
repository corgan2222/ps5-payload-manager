import { getBaseName } from './helpers.js';

// GitHub owner and repository of a catalog entry, [] when it is not hosted on GitHub.
export const repoOf = (p) => (/github\.com\/([^/]+)\/([^/#?]+)/i.exec(p.source || p.source_direct || p.url || '') || []).slice(1, 3);

// The same file of the same repository, compared by its base name without version:
// "ps5upload_v13.1.28.elf" and "ps5upload-13.1.29.elf" are one file.
export const fileKey = (p) => `${repoOf(p).join('/').toLowerCase()}|${getBaseName(p.filename)}`;

/**
 * A catalog without a "port" for a payload borrows it from another catalog listing the same file of
 * the same repository. Per file, not per repository: one repository can ship several payloads, and
 * the port of one is not the port of the others. The port's protocol comes with it from the same
 * donor; the further ports (`ports`) are borrowed the same way, each only when the entry has none
 * of its own. Returns p -> { port, port_protocol?, ports? }.
 */
export function portBorrower(payloads = []) {
  const portByFile = new Map();
  const portsByFile = new Map();
  for (const p of payloads) {
    if (!repoOf(p).length) continue;
    if (p.port > 0 && !portByFile.has(fileKey(p))) portByFile.set(fileKey(p), p);
    if (Array.isArray(p.ports) && p.ports.length && !portsByFile.has(fileKey(p))) portsByFile.set(fileKey(p), p);
  }
  return (p) => {
    const github = repoOf(p).length > 0;
    const donor = p.port > 0 || !github ? null : portByFile.get(fileKey(p));
    const further = (Array.isArray(p.ports) && p.ports.length) || !github ? null : portsByFile.get(fileKey(p));
    return {
      port: p.port > 0 ? p.port : donor?.port || 0,
      ...(donor?.port_protocol ? { port_protocol: donor.port_protocol } : {}),
      ...(further ? { ports: further.ports } : {}),
    };
  };
}
