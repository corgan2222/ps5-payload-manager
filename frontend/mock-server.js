import express from 'express';
import { mutationPolicy } from './mock-policy.js';
import fs from 'fs';
import path from 'path';

const app = express();
app.use(mutationPolicy);
app.use(express.json());
app.use(express.text({ type: 'text/plain', limit: '1mb' }));
app.use((req, res, next) => {
  if (typeof req.body === 'string') {
    try { req.body = JSON.parse(req.body); }
    catch { return res.status(400).json({ error: 'Invalid JSON' }); }
  }
  next();
});

// Public development fixture files are fetched as ordinary cross-origin GETs
// by the README view; this exception never authorizes API preflights/mutations.
const publicFixture = (req, res, next) => {
  res.set('Access-Control-Allow-Origin', '*'); next();
};
// Serve the locally generated details/ README folder (repo root)
app.use('/details', publicFixture, express.static(path.resolve(process.cwd(), '..', 'details')));
app.use('/test_icons.json', publicFixture, express.static(path.resolve(process.cwd(), '..', 'test_icons.json')));
app.use('/test_repo.json', publicFixture, express.static(path.resolve(process.cwd(), '..', 'test_repo.json')));

// Log all requests to terminal
app.use((req, res, next) => {
  console.log(`[Mock] ${req.method} ${req.url}`);
  next();
});

const PORT = Number(process.env.MOCK_PORT) || 8081;

let logs = [
  "[PLDMGR] Mock Server initialized",
  "[PLDMGR] System ready",
  "[PLDMGR] Found 3 payloads on storage"
];

// Load the new-schema test repository (icons, author, release_notes, details_url)
let remoteRepository = [];
let remoteIcons = {};
try {
  const testRepo = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), '..', 'test_repo.json'), 'utf8'));
  remoteRepository = testRepo.payloads || [];
  remoteIcons = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "..", "test_icons.json"), "utf8")).icons;
} catch {
  console.log('[Mock] Could not load ../test_repo.json — using built-in payloads');
  remoteRepository = [
    {
      name: "ftpsrv",
      filename: "ftpsrv_v0.19.elf",
      url: "https://itsplk.github.io/ps5_payloads/payloads/ftpsrv_v0.19.elf",
      description: "A simple FTP server that accepts connections on port 2121",
      version: "v0.19",
      checksum: "e6c1babbfd5e1b766d12b659853b514b9faedf6333cbe8cb514b1a3e79b7ce39"
    }
  ];
}

// Groups (second filter row) for the "Servers" category of the fixture.
const MOCK_GROUPS = { ftpsrv: 'FTP', 'ftpsrv-drakmor': 'FTP', zftpd: 'FTP', nanoDNS: 'DNS' };
remoteRepository = remoteRepository.map(p => (MOCK_GROUPS[p.name] ? { ...p, group: MOCK_GROUPS[p.name] } : p));
// "added" (first seen in the catalog): two entries from yesterday show as new, one from last month does not.
const MOCK_ADDED = { ftpsrv: 1, nanoDNS: 1, zftpd: 40 };
remoteRepository = remoteRepository.map(p => (MOCK_ADDED[p.name] ? { ...p, added: new Date(Date.now() - MOCK_ADDED[p.name] * 86400000).toISOString().replace(/\.\d{3}Z$/, 'Z') } : p));

