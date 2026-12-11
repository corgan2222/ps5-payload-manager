import { getBaseName, parsePayloadName } from './helpers.js';

export const norm = (file) => getBaseName(file).replace(/[^a-z0-9]/g, '');

// Which payload does a running "<name>.elf" process belong to? Payloads often run
// helper processes under other names (OnionHEN -> onion_daemon.elf), so after an
// exact match the first word of the process name is tried as a prefix. Launch
// history (most recent first) wins over the catalog: it is what actually ran.
// The kernel keeps 19 characters of a process name. A payload that names itself
// ("gta6-free-radio-fm", "ps5-mvfg.elf") matches a file whose name, with or without
// ".elf", is the same, or starts with the name when that was cut at 19 characters.
export const PROCESS_NAME_MAX = 19;
export function processNameMatches(procName, filename) {
  const proc = String(procName || '').toLowerCase();
  const file = String(filename || '').split('/').pop().toLowerCase();
  if (!proc || !file) return false;
  const stem = (text) => text.replace(/\.(elf|bin)$/, '');
  if (stem(proc) === stem(file)) return true;
  return proc.length >= PROCESS_NAME_MAX && file.startsWith(proc);
}

// launchedPath: the file Payload Manager sent to the loader right before this process
// started (from /processes_list). It names the process for sure, whatever it calls itself.
export function resolveProcessPayload(procName, entries = [], history = [], launchedPath = '') {
  const byFile = (file) => entries.find((e) => e.filename === file) || entries.find((e) => norm(e.filename) === norm(file)) || null;
  if (launchedPath) {
    const file = launchedPath.split('/').pop();
    const payload = byFile(file);
    return { payload, file, name: payload?.name || parsePayloadName(file).displayName, launched: true };
  }
  if (!/\.(elf|bin)$/i.test(procName || '')) {
    // A self-given name without ".elf": only the exact name or its 19-character cut counts.
    if (!procName) return null;
    const sent = history.find((path) => processNameMatches(procName, path));
    const file = sent ? sent.split('/').pop() : entries.find((e) => processNameMatches(procName, e.filename))?.filename;
    if (!file) return null;
    const payload = byFile(file);
    return { payload, file, name: payload?.name || parsePayloadName(file).displayName };
  }
  const full = norm(procName);
  const token = getBaseName(procName).split(/[^a-z0-9]+/)[0] || '';
  const prefix = (file) => token.length >= 4 && norm(file).startsWith(token);

  const launched = history.find((path) => norm(path) === full) || history.find(prefix);
  if (launched) {
    const file = launched.split('/').pop();
    const payload = entries.find((e) => e.filename === file) || entries.find((e) => norm(e.filename) === norm(file)) || null;
    return { payload, file, name: payload?.name || parsePayloadName(file).displayName };
  }

  let payload = entries.find((e) => norm(e.filename) === full);
  if (!payload) {
    const candidates = entries.filter((e) => prefix(e.filename));
    // Only an unambiguous prefix counts: "kstuff" must not pick one of several kstuff variants.
    if (new Set(candidates.map((e) => norm(e.filename))).size === 1) payload = candidates[0];
  }
  return payload ? { payload, file: payload.filename, name: payload.name || parsePayloadName(payload.filename).displayName } : null;
}

// Port a payload listens on: reported by the backend for well-known payloads,
// else the catalog's "port" field, else read from its description ("... on port 2121").
export function payloadPort(proc, payload) {
  if (proc?.port > 0) return proc.port;
  if (Number.isInteger(payload?.port) && payload.port > 0) return payload.port;
  const found = /\bport\s+(\d{2,5})\b/i.exec(payload?.description || '');
  return found ? Number(found[1]) : 0;
}

// Never a link, and never sent a request: loaders take whatever arrives as a payload (9020, 9021),
// debuggers (744, 2159) and DNS (53) or SMB (445) servers speak no HTTP.
const NO_LINK_PORTS = new Set([53, 445, 744, 2159, 9020, 9021]);

export function portHref(port, host) {
  if (!port || NO_LINK_PORTS.has(port)) return null;
  const scheme = port === 2121 ? 'ftp' : port === 2323 || port === 3232 ? 'telnet' : 'http';
  return `${scheme}://${host}:${port}`;
}

