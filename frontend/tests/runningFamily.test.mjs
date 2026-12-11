import test from 'node:test';
import assert from 'node:assert/strict';
import { runningPayloads, runningCards } from '../src/utils/processPayload.js';

// Names as a PS5 reports them: the official catalog installs "kstuff-ng_v1.04.elf" and
// "kstuff-lite_v1.11.elf", both run as "kstuff.elf", and a USB stick holds two more builds.
const items = [
  { key: 'repo/kstuff-lite@a', path: '/data/pldmgr/payloads/repo/kstuff-lite@a/kstuff-lite_v1.11.elf', filename: 'kstuff-lite_v1.11.elf' },
  { key: 'repo/kstuff-ng@a', path: '/data/pldmgr/payloads/repo/kstuff-ng@a/kstuff-ng_v1.04.elf', filename: 'kstuff-ng_v1.04.elf' },
  { key: '/mnt/usb0/kstuff-1.15-dr-test3-stable.elf', path: '/mnt/usb0/kstuff-1.15-dr-test3-stable.elf', filename: 'kstuff-1.15-dr-test3-stable.elf', isUsb: true },
  { key: '/mnt/usb0/kstuff-ng_1.03.elf', path: '/mnt/usb0/kstuff-ng_1.03.elf', filename: 'kstuff-ng_1.03.elf', isUsb: true },
  { key: 'local/auto-baseps5', path: '/data/pldmgr/payloads/local/auto-baseps5/auto-baseps5.elf', filename: 'auto-baseps5.elf' },
];
const entries = items.map((d) => ({ filename: d.filename, name: d.filename }));
const proc = (name) => ({ name, pid: 89, ppid: 1, is_daemon: true, start: 1 });

test('a process that names a family goes to the member in the autoload sequence', () => {
  for (const history of [[], ['/mnt/usb0/kstuff-1.15-dr-test3-stable.elf']]) {
    const running = runningPayloads([proc('kstuff.elf')], entries, history);
    const cards = runningCards(items, running, history, ['repo/kstuff-ng@a']);
    assert.deepEqual([...cards.keys()], ['repo/kstuff-ng@a'], `history ${history.length}`);
  }
});

test('without an autoload member the old order holds', () => {
  const history = ['/mnt/usb0/kstuff-1.15-dr-test3-stable.elf'];
  const running = runningPayloads([proc('kstuff.elf')], entries, history);
  assert.deepEqual([...runningCards(items, running, history, []).keys()], ['/mnt/usb0/kstuff-1.15-dr-test3-stable.elf']);
});