// --- Homebrew packages (ZIP releases) ---
const MB = 1024 * 1024;
const mockIcon = (letter, color) => 'data:image/svg+xml;base64,' + Buffer.from(
  `<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128'><rect width='128' height='128' rx='24' fill='${color}'/>` +
  `<text x='64' y='84' font-family='Arial,sans-serif' font-size='56' font-weight='bold' fill='#fff' text-anchor='middle'>${letter}</text></svg>`
).toString('base64');
const packageCatalog = {
  name: 'Mock packages',
  icons_url: 'package_icons.json',
  packages: [
    { id: 'retro-arcade', added: new Date(Date.now() - 2 * 86400000).toISOString().replace(/\.\d{3}Z$/, 'Z'), kind: 'app', name: 'Retro Arcade', title_id: 'PPSA90001', elfs: [], url: 'https://example.com/retro-arcade.zip',
      size: 36.5 * MB, installed_size: 131 * MB, sha256: null, version: 'v0.11.0', last_update: '2026-12-01',
      description: 'Arcade emulator front end with a home screen tile.', author: 'mock-dev', stars: 512,
      category: 'Games', group: 'Emulators', source: 'https://github.com/mock-dev/retro-arcade', icon_key: 'retro' },
    { id: 'media-box', kind: 'app', name: 'Media Box', title_id: 'PPSA90002', elfs: [], url: 'https://example.com/media-box.zip',
      size: 18 * MB, installed_size: 52 * MB, sha256: null, version: 'v1.13.0', last_update: '2026-11-20',
      description: 'Plays videos from USB drives and network shares.', author: 'mock-media', stars: 87,
      category: 'Media', group: 'Media', source: 'https://github.com/mock-media/media-box', icon_key: 'media' },
    { id: 'pocket-console', kind: 'app', name: 'Pocket Console', title_id: 'PPSA90003', elfs: [], url: 'https://example.com/pocket.zip',
      size: 9 * MB, installed_size: 24 * MB, sha256: null, version: 'v2.0.1', last_update: '2026-10-02',
      description: 'A handheld emulator port.', author: 'mock-dev', stars: 41,
      category: 'Games', group: 'Emulators', source: 'https://github.com/mock-dev/pocket-console', icon_key: 'pocket' },
    { id: 'notes-app', kind: 'app', name: 'Notes', title_id: 'PPSA90004', elfs: [], url: 'https://example.com/notes.zip',
      size: 4 * MB, installed_size: 11 * MB, sha256: null, version: 'v0.3.0', last_update: '2026-09-12',
      description: 'Writes notes to the internal drive.', author: 'mock-tools', stars: -1,
      category: 'Tools', source: 'https://github.com/mock-tools/notes', icon_key: 'notes' },
    { id: 'codex-ps5', kind: 'app', name: 'Codex-PS5', title_id: 'PPSA90005', elfs: [], url: 'https://example.com/codex.zip',
      size: 60 * MB, installed_size: 210 * MB, sha256: null, version: 'v0.0.5', last_update: '2026-12-03',
      description: 'Assistant app; needs a second file outside its folder.', author: 'Portablelle', stars: 1,
      category: 'AI', group: 'AI', source: 'https://github.com/portablelle/codex-ps5', icon_key: 'codex' },
    { id: 'pad-tools', kind: 'payloads', name: 'Pad Tools', title_id: '', elfs: ['padtool.elf', 'padtool-stop.elf'],
      url: 'https://example.com/pad-tools.zip', size: 2 * MB, installed_size: 3 * MB, sha256: null, version: 'v0.2.0',
      last_update: '2026-11-28', description: 'Extra controllers as DualSense pads.', author: 'mock-pads', stars: 23,
      category: 'Servers', group: 'Controllers', source: 'https://github.com/mock-pads/pad-tools', icon_key: 'pad' },
  ],
};
const packageIcons = {
  retro: mockIcon('R', '#7c4dff'), media: mockIcon('M', '#0891b2'), pocket: mockIcon('P', '#16a34a'),
  notes: mockIcon('N', '#d97706'), codex: mockIcon('C', '#db2777'), pad: mockIcon('T', '#2a7de1'),
};
// One app with an older version (update), one folder not installed through the manager.
let packageApps = [{ title_id: 'PPSA90002', id: 'media-box', version: 'v1.12.0' }];
let packageHomebrew = ['PPSA90002', 'PPSA90003'];
let packageJob = { state: 'idle', id: '', bytes: 0, total: 0, message: '' };
let packageTimer = null;