// Running payloads that may serve a web page: one entry per http port, with the payload it belongs to.
// Whether a page really answers is checked by the caller. A catalog entry's further ports (`ports`:
// [{ port, name }]) are candidates too, marked `further` and named "<payload> · <port name>".
export function webCandidates(processes = [], describe, host) {
  const byPort = new Map();
  const further = [];
  for (const proc of processes) {
    if (!proc.is_daemon) continue;
    const { label, payload } = describe(proc);
    const name = label || proc.name;
    for (const extra of Array.isArray(payload?.ports) ? payload.ports : []) {
      if (Number.isInteger(extra?.port) && extra.port > 0 && typeof extra.name === 'string' && extra.name)
        further.push({ port: extra.port, url: portHref(extra.port, host), name: `${name} · ${extra.name}`, payload, further: true, pid: proc.pid });
    }
    const port = payloadPort(proc, payload);
    const url = portHref(port, host);
    if (!url?.startsWith('http:') || byPort.has(port)) continue;
    byPort.set(port, { port, url, name, payload, pid: proc.pid });
  }
  // A main port wins over a further port of another payload.
  for (const f of further) if (f.url?.startsWith('http:') && !byPort.has(f.port)) byPort.set(f.port, f);
  return [...byPort.values()].sort((a, b) => a.port - b.port);
}

// /web_ports as one list: the pages, then the reachable ports without a page ("other", web: false).
export function webPortList(data) {
  const other = Array.isArray(data?.other) ? data.other.map((p) => ({ ...p, title: '', web: false })) : [];
  return [...(Array.isArray(data?.ports) ? data.ports : []), ...other];
}

// pid -> { name, payload } of the running payload processes, named as in webCandidates.
export function processOwners(processes = [], describe) {
  const out = new Map();
  for (const proc of processes) {
    if (!proc.is_daemon) continue;
    const { label, payload } = describe(proc);
    out.set(proc.pid, { name: label || proc.name, payload });
  }
  return out;
}

// The PS5's web ports ({port, title, pid?} from webPortList) as list entries. A running payload known
// to use the port as its main port gives its name and icon, else the page title, else the port number
// names it. A further port of a running payload keeps its own page title when it has one; without
// one it is "<payload> · <port name>" with the payload's icon. With the port's owner known (`pid`,
// from the PS5's socket table) a catalog port of another process does not name it; the owner's
// payload (owners: pid -> { name, payload }) gives the icon and, without a title, the name. A port
// without a page (web: false) is listed only as a catalog port of its running payload.
// reach (port -> 'yes' | 'no' | 'blocked', from checkReach), when given, decides instead: only a
// port the network reaches is listed, also one without a page on loopback; a port the browser may
// not ask ('blocked') is listed as before and marked `unchecked`.
export function webInterfaces(ports = [], candidates = [], host, owners = new Map(), reach = null) {
  const byPort = new Map(candidates.map((c) => [c.port, c]));
  const listed = (port, onLoopback) => (reach ? reach.get(port) === 'yes' || (reach.get(port) === 'blocked' && onLoopback) : onLoopback);
  const found = ports
    .filter((p) => Number.isInteger(p?.port) && p.port > 0 && portHref(p.port, host)?.startsWith('http:'))
    .map((p) => {
      let known = byPort.get(p.port);
      if (known && p.pid > 0 && known.pid > 0 && known.pid !== p.pid) known = null;
      if (!listed(p.port, p.web !== false || Boolean(known))) return null;
      const owner = p.pid > 0 ? owners.get(p.pid) : null;
      const name = known?.further ? p.title || known.name : known?.name || p.title || owner?.name || `Port ${p.port}`;
      return { port: p.port, url: `http://${host}:${p.port}`, name, title: p.title || '', payload: known?.payload || owner?.payload || null,
        ...(reach?.get(p.port) === 'blocked' ? { unchecked: true } : {}) };
    })
    .filter(Boolean);
  // A running payload with a known web port that the PS5's port search did not report is
  // listed too: the search asks each port once on loopback and can miss a page. Not a further
  // port: those are often no page at all, so only one the search found is named.
  const seen = new Set(found.map((w) => w.port));
  const known = candidates.filter((c) => c.port > 0 && !c.further && !seen.has(c.port) && portHref(c.port, host)?.startsWith('http:') && listed(c.port, true))
    .map((c) => ({ port: c.port, url: `http://${host}:${c.port}`, name: c.name || `Port ${c.port}`, title: '', payload: c.payload || null,
      ...(reach?.get(c.port) === 'blocked' ? { unchecked: true } : {}) }));
  return [...found, ...known];
}

// The console does not say which process owns a port, so a running payload without a known port takes
// the web port whose page title matches its name: "HomeScreenManager" and "Home Screen Manager".
// Letters and digits only, at least five of them, one name the start of the other. 0 when none matches.
// ownPort: Payload Manager's own port; its page ("Payload Manager - NG ...") never names another process.
export function portByTitle(names = [], webPorts = [], ownPort = 0) {
  const key = (text) => String(text || '').toLowerCase().replace(/\.(elf|bin)$/, '').replace(/[^a-z0-9]/g, '');
  for (const name of names.map(key).filter((n) => n.length >= 5)) {
    const hit = webPorts.find((p) => {
      if (ownPort && p?.port === ownPort) return false;
      const title = key(p?.title);
      return title.length >= 5 && (title.startsWith(name) || name.startsWith(title));
    });
    if (hit) return hit.port;
  }
  return 0;
}

