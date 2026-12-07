function githubReference(value) {
  if (typeof value !== 'string' || !value) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || !/^(www\.)?github\.com$/i.test(url.hostname)) return null;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const repo = `${parts[0]}/${parts[1].replace(/\.git$/, '')}`;
    const tag = parts[2] === 'releases' && ['download', 'tag'].includes(parts[3]) && parts[4]
      ? decodeURIComponent(parts[4]) : null;
    return { repo, tag };
  } catch { return null; }
}

// The actual download identifies the upstream repo/tag even when source is
// an old repository alias or the release tag differs from the display version.
// itsPLK's mirror re-hosts other projects' files under one release; its notes are not theirs.
function releaseReference(payload) {
  const all = [payload?.source_direct, payload?.url, payload?.source, payload?.repository, payload?.repo_url]
    .map(githubReference).filter(Boolean);
  const own = all.filter(ref => ref.repo.toLowerCase() !== 'itsplk/ps5-payloads-mirror');
  const refs = own.length ? own : all;
  return refs.find(ref => ref.tag) || refs[0] || null;
}

// A version as a release tag may spell it: as given, and with or without a leading "v".
function tagVariants(version) {
  const text = typeof version === 'string' ? version.trim() : '';
  return text ? [text, text.startsWith('v') ? text.slice(1) : `v${text}`] : [];
}

export function releaseCandidates(payload) {
  const reference = releaseReference(payload);
  if (!reference) return [];
  const tags = [reference.tag, ...tagVariants(payload.version)];
  return [...new Set(tags.filter(Boolean))].map(tag => ({
    tag,
    url: `https://api.github.com/repos/${reference.repo}/releases/tags/${encodeURIComponent(tag)}`,
  }));
}

export async function fetchReleaseNotes(payload, options = {}, transport = fetch) {
  for (const { url, tag } of releaseCandidates(payload)) {
    const response = await transport(url, { ...options, headers: { Accept: 'application/vnd.github+json' } });
    if (response.status === 404) continue;
    if (!response.ok) throw Error('Release details unavailable');
    const release = await response.json();
    if (release.tag_name !== tag) continue;
    return typeof release.body === 'string' ? release.body : '';
  }
  return '';
}

// The releases an update brings: from the offered release back to the installed one (exclusive),
// newest first, at most `limit`. One request; GitHub lists releases newest first.
// `fromTag` is the installed release's tag when GitHub still lists it (for a compare link).
export async function fetchReleasesSince(payload, installed, options = {}, transport = fetch, limit = 5) {
  const reference = releaseReference(payload);
  if (!reference) return null;
  const response = await transport(`https://api.github.com/repos/${reference.repo}/releases?per_page=30`,
    { ...options, headers: { Accept: 'application/vnd.github+json' } });
  if (!response.ok) throw Error('Release details unavailable');
  const list = (await response.json()).filter(release => release && !release.draft);
  const wanted = new Set(releaseCandidates(payload).map(candidate => candidate.tag));
  const start = list.findIndex(release => wanted.has(release.tag_name));
  const old = new Set(tagVariants(installed));
  const end = start < 0 ? -1 : list.findIndex((release, i) => i > start && old.has(release.tag_name));
  const releases = start < 0 ? [] : list.slice(start, Math.min(end < 0 ? start + 1 : end, start + limit));
  return {
    repo: reference.repo,
    fromTag: end < 0 ? null : list[end].tag_name,
    releases: releases.map(release => ({ tag: release.tag_name, date: release.published_at || null,
      body: typeof release.body === 'string' ? release.body : '' })),
  };
}

// Repository facts for the detail view (unauthenticated GitHub API: 60 requests/hour per IP).
export async function fetchRepoStats(repoUrl, options = {}, transport = fetch) {
  const reference = githubReference(repoUrl);
  if (!reference) return null;
  const response = await transport(`https://api.github.com/repos/${reference.repo}`,
    { ...options, headers: { Accept: 'application/vnd.github+json' } });
  if (!response.ok) return null;
  const repo = await response.json();
  return {
    stars: repo.stargazers_count ?? 0,
    forks: repo.forks_count ?? 0,
    issues: repo.open_issues_count ?? 0,
    pushedAt: repo.pushed_at || null,
    license: repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION' ? repo.license.spdx_id : null,
    archived: Boolean(repo.archived),
  };
}
