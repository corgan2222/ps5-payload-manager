import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDuration, formatSourceTag, parsePayloadName, getBaseName, cleanDisplayName, isSystemPayload } from '../src/utils/helpers.js';

test('formatSourceTag formats and truncates long source names with trailing ellipsis', () => {
  assert.equal(formatSourceTag('Homebrew Repo'), 'Homebrew Repo');
  assert.equal(formatSourceTag('My Source Of Payloads 2026'), 'My Source Of Payl...');
  assert.equal(formatSourceTag('Short', 10), 'Short');
  assert.equal(formatSourceTag('A Very Long Custom Name', 12), 'A Very Lo...');
  assert.equal(formatSourceTag(null), '');
  assert.equal(formatSourceTag(''), '');
});

test('getBaseName extracts clean normalized lowercase base names', () => {
  assert.equal(getBaseName('Elfldr.elf'), 'elfldr');
  assert.equal(getBaseName('elfldr.elf'), 'elfldr');
  assert.equal(getBaseName('elfldr_v0.26.elf'), 'elfldr');
  assert.equal(getBaseName('Klogsrv_V0.9.elf'), 'klogsrv');
  assert.equal(getBaseName('Klogsrv V0.9.elf'), 'klogsrv');
  assert.equal(getBaseName('klogsrv_v0.9.elf'), 'klogsrv');
  assert.equal(getBaseName('/data/pldmgr/zftpd_v1.5.0.elf'), 'zftpd');
  assert.equal(getBaseName('ps5debug-NG_1.3.0.elf'), 'ps5debug-ng');
  assert.equal(getBaseName('etaHEN-ps5.bin'), 'etahen');
  assert.equal(getBaseName(null), '');
  assert.equal(getBaseName(undefined), '');
  assert.equal(getBaseName(''), '');
});

test('parsePayloadName parses names and versions correctly including space-separated versions', () => {
  const r1 = parsePayloadName('/data/payloads/Klogsrv V0.9.elf');
  assert.equal(r1.displayName, 'Klogsrv');
  assert.equal(r1.version, 'V0.9');

  const r2 = parsePayloadName('/data/payloads/klogsrv_v0.9.elf');
  assert.equal(r2.displayName, 'klogsrv');
  assert.equal(r2.version, 'v0.9');

  const r3 = parsePayloadName('/data/payloads/Elfldr.elf');
  assert.equal(r3.displayName, 'Elfldr');
  assert.equal(r3.version, null);

  const r4 = parsePayloadName('!2500');
  assert.equal(r4.displayName, 'Delay (2.5s)');
  assert.equal(r4.isDelay, true);
  assert.equal(r4.delaySeconds, 2.5);
});

test('cleanDisplayName removes trailing duplicate versions matching version tag', () => {
  assert.equal(cleanDisplayName('Klogsrv V0.9', 'V0.9'), 'Klogsrv');
  assert.equal(cleanDisplayName('Klogsrv V0.9', 'v0.9'), 'Klogsrv');
  assert.equal(cleanDisplayName('Klogsrv 0.9', 'v0.9'), 'Klogsrv');
  assert.equal(cleanDisplayName('Klogsrv_v0.9', '0.9'), 'Klogsrv');
  assert.equal(cleanDisplayName('klogsrv-v0.9', 'v0.9'), 'klogsrv');
  assert.equal(cleanDisplayName('ps5debug-NG 1.3.0', '1.3.0'), 'ps5debug-NG');
  assert.equal(cleanDisplayName('klogsrv', 'v0.9'), 'klogsrv');
  assert.equal(cleanDisplayName('klogsrv', null), 'klogsrv');
  assert.equal(cleanDisplayName(null, 'v0.9'), '');
  assert.equal(cleanDisplayName(undefined, 'v0.9'), '');
});

