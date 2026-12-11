/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { slug, compareVersions } from '../utils/versions';
import { getBaseName } from '../utils/helpers';
import { createRepositoryIconCache } from '../utils/repositoryIcons';
import { normalizeUrl } from '../utils/payloadStatus';

import { apiFetch, mutationFetch } from '../utils/mutationRequest';

const RepositoryContext = createContext();

export const useRepository = () => useContext(RepositoryContext);

export const RepositoryProvider = ({ children }) => {
  const [iconCache] = useState(() => createRepositoryIconCache(apiFetch));
  const [repoData, setRepoData] = useState(() => iconCache.restore());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const requestGeneration = useRef(0);

  const fetchRemote = useCallback(async (force = false) => {
    const generation = ++requestGeneration.current;
    setLoading(true);
    setError(false);
    try {
      const endpoint = force ? '/repository_refresh' : '/repository_payloads';
      const res = await (force ? mutationFetch(endpoint) : apiFetch(endpoint));
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (generation !== requestGeneration.current) return;

      const hydrated = await iconCache.hydrate(data);
      if (generation === requestGeneration.current) {
        iconCache.remember(data);
        setRepoData(hydrated);
      }
    } catch (err) {
      console.error(err);
      if (generation === requestGeneration.current) {
        setError(true);
        setRepoData(previous => previous || { sources: [] });
      }
    } finally {
      if (generation === requestGeneration.current) setLoading(false);
    }
  }, [iconCache]);

  const clearCache = useCallback(async () => {
    const response = await mutationFetch('/repository_cache_clear');
    if (!response.ok) throw Error('Repository cache could not be cleared');
    requestGeneration.current++;
    iconCache.clear();
    setRepoData({ sources: [] });
    await fetchRemote();
  }, [fetchRemote, iconCache]);

  // Fetch once on mount
  useEffect(() => {
    // Show the saved catalog immediately, but always refresh it on opening.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchRemote();
  }, [fetchRemote]);

  // A list that could not be loaded is retried by Payload Manager about once a minute.
  // While one fails, ask the small /repository_status every 30 s and reload the lists
  // once a retry succeeded; the full list is not fetched again until then.
  const failing = useMemo(
    () => (repoData?.sources || []).filter((src) => src.error).map((src) => `${src.id}:${src.last_update || 0}`).join(','),
    [repoData]
  );
  const [retryTimes, setRetryTimes] = useState({});
  useEffect(() => {
    if (!failing) return undefined;
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const res = await apiFetch('/repository_status');
        const data = res.ok ? await res.json() : null;
        if (stopped || !Array.isArray(data?.sources)) return;
        const known = new Map((repoData?.sources || []).map((src) => [src.id, src]));
        const recovered = data.sources.some((st) => {
          const src = known.get(st.id);
          return src && src.error && (!st.error || (st.last_update || 0) !== (src.last_update || 0));
        });
        if (recovered) fetchRemote();
        else {
          const next = Object.fromEntries(data.sources.map((st) => [st.id, st.retry_at || 0]));
          // Same times: keep the object, so the lists are not rebuilt for nothing.
          setRetryTimes((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
        }
      } catch { /* keep the shown state; the next tick asks again */ }
    }, 30000);
    return () => { stopped = true; clearInterval(timer); };
  }, [failing, repoData, fetchRemote]);

  // Normalized sources list
  const sources = useMemo(() => {
    if (!repoData) return [];
    if (Array.isArray(repoData.sources)) {
      // Payloads without an icon borrow one from another catalog listing the same
      // GitHub repository, else show the owner's GitHub avatar (as GitHub sources do).
      const repoOf = (p) => (/github\.com\/([^/]+)\/([^/#?]+)/i.exec(p.source || p.source_direct || p.url || '') || []).slice(1, 3);
      const iconByRepo = new Map();
      for (const src of repoData.sources) for (const p of src.payloads || []) {
        const [owner, repo] = repoOf(p);
        if (p.icon && owner && !iconByRepo.has(`${owner}/${repo}`.toLowerCase())) iconByRepo.set(`${owner}/${repo}`.toLowerCase(), p.icon);
      }
      const iconOf = (p) => {
        if (p.icon) return p.icon;
        const [owner, repo] = repoOf(p);
        if (!owner) return null;
        return iconByRepo.get(`${owner}/${repo}`.toLowerCase()) || `https://avatars.githubusercontent.com/${encodeURIComponent(owner)}?s=96`;
      };
      // A catalog without a "port" for a payload borrows it from another catalog listing the same file of
      // the same repository. Per file, not per repository: one repository can ship several payloads, and
      // the port of one is not the port of the others.
      const portByFile = new Map();
      const starsByRepo = new Map(); // same borrowing for GitHub stars
      const starsById = new Map(); // for entries hosted outside GitHub: the same payload id in another catalog
      // ... and for the firmware range, per file: one repository can ship builds for different firmware
      const fwByFile = new Map();
      const fileKey = (p) => `${repoOf(p).join('/').toLowerCase()}|${getBaseName(p.filename)}`;
      for (const src of repoData.sources) for (const p of src.payloads || []) {
        const key = repoOf(p).join('/').toLowerCase();
        if (p.port > 0 && key && !portByFile.has(fileKey(p))) portByFile.set(fileKey(p), p.port);
        if (p.stars >= 0 && key && !starsByRepo.has(key)) starsByRepo.set(key, p.stars);
        if (p.stars >= 0 && p.id && !starsById.has(p.id)) starsById.set(p.id, p.stars);
        if ((p.fw_min > 0 || p.fw_max > 0) && key && !fwByFile.has(fileKey(p))) fwByFile.set(fileKey(p), p);
      }
      return repoData.sources.map((src) => ({
        id: src.id || src.url,
        name: src.name || 'Repository',
        url: src.url || '',
        last_update: src.last_update || 0,
        // When the list's content last changed, as the catalog says (ISO 8601); '' when it does not say.
        updated: typeof src.updated === 'string' ? src.updated : '',
        error: src.error || null,
        // Cached list shown while its download fails, and when Payload Manager tries again.
        stale: Boolean(src.error && src.stale),
        retry_at: src.error ? (retryTimes[src.id || src.url] || src.retry_at || 0) : 0,
        payloads: Array.isArray(src.payloads)
          ? src.payloads.map((p) => ({
              ...p,
              id: p.id || slug(p.name || p.filename),
              icon: iconOf(p),
              port: p.port > 0 ? p.port : (repoOf(p).length && portByFile.get(fileKey(p))) || 0,
              stars: p.stars >= 0 ? p.stars : starsByRepo.get(repoOf(p).join('/').toLowerCase()) ?? (repoOf(p).length ? -1 : starsById.get(p.id) ?? -1),
              fw_min: p.fw_min > 0 || p.fw_max > 0 ? p.fw_min : fwByFile.get(fileKey(p))?.fw_min || 0,
              fw_max: p.fw_min > 0 || p.fw_max > 0 ? p.fw_max : fwByFile.get(fileKey(p))?.fw_max || 0,
            }))
          : [],
      }));
    }
    // Backward compatibility with bare array or single payloads array
    const rawList = Array.isArray(repoData)
      ? repoData
      : Array.isArray(repoData.payloads)
      ? repoData.payloads
      : repoData.payloads && Array.isArray(repoData.payloads.payloads)
      ? repoData.payloads.payloads
      : [];

    return [
      {
        id: 'default',
        name: repoData.name || 'Default Repository',
        url: repoData.repo_url || '',
        last_update: repoData.last_update || 0,
        error: null,
        payloads: rawList.map((p) => ({
          ...p,
          id: p.id || slug(p.name || p.filename),
        })),
      },
    ];
  }, [repoData, retryTimes]);

  // Index by source_url -> id -> entry
  const repoIndex = useMemo(() => {
    const map = new Map(); // normalized_url -> Map(id -> entry)

    for (const src of sources) {
      const nUrl = normalizeUrl(src.url);
      let srcMap = map.get(nUrl);
      if (!srcMap) {
        srcMap = new Map();
        map.set(nUrl, srcMap);
      }
      for (const p of src.payloads) {
        if (p.id) {
          srcMap.set(p.id, { ...p, source_url: src.url, source_name: src.name, source_id: src.id });
        }
      }
    }
    return map;
  }, [sources]);

  // Helper lookup functions
  const getRepoEntry = useCallback(
    (sourceUrl, id) => {
      if (!id) return null;
      const nUrl = normalizeUrl(sourceUrl);
      const srcMap = repoIndex.get(nUrl);
      return srcMap ? srcMap.get(id) || null : null;
    },
    [repoIndex]
  );

  const findRepoEntryById = useCallback(
    (id, preferSrcUrl = null) => {
      if (!id) return null;
      if (preferSrcUrl) {
        const match = getRepoEntry(preferSrcUrl, id);
        if (match) return match;
      }
      let found = null;
      repoIndex.forEach((srcMap) => {
        if (!found && srcMap.has(id)) {
          found = srcMap.get(id);
        }
      });
      return found;
    },
    [getRepoEntry, repoIndex]
  );

  const findRepoEntryByFilename = useCallback(
    (filename, preferSrcUrl = null) => {
      if (!filename) return null;
      const lower = filename.toLowerCase();

      // Check preferred source first if specified
      if (preferSrcUrl) {
        const srcMap = repoIndex.get(normalizeUrl(preferSrcUrl));
        if (srcMap) {
          let preferredMatch = null;
          srcMap.forEach((entry) => {
            if (!preferredMatch && (entry.filename === filename || entry.filename?.toLowerCase() === lower)) {
              preferredMatch = entry;
            }
          });
          if (preferredMatch) return preferredMatch;
        }
      }

      let found = null;
      repoIndex.forEach((srcMap) => {
        if (!found) {
          srcMap.forEach((entry) => {
            if (!found && (entry.filename === filename || entry.filename?.toLowerCase() === lower)) {
              found = entry;
            }
          });
        }
      });
      return found;
    },
    [repoIndex]
  );

  // Loose files (USB) are named like "kstuff-1.15.elf": match catalog entries by
  // base name, ignoring version suffixes. The newest version across sources wins.
  const entriesByBaseName = useMemo(() => {
    const map = new Map();
    repoIndex.forEach((srcMap) => srcMap.forEach((entry) => {
      const base = getBaseName(entry.filename);
      const known = map.get(base);
      if (base && (!known || compareVersions(entry.version || '', known.version || '') > 0)) map.set(base, entry);
    }));
    return map;
  }, [repoIndex]);

  const findRepoEntryByBaseName = useCallback(
    (filename) => entriesByBaseName.get(getBaseName(filename)) || null,
    [entriesByBaseName]
  );

  return (
    <RepositoryContext.Provider
      value={{
        repoData,
        sources,
        loading,
        error,
        fetchRemote,
        clearCache,
        repoIndex,
        getRepoEntry,
        findRepoEntryById,
        findRepoEntryByFilename,
        findRepoEntryByBaseName,
      }}
    >
      {children}
    </RepositoryContext.Provider>
  );
};
