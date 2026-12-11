import { compareVersions } from './versions.js';

// Restart into a downloaded Payload Manager update: POST /self_update_restart, then wait until
// /version answers with the new version. The old process answers only until the loader has the
// new ELF; a failed handoff leaves it running and reports restart "failed" in /list_payloads.

export const RESTART_TIMEOUT_MS = 60000;
const POLL_MS = 1000;
const SELF_CHECK_EVERY = 3; // polls between /list_payloads checks while the old version still answers

// "0.7.9 DEV 2026-12-11 11:52 UTC" -> "0.7.9"
export const bareVersion = (label) => String(label || '').trim().split(/\s+/)[0].replace(/^v/i, '');

/** The pending version to offer "Restart now" for, or '' (none, not newer, or a restart already runs). */
export function pendingRestartVersion(self) {
  const pending = self?.pending_version;
  const running = self?.running_version;
  if (!pending || !running || self?.restart === 'restarting') return '';
  return compareVersions(pending, running) > 0 ? pending : '';
}

/**
 * Runs one restart. Every side effect is passed in, so tests drive it with fakes:
 *  request()    -> { status, data } of POST /self_update_restart
 *  getVersion() -> the text of GET /version, or null while nothing answers
 *  getSelf()    -> the self object of /list_payloads, or null
 *  onState(s)   -> { phase: 'restarting' | 'done' | 'failed' | 'timeout', version, message }
 * Resolves with the final state.
 */
export async function runSelfRestart({ version, request, getVersion, getSelf, sleep, now = Date.now, onState = () => {}, timeoutMs = RESTART_TIMEOUT_MS }) {
  let target = bareVersion(version);
  const finish = (phase, message = '') => { const s = { phase, version: target, message }; onState(s); return s; };
  onState({ phase: 'restarting', version: target, message: '' });
  let answer;
  try { answer = await request(); } catch { answer = null; }
  if (!answer || answer.status !== 200 || !answer.data?.ok) return finish('failed', answer?.data?.message || '');
  if (answer.data.version) target = bareVersion(answer.data.version);
  onState({ phase: 'restarting', version: target, message: '' });
  const start = now();
  for (let poll = 1; now() - start < timeoutMs; poll++) {
    await sleep(POLL_MS);
    let label = null;
    try { label = await getVersion(); } catch { label = null; }
    if (label && bareVersion(label) === target) return finish('done');
    // The old version still answers: ask now and then whether its handoff failed.
    if (label && poll % SELF_CHECK_EVERY === 0) {
      let self = null;
      try { self = await getSelf(); } catch { self = null; }
      if (self?.restart === 'failed') return finish('failed');
    }
  }
  return finish('timeout');
}

/** Reloads into the new build. The cache manifest changes per build: fetch it first so the reload shows the new page. */
export function reloadIntoNewBuild(win = window, waitMs = 8000) {
  const cache = win.applicationCache;
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    try { if (cache && cache.status === cache.UPDATEREADY) cache.swapCache(); } catch { /* reload anyway */ }
    win.location.reload();
  };
  if (!cache || typeof cache.update !== 'function') return go();
  try {
    for (const name of ['updateready', 'noupdate', 'cached', 'error', 'obsolete']) cache.addEventListener(name, go, false);
    cache.update();
  } catch { return go(); }
  win.setTimeout(go, waitMs);
}
