import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveProcessPayload, payloadPort, portHref, runningPayloads, runningCards, norm, webCandidates, webInterfaces, portByTitle, assignPorts, declaredProcessOwner } from '../src/utils/processPayload.js';

const entries = [
  { name: 'ftpsrv', filename: 'ftpsrv_v0.20.elf' },
  { name: 'ftpsrv (drakmor)', filename: 'ftpsrv-drakmor_1.16-ng-stable.elf' },
  { name: 'OnionHEN', filename: 'onionHEN_v1.0.0-beta2.elf' },
  { name: 'kstuff', filename: 'kstuff.elf' },
  { name: 'kstuff-lite', filename: 'kstuff-lite_1.0.elf' },
];

test('helper processes resolve to their payload by an unambiguous first-word prefix', () => {
  assert.equal(resolveProcessPayload('onion_daemon.elf', entries).name, 'OnionHEN');
  assert.equal(resolveProcessPayload('onion_elfldr.elf', entries).name, 'OnionHEN');
  assert.equal(resolveProcessPayload('kstuff.elf', entries).name, 'kstuff');
  assert.equal(resolveProcessPayload('kstuff_helper.elf', entries), null, 'two kstuff variants: ambiguous');
  assert.equal(resolveProcessPayload('abc_x.elf', entries), null, 'short words never prefix-match');
  assert.equal(resolveProcessPayload('SceShellUI', entries), null);
});

test('launch history wins over the catalog and works without a catalog entry', () => {
  const history = ['/data/pldmgr/payloads/repo/ftpsrv-drakmor@e8/ftpsrv-drakmor_1.16-ng-stable.elf', '/mnt/usb0/my_tool-1.2.elf'];
  assert.equal(resolveProcessPayload('ftpsrv.elf', entries, history).name, 'ftpsrv (drakmor)');
  assert.equal(resolveProcessPayload('ftpsrv.elf', entries).name, 'ftpsrv');
  assert.deepEqual(resolveProcessPayload('my_tool.elf', entries, history), { payload: null, file: 'my_tool-1.2.elf', name: 'my tool' });
});

test('ports come from the backend, else from the description; the loader port is never a link', () => {
  assert.equal(payloadPort({ port: 2121 }, null), 2121);
  assert.equal(payloadPort({ port: 0 }, { port: 10101, description: 'on port 80' }), 10101);
  assert.equal(payloadPort({ port: 0 }, { description: 'A web server that accepts connections on port 8080' }), 8080);
  assert.equal(payloadPort({ port: 0 }, { description: 'supports 4 ports' }), 0);
  assert.equal(portHref(2121, 'ps5'), 'ftp://ps5:2121');
  assert.equal(portHref(8080, 'ps5'), 'http://ps5:8080');
  assert.equal(portHref(9021, 'ps5'), null);
  assert.equal(portHref(53, 'ps5'), null);
});

test('web candidates: one per http port, daemons only, no ftp, telnet, DNS or loader', () => {
  const processes = [
    { pid: 1, name: 'shadowmountplus.elf', is_daemon: true, port: 0 },
    { pid: 2, name: 'smp_helper.elf', is_daemon: true, port: 0 },
    { pid: 3, name: 'ftpsrv.elf', is_daemon: true, port: 2121 },
    { pid: 4, name: 'nanodns.elf', is_daemon: true, port: 0 },
    { pid: 5, name: 'elfldr.elf', is_daemon: true, port: 9021 },
    { pid: 6, name: 'SceShellUI', is_daemon: false, port: 0 },
    { pid: 7, name: 'ps5upload.elf', is_daemon: true, port: 0 },
  ];
  const ports = { 'shadowmountplus.elf': 10101, 'smp_helper.elf': 10101, 'nanodns.elf': 53, 'SceShellUI': 80, 'ps5upload.elf': 9120 };
  const describe = (p) => ({ label: p.name.replace('.elf', ''), payload: ports[p.name] ? { port: ports[p.name] } : null });
  assert.deepEqual(webCandidates(processes, describe, 'ps5').map((w) => [w.port, w.name, w.url]), [
    [9120, 'ps5upload', 'http://ps5:9120'],
    [10101, 'shadowmountplus', 'http://ps5:10101'],
  ]);
});

test('running payloads group helper processes under the payload file that was launched', () => {
  const processes = [
    { pid: 1, name: 'onion_daemon.elf', is_daemon: true, port: 0 },
    { pid: 2, name: 'onion_util.elf', is_daemon: true, port: 0 },
    { pid: 3, name: 'ftpsrv.elf', is_daemon: true, port: 2121 },
    { pid: 4, name: 'SceShellUI', is_daemon: false, port: 0 },
  ];
  const running = runningPayloads(processes, entries);
  assert.deepEqual(running.get(norm('OnionHEN.elf')).pids, [1, 2]);
  assert.equal(running.get(norm('ftpsrv_v0.19.elf')).port, 2121);
  assert.equal(running.size, 2);
});