const communityRepository = [
  {
    name: "PS5 Hen Test",
    filename: "ps5_hen_test_v1.0.elf",
    url: "https://example.com/payloads/ps5_hen_test_v1.0.elf",
    description: "Community hen test payload — no checksum",
    version: "v1.0",
    author: "hen-community",
    release_notes: "## v1.0\n\n- No icon set — exercises the deterministic fake-icon fallback",
    details_url: "details/etahen.md"
  },
  {
    name: "Debug Tool",
    filename: "debug_tool_v2.1.elf",
    url: "https://example.com/payloads/debug_tool_v2.1.elf",
    description: "Debug utility from community repo",
    version: "v2.1",
    author: "ps5-payload-dev",
    release_notes: "## v2.1\n\n- Second community payload",
    details_url: "details/elfldr.md"
  }
];

let lastRepositoryUpdate = Math.floor(Date.now() / 1000);

let mockSources = [
  { id: 'default', name: 'Official Repository', url: 'https://itsplk.github.io/ps5-payloads-mirror/payloads.json', removable: false },
  { id: 'source_community', name: 'Community Payloads', url: 'https://example.com/community-payloads.json', removable: true }
];

let autoloadStatus = {
  remaining: 10,
  total: 2,
  done: 0,
  current: "IDLE",
  list: "goldhen_v2.4b17.elf,etaHEN_1.8.elf"
};

const autoloadList = autoloadStatus.list.split(',');
let simulationTicks = 0;

setInterval(() => {
  if (autoloadStatus.remaining > 0) {
    autoloadStatus.remaining--;
    if (autoloadStatus.remaining === 0) {
      autoloadStatus.current = autoloadList[0];
      logs.push(`[PLDMGR] Autoload sequence started: ${autoloadList[0]}`);
    }
  } else if (autoloadStatus.remaining === 0 && autoloadStatus.current !== "DONE" && autoloadStatus.current !== "IDLE") {
    simulationTicks++;
    if (simulationTicks >= 3) { // 3 seconds per payload simulation
      simulationTicks = 0;
      autoloadStatus.done++;
      if (autoloadStatus.done < autoloadStatus.total) {
        autoloadStatus.current = autoloadList[autoloadStatus.done];
        logs.push(`[PLDMGR] Autoloading: ${autoloadStatus.current}`);
      } else {
        autoloadStatus.current = "DONE";
        logs.push(`[PLDMGR] Autoload sequence complete`);
      }
    }
  }
}, 1000);

// --- API Routes ---

app.get('/getip', (req, res) => {
  res.send('127.0.0.1');
});

app.get('/version', (req, res) => {
  res.send('1.0.2-mock');
});

app.get('/list_payloads', (req, res) => {
  res.json({
    // MOCK_PENDING_UPDATE=0.7.9 shows "Restart now to apply v0.7.9" (a download the running version has not applied yet).
    ...(process.env.MOCK_PENDING_UPDATE ? { self: { id: 'pldmgr', running_version: '0.7.8', pending_version: process.env.MOCK_PENDING_UPDATE, firmware: '10.01', restart: '' } } : {}),
    payloads: [
      "/data/pldmgr/goldhen_v2.4b17.elf",
      "/data/pldmgr/etaHEN_1.8.elf",
      "/data/pldmgr/kstuff.elf",
      "/mnt/usb0/pldmgr/linux_loader.elf",
      "/mnt/usb0/pldmgr/ftpsrv_v0.19.elf"
    ],
    meta: {
      // payloads with no entry here = local/direct upload (no badge shown)
      "kstuff.elf": {
        source_name: "Community Payloads",
        install_source: "repository",
        install_source_detail: "https://example.com/community-payloads.json"
      }
    }
  });
});

app.get('/autoload_status', (req, res) => {
  res.json(autoloadStatus);
});

