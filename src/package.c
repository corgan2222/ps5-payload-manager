/*
 * Package installs: ZIP archives from the package catalog.
 *
 * kind "app": one <TITLE_ID>/ folder with eboot.bin and sce_sys/param.json,
 * unpacked into PACKAGE_HOMEBREW_DIR. kind "payloads": one ELF from the ZIP,
 * committed as a repository slot like a catalog payload.
 *
 * One install runs at a time in a background thread; it holds the payload
 * install lock (sources_install_lock) so it never overlaps a payload install.
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <ctype.h>
#include <errno.h>
#include <stdarg.h>
#include <fcntl.h>
#include <unistd.h>
#include <dirent.h>
#include <pthread.h>
#include <time.h>
#include <sys/stat.h>
#include <sys/statvfs.h>

#include "package.h"
#include "zip_reader.h"
#include "repository.h"
#include "sources.h"
#include "slot.h"
#include "sha256.h"
#include "json_helpers.h"
#include "pldmgr.h"

#define PACKAGE_MAX_RECORDS 4096
#define PACKAGE_MAX_HOMEBREW 1024
#define PACKAGE_MAX_INSTALLED_SIZE ((uint64_t)1 << 40)
#define PACKAGE_THREAD_STACK ((size_t)512 * 1024)

/* ── Status ────────────────────────────────────────────────── */

enum { ST_IDLE, ST_SPACE, ST_DOWNLOAD, ST_VERIFY, ST_CHECK, ST_UNPACK, ST_DONE, ST_ERROR };
static const char *const state_names[] = { "idle", "space", "download", "verify", "check", "unpack", "done", "error" };

static pthread_mutex_t status_mutex = PTHREAD_MUTEX_INITIALIZER;
static struct {
    int state, running;
    char id[128];
    uint64_t bytes, total;
    char message[256];
} status;

static void set_state(int state, uint64_t total) {
    pthread_mutex_lock(&status_mutex);
    status.state = state; status.bytes = 0; status.total = total;
    pthread_mutex_unlock(&status_mutex);
}
static void unpack_progress(uint64_t written, void *context) {
    (void)context;
    pthread_mutex_lock(&status_mutex);
    status.bytes += written;
    pthread_mutex_unlock(&status_mutex);
}
static void download_progress(size_t bytes, void *context) {
    (void)context;
    pthread_mutex_lock(&status_mutex);
    status.bytes = bytes;
    pthread_mutex_unlock(&status_mutex);
}

int package_install_busy(void) {
    pthread_mutex_lock(&status_mutex);
    int running = status.running;
    pthread_mutex_unlock(&status_mutex);
    return running;
}

size_t package_status_json(char *out, size_t size) {
    pthread_mutex_lock(&status_mutex);
    int state = status.state;
    uint64_t bytes = status.bytes, total = status.total;
    char id[6 * 128], message[6 * 256];
    int escape = pldmgr_json_escape(status.id, id, sizeof(id)) | pldmgr_json_escape(status.message, message, sizeof(message));
    pthread_mutex_unlock(&status_mutex);
    if (escape) { if (size) out[0] = '\0'; return 0; }
    return json_format(out, size, "{\"state\":\"%s\",\"id\":\"%s\",\"bytes\":%llu,\"total\":%llu,\"message\":\"%s\"}",
                       state_names[state], id, (unsigned long long)bytes, (unsigned long long)total, message);
}

static int failf(char *msg, size_t size, const char *fmt, ...) {
    va_list args;
    va_start(args, fmt);
    vsnprintf(msg, size, fmt, args);
    va_end(args);
    return -1;
}

static uint64_t free_bytes(void) {
    struct statvfs st;
    if (statvfs(PLDMGR_DATA_DIR, &st)) return 0;
    return (uint64_t)st.f_bavail * st.f_frsize;
}

static void timestamp(char *out, size_t size) {
    time_t now = time(NULL);
    struct tm tmv;
    localtime_r(&now, &tmv);
    strftime(out, size, "%Y-%m-%dT%H:%M:%S%z", &tmv);
}

