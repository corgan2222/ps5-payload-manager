import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveProcessPayload, payloadPort, portHref, runningPayloads, runningCards, norm, webCandidates, webInterfaces, portByTitle } from '../src/utils/processPayload.js';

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
  assert.deepEqual([...runningCards(items, running, ['repo/ftpsrv@x', '/mnt/usb0/shadowmountplus.elf']).keys()], ['/mnt/usb0/shadowmountplus.elf']);
});

test('web interfaces: scanned ports named by a known payload, else by the page title, else by the port', () => {
  const ports = [{ port: 9797, title: 'Home Screen Manager' }, { port: 10101, title: '' }, { port: 7000, title: '' },
    { port: 2121, title: 'ftp?' }, { port: 'x' }];
  const candidates = [{ port: 10101, name: 'ShadowMountPlus', payload: { icon: 'i' } }];
  assert.deepEqual(webInterfaces(ports, candidates, 'ps5').map((w) => [w.port, w.name, w.url, Boolean(w.payload)]), [
    [9797, 'Home Screen Manager', 'http://ps5:9797', false],
    [10101, 'ShadowMountPlus', 'http://ps5:10101', true],
    [7000, 'Port 7000', 'http://ps5:7000', false],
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
