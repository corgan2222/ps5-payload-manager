// Which collapsible sections the user closed, kept per browser like the skipped updates.
export const COLLAPSED_KEY = 'collapsedSections';

export function loadCollapsed(storage = globalThis.localStorage) {
  try {
    const value = JSON.parse(storage?.getItem(COLLAPSED_KEY) || '[]');
    return new Set(Array.isArray(value) ? value.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

export function setCollapsed(id, collapsed, storage = globalThis.localStorage) {
  const ids = loadCollapsed(storage);
  if (collapsed) ids.add(id);
  else ids.delete(id);
  try { storage?.setItem(COLLAPSED_KEY, JSON.stringify([...ids])); } catch { /* private mode: state lasts until reload */ }
}