app.get('/get_config', (req, res) => {
  res.json({
    AUTOLOAD_RETURN_TO_DASHBOARD: false,
    AUTOLOAD_RETURN_HOME: false,
    AUTOLOAD_ENABLED: true,
    AUTOLOAD_LIST: "goldhen_v2.4b17.elf,etaHEN_1.8.elf",
    LAST_REPOSITORY_UPDATE: lastRepositoryUpdate,
    AUTO_INSTALL_APP: true,
    MULTI_SOURCES_ENABLED: true
  });
});

app.get('/repository_icons', (req, res) => {
  const items = req.query.source === 'default' ? remoteRepository : req.query.source === 'source_community' ? communityRepository : null;
  if (!items) return res.status(404).json({ icons: {} });
  res.json({ icons: req.query.source === 'default' ? remoteIcons : {} });
});
app.post('/repository_cache_clear', (req, res) => res.json({ ok: true }));

app.get('/repository_payloads', (req, res) => {
  // Return source-grouped format (multi-source mode always on in mock)
  res.json({
    sources: [
      {
        id: 'default',
        name: 'Official Repository',
        url: 'http://localhost:8081/test_repo.json',
        last_update: lastRepositoryUpdate,
        error: false,
        icons_revision: 'mock-icons-v1',
        payloads: remoteRepository.map(p => ({ ...p, source_id: 'default', source_name: 'Official Repository' }))
      },
      {
        id: 'source_community',
        name: 'Community Payloads',
        url: 'https://example.com/community-payloads.json',
        last_update: lastRepositoryUpdate,
        error: false,
        icons_revision: 'mock-icons-v1',
        payloads: communityRepository.map(p => ({ ...p, source_id: 'source_community', source_name: 'Community Payloads' }))
      }
    ]
  });
});

app.post('/repository_refresh', (req, res) => {
  lastRepositoryUpdate = Math.floor(Date.now() / 1000);
  logs.push(`[PLDMGR] Repository manually refreshed`);
  res.json({
    sources: [
      {
        id: 'default',
        name: 'Official Repository',
        url: 'http://localhost:8081/test_repo.json',
        last_update: lastRepositoryUpdate,
        error: false,
        icons_revision: 'mock-icons-v1',
        payloads: remoteRepository.map(p => ({ ...p, source_id: 'default', source_name: 'Official Repository' }))
      },
      {
        id: 'source_community',
        name: 'Community Payloads',
        url: 'https://example.com/community-payloads.json',
        last_update: lastRepositoryUpdate,
        error: false,
        icons_revision: 'mock-icons-v1',
        payloads: communityRepository.map(p => ({ ...p, source_id: 'source_community', source_name: 'Community Payloads' }))
      }
    ]
  });
});

app.get('/sources_list', (req, res) => {
  res.json({ sources: mockSources });
});

app.post('/sources_set', (req, res) => {
  const { sources } = req.body;
  if (Array.isArray(sources)) {
    mockSources = sources;
    logs.push(`[PLDMGR] Sources updated: ${sources.length} sources`);
  }
  res.send('OK');
});

app.post('/sources_add', (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ ok: false, message: 'Missing url' });
  // Mock: always succeed with a fake source name derived from the URL
  const fakeName = `Community Source (${new URL(url).hostname})`;
  const newSource = { id: `source_${Date.now()}`, name: fakeName, url, removable: true };
  mockSources.push(newSource);
  logs.push(`[PLDMGR] Source added: ${fakeName}`);
  res.json({ ok: true, name: fakeName });
});

app.post('/sources_remove', (req, res) => {
  const idx = parseInt(req.query.index);
  if (isNaN(idx) || idx <= 0 || idx >= mockSources.length) {
    return res.status(400).json({ ok: false, message: 'Invalid index or cannot remove default source' });
  }
  const removed = mockSources.splice(idx, 1);
  logs.push(`[PLDMGR] Source removed: ${removed[0]?.name}`);
  res.json({ ok: true, message: 'OK' });
});