/**
 * Catalog entries can declare the names their processes run under (`process_names`), for
 * payloads whose processes are not named like their file (an auto-launcher and the payload it
 * starts). Returns a lookup: process name -> { entry } when one entry declares it;
 * { ambiguous: [entries] } when several declare it; null when none declares it.
 * Which copy is installed does not decide between several: a build sent to the loader from
 * outside runs under the same names, so the installed one would be claimed running wrongly.
 * A process Payload Manager started itself is matched by its file before this is asked.
 * The autoload sequence does decide: when exactly one of the entries is in it (inSequence),
 * the sequence started that one. None or several in it: ambiguous.
 */
export function declaredProcessOwner(catalog = [], inSequence = () => false) {
  const owners = catalog.filter((e) => e?.id && Array.isArray(e.process_names) && e.process_names.length);
  return (procName) => {
    const hits = [];
    for (const e of owners) {
      if (e.process_names.some((n) => typeof n === 'string' && processNameMatches(procName, n)) && !hits.some((h) => h.id === e.id)) hits.push(e);
    }
    if (!hits.length) return null;
    if (hits.length === 1) return { entry: hits[0] };
    const started = hits.filter(inSequence);
    return started.length === 1 ? { entry: started[0] } : { ambiguous: hits };
  };
}

// Which dashboard files are running: key = normalized payload file, value = pids and port.
// `declared` (from declaredProcessOwner) is asked after the file Payload Manager sent and before
// the name heuristics. A process several entries declare stays under its own name, with
// `ambiguous` listing the files it may belong to (see ambiguousFiles).
export function runningPayloads(processes = [], entries = [], history = [], declared = () => null) {
  const map = new Map();
  for (const proc of processes) {
    if (!proc.is_daemon) continue;
    let match = proc.launched_path ? resolveProcessPayload(proc.name, entries, history, proc.launched_path) : null;
    const owner = match ? null : declared(proc.name);
    if (owner?.entry) match = { payload: owner.entry, file: owner.entry.filename, name: owner.entry.name };
    if (!match && !owner) match = resolveProcessPayload(proc.name, entries, history, proc.launched_path);
    const key = norm(match?.file || proc.name);
    const info = map.get(key) || { pids: [], names: [], starts: [], port: 0, launched: false, file: '' };
    if (owner?.ambiguous) {
      info.ambiguous = [...new Set([...(info.ambiguous || []), ...owner.ambiguous.map((e) => e.filename)])];
      info.candidates = [...new Set([...(info.candidates || []), ...owner.ambiguous.map((e) => e.name || e.id)])];
    }
    info.pids.push(proc.pid);
    info.names.push(proc.name);
    info.starts.push(proc.start || 0);
    // "stop": a process stopped right after its start or later; shown as such, it does nothing.
    info.states = [...(info.states || []), proc.state || ''];
    info.launched = info.launched || Boolean(match?.launched);
    // Found by the name heuristics alone: neither the file Payload Manager sent nor a declared name.
    info.guessed = info.guessed || (!match?.launched && !owner);
    info.file = info.file || match?.file || '';
    info.port = info.port || payloadPort(proc, match?.payload);
    map.set(key, info);
  }
  return map;
}

// Ports for the running payloads that have none: a page port the PS5 says one of its processes owns
// (`pid` from the socket table), else a web port whose title matches the name. Payload Manager's own
// port stays with Payload Manager, whichever way another process came to it.
export function assignPorts(running = new Map(), webPorts = [], ownPort = 0) {
  const pages = webPorts.filter((p) => p?.web !== false);
  for (const run of running.values()) {
    if (!run.port) run.port = pages.find((p) => p.pid > 0 && run.pids.includes(p.pid))?.port || 0;
    if (!run.port) run.port = portByTitle(run.names, pages, ownPort);
    if (ownPort && run.port === ownPort && !run.names.some((n) => /^pldmgr/i.test(n))) run.port = 0;
  }
  return running;
}

// Files that may be running, because a process with a name several catalog entries declare
// runs: normalized file -> process names. Shown as a neutral hint, never as "running".
export function ambiguousFiles(running = new Map()) {
  const out = new Map();
  for (const run of running.values()) {
    for (const file of run.ambiguous || []) out.set(norm(file), [...new Set([...(out.get(norm(file)) || []), ...run.names])]);
  }
  return out;
}

