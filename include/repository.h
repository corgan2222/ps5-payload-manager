#ifndef REPOSITORY_H
#define REPOSITORY_H

#include <stddef.h>

/* Payload entry from a repository JSON */
typedef struct RepoPayload {
    char id[128];
    char name[128];
    char filename[256];
    char url[1024];
    char source[1024];
    char source_direct[1024];
    char description[1024];
    char last_update[64];
    char version[64];
    char checksum[65];
    char source_name[256];
    char category[128];
    char group[128]; /* optional "group" (e.g. "Emulators"), "" when the catalog has none */
    char added[32]; /* optional "added": when the entry first appeared in the catalog (ISO 8601 UTC), "" when none */
    char icon_key[128];
    char release_notes[2048];
    char author[128];
    char details_url[1024];
    int port; /* optional "port": main TCP/UDP port the payload listens on, 0 = unknown */
    int stars; /* optional "stars": GitHub stars of the payload's repository, -1 = unknown */
    int fw_min, fw_max; /* optional supported firmware range as major*100+minor (10.40 -> 1040), 0 = no limit known */
    /* Optional "requires"/"recommends"/"conflicts"/"process_names": the valid
     * items, re-serialized as JSON members with a leading comma
     * (",\"requires\":[...]"), "" when none. */
    char deps[4096];
} RepoPayload;

/* Calls found(id) for each catalog id the entry's "conflicts" names, until found
 * returns nonzero (then returns that). Conflicts named by repo alone are skipped. */
int repository_conflict_ids(const RepoPayload *item, int (*found)(const char *id, void *context), void *context);

/* The catalog's optional top-level "updated" (when its content last changed, ISO 8601) into out.
 * Returns 1 for a valid one; 0, with out "", when it is missing or malformed. */
int repository_catalog_updated(const char *json, size_t size, char *out, size_t out_size);

/* Calls found(name) for each of the entry's "process_names". */
void repository_process_names(const RepoPayload *item, void (*found)(const char *name, void *context), void *context);

#define REPOSITORY_MAX_DEPENDENCIES 8
#define REPOSITORY_DEP_NOTE_MAX 480 /* bytes; catalogs keep notes to 160 characters */

#define PLDMGR_PAYLOAD_DOWNLOAD_LIMIT ((size_t)512 * 1024 * 1024)
#define PLDMGR_MANIFEST_DOWNLOAD_LIMIT ((size_t)16 * 1024 * 1024)
int repository_checksum_valid(const char *checksum);
int repository_entry_valid(const RepoPayload *entry);
int repository_self_update_entry_valid(const RepoPayload *entry, const char *source_url);
/* Version reads preserve the descriptor offset; only versioned ELF files qualify. */
int repository_self_update_version_fd(int fd, char *version, size_t size);
/* Returns 1 for a strictly newer update, 0 when none is available. */
int repository_check_self_update(char *out_path, size_t size, char *version, size_t version_size);
int repository_install_self_update(const RepoPayload *entry, const char *source_url, const char *part_path);
int download_to_file_limited(const char *url, const char *out_path, size_t limit);
/* Called after each received chunk with the bytes written so far. */
typedef void (*DownloadProgress)(size_t bytes, void *context);
/* For large files: no overall timeout, fails when the transfer stalls for a minute. */
int download_to_file_progress(const char *url, const char *out_path, size_t limit,
                              DownloadProgress progress, void *context);

/* Download a URL to a local file. Returns 0 on success, -1 on failure. */
int download_to_file(const char *url, const char *out_path);

/* Parse a JSON string containing payload objects into a RepoPayload array.
 * Caller must free *out_items. Returns 0 on success, -1 on failure. */
int parse_repository_payloads(const char *json, RepoPayload **out_items, size_t *out_count);

/* ── Repository cache management ────────────────────────── */

/* Ensure the repository cache is up-to-date. If force_refresh, always re-download. */
int repository_ensure_fresh(int force_refresh);

/* Build complete /repository_payloads JSON. Returns bytes written, or 0 on failure. */
size_t repository_list_json(char *json_buf, size_t buf_size, int force_refresh);

#endif


