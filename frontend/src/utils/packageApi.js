import { apiFetch, mutationFetch } from './mutationRequest.js';

// The four package routes of the PS5 backend, in one place.

async function json(response) {
  try { return await response.json(); } catch { return null; }
}

async function post(path, body) {
  try {
    const response = await mutationFetch(path, {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await json(response);
    if (response.ok && data?.ok) return { ok: true };
    return { ok: false, message: data?.message || `HTTP ${response.status}` };
  } catch (error) {
    return { ok: false, message: error.message };
  }
}

/** Starts a background install: { ok } or { ok: false, message }. */
export const installPackage = (request) => post('/package_install', request);

/** Removes /data/homebrew/<title_id>: { ok } or { ok: false, message }. */
export const removePackage = (titleId) => post('/package_remove', { title_id: titleId });

/** { state, id, bytes, total, message } or null. */
export async function packageStatus() {
  try {
    const response = await apiFetch('/package_status', { cache: 'no-store' });
    return response.ok ? await json(response) : null;
  } catch { return null; }
}

/** { apps: [{ title_id, id, version }], homebrew: [title_id], free_bytes } or null. */
export async function installedPackages() {
  try {
    const response = await apiFetch('/package_installed', { cache: 'no-store' });
    return response.ok ? await json(response) : null;
  } catch { return null; }
}