app.post('/repository_install', (req, res) => {
  const { filename } = req.query;
  if (!filename) {
    return res.status(400).json({ ok: false, message: 'Missing filename' });
  }
  logs.push(`[PLDMGR] Repository install requested: ${filename}`);
  res.json({ ok: true, message: `Installed ${filename}` });
});

app.get('/package_all.json', (req, res) => res.json(packageCatalog));
app.get('/package_icons.json', (req, res) => res.json({ icons: packageIcons }));

// Background install: space, download in eight steps, verify, check, unpack, done (one step per 500 ms).
app.post('/package_install', (req, res) => {
  const pkg = req.body || {};
  if (!pkg.id || !pkg.url) return res.status(400).json({ ok: false, message: 'Missing id or url' });
  if (!['idle', 'done', 'error'].includes(packageJob.state)) return res.json({ ok: false, message: 'Another install is running' });
  const total = Number(pkg.size) || 10 * MB;
  packageJob = { state: 'space', id: pkg.id, bytes: 0, total, message: '' };
  logs.push(`[PLDMGR] Package install: ${pkg.name} ${pkg.version}${pkg.elf ? ` (${pkg.elf})` : ''}`);
  clearInterval(packageTimer);
  const sequence = ['space', ...Array(8).fill('download'), 'verify', 'check', 'unpack', 'unpack', 'done'];
  let step = 0;
  packageTimer = setInterval(() => {
    step++;
    packageJob.state = sequence[step];
    if (packageJob.state === 'download') packageJob.bytes = Math.min(total, packageJob.bytes + total / 8);
    if (packageJob.state !== 'done') return;
    clearInterval(packageTimer);
    if (pkg.kind === 'app' && pkg.title_id) {
      packageApps = [...packageApps.filter(a => a.title_id !== pkg.title_id), { title_id: pkg.title_id, id: pkg.id, version: pkg.version }];
      if (!packageHomebrew.includes(pkg.title_id)) packageHomebrew.push(pkg.title_id);
    }
    logs.push(`[PLDMGR] Package installed: ${pkg.name}`);
  }, 500);
  res.json({ ok: true });
});
app.get('/package_status', (req, res) => res.json(packageJob));
app.get('/package_installed', (req, res) => res.json({ apps: packageApps, homebrew: packageHomebrew, free_bytes: 612 * 1024 * MB }));
app.post('/package_remove', (req, res) => {
  const titleId = req.body?.title_id;
  if (!packageHomebrew.includes(titleId)) return res.json({ ok: false, message: 'Not installed' });
  packageApps = packageApps.filter(a => a.title_id !== titleId);
  packageHomebrew = packageHomebrew.filter(id => id !== titleId);
  logs.push(`[PLDMGR] Package removed: ${titleId}`);
  res.json({ ok: true });
});

app.post('/set_config', (req, res) => {
  console.log('Received Config:', req.body);
  logs.push(`[PLDMGR] Config updated: ${JSON.stringify(req.body)}`);
  res.send('OK');
});

app.post(/^\/loadpayload:(.*)/, (req, res) => {
  const path = req.params[0];
  logs.push(`[PLDMGR] Executing payload: ${path}`);
  res.send('OK');
});

app.post('/manage\\:delete', (req, res) => {
  const filename = req.query.filename;
  logs.push(`[PLDMGR] Deleted payload: ${filename}`);
  res.send('OK');
});

app.post('/manage\\:upload', (req, res) => {
  const filename = req.query.filename;
  logs.push(`[PLDMGR] Uploaded payload: ${filename}`);
  res.send('OK');
});

app.post('/abort', (req, res) => {
  logs.push(`[PLDMGR] Autoload sequence aborted by user`);
  autoloadStatus.remaining = -1;
  autoloadStatus.current = "IDLE";
  res.send('OK');
});