test('isSystemPayload correctly identifies pldmgr and payload-manager binaries and variations', () => {
  assert.equal(isSystemPayload('pldmgr.elf'), true);
  assert.equal(isSystemPayload('pldmgr_v0.5.1.elf'), true);
  assert.equal(isSystemPayload('/data/pldmgr/payloads/repo/pldmgr@abcd1234/pldmgr_v0.6.0.elf'), true);
  assert.equal(isSystemPayload('payload-manager.elf'), true);
  assert.equal(isSystemPayload('payload-manager_v1.0.bin'), true);
  assert.equal(isSystemPayload('payload_manager.elf'), true);
  assert.equal(isSystemPayload('payload manager.elf'), true);
  assert.equal(isSystemPayload('payloadmanager.bin'), true);
  assert.equal(isSystemPayload('Payload Manager'), true);
  assert.equal(isSystemPayload('pldmgr'), true);
  assert.equal(isSystemPayload('etaHEN_2.5B.bin'), false);
  assert.equal(isSystemPayload('kstuff_v1.6.7.elf'), false);
  assert.equal(isSystemPayload(null), false);
  assert.equal(isSystemPayload(''), false);
});

test('pldmgr payloads are correctly filtered from repository payload lists', () => {
  const isPldmgrItem = (p) => {
    const idLower = (p.id || '').toLowerCase();
    const nameLower = (p.name || '').toLowerCase();
    return (
      isSystemPayload(p.filename) ||
      isSystemPayload(p.name) ||
      isSystemPayload(p.id) ||
      idLower === 'pldmgr' ||
      idLower === 'payload-manager' ||
      idLower === 'payload_manager' ||
      nameLower === 'pldmgr' ||
      nameLower === 'payload manager' ||
      nameLower === 'payload-manager' ||
      nameLower === 'payload_manager'
    );
  };

  const mockPayloads = [
    { id: 'pldmgr', name: 'Payload Manager', filename: 'pldmgr.elf' },
    { id: 'pldmgr', name: 'pldmgr', filename: 'pldmgr_v0.6.0.elf' },
    { id: 'custom-pldmgr', name: 'My pldmgr', filename: 'pldmgr.elf' },
    { id: 'custom-pldmgr-name', name: 'Payload Manager', filename: 'custom.elf' },
    { id: 'payload_manager', name: 'payload manager', filename: 'payload_manager.elf' },
    { id: 'kstuff', name: 'Kstuff', filename: 'kstuff.elf' },
    { id: 'etahen', name: 'etaHEN', filename: 'etahen.bin' },
  ];

  const filtered = mockPayloads.filter((p) => !isPldmgrItem(p));
  assert.equal(filtered.length, 2);
  assert.equal(filtered[0].id, 'kstuff');
  assert.equal(filtered[1].id, 'etahen');
});



test('repository visibility admits only the official self-update and retains system payload guards', async () => {
  const { isRepositoryPayloadVisible, OFFICIAL_REPOSITORY_URL: UPSTREAM_URL, SELF_UPDATE_REPOSITORY_URL: OFFICIAL_REPOSITORY_URL } = await import('../src/utils/payloadStatus.js');
  const payload = { id: 'pldmgr', name: 'pldmgr', filename: 'pldmgr_v0.6.0.elf' };
  assert.equal(isRepositoryPayloadVisible(payload, OFFICIAL_REPOSITORY_URL), true);
  // PLDMGR-NG: upstream's own "pldmgr" entry is not its self-update.
  for (const url of [UPSTREAM_URL, 'https://custom.invalid', `${OFFICIAL_REPOSITORY_URL}?custom=1`, `${OFFICIAL_REPOSITORY_URL}.evil`]) {
    assert.equal(isRepositoryPayloadVisible(payload, url), false);
  }
  assert.equal(isRepositoryPayloadVisible({ id: 'tool', filename: 'payload-manager.elf' }, OFFICIAL_REPOSITORY_URL), false);
  assert.equal(isSystemPayload(payload.filename), true);
});

test('formatDuration keeps the two largest units', () => {
  assert.equal(formatDuration(0), '0s');
  assert.equal(formatDuration(59.9), '59s');
  assert.equal(formatDuration(190), '3m 10s');
  assert.equal(formatDuration(7380), '2h 03m');
  assert.equal(formatDuration(100000), '1d 3h');
  assert.equal(formatDuration(-5), '0s');
});
