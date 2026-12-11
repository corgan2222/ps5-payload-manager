// Self-uploaded payloads (local slots): what the dashboard can say about them.

// Catalog entries by SHA-256. Only full 64-character checksums count.
export function catalogByChecksum(catalog = []) {
  const map = new Map();
  for (const entry of catalog) {
    const sum = String(entry?.checksum || '').toLowerCase();
    if (/^[0-9a-f]{64}$/.test(sum) && !map.has(sum)) map.set(sum, entry);
  }
  return map;
}

// The catalog entry an uploaded file is a byte-for-byte copy of, or null.
export function recognisedEntry(item, byChecksum) {
  const sum = String(item?.checksum || '').toLowerCase();
  return /^[0-9a-f]{64}$/.test(sum) ? byChecksum.get(sum) || null : null;
}

// Name, icon, version and link of a local card. What the user typed comes first, then the
// recognised catalog entry, then the file name.
export function localCardFacts(item, entry, parsed) {
  return {
    name: item?.display_name || entry?.name || parsed?.displayName || item?.filename || '',
    icon: item?.icon || null,
    catalogIcon: entry?.icon || null,
    version: entry?.version || parsed?.version || null,
    port: item?.port > 0 ? item.port : entry?.port > 0 ? entry.port : 0,
    url: item?.url || '',
    recognised: entry ? entry.name || entry.filename : '',
  };
}

// Form input for POST /payload_meta: trimmed texts short enough for the stored fields even in
// three-byte UTF-8, a port number or 0, an http(s) link or "".
// Returns { body } or { error: key of the field that is wrong }.
export function metaRequest(slot, form) {
  const text = (value, max) => String(value || '').trim().slice(0, max);
  const port = String(form?.port ?? '').trim();
  if (port && !/^\d{1,5}$/.test(port)) return { error: 'port' };
  const portNumber = port ? Number(port) : 0;
  if (portNumber > 65535) return { error: 'port' };
  const url = text(form?.url, 500);
  if (url && !/^https?:\/\/\S+$/i.test(url)) return { error: 'url' };
  return {
    body: {
      slot,
      name: text(form?.name, 40),
      description: text(form?.description, 160),
      icon: /^[a-z0-9_-]{0,32}$/.test(form?.icon || '') ? form?.icon || '' : '',
      port: portNumber,
      url,
    },
  };
}