app.post('/autoload_clear', (req, res) => {
  logs.push(`[PLDMGR] Autoload status cleared`);
  autoloadStatus.done = 0;
  autoloadStatus.current = "IDLE";
  autoloadStatus.remaining = -1;
  res.send('OK');
});

app.post('/shutdown', (req, res) => {
  logs.push(`[PLDMGR] System shutdown requested`);
  res.send('Shutting down...');
  process.exit(0);
});

// SSE for logs
app.get('/processes_list', (req, res) => res.json({ processes: [
  { pid: 41, name: 'pldmgr.elf', memory: 12.4, is_daemon: true, title_id: '', title_name: '' },
  { pid: 52, name: 'ftpsrv.elf', memory: 3.1, is_daemon: true, title_id: '', title_name: '', ppid: 99, threads: 1, uptime: 7380, cpu_ms: 840, state: 'sleep', wchan: 'accept', port: 2121, listening: req.query.details === '1' ? true : null },
  { pid: 99, name: 'elfldr.elf', memory: 7.0, is_daemon: true, title_id: '', title_name: '', ppid: 71, threads: 2, uptime: 7400, cpu_ms: 12100, state: 'sleep', wchan: 'accept', port: 9021, listening: null },
  { pid: 58, name: 'shadowmountplus.elf', memory: 6.2, is_daemon: true, title_id: '', title_name: '' },
  { pid: 60, name: 'SceShellUI', memory: 410.2, is_daemon: false, title_id: 'NPXS40087', title_name: '' },
  { pid: 77, name: 'eboot.bin', memory: 5120.0, is_daemon: false, title_id: 'PPSA01234', title_name: 'Astro Demo Game' },
] }));
app.get('/history_list', (req, res) => res.json([]));
app.post('/process_kill', (req, res) => res.json({ ok: true }));
// "New" marks: in memory, first start like the PS5 (entries of the last seven days are new).
const isoSecond = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
let catalogSeen = { since: isoSecond(Date.now() - 7 * 86400000), seen: [] };
app.get('/catalog_seen', (req, res) => res.json(catalogSeen));
app.post('/catalog_seen_set', (req, res) => {
  const body = req.body || {};
  if (body.all === true) catalogSeen = { since: isoSecond(Date.now()), seen: [] };
  else if (Array.isArray(body.seen) && body.seen.every((k) => typeof k === 'string' && k)) catalogSeen = { ...catalogSeen, seen: [...new Set(body.seen)] };
  else return res.status(400).json({ ok: false, message: 'Invalid request' });
  res.json(catalogSeen);
});
// The mock has no downloaded update to restart into.
app.post('/self_update_restart', (req, res) => res.status(409).json({ ok: false, message: 'No newer Payload Manager is waiting' }));
app.get('/usb_move_check', (req, res) => res.json({
  status: 'ready', path: req.query.path, filename: path.basename(req.query.path || 'test.elf'),
  folder_exists: false, existing: null,
}));
app.post('/usb_move_perform', (req, res) => res.json({ ok: true, message: 'Mock import complete' }));

app.get('/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const sendLog = (data) => {
    res.write(`data: ${data}\n\n`);
  };

  // Send history
  logs.forEach(sendLog);

  // Poll for new logs
  let lastCount = logs.length;
  const interval = setInterval(() => {
    if (logs.length > lastCount) {
      for (let i = lastCount; i < logs.length; i++) {
        sendLog(logs[i]);
      }
      lastCount = logs.length;
    }
  }, 500);

  req.on('close', () => {
    clearInterval(interval);
  });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`\x1b[36m%s\x1b[0m`, `--- Payload Manager Mock Backend ---`);
  console.log(`Running at http://localhost:${PORT}`);
  console.log(`Proxy your Vite requests to this port to test the frontend locally.`);
});
