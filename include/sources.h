#ifndef SOURCES_H
#define SOURCES_H

#include <stddef.h>
#include "repository.h"

/* List all configured sources as complete JSON. Returns 0, or -1 on failure. */
int sources_list_json(char *buf, size_t size);

/* Replace the sources list from a JSON POST body. */
int sources_save(const char *json, size_t len);

/* Add a new source by URL. On success, msg_buf receives the source name. */
int sources_add(const char *url, char *msg_buf, size_t msg_size);

/* Remove a source by index. Index 0 (default) cannot be removed. */
int sources_remove(int index, char *msg_buf, size_t msg_size);

/* Ensure a source repository cache is fresh by URL */
int sources_ensure_fresh(const char *url, int force_refresh);

/* Build multi-source repository JSON (grouped by source).
 * Returns complete bytes written, or 0 on serialization failure. */
size_t sources_multi_repository_list_json(char *buf, size_t size, int force_refresh);

/* Small status of the shown lists for polling: id, last_update, error and
 * retry_at (time of the next automatic download, 0 = none) per list.
 * Never downloads. Returns 0, or -1 on failure. */
int sources_status_json(char *buf, size_t size);

/* Starts the background worker that downloads the shown lists once shortly
 * after startup and then retries failed ones about once a minute. */
int sources_retry_start(void);

/* Cached icon catalog for a configured source ID; no remote URL accepted. */
size_t sources_icons_json(const char *source_id, char *buf, size_t size);
int sources_clear_cache(void);

/* Unified repository install pipeline.
 * Finds entry by id in source cache (refreshing if missing or on error).
 * Handles conflicts, mode=replace|keep_both, and downloads to slot/.part before commit. */
int sources_repo_install(const char *source_url, const char *id,
                         const char *mode, const char *replace_slot,
                         char *out_json, size_t out_size);

/* Why an install failed, for callers that report it (the payload API). */
enum {
    SOURCES_INSTALL_FAILED = 1,          /* anything else: storage, validation, ... */
    SOURCES_INSTALL_BUSY,                /* another install or update is running */
    SOURCES_INSTALL_NOT_IN_CATALOG,      /* the source no longer lists the id */
    SOURCES_INSTALL_DOWNLOAD_FAILED      /* download or checksum failed; nothing changed */
};
/* sources_repo_install, but fails with SOURCES_INSTALL_BUSY instead of waiting
 * for another install. On failure *failure says why (out_json may be empty). */
int sources_repo_install_nowait(const char *source_url, const char *id,
                                const char *mode, const char *replace_slot,
                                char *out_json, size_t out_size, int *failure);

/* The lock sources_repo_install holds, for other installers (packages) that
 * must not overlap with it. wait=0 returns nonzero instead of blocking. */
int sources_install_lock(int wait);
void sources_install_unlock(void);

/* The configured source an installed copy came from. The old official catalog
 * URL maps to the official source. Returns 0 and copies its current URL and
 * name, -1 when no configured source matches, -2 when sources can't be read. */
int sources_find_configured(const char *source_url, char *url, size_t url_size,
                            char *name, size_t name_size);

/* refresh=1 forces a download unless the last one is more recent than this. */
#define SOURCES_FORCED_REFRESH_MIN_SECONDS 120

typedef struct {
    RepoPayload entry;   /* valid when the lookup returns SOURCES_LOOKUP_FOUND */
    long checked_at;     /* time of the last successful catalog download, 0 if unknown */
    int stale;           /* a refresh was due but failed; an older cache was used */
} SourcesCatalogLookup;
enum { SOURCES_LOOKUP_FOUND = 0, SOURCES_LOOKUP_MISSING = 1, SOURCES_LOOKUP_UNAVAILABLE = -1 };

/* Look up one id in one source's catalog, refreshing it the way the UI does
 * (when the cache is older than REPOSITORY_REFRESH_INTERVAL_SEC). */
int sources_catalog_lookup(const char *url, const char *id, int refresh, SourcesCatalogLookup *out);

/* A number that changes when a configured source or its cached catalog changes. */
long sources_cache_stamp(void);

/* Calls found(name) for each "process_names" item of every configured source's cached
 * catalog. Never downloads. Returns 0, or -1 when the sources can't be read. */
int sources_declared_process_names(void (*found)(const char *name, void *context), void *context);

/* For the catalog ids in ids[]: calls pair(a, b) when the cached catalog entry ids[a]
 * names ids[b] under "conflicts", in any configured source. Never downloads. The same
 * pair may be reported more than once. Returns 0, or -1 when the sources can't be read. */
int sources_conflict_pairs(const char *const *ids, size_t count,
                           void (*pair)(size_t a, size_t b, void *context), void *context);

#endif
