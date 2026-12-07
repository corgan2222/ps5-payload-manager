import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseCandidates, fetchReleaseNotes, fetchReleasesSince, fetchRepoStats } from '../src/utils/releaseNotes.js';

test('release lookup follows the catalog artifact tag and repository, including encoded tags', () => {
  const candidates = releaseCandidates({ version: '1.7beta5-fix1', source: 'https://github.com/old/alias/releases',
    source_direct: 'https://github.com/owner/payload/releases/download/release%2F1.7beta5-fix1/payload.elf' });
  assert.deepEqual(candidates.map(candidate => candidate.tag), ['release/1.7beta5-fix1', '1.7beta5-fix1', 'v1.7beta5-fix1']);
  assert.equal(candidates[0].url, 'https://api.github.com/repos/owner/payload/releases/tags/release%2F1.7beta5-fix1');
  assert.ok(candidates.every(candidate => !candidate.url.includes('/latest')));
});

test('version-only lookup handles optional v prefixes without choosing the newest release', async () => {
  const requests = [];
  const notes = await fetchReleaseNotes({ version: '1.2', source: 'https://github.com/owner/repo/releases' }, {}, async url => {
    requests.push(url);
    return url.endsWith('/1.2') ? { status: 404 } : { ok: true, json: async () => ({ tag_name: 'v1.2', body: '**Catalog version**' }) };
  });
  assert.equal(notes, '**Catalog version**');
  assert.deepEqual(requests.map(url => url.split('/').pop()), ['1.2', 'v1.2']);
});

test('a payload re-hosted by the mirror takes its project repository, not the mirror release', () => {
  const candidates = releaseCandidates({ version: '1.7beta12', source: 'https://github.com/drakmor/ShadowMountPlus/releases',
    url: 'https://github.com/itsPLK/ps5-payloads-mirror/releases/download/payloads-mirror/ShadowMountPlus_1.7beta12.elf' });
  assert.deepEqual(candidates.map(c => c.tag), ['1.7beta12', 'v1.7beta12']);
  assert.ok(candidates.every(c => c.url.includes('/repos/drakmor/ShadowMountPlus/')));
  // Only the mirror known: it is still used.
  assert.equal(releaseCandidates({ version: '1', url: 'https://github.com/itsPLK/ps5-payloads-mirror/releases/download/payloads-mirror/x.elf' })[0].tag,
    'payloads-mirror');
});

test('unsupported sources or missing version/tag do not make arbitrary release requests', () => {
  for (const payload of [null, {}, { version: '1', source: 'https://git.example.com/owner/repo' },
    { version: '1', source: 'https://github.com.evil.test/owner/repo' }, { source: 'https://github.com/owner/repo' }]) {
    assert.deepEqual(releaseCandidates(payload), []);
  }
});

test('release failures, empty notes, cancellation and mismatched tags stay scoped to the selected release', async () => {
  const payload = { release_notes: 'Stale mirror notes', version: 'v1', source: 'https://github.com/owner/repo' };
  await assert.rejects(fetchReleaseNotes(payload, {}, async () => ({ status: 403 })), /unavailable/);
  assert.equal(await fetchReleaseNotes(payload, {}, async () => ({ status: 404 })), '');
  assert.equal(await fetchReleaseNotes(payload, {}, async () => ({ ok: true, json: async () => ({ tag_name: 'v9', body: 'wrong version' }) })), '');
  assert.equal(await fetchReleaseNotes(payload, {}, async () => ({ ok: true, json: async () => ({ tag_name: 'v1', body: null }) })), '');
  const controller = new AbortController(); controller.abort();
  await assert.rejects(fetchReleaseNotes(payload, { signal: controller.signal }, async (_, options) => {
    assert.equal(options.signal, controller.signal);
    options.signal.throwIfAborted();
  }), { name: 'AbortError' });
});

test('repository stats come from the GitHub repo API and ignore non-GitHub sources', async () => {
  const requests = [];
  const stats = await fetchRepoStats('https://github.com/owner/repo/releases', {}, async url => {
    requests.push(url);
    return { ok: true, json: async () => ({ stargazers_count: 5, forks_count: 2, open_issues_count: 1,
      pushed_at: '2026-01-02T00:00:00Z', license: { spdx_id: 'NOASSERTION' }, archived: true }) };
  });
  assert.deepEqual(requests, ['https://api.github.com/repos/owner/repo']);
  assert.deepEqual(stats, { stars: 5, forks: 2, issues: 1, pushedAt: '2026-01-02T00:00:00Z', license: null, archived: true });
  assert.equal(await fetchRepoStats('https://example.com/x', {}, async () => assert.fail()), null);
  assert.equal(await fetchRepoStats('https://github.com/o/r', {}, async () => ({ ok: false })), null);
});

test('releases since the installed version: newest first, up to the installed one, capped', async () => {
  const list = [
    { tag_name: 'v1.5', draft: true, body: 'draft' },
    { tag_name: 'v1.4', published_at: '2026-12-04T00:00:00Z', body: 'four' },
    { tag_name: 'v1.3', published_at: '2026-12-03T00:00:00Z', body: null },
    { tag_name: 'v1.2', published_at: '2026-12-02T00:00:00Z', body: 'two' },
    { tag_name: 'v1.1', published_at: '2026-12-01T00:00:00Z', body: 'one' },
  ];
  const requests = [];
  const transport = async url => { requests.push(url); return { ok: true, json: async () => list }; };
  const payload = { version: 'v1.4', source: 'https://github.com/owner/repo/releases' };
  const since = await fetchReleasesSince(payload, '1.1', {}, transport);
  assert.deepEqual(requests, ['https://api.github.com/repos/owner/repo/releases?per_page=30']);
  assert.equal(since.repo, 'owner/repo');
  assert.equal(since.fromTag, 'v1.1');
  assert.deepEqual(since.releases.map(r => [r.tag, r.body]), [['v1.4', 'four'], ['v1.3', ''], ['v1.2', 'two']]);
  assert.deepEqual((await fetchReleasesSince(payload, '1.1', {}, transport, 2)).releases.map(r => r.tag), ['v1.4', 'v1.3']);
  // Installed version unknown or no longer listed: only the offered release.
  const unknown = await fetchReleasesSince(payload, '0.9', {}, transport);
  assert.deepEqual([unknown.fromTag, unknown.releases.map(r => r.tag)], [null, ['v1.4']]);
  // Offered release not listed: nothing to show; not a GitHub payload: null; errors surface.
  assert.deepEqual((await fetchReleasesSince({ ...payload, version: 'v2' }, '1.1', {}, transport)).releases, []);
  assert.equal(await fetchReleasesSince({ version: '1' }, '0', {}, transport), null);
  await assert.rejects(fetchReleasesSince(payload, '1.1', {}, async () => ({ ok: false })), /unavailable/);
});
