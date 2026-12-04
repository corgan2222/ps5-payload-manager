import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchShadowMountJob, formatBytes, formatClock } from '../src/utils/externalInstall.js';

const reply = (body, ok = true) => async () => ({ ok, json: async () => body });

test('an active ShadowMountPlus job is summarized; idle, failed or offline means none', async () => {
  const job = await fetchShadowMountJob('ps5', reply({
    status: 0, active: true, operation: 'install', title_name: 'PPSA03671 Marvels Wolverine.ffpfsc',
    total_bytes: 1000, processed_bytes: 250, speed_bytes_per_second: 50, progress_percent: 25,
  }));
  assert.deepEqual(job, { operation: 'install', title: 'PPSA03671 Marvels Wolverine.ffpfsc', percent: 25,
    processed: 250, total: 1000, speed: 50, remainingSeconds: 15 });
  assert.equal(await fetchShadowMountJob('ps5', reply({ status: 0, active: false })), null);
  assert.equal(await fetchShadowMountJob('ps5', reply({ status: 3, active: true })), null);
  assert.equal(await fetchShadowMountJob('ps5', reply({}, false)), null);
});

test('byte sizes use binary units', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(3644850176), '3.4 GiB');
  assert.equal(formatBytes(111632449536), '104 GiB');
  assert.equal(formatClock(3836), '1:03:56');
  assert.equal(formatClock(425), '7:05');
});