/* ── Install records ───────────────────────────────────────── */

typedef struct { PackageRecord *items; size_t count; } RecordList;

static int visit_record(const char *key, const char *start, const char *end, void *context) {
    RecordList *list = context;
    if (!zip_title_id_valid(key) || *start != '{' || list->count >= PACKAGE_MAX_RECORDS) return -1;
    PackageRecord *grown = realloc(list->items, (list->count + 1) * sizeof(PackageRecord));
    if (!grown) return -1;
    list->items = grown;
    PackageRecord *r = &list->items[list->count];
    memset(r, 0, sizeof(*r));
    snprintf(r->title_id, sizeof(r->title_id), "%s", key);
    struct { const char *key; char *out; size_t size; } fields[] = {
        { "id", r->id, sizeof(r->id) }, { "version", r->version, sizeof(r->version) },
        { "installed_at", r->installed_at, sizeof(r->installed_at) } };
    for (size_t i = 0; i < 3; i++) {
        int rc = json_extract_string(start, end, fields[i].key, fields[i].out, fields[i].size);
        if (rc != JSON_STRING_OK && rc != JSON_STRING_MISSING) return -1;
    }
    list->count++;
    return 0;
}

int package_records_load(PackageRecord **out, size_t *count) {
    *out = NULL; *count = 0;
    struct stat st;
    if (stat(PACKAGES_RECORD_PATH, &st)) return errno == ENOENT ? 0 : -1;
    char *text = NULL; size_t size = 0;
    if (read_file_text(PACKAGES_RECORD_PATH, &text, &size)) return -1;
    RecordList list = { NULL, 0 };
    int rc = json_visit_object(text, text + size, visit_record, &list);
    free(text);
    if (rc) { free(list.items); return -1; }
    *out = list.items; *count = list.count;
    return 0;
}

static int records_save(const PackageRecord *items, size_t count) {
    size_t capacity = 64 + count * (32 + 6 * (sizeof(PackageRecord) + 32));
    char *buf = malloc(capacity);
    if (!buf) return -1;
    JsonListBuilder jb = { buf, capacity, 0, 1, 0 };
    json_append(&jb, "{");
    for (size_t i = 0; i < count; i++) {
        char id[6 * 128], version[6 * 64], at[6 * 64];
        json_escape_checked(&jb, items[i].id, id, sizeof(id));
        json_escape_checked(&jb, items[i].version, version, sizeof(version));
        json_escape_checked(&jb, items[i].installed_at, at, sizeof(at));
        json_append(&jb, "%s\n  \"%s\":{\"id\":\"%s\",\"version\":\"%s\",\"installed_at\":\"%s\"}",
                    i ? "," : "", items[i].title_id, id, version, at);
    }
    json_append(&jb, "\n}\n");
    int rc = jb.error ? -1 : write_file_text(PACKAGES_RECORD_PATH, buf, jb.pos);
    free(buf);
    return rc;
}

static PackageRecord *find_record(PackageRecord *items, size_t count, const char *title_id) {
    for (size_t i = 0; i < count; i++)
        if (!strcmp(items[i].title_id, title_id)) return &items[i];
    return NULL;
}

int package_records_put(const PackageRecord *record) {
    if (!record || !zip_title_id_valid(record->title_id)) return -1;
    PackageRecord *items; size_t count;
    if (package_records_load(&items, &count)) return -1;
    PackageRecord *slot = find_record(items, count, record->title_id);
    if (!slot) {
        PackageRecord *grown = count < PACKAGE_MAX_RECORDS ? realloc(items, (count + 1) * sizeof(*items)) : NULL;
        if (!grown) { free(items); return -1; }
        items = grown;
        slot = &items[count++];
    }
    *slot = *record;
    int rc = records_save(items, count);
    free(items);
    return rc;
}