test('only one card per running payload: last launched, else installed before USB', () => {
  const running = new Map([[norm('shadowmountplus.elf'), { pids: [7] }]]);
  const items = [
    { key: '/mnt/usb0/shadowmountplus.elf', path: '/mnt/usb0/shadowmountplus.elf', filename: 'shadowmountplus.elf', isUsb: true },
    { key: 'repo/shadowmountplus@x', path: '/data/p/ShadowMountPlus_1.7beta12.elf', filename: 'ShadowMountPlus_1.7beta12.elf' },
    { key: 'local/shadowmountplus', path: '/data/l/shadowmountplus.elf', filename: 'shadowmountplus.elf' },
    { key: 'repo/ftpsrv@x', path: '/data/p/ftpsrv.elf', filename: 'ftpsrv.elf' },
  ];
  assert.deepEqual([...runningCards(items, running).keys()], ['repo/shadowmountplus@x']);
  // An installed copy wins over a USB file launched more recently; the history only decides between equals.
  assert.deepEqual([...runningCards(items, running, ['repo/ftpsrv@x', '/mnt/usb0/shadowmountplus.elf']).keys()], ['repo/shadowmountplus@x']);
  assert.deepEqual([...runningCards(items, running, ['local/shadowmountplus']).keys()], ['local/shadowmountplus']);
});

test('kstuff.elf runs: the installed copy in the autoload sequence wins over a USB file of the same base name', () => {
  const running = new Map([[norm('kstuff.elf'), { pids: [9], names: ['kstuff.elf'], file: 'kstuff-1.15-dr-test3-stable.elf' }]]);
  const items = [
    { key: '/mnt/usb0/kstuff-1.15-dr-test3-stable.elf', path: '/mnt/usb0/kstuff-1.15-dr-test3-stable.elf', filename: 'kstuff-1.15-dr-test3-stable.elf', isUsb: true },
    { key: 'repo/kstuff-lite@x', path: '/data/p/kstuff-lite/kstuff.elf', filename: 'kstuff.elf' },
    { key: 'repo/kstuff-ng@x', path: '/data/p/kstuff-ng/kstuff.elf', filename: 'kstuff.elf' },
  ];
  // The USB file was launched last, kstuff-ng is in the autoload list.
  const history = ['/mnt/usb0/kstuff-1.15-dr-test3-stable.elf', 'repo/kstuff-lite@x'];
  assert.deepEqual([...runningCards(items, running, history, ['repo/kstuff-ng@x']).keys()], ['repo/kstuff-ng@x']);
  assert.deepEqual([...runningCards(items, running, history).keys()], ['repo/kstuff-lite@x']);
  // Only the file Payload Manager itself sent for this process beats the autoload sequence.
  const sent = new Map([[norm('kstuff.elf'), { pids: [9], launched: true, file: 'kstuff-1.15-dr-test3-stable.elf' }]]);
  assert.deepEqual([...runningCards(items, sent, history, ['repo/kstuff-ng@x']).keys()], ['/mnt/usb0/kstuff-1.15-dr-test3-stable.elf']);
});

test('PS5 state: kstuff.elf runs, kstuff-ng_v1.04.elf is installed and in the autoload list, two USB kstuff files', () => {
  const ng = { id: 'kstuff-ng', name: 'kstuff-ng', filename: 'kstuff.elf', version: 'v1.04' };
  const lite = { id: 'kstuff-lite', name: 'kstuff-lite', filename: 'kstuff.elf', version: 'v1.11' };
  const catalog = [ng, lite];
  const items = [
    { key: 'repo/kstuff-ng@e8cce5d1', slot: 'repo/kstuff-ng@e8cce5d1', path: '/data/pldmgr/payloads/repo/kstuff-ng@e8cce5d1/kstuff-ng_v1.04.elf', filename: 'kstuff-ng_v1.04.elf', kind: 'repo', id: 'kstuff-ng' },
    { key: '/mnt/usb0/kstuff-1.15-dr-test3-stable.elf', path: '/mnt/usb0/kstuff-1.15-dr-test3-stable.elf', filename: 'kstuff-1.15-dr-test3-stable.elf', isUsb: true },
    { key: '/mnt/usb0/kstuff-ng_1.03.elf', path: '/mnt/usb0/kstuff-ng_1.03.elf', filename: 'kstuff-ng_1.03.elf', isUsb: true },
  ];
  const entryOf = (d) => (d.kind === 'repo' ? catalog.find((e) => e.id === d.id) : d.filename.startsWith('kstuff-1.15') ? lite : null);
  // No launch record; the USB file was started once, long ago, so the name resolves to it first.
  const history = ['/mnt/usb0/kstuff-1.15-dr-test3-stable.elf'];
  const running = runningPayloads([{ pid: 9, name: 'kstuff.elf', is_daemon: true, ppid: 1 }], catalog, history);
  const cards = runningCards(items, running, history, ['repo/kstuff-ng@e8cce5d1'], entryOf);
  assert.deepEqual([...cards.keys()], ['repo/kstuff-ng@e8cce5d1']);
  // Not in the autoload list: still the installed copy before the USB files.
  assert.deepEqual([...runningCards(items, running, history, [], entryOf).keys()], ['repo/kstuff-ng@e8cce5d1']);
});

