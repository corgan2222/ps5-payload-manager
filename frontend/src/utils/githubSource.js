// GitHub repositories as payload sources: https://github.com/<owner>/<repo>,
// optionally followed by "#port=<n>&category=<name>" chosen when adding it.

export const CATEGORIES = [
  'AI', 'Dev & Debug', 'Files & Saves', 'Games', 'Loaders', 'Monitoring & Debugging',
  'Networking & Servers', 'System & Jailbreak', 'Utilities & Tools',
];

const NAME = /^[A-Za-z0-9._-]{1,100}$/;

export function parseGitHubRepo(url) {
  const match = /^https:\/\/github\.com\/([^/#?]+)\/([^/#?]+?)(?:\.git)?\/?(?:#.*)?$/i.exec(String(url || '').trim());
  if (!match || !NAME.test(match[1]) || !NAME.test(match[2]) || ['.', '..'].includes(match[2])) return null;
  return { owner: match[1], repo: match[2] };
}

export function sourceUrlWithOptions(url, { port, category } = {}) {
  const base = String(url).trim().replace(/#.*$/, '').replace(/\/$/, '');
  const params = new URLSearchParams();
  if (Number.isInteger(port) && port > 0 && port <= 65535) params.set('port', String(port));
  if (CATEGORIES.includes(category)) params.set('category', category);
  const options = params.toString().replace(/\+/g, '%20');
  return options ? `${base}#${options}` : base;
}

// Ports people send payloads TO (loaders), not ports a payload listens on.
const LOADER_PORTS = new Set([9020, 9021]);

// Main port a payload listens on, from its README: numbers after "port" or in
// "host:port" addresses; loader ports only count for loader repositories.
export function detectPort(readme, repoName = '') {
  const isLoader = /elfldr|loader/i.test(repoName);
  const counts = new Map();
  const add = (value) => {
    const port = Number(value);
    if (port < 20 || port > 65535 || (!isLoader && LOADER_PORTS.has(port))) return;
    counts.set(port, (counts.get(port) || 0) + 1);
  };
  const text = String(readme || '');
  for (const m of text.matchAll(/\bports?\b[^0-9\n]{0,12}(\d{2,5})\b(?!\.\d)/gi)) add(m[1]);
  for (const m of text.matchAll(/(?:\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}|localhost|<[^>\n]{1,20}>|\b(?:ps5|ip|console)[-_\w]*):(\d{2,5})\b/gi)) add(m[1]);
  let best = 0, bestCount = 0;
  for (const [port, count] of counts) if (count > bestCount) { best = port; bestCount = count; }
  return best || null;
}

const CATEGORY_WORDS = {
  'Networking & Servers': ['ftp', 'server', 'dns', 'smb', 'samba', 'http', 'web ui', 'webui', 'remote', 'network', 'telnet', 'proxy'],
  'Files & Saves': ['save', 'file', 'explorer', 'backup', 'usb', 'copy', 'storage', 'pkg'],
  'Games': ['game', 'cheat', 'emulator', 'fps', 'framegen', 'frame generation', 'mod', 'trainer', 'patch'],
  'Loaders': ['loader', 'autoload', 'elfldr', 'payload loader'],
  'System & Jailbreak': ['kstuff', 'jailbreak', 'hen', 'kernel', 'fan', 'firmware', 'exploit', 'homebrew enabler'],
  'Monitoring & Debugging': ['debug', 'log', 'monitor', 'overlay', 'klog', 'temperature', 'metrics'],
  'AI': ['llm', 'language model', 'gpt', 'codex', 'diffusion', 'inference', 'neural', 'chatbot', 'artificial intelligence'],
  'Dev & Debug': ['debugger', 'breakpoint', 'memory editor', 'devtools', 'developer tool', 'disassembl', 'reverse engineering', 'gdb'],
};

// Best matching category for a README (and description); null if nothing fits clearly.
export function detectCategory(text) {
  const lower = String(text || '').toLowerCase();
  let best = null, bestScore = 0;
  for (const [category, words] of Object.entries(CATEGORY_WORDS)) {
    const score = words.reduce((sum, word) => sum + (lower.split(word).length - 1), 0);
    if (score > bestScore) { best = category; bestScore = score; }
  }
  return bestScore >= 2 ? best : null;
}