int package_records_delete(const char *title_id) {
    PackageRecord *items; size_t count;
    if (package_records_load(&items, &count)) return -1;
    PackageRecord *found = find_record(items, count, title_id);
    int rc = 0;
    if (found) {
        memmove(found, found + 1, (size_t)(items + count - found - 1) * sizeof(*items));
        rc = records_save(items, count - 1);
    }
    free(items);
    return rc;
}

/* ── Request ───────────────────────────────────────────────── */

int package_url_valid(const char *url) {
    static const char prefix[] = "https://github.com/";
    if (!url || strncmp(url, prefix, sizeof(prefix) - 1) || strlen(url) >= 1024) return 0;
    const char *p = url + sizeof(prefix) - 1;
    static const char name_chars[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-";
    size_t n = strspn(p, name_chars);                 /* owner */
    if (!n || p[n] != '/') return 0;
    p += n + 1;
    n = strspn(p, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._");  /* repository */
    if (!n || p[n] != '/' || strspn(p, ".") == n) return 0;
    p += n + 1;
    if (strncmp(p, "releases/download/", 18)) return 0;
    p += 18;
    int parts = 0;
    for (const char *part = p;; p++) {
        if (*p == '/' || !*p) {
            size_t len = (size_t)(p - part);
            if (!len || strspn(part, ".") == len) return 0;
            parts++;
            if (!*p) break;
            part = p + 1;
        } else if (!isalnum((unsigned char)*p) && !strchr("._~%+-@!()", *p)) return 0;
    }
    size_t len = strlen(url);
    return parts >= 2 && !strcasecmp(url + len - 4, ".zip");
}

typedef struct { PackageRequest *req; char bad[64]; } ParseContext;

static int string_value(const char *start, const char *end, char *out, size_t size, int nullable) {
    if (nullable && end - start == 4 && !memcmp(start, "null", 4)) { out[0] = '\0'; return 0; }
    return json_decode_string(start, end, out, size);
}
static int number_value(const char *start, const char *end, uint64_t *out) {
    if (end - start == 4 && !memcmp(start, "null", 4)) { *out = 0; return 0; }
    if (start == end || end - start > 15) return -1;
    uint64_t value = 0;
    for (const char *c = start; c < end; c++) {
        if (*c < '0' || *c > '9') return -1;
        value = value * 10 + (uint64_t)(*c - '0');
    }
    *out = value;
    return 0;
}

static int visit_request(const char *key, const char *start, const char *end, void *context) {
    ParseContext *c = context;
    PackageRequest *r = c->req;
    int rc = 0;
    if (!strcmp(key, "id")) rc = string_value(start, end, r->id, sizeof(r->id), 0);
    else if (!strcmp(key, "kind")) rc = string_value(start, end, r->kind, sizeof(r->kind), 0);
    else if (!strcmp(key, "url")) rc = string_value(start, end, r->url, sizeof(r->url), 0);
    else if (!strcmp(key, "sha256")) rc = string_value(start, end, r->sha256, sizeof(r->sha256), 1);
    else if (!strcmp(key, "version")) rc = string_value(start, end, r->version, sizeof(r->version), 1);
    else if (!strcmp(key, "name")) rc = string_value(start, end, r->name, sizeof(r->name), 1);
    else if (!strcmp(key, "title_id")) rc = string_value(start, end, r->title_id, sizeof(r->title_id), 1);
    else if (!strcmp(key, "elf")) rc = string_value(start, end, r->elf, sizeof(r->elf), 1);
    else if (!strcmp(key, "size")) rc = number_value(start, end, &r->size);
    else if (!strcmp(key, "installed_size")) rc = number_value(start, end, &r->installed_size);
    else if (!strcmp(key, "replace")) {
        size_t n = (size_t)(end - start);
        if (n == 4 && !memcmp(start, "true", 4)) r->replace = 1;
        else if (n == 5 && !memcmp(start, "false", 5)) r->replace = 0;
        else rc = -1;
    }
    if (rc) snprintf(c->bad, sizeof(c->bad), "%s", key);
    return rc ? -1 : 0;
}

int package_parse_request(const char *json, size_t len, PackageRequest *req, char *err, size_t err_size) {
    memset(req, 0, sizeof(*req));
    ParseContext context = { req, "" };
    if (!json || !len || json_visit_object(json, json + len, visit_request, &context)) {
        if (context.bad[0]) return failf(err, err_size, "Invalid value for %s", context.bad);
        return failf(err, err_size, "The request is not a JSON object");
    }
    char slug[128];
    if (!req->id[0] || slot_slug(req->id, slug, sizeof(slug)) || !slug[0]) return failf(err, err_size, "Missing or invalid id");
    if (is_pldmgr_name(req->id)) return failf(err, err_size, "Payload Manager cannot be installed as a package");
    int app = !strcmp(req->kind, "app");
    if (!app && strcmp(req->kind, "payloads")) return failf(err, err_size, "kind must be \"app\" or \"payloads\"");
    if (!package_url_valid(req->url))
        return failf(err, err_size, "url must be a .zip release asset on https://github.com/<owner>/<repo>/releases/download/");
    if (!repository_checksum_valid(req->sha256)) return failf(err, err_size, "sha256 must be 64 hex digits or null");
    if (req->size > PLDMGR_PAYLOAD_DOWNLOAD_LIMIT) return failf(err, err_size, "The package is too large");
    if (req->installed_size > PACKAGE_MAX_INSTALLED_SIZE) return failf(err, err_size, "installed_size is too large");
    if (app && !zip_title_id_valid(req->title_id)) return failf(err, err_size, "title_id must look like PPSA01234");
    if (!app) {
        const char *ext = strrchr(req->elf, '.'), *base = strrchr(req->elf, '/');
        base = base ? base + 1 : req->elf;
        if (!req->elf[0] || req->elf[0] == '/' || strstr(req->elf, "..") || strchr(req->elf, '\\') ||
            !ext || (strcasecmp(ext, ".elf") && strcasecmp(ext, ".bin")) || base[0] == '.' ||
            strlen(base) >= sizeof(((SlotMeta *)0)->filename))
            return failf(err, err_size, "elf must be the path of an .elf or .bin file inside the ZIP");
        if (is_pldmgr_name(base)) return failf(err, err_size, "Payload Manager cannot be installed as a package");
    }
    return 0;
}

/* ── Install ───────────────────────────────────────────────── */

/* Only one install runs, so every staged download left in the folder is an
 * abandoned one (power loss or a crash during an earlier install). */
static void clean_downloads(void) {
    DIR *d = opendir(PACKAGES_DOWNLOAD_DIR);
    if (!d) return;
    struct dirent *ent;
    while ((ent = readdir(d))) {
        if (strncmp(ent->d_name, ".download-", 10)) continue;
        char path[512];
        struct stat st;
        snprintf(path, sizeof(path), "%s/%s", PACKAGES_DOWNLOAD_DIR, ent->d_name);
        if (!lstat(path, &st) && S_ISREG(st.st_mode)) unlink(path);
    }
    closedir(d);
}

static int install_app(FILE *zip, const ZipIndex *index, const PackageRequest *req, char *msg, size_t size) {
    char final[256], staging[256], old[256], prefix[16];
    snprintf(final, sizeof(final), "%s/%s", PACKAGE_HOMEBREW_DIR, req->title_id);
    snprintf(staging, sizeof(staging), "%s/.%s.new", PACKAGE_HOMEBREW_DIR, req->title_id);
    snprintf(old, sizeof(old), "%s/.%s.old", PACKAGE_HOMEBREW_DIR, req->title_id);
    snprintf(prefix, sizeof(prefix), "%s/", req->title_id);
    if (ensure_dir_recursive(PACKAGE_HOMEBREW_DIR)) return failf(msg, size, "Could not create %s", PACKAGE_HOMEBREW_DIR);

    struct stat st;
    /* An earlier swap stopped between its two renames: put the old app back. */
    if (lstat(final, &st) && errno == ENOENT && !lstat(old, &st) && S_ISDIR(st.st_mode) && rename(old, final))
        return failf(msg, size, "Could not restore the previous copy of %s", req->title_id);
    int exists = !lstat(final, &st);
    if (exists && !S_ISDIR(st.st_mode)) return failf(msg, size, "%s/%s is not a folder", PACKAGE_HOMEBREW_DIR, req->title_id);
    if (exists && !req->replace) {
        PackageRecord *items = NULL; size_t count = 0;
        int recorded = !package_records_load(&items, &count) && find_record(items, count, req->title_id);
        free(items);
        if (!recorded)
            return failf(msg, size, "%s already exists and was not installed by Payload Manager; send replace:true to overwrite it", req->title_id);
    }
    if (slot_remove_tree(staging) || slot_remove_tree(old))
        return failf(msg, size, "Could not clean up an earlier install of %s", req->title_id);
    if (mkdir(staging, 0777)) return failf(msg, size, "Could not create %s", staging);
    if (zip_extract_tree(zip, index, prefix, staging, unpack_progress, NULL, msg, size)) {
        slot_remove_tree(staging);
        return -1;
    }
    /* Swap: the installed copy is only renamed away once the new one is
     * complete, and comes back if the new one cannot take its place. */
    if (exists && rename(final, old)) {
        slot_remove_tree(staging);
        return failf(msg, size, "Could not replace the installed copy of %s", req->title_id);
    }
    if (rename(staging, final)) {
        if (exists && rename(old, final)) pldmgr_log("[PLDMGR] Package: previous copy left at %s\n", old);
        slot_remove_tree(staging);
        return failf(msg, size, "Could not move %s into place", req->title_id);
    }
    if (exists && slot_remove_tree(old)) pldmgr_log("[PLDMGR] Package: could not remove %s\n", old);

    PackageRecord record;
    memset(&record, 0, sizeof(record));
    snprintf(record.title_id, sizeof(record.title_id), "%s", req->title_id);
    snprintf(record.id, sizeof(record.id), "%s", req->id);
    snprintf(record.version, sizeof(record.version), "%s", req->version);
    timestamp(record.installed_at, sizeof(record.installed_at));
    if (package_records_put(&record))
        return failf(msg, size, "%s was installed, but its install record could not be saved", req->title_id);
    return 0;
}

static int install_payload(FILE *zip, const ZipIndex *index, const ZipEntry *entry,
                           const PackageRequest *req, char *msg, size_t size) {
    const char *base = strrchr(req->elf, '/');
    base = base ? base + 1 : req->elf;
    if (ensure_dir_recursive(PAYLOADS_STORAGE_DIR)) return failf(msg, size, "Could not create the payload folder");
    /* Same staging name as catalog downloads, so startup recovery removes it
     * if Payload Manager stops before the slot is committed. */
    char staged[600];
    snprintf(staged, sizeof(staged), "%s/.download-XXXXXX", PAYLOADS_STORAGE_DIR);
    int fd = mkstemp(staged);
    if (fd < 0) return failf(msg, size, "Could not stage the payload");
    int rc = zip_extract_entry(zip, index, entry, fd, unpack_progress, NULL);
    if (!rc && fsync(fd)) rc = -1;
    if (close(fd)) rc = -1;
    if (rc) { remove(staged); return failf(msg, size, "Could not unpack %s: damaged ZIP or disk full", req->elf); }

    SlotMeta *meta = calloc(1, sizeof(SlotMeta));
    if (!meta) { remove(staged); return failf(msg, size, "Out of memory"); }
    char id[128], key[128], committed[128];
    slot_slug(req->id, id, sizeof(id));
    meta->schema = PAYLOAD_SLOT_SCHEMA;
    strcpy(meta->kind, SLOT_KIND_REPO);
    snprintf(meta->filename, sizeof(meta->filename), "%s", base);
    timestamp(meta->installed_at, sizeof(meta->installed_at));
    snprintf(meta->id, sizeof(meta->id), "%s", id);
    snprintf(meta->source_url, sizeof(meta->source_url), "%s", PACKAGE_SOURCE_URL);
    snprintf(meta->source_name, sizeof(meta->source_name), "%s", PACKAGE_SOURCE_NAME);
    snprintf(meta->name, sizeof(meta->name), "%s", req->name[0] ? req->name : req->id);
    snprintf(meta->version, sizeof(meta->version), "%s", req->version);
    snprintf(meta->url, sizeof(meta->url), "%s", req->url);
    rc = slot_repo_key(id, PACKAGE_SOURCE_URL, key, sizeof(key));
    /* replace: a reinstall or update of the same package takes over its slot. */
    if (!rc) rc = slot_commit_file(key, staged, "replace", meta, 0, committed, sizeof(committed));
    free(meta);
    remove(staged);
    if (rc) return failf(msg, size, "Could not save %s as a payload", base);
    pldmgr_log("[PLDMGR] Package payload installed: slot=%s\n", committed);
    return 0;
}

static int install(const PackageRequest *req, char *zip_path, size_t zip_path_size, char *msg, size_t size) {
    int app = !strcmp(req->kind, "app");
    set_state(ST_SPACE, 0);
    if (ensure_dir_recursive(PACKAGES_DOWNLOAD_DIR)) return failf(msg, size, "Could not create the download folder");
    clean_downloads();
    uint64_t need = req->size + req->installed_size + PACKAGE_SPACE_MARGIN, avail = free_bytes();
    if (avail < need)
        return failf(msg, size, "Not enough free space: %llu MB needed, %llu MB free",
                     (unsigned long long)(need >> 20), (unsigned long long)(avail >> 20));

    snprintf(zip_path, zip_path_size, "%s/.download-XXXXXX", PACKAGES_DOWNLOAD_DIR);
    int fd = mkstemp(zip_path);
    if (fd < 0) { zip_path[0] = '\0'; return failf(msg, size, "Could not stage the download"); }
    close(fd);
    set_state(ST_DOWNLOAD, req->size);
    if (download_to_file_progress(req->url, zip_path, PLDMGR_PAYLOAD_DOWNLOAD_LIMIT, download_progress, NULL))
        return failf(msg, size, "Download failed");
    struct stat st;
    if (stat(zip_path, &st)) return failf(msg, size, "Download failed");
    if (req->size && (uint64_t)st.st_size != req->size)
        return failf(msg, size, "The download is %llu bytes, the catalog says %llu",
                     (unsigned long long)st.st_size, (unsigned long long)req->size);
    if (req->sha256[0]) {
        set_state(ST_VERIFY, (uint64_t)st.st_size);
        char hash[65];
        if (compute_sha256_file(zip_path, hash) || strcasecmp(hash, req->sha256))
            return failf(msg, size, "Checksum mismatch: the download does not match the catalog");
    }

    set_state(ST_CHECK, 0);
    FILE *zip = fopen(zip_path, "rb");
    if (!zip) return failf(msg, size, "Could not open the download");
    ZipIndex index;
    int rc = zip_read_index(zip, &index, msg, size);
    const ZipEntry *entry = NULL;
    if (!rc && app) rc = zip_check_app(&index, req->title_id, msg, size);
    if (!rc && !app) {
        entry = zip_find(&index, req->elf);
        if (!entry || entry->is_dir) rc = failf(msg, size, "%s is not in the ZIP", req->elf);
    }
    if (!rc) {
        uint64_t unpacked = app ? index.total_size : entry->usize;
        avail = free_bytes();
        if (avail < unpacked + PACKAGE_SPACE_MARGIN)
            rc = failf(msg, size, "Not enough free space to unpack: %llu MB needed, %llu MB free",
                       (unsigned long long)((unpacked + PACKAGE_SPACE_MARGIN) >> 20), (unsigned long long)(avail >> 20));
        else {
            set_state(ST_UNPACK, unpacked);
            rc = app ? install_app(zip, &index, req, msg, size) : install_payload(zip, &index, entry, req, msg, size);
        }
    }
    zip_free_index(&index);
    fclose(zip);
    return rc;
}

int package_install_run(const PackageRequest *req) {
    pthread_mutex_lock(&status_mutex);
    status.running = 1; status.state = ST_SPACE; status.bytes = status.total = 0;
    snprintf(status.id, sizeof(status.id), "%s", req->id);
    status.message[0] = '\0';
    pthread_mutex_unlock(&status_mutex);

    sources_install_lock(1);
    char zip_path[512] = "", message[256] = "";
    int rc = install(req, zip_path, sizeof(zip_path), message, sizeof(message));
    if (zip_path[0]) remove(zip_path);
    sources_install_unlock();

    const char *label = req->name[0] ? req->name : req->id;
    if (!rc) snprintf(message, sizeof(message), "Installed %s %s", label, req->version);
    pldmgr_log("[PLDMGR] Package %s: %s\n", req->id, message);
    if (rc) pldmgr_notify("Install of %s failed: %s", label, message);
    else pldmgr_notify("%s", message);

    pthread_mutex_lock(&status_mutex);
    status.state = rc ? ST_ERROR : ST_DONE;
    snprintf(status.message, sizeof(status.message), "%s", message);
    status.running = 0;
    pthread_mutex_unlock(&status_mutex);
    return rc;
}

/* ── HTTP handlers ─────────────────────────────────────────── */

static int respond(char *out, size_t size, int http_status, int busy, const char *message) {
    if (!message) { json_format(out, size, "{\"ok\":true}"); return http_status; }
    char escaped[6 * 256];
    pldmgr_json_escape(message, escaped, sizeof(escaped));
    json_format(out, size, "{\"ok\":false,%s\"message\":\"%s\"}", busy ? "\"busy\":true," : "", escaped);
    return http_status;
}

static void *install_thread(void *arg) {
    package_install_run(arg);
    free(arg);
    return NULL;
}

int package_install_start(const char *json, size_t len, char *out, size_t size) {
    PackageRequest *req = malloc(sizeof(*req));
    if (!req) return respond(out, size, 500, 0, "Out of memory");
    char err[256];
    if (package_parse_request(json, len, req, err, sizeof(err))) { free(req); return respond(out, size, 400, 0, err); }

    pthread_mutex_lock(&status_mutex);
    const char *busy = NULL;
    if (status.running) busy = "A package install is already running";
    else if (sources_install_lock(0)) busy = "A payload install is running; try again when it is done";
    else sources_install_unlock();
    if (busy) {
        pthread_mutex_unlock(&status_mutex);
        free(req);
        return respond(out, size, 409, 1, busy);
    }
    /* Marked running before the thread starts, so a second request in the
     * meantime is refused. */
    status.running = 1; status.state = ST_SPACE; status.bytes = status.total = 0;
    snprintf(status.id, sizeof(status.id), "%s", req->id);
    status.message[0] = '\0';
    pthread_mutex_unlock(&status_mutex);

    pthread_attr_t attr;
    pthread_t thread;
    int rc = pthread_attr_init(&attr);
    if (!rc) {
        pthread_attr_setdetachstate(&attr, PTHREAD_CREATE_DETACHED);
        pthread_attr_setstacksize(&attr, PACKAGE_THREAD_STACK);
        rc = pthread_create(&thread, &attr, install_thread, req);
        pthread_attr_destroy(&attr);
    }
    if (rc) {
        free(req);
        pthread_mutex_lock(&status_mutex);
        status.running = 0; status.state = ST_ERROR;
        snprintf(status.message, sizeof(status.message), "Could not start the install");
        pthread_mutex_unlock(&status_mutex);
        return respond(out, size, 500, 0, "Could not start the install");
    }
    return respond(out, size, 200, 0, NULL);
}

int package_remove(const char *json, size_t len, char *out, size_t size) {
    char title_id[16];
    if (!json || json_extract_string(json, json + len, "title_id", title_id, sizeof(title_id)) != JSON_STRING_OK ||
        !zip_title_id_valid(title_id))
        return respond(out, size, 400, 0, "title_id must look like PPSA01234");
    if (package_install_busy() || sources_install_lock(0))
        return respond(out, size, 409, 1, "An install is running; try again when it is done");
    PackageRecord *items; size_t count;
    int http_status = 200;
    const char *message = NULL;
    char text[256], path[256];
    if (package_records_load(&items, &count)) {
        http_status = 500; message = "The install records cannot be read";
    } else {
        int recorded = find_record(items, count, title_id) != NULL;
        free(items);
        snprintf(path, sizeof(path), "%s/%s", PACKAGE_HOMEBREW_DIR, title_id);
        if (!recorded) {
            snprintf(text, sizeof(text), "%s was not installed by Payload Manager", title_id);
            http_status = 400; message = text;
        } else if (slot_remove_tree(path)) {
            snprintf(text, sizeof(text), "Could not delete %s", path);
            http_status = 500; message = text;
        } else if (package_records_delete(title_id)) {
            http_status = 500; message = "The app was deleted, but its install record could not be updated";
        } else {
            pldmgr_log("[PLDMGR] Package app removed: %s\n", title_id);
        }
    }
    sources_install_unlock();
    return respond(out, size, http_status, 0, message);
}

static int compare_ids(const void *a, const void *b) { return strcmp(a, b); }

/* The folders in `dir` named like a title ID, sorted, as JSON strings. */
static void append_title_dirs(JsonListBuilder *jb, const char *dir) {
    char (*names)[16] = malloc(PACKAGE_MAX_HOMEBREW * sizeof(*names));
    size_t found = 0;
    DIR *d = names ? opendir(dir) : NULL;
    if (d) {
        struct dirent *ent;
        while (found < PACKAGE_MAX_HOMEBREW && (ent = readdir(d))) {
            char path[256];
            struct stat st;
            if (!zip_title_id_valid(ent->d_name)) continue;
            snprintf(path, sizeof(path), "%s/%s", dir, ent->d_name);
            if (!lstat(path, &st) && S_ISDIR(st.st_mode)) snprintf(names[found++], 16, "%s", ent->d_name);
        }
        closedir(d);
    }
    if (found) qsort(names, found, sizeof(*names), compare_ids);
    for (size_t i = 0; i < found; i++) json_append(jb, "%s\"%s\"", i ? "," : "", names[i]);
    free(names);
}

size_t package_installed_json(char *out, size_t size) {
    JsonListBuilder jb = { out, size, 0, 1, 0 };
    PackageRecord *items; size_t count;
    if (package_records_load(&items, &count)) {
        pldmgr_log("[PLDMGR] Package records unreadable: %s\n", PACKAGES_RECORD_PATH);
        items = NULL; count = 0;
    }
    json_append(&jb, "{\"apps\":[");
    for (size_t i = 0; i < count; i++) {
        char id[6 * 128], version[6 * 64], at[6 * 64];
        json_escape_checked(&jb, items[i].id, id, sizeof(id));
        json_escape_checked(&jb, items[i].version, version, sizeof(version));
        json_escape_checked(&jb, items[i].installed_at, at, sizeof(at));
        json_append(&jb, "%s{\"title_id\":\"%s\",\"id\":\"%s\",\"version\":\"%s\",\"installed_at\":\"%s\"}",
                    i ? "," : "", items[i].title_id, id, version, at);
    }
    free(items);
    json_append(&jb, "],\"homebrew\":[");
    append_title_dirs(&jb, PACKAGE_HOMEBREW_DIR);
    json_append(&jb, "],\"registered\":[");
    append_title_dirs(&jb, PACKAGE_REGISTERED_DIR);
    json_append(&jb, "],\"free_bytes\":%llu}", (unsigned long long)free_bytes());
    return jb.error ? 0 : jb.pos;
}