test('several entries declare a process name: the one in the autoload sequence started it, else neutral', () => {
  const custom = { id: 'ps5-mvfg-custom', name: 'ps5-mvfg custom (for Free Radio FM)', filename: 'auto-mvfg120_custom_0.10.elf', process_names: ['auto-ps5-mvfg.elf', 'ps5-mvfg.elf'] };
  const upstream = { id: 'ps5-mvfg-auto-mvfg120', name: 'ps5-mvfg (auto-mvfg120.elf)', filename: 'auto-mvfg120.elf', process_names: ['auto-ps5-mvfg.elf', 'ps5-mvfg.elf'] };
  const procs = [{ pid: 1, name: 'auto-ps5-mvfg.elf', is_daemon: true }, { pid: 2, name: 'ps5-mvfg.elf', is_daemon: true }];
  const items = [{ key: 'repo/ps5-mvfg-custom@x', filename: custom.filename, kind: 'repo', id: custom.id },
    { key: 'repo/ps5-mvfg-auto-mvfg120@x', filename: upstream.filename, kind: 'repo', id: upstream.id }];
  const entryOf = (d) => [custom, upstream].find((e) => e.id === d.id);
  // Exactly one in the sequence: both processes belong to it.
  let run = runningPayloads(procs, [custom, upstream], [], declaredProcessOwner([custom, upstream], (e) => e.id === custom.id));
  assert.deepEqual(run.get(norm(custom.filename)).names, ['auto-ps5-mvfg.elf', 'ps5-mvfg.elf']);
  assert.deepEqual([...runningCards(items, run, [], ['repo/ps5-mvfg-custom@x'], entryOf).keys()], ['repo/ps5-mvfg-custom@x']);
  // None or both in it: neutral, the process cards name both, no installed card is marked.
  for (const inSequence of [() => false, () => true]) {
    run = runningPayloads(procs, [custom, upstream], [], declaredProcessOwner([custom, upstream], inSequence));
    assert.ok(!run.has(norm(custom.filename)) && !run.has(norm(upstream.filename)));
    assert.deepEqual(run.get(norm('ps5-mvfg.elf')).candidates, [custom.name, upstream.name]);
    assert.equal(runningCards(items, run, [], [], entryOf).size, 0);
  }
});

test('a foreign process never gets the own port of Payload Manager', () => {
  const ports = [{ port: 8084, title: 'Payload Manager - NG - v0.7.6 - by PLK' }, { port: 9797, title: 'Home Screen Manager' }];
  // Two payload.elf processes: "payload" is the start of the manager's page title.
  const running = new Map([[norm('payload.elf'), { pids: [5, 6], names: ['payload.elf', 'payload.elf'], port: 0 }],
    ['homescreenmanager', { pids: [7], names: ['HomeScreenManager'], port: 0 }],
    ['other', { pids: [8], names: ['other.elf'], port: 8084 }],
    ['pldmgr', { pids: [1], names: ['pldmgr.elf'], port: 8084 }]]);
  assignPorts(running, ports, 8084);
  assert.equal(running.get(norm('payload.elf')).port, 0);
  assert.equal(running.get('homescreenmanager').port, 9797);
  assert.equal(running.get('other').port, 0, 'a port from elsewhere is dropped too');
  assert.equal(running.get('pldmgr').port, 8084, 'the manager keeps its own');
  assert.equal(portByTitle(['payload.elf'], ports), 8084, 'without ownPort the old match is reproduced');
});

test('web interfaces: scanned ports named by a known payload, else by the page title, else by the port', () => {
  const ports = [{ port: 9797, title: 'Home Screen Manager' }, { port: 10101, title: '' }, { port: 7000, title: '' },
    { port: 2121, title: 'ftp?' }, { port: 'x' }];
  // 9180: a running payload with a known web port the port search did not report. 9021: never a link.
  const candidates = [{ port: 10101, name: 'ShadowMountPlus', payload: { icon: 'i' } },
    { port: 9180, name: 'Free Radio FM', payload: { icon: 'r' } }, { port: 9021, name: 'elfldr', payload: null }];
  assert.deepEqual(webInterfaces(ports, candidates, 'ps5').map((w) => [w.port, w.name, w.url, Boolean(w.payload)]), [
    [9797, 'Home Screen Manager', 'http://ps5:9797', false],
    [10101, 'ShadowMountPlus', 'http://ps5:10101', true],
    [7000, 'Port 7000', 'http://ps5:7000', false],
    [9180, 'Free Radio FM', 'http://ps5:9180', true],
  ]);
});

test('port by title: a running payload without a known port finds its page by name', () => {
  const ports = [{ port: 8084, title: 'Payload Manager - NG' }, { port: 9797, title: 'Home Screen Manager' }, { port: 10101, title: 'ShadowMount+ Library' }];
  assert.equal(portByTitle(['HomeScreenManager'], ports), 9797);
  assert.equal(portByTitle(['homescreen.elf'], ports), 9797);
  assert.equal(portByTitle(['shadowmountplus.elf'], ports), 0);
  assert.equal(portByTitle(['home.elf'], ports), 0);
  assert.equal(portByTitle([], ports), 0);
});