// Whether a dashboard item can be the payload of a running one (`run` from runningPayloads,
// `key` its map key): the same normalized file, a process name that is the item's file name
// (with or without ".elf", or cut at 19), or the same for the item's catalog entry (its
// `filename`, its `process_names`). An installed "kstuff-ng_v1.04.elf" runs as "kstuff.elf",
// the filename of its catalog entry.
function itemMatchesRun(d, run, key, entry, inAutoload = false) {
  if (norm(d.filename) === key) return true;
  const names = run.names || [];
  if (names.some((n) => processNameMatches(n, d.filename))) return true;
  // A guessed run names a family, not a file ("kstuff.elf": kstuff-ng, kstuff-lite, a USB test
  // build). An item of that family in the autoload sequence is a candidate: the sequence ran it.
  if (run.guessed && inAutoload && names.some((n) => {
    const token = getBaseName(n).split(/[^a-z0-9]+/)[0] || '';
    return token.length >= 4 && norm(d.filename).startsWith(token);
  })) return true;
  // A process several entries declare is not claimed through a catalog entry (neutral hint).
  if (!entry || run.ambiguous) return false;
  if (entry.filename && (norm(entry.filename) === key || names.some((n) => processNameMatches(n, entry.filename)))) return true;
  return Array.isArray(entry.process_names) && names.some((n) => entry.process_names.some((p) => typeof p === 'string' && processNameMatches(n, p)));
}

// A process only has a name, so several dashboard items can match it: an installed copy, a
// USB file of the same payload, a USB file of a variant with the same base name. For each
// running payload all matching items are candidates, and one card is marked, in this order:
// the file Payload Manager sent for that process (certain); a copy in the autoload sequence
// (`autoload`: keys of the base list and the groups loaded at startup); an installed copy
// before a USB file; the one launched last (history, most recent first). Each item marks
// at most one running payload. entryOf(item) gives its catalog entry. Key = item key.
export function runningCards(items = [], running = new Map(), history = [], autoload = [], entryOf = () => null) {
  const recency = (d) => {
    const i = history.findIndex((h) => h === d.key || h === d.path);
    return i < 0 ? history.length : i;
  };
  const base = (file) => String(file || '').split('/').pop();
  const rank = (d, run) => [run.launched && run.file && run.file === base(d.filename) ? 0 : 1,
    autoload.includes(d.key) || autoload.includes(d.path) ? 0 : 1, d.isUsb ? 1 : 0, recency(d)];
  const before = (x, y) => { for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
  const entries = new Map(items.map((d) => [d.key, entryOf(d)]));
  const inAutoload = (d) => autoload.includes(d.key) || autoload.includes(d.path);
  const cards = new Map();
  // A certain match (the file sent) is placed first, so a guess cannot take its item.
  const runs = [...running.entries()].sort(([, a], [, b]) => (b.launched ? 1 : 0) - (a.launched ? 1 : 0));
  for (const [key, run] of runs) {
    let best = null, bestRank = null;
    for (const d of items) {
      if (cards.has(d.key) || !itemMatchesRun(d, run, key, entries.get(d.key), inAutoload(d))) continue;
      const r = rank(d, run);
      if (!best || before(r, bestRank)) { best = d; bestRank = r; }
    }
    if (best) cards.set(best.key, run);
  }
  return cards;
}

/**
 * Who each running process is, the way the dashboard decides it: pid -> { item, entry, name,
 * candidates }. The same runningPayloads and runningCards the dashboard uses, so Active
 * Processes and the dashboard can never disagree. `item` is the dashboard item the process
 * marks (installed or USB), `entry` its catalog entry (or the catalog entry the process was
 * resolved to without an item), `candidates` the names of several entries a process name may
 * belong to (neutral). ctx: { entries, history, declared, items, autoload, entryOf }.
 */
export function processIdentities(processes = [], ctx = {}) {
  const { entries = [], history = [], declared = () => null, items = [], autoload = [], entryOf = () => null } = ctx;
  const running = runningPayloads(processes, entries, history, declared);
  const cards = runningCards(items, running, history, autoload, entryOf);
  const itemOfRun = new Map([...cards].map(([key, run]) => [run, items.find((d) => d.key === key)]));
  const out = new Map();
  for (const [key, run] of running) {
    const item = itemOfRun.get(run) || null;
    const entry = (item && entryOf(item)) || (run.file ? entries.find((e) => e.filename === run.file) : null) ||
      entries.find((e) => norm(e.filename) === key) || null;
    const name = run.candidates?.length > 1 ? '' : entry?.name || item?.display_name || item?.name || '';
    for (const pid of run.pids) out.set(pid, { item, entry, name, candidates: run.candidates?.length > 1 ? run.candidates : null });
  }
  return out;
}
