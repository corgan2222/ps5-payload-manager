#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <ctype.h>
#include <time.h>
#include <unistd.h>
#include <curl/curl.h>
#include <stdint.h>
#include <stdarg.h>
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <sys/stat.h>
#include "sha256.h"
#include "utils.h"

#include "repository.h"
#include "collection_helpers.h"
#include "sources.h"
#include "slot.h"
#include "json_helpers.h"
#include "pldmgr.h"
#include "assets_cacert_pem.h"

/* ── cURL download helper ──────────────────────────────────── */

typedef struct {
    FILE *file; size_t bytes, limit;
    DownloadProgress progress; void *context;
} DownloadOutput;
static size_t write_data(void *ptr, size_t size, size_t nmemb, void *context) {
    DownloadOutput *out = context;
    if (size && nmemb > SIZE_MAX / size) return 0;
    size_t bytes = size * nmemb;
    if (bytes > out->limit - out->bytes) return 0;
    size_t written = fwrite(ptr, 1, bytes, out->file);
    out->bytes += written;
    if (out->progress) out->progress(out->bytes, out->context);
    return written;
}

/* progress != NULL marks a large download (package ZIPs of up to a few hundred
 * MB): no overall time limit, it only fails when the transfer stalls. */
static int download(const char *url, const char *out_path, size_t limit,
                    DownloadProgress progress, void *context) {
    if (!url || !out_path || !limit ||
        (strncasecmp(url, "https://", 8) && strncasecmp(url, "http://", 7))) return -1;
    FILE *fp = fopen(out_path, "wb");
    if (!fp) return -1;
    CURL *curl = curl_easy_init();
    CURLcode res = CURLE_FAILED_INIT;
    DownloadOutput output = { fp, 0, limit, progress, context };
    if (curl) {
#define SET_OPTION(option, value) do { res = curl_easy_setopt(curl, option, value); if (res != CURLE_OK) goto finished; } while (0)
        SET_OPTION(CURLOPT_URL, url);
        SET_OPTION(CURLOPT_NOSIGNAL, 1L);
        SET_OPTION(CURLOPT_CONNECTTIMEOUT, strcmp(url, REPOSITORY_SOURCE_URL) ? 10L : 3L);
        if (progress) {
            SET_OPTION(CURLOPT_LOW_SPEED_LIMIT, 1024L);
            SET_OPTION(CURLOPT_LOW_SPEED_TIME, 60L);
        } else {
            SET_OPTION(CURLOPT_TIMEOUT, strcmp(url, REPOSITORY_SOURCE_URL) ? 60L : 5L);
        }
        SET_OPTION(CURLOPT_WRITEFUNCTION, write_data);
        SET_OPTION(CURLOPT_WRITEDATA, &output);
        SET_OPTION(CURLOPT_USERAGENT, "pldmgr/1.0");
        struct curl_blob blob = { (void *)assets_cacert_pem, assets_cacert_pem_len, CURL_BLOB_COPY };
        SET_OPTION(CURLOPT_CAINFO_BLOB, &blob);
        SET_OPTION(CURLOPT_SSL_VERIFYPEER, 1L);
        SET_OPTION(CURLOPT_SSL_VERIFYHOST, 2L);
        SET_OPTION(CURLOPT_FOLLOWLOCATION, 1L);
        SET_OPTION(CURLOPT_MAXREDIRS, 5L);
        SET_OPTION(CURLOPT_MAXFILESIZE_LARGE, (curl_off_t)limit);
#if LIBCURL_VERSION_NUM >= 0x075500
        SET_OPTION(CURLOPT_PROTOCOLS_STR, "http,https");
        SET_OPTION(CURLOPT_REDIR_PROTOCOLS_STR, strncasecmp(url, "https://", 8) ? "http,https" : "https");
#else
        SET_OPTION(CURLOPT_PROTOCOLS, (long)(CURLPROTO_HTTP | CURLPROTO_HTTPS));
        SET_OPTION(CURLOPT_REDIR_PROTOCOLS, strncasecmp(url, "https://", 8) ? (long)(CURLPROTO_HTTP | CURLPROTO_HTTPS) : (long)CURLPROTO_HTTPS);
#endif
        res = curl_easy_perform(curl);
        long status = 0;
        if (res == CURLE_OK && (curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &status) != CURLE_OK || status != 200))
            res = CURLE_HTTP_RETURNED_ERROR;
finished:
        if (res != CURLE_OK) pldmgr_log("[PLDMGR] Verified download failed: %s (%s)\n", url, curl_easy_strerror(res));
        curl_easy_cleanup(curl);
#undef SET_OPTION
    }
    int failed = res != CURLE_OK || ferror(fp);
    if (fflush(fp)) failed = 1;
    if (!failed && fsync(fileno(fp))) failed = 1;
    if (fclose(fp)) failed = 1;
    if (failed) { remove(out_path); return -1; }
    return 0;
}

int download_to_file_limited(const char *url, const char *out_path, size_t limit) {
    return download(url, out_path, limit, NULL, NULL);
}

int download_to_file_progress(const char *url, const char *out_path, size_t limit,
                              DownloadProgress progress, void *context) {
    return progress ? download(url, out_path, limit, progress, context) : -1;
}

int download_to_file(const char *url, const char *out_path) {
    return download_to_file_limited(url, out_path, PLDMGR_PAYLOAD_DOWNLOAD_LIMIT);
}

/* Optional numeric members: plain JSON integers only. */
static int number_member(const char *key, const char *start, const char *end, void *context) {
    RepoPayload *item = context;
    int is_port = !strcmp(key, "port"), is_min = !strcmp(key, "fw_min"), is_max = !strcmp(key, "fw_max");
    if (!is_port && !is_min && !is_max && strcmp(key, "stars")) return 0;
    int value = 0;
    for (const char *c = start; c < end; c++) {
        if (*c < '0' || *c > '9' || value > 99999999) return 0;
        value = value * 10 + (*c - '0');
    }
    if (start >= end) return 0;
    if (is_port) { if (value >= 1 && value <= 65535) item->port = value; }
    else if (is_min || is_max) { if (value >= 100 && value <= 9999) *(is_min ? &item->fw_min : &item->fw_max) = value; }
    else item->stars = value;
    return 0;
}

/* ── Dependencies ("requires" / "recommends") ─────────────────
 * Each item names its target by "id" or by "repo" (GitHub owner/name, with an
 * optional "file" glob). A malformed item is dropped with a log line; the
 * payload entry itself always stays. The UI resolves targets only among
 * entries of the user's enabled sources, so an item never carries a URL. */

static int dep_chars(const char *s, size_t max, const char *extra) {
    size_t n = strlen(s);
    if (!n || n > max) return 0;
    for (; *s; s++)
        if (!isalnum((unsigned char)*s) && !strchr(extra, *s)) return 0;
    return 1;
}

static int dep_repo_valid(const char *repo) {
    const char *slash = strchr(repo, '/');
    if (!slash || strchr(slash + 1, '/')) return 0;
    char owner[64];
    size_t owner_len = (size_t)(slash - repo);
    if (!owner_len || owner_len > 39) return 0;
    memcpy(owner, repo, owner_len);
    owner[owner_len] = 0;
    return dep_chars(owner, 39, "_.-") && dep_chars(slash + 1, 100, "_.-");
}

static int dep_text_valid(const char *s, int path_chars_allowed) {
    for (; *s; s++)
        if ((unsigned char)*s < 0x20 || *s == 0x7f || (!path_chars_allowed && (*s == '/' || *s == '\\'))) return 0;
    return 1;
}

typedef struct {
    RepoPayload *item;
    const char *level;
    int count, written, seen;
    size_t used;
} DepContext;

static void dep_drop(const DepContext *c, const char *why) {
    pldmgr_log("[PLDMGR] Catalog entry %s: %s dependency dropped (%s)\n", c->item->id, c->level, why);
}

static int dep_append(DepContext *c, const char *fmt, ...) __attribute__((format(printf, 2, 3)));
static int dep_append(DepContext *c, const char *fmt, ...) {
    va_list args;
    va_start(args, fmt);
    size_t room = sizeof(c->item->deps) - c->used;
    int n = vsnprintf(c->item->deps + c->used, room, fmt, args);
    va_end(args);
    if (n < 0 || (size_t)n >= room) { c->item->deps[c->used] = 0; return -1; }
    c->used += (size_t)n;
    return 0;
}

static int dependency_value(const char *start, const char *end, void *context) {
    DepContext *c = context;
    char id[128], repo[160], file[128], min_version[32], order[8], note[REPOSITORY_DEP_NOTE_MAX + 1];
    if (*start != '{') { dep_drop(c, "not an object"); return 0; }
    if (c->count >= REPOSITORY_MAX_DEPENDENCIES) { dep_drop(c, "more than 8"); return 0; }
    int r_id = json_extract_string(start, end, "id", id, sizeof(id));
    int r_repo = json_extract_string(start, end, "repo", repo, sizeof(repo));
    int r_file = json_extract_string(start, end, "file", file, sizeof(file));
    int r_min = json_extract_string(start, end, "min_version", min_version, sizeof(min_version));
    int r_order = json_extract_string(start, end, "order", order, sizeof(order));
    int r_note = json_extract_string_prefix(start, end, "note", note, sizeof(note));
#define DEP_FIELD_OK(r) ((r) == JSON_STRING_OK || (r) == JSON_STRING_MISSING)
    if (!DEP_FIELD_OK(r_id) || !DEP_FIELD_OK(r_repo) || !DEP_FIELD_OK(r_file) ||
        !DEP_FIELD_OK(r_min) || !DEP_FIELD_OK(r_order) ||
        (!DEP_FIELD_OK(r_note) && r_note != JSON_STRING_TRUNCATED)) { dep_drop(c, "malformed field"); return 0; }
#undef DEP_FIELD_OK
    if (!id[0] && !repo[0]) { dep_drop(c, "neither id nor repo"); return 0; }
    if (id[0] && !dep_chars(id, 127, "._-")) { dep_drop(c, "invalid id"); return 0; }
    for (const char *s = id; *s; s++) if (isupper((unsigned char)*s)) { dep_drop(c, "invalid id"); return 0; }
    if (repo[0] && !dep_repo_valid(repo)) { dep_drop(c, "invalid repo"); return 0; }
    if (file[0] && (!repo[0] || !dep_text_valid(file, 0))) { dep_drop(c, "invalid file"); return 0; }
    if (min_version[0] && !dep_chars(min_version, 31, "._+-")) { dep_drop(c, "invalid min_version"); return 0; }
    if (order[0] && strcmp(order, "before") && strcmp(order, "after")) { dep_drop(c, "invalid order"); return 0; }
    if (!dep_text_valid(note, 1)) { dep_drop(c, "invalid note"); return 0; }
    if (r_note == JSON_STRING_TRUNCATED) {
        size_t length = strlen(note);
        while (length && ((unsigned char)note[length] & 0xc0) == 0x80) length--;
        note[length] = 0;
    }
    if (id[0] && !strcmp(id, c->item->id)) { dep_drop(c, "points to itself"); return 0; }

    /* Only [A-Za-z0-9._+/-] reach the output unescaped; file and note are escaped. */
    char file_e[6 * sizeof(file)], note_e[6 * sizeof(note)];
    if (pldmgr_json_escape(file, file_e, sizeof(file_e)) || pldmgr_json_escape(note, note_e, sizeof(note_e))) {
        dep_drop(c, "malformed field"); return 0;
    }
    /* A conflict has no load order and no minimum version: it names the other entry and a note. */
    int conflict = !strcmp(c->level, "conflicts");
    if (conflict) min_version[0] = 0;
    size_t mark = c->used;
    int failed = dep_append(c, "%s{", c->written ? "," : "");
    const char *sep = "";
    if (!failed && !conflict) { failed = dep_append(c, "\"order\":\"%s\"", order[0] ? order : "before"); sep = ","; }
    if (!failed && id[0]) { failed = dep_append(c, "%s\"id\":\"%s\"", sep, id); sep = ","; }
    if (!failed && repo[0]) { failed = dep_append(c, "%s\"repo\":\"%s\"", sep, repo); sep = ","; }
    if (!failed && file[0]) failed = dep_append(c, ",\"file\":\"%s\"", file_e);
    if (!failed && min_version[0]) failed = dep_append(c, ",\"min_version\":\"%s\"", min_version);
    if (!failed && note[0]) failed = dep_append(c, ",\"note\":\"%s\"", note_e);
    if (!failed) failed = dep_append(c, "}");
    if (failed) { c->used = mark; c->item->deps[mark] = 0; dep_drop(c, "no room left"); return 0; }
    c->count++;
    c->written++;
    return 0;
}

static int dependency_member(const char *key, const char *start, const char *end, void *context) {
    DepContext *c = context;
    if (strcmp(key, c->level) || c->seen) return 0;
    c->seen = 1;
    if (*start != '[') { dep_drop(c, "not an array"); return 0; }
    size_t mark = c->used;
    if (dep_append(c, ",\"%s\":[", c->level)) return 0;
    c->written = 0;
    json_visit_array(start, end, dependency_value, c);
    if (!c->written || dep_append(c, "]")) { c->used = mark; c->item->deps[mark] = 0; }
    return 0;
}

/* "process_names": names the entry's processes run under when they differ from its file name
 * (an auto-launcher and the payload it starts). Kernel process names: letters, digits, ._-,
 * at most 31 characters; at most 8 names. Malformed names are dropped one by one. */
static int process_name_value(const char *start, const char *end, void *context) {
    DepContext *c = context;
    char name[64];
    if (json_decode_string(start, end, name, sizeof(name)) || !dep_chars(name, 31, "._-")) { dep_drop(c, "invalid process name"); return 0; }
    if (c->count >= REPOSITORY_MAX_DEPENDENCIES) { dep_drop(c, "more than 8"); return 0; }
    if (dep_append(c, "%s\"%s\"", c->written ? "," : "", name)) { dep_drop(c, "no room left"); return 0; }
    c->count++;
    c->written++;
    return 0;
}

static int process_names_member(const char *key, const char *start, const char *end, void *context) {
    DepContext *c = context;
    if (strcmp(key, "process_names") || c->seen) return 0;
    c->seen = 1;
    if (*start != '[') { dep_drop(c, "not an array"); return 0; }
    size_t mark = c->used;
    if (dep_append(c, ",\"process_names\":[")) return 0;
    c->written = 0;
    json_visit_array(start, end, process_name_value, c);
    if (!c->written || dep_append(c, "]")) { c->used = mark; c->item->deps[mark] = 0; }
    return 0;
}

/* "ports": further ports besides "port", [{ "port": 9162, "name": "screenshots and videos" }].
 * A port 1..65535 that is not the main port and not listed twice, a name of 1 to 60 characters
 * without control characters; at most 8. A malformed item is dropped on its own. An optional
 * "protocol" (as "port_protocol" for the main port) is passed on when it is not "http"; absent
 * means http. */
typedef struct { int port; int seen; } PortNumber;

/* A protocol name worth passing on: 1 to 10 lower-case letters, not "http". */
static int port_protocol(const char *start, const char *end, const char *key, char out[16]) {
    if (json_extract_string(start, end, key, out, 16) != JSON_STRING_OK) return 0;
    size_t n = strlen(out);
    if (!n || n > 10 || !strcmp(out, "http")) return 0;
    for (const char *ch = out; *ch; ch++) if (*ch < 'a' || *ch > 'z') return 0;
    return 1;
}

static int port_number_member(const char *key, const char *start, const char *end, void *context) {
    PortNumber *n = context;
    if (strcmp(key, "port")) return 0;
    n->seen++;
    long value = 0;
    if (start >= end || end - start > 5) return 0;
    for (const char *c = start; c < end; c++) { if (*c < '0' || *c > '9') return 0; value = value * 10 + (*c - '0'); }
    if (value >= 1 && value <= 65535) n->port = (int)value;
    return 0;
}

static int extra_port_value(const char *start, const char *end, void *context) {
    DepContext *c = context;
    if (*start != '{') { dep_drop(c, "port not an object"); return 0; }
    PortNumber n = { 0, 0 };
    char name[4 * 60 + 1];
    if (json_visit_object(start, end, port_number_member, &n) || n.seen != 1 || !n.port) { dep_drop(c, "invalid port"); return 0; }
    size_t characters = 0;
    if (json_extract_string(start, end, "name", name, sizeof(name)) == JSON_STRING_OK)
        for (const char *ch = name; *ch; ch++) if (((unsigned char)*ch & 0xc0) != 0x80) characters++;
    if (!characters || characters > 60 || !dep_text_valid(name, 1)) { dep_drop(c, "invalid port name"); return 0; }
    if (n.port == c->item->port) return 0;
    char seen[16];
    snprintf(seen, sizeof(seen), "{\"port\":%d,", n.port);
    const char *list = strstr(c->item->deps, ",\"ports\":[");
    if (list && strstr(list, seen)) return 0;
    if (c->count >= REPOSITORY_MAX_DEPENDENCIES) { dep_drop(c, "more than 8"); return 0; }
    char name_e[6 * sizeof(name)], protocol[16];
    int has_protocol = port_protocol(start, end, "protocol", protocol);
    if (pldmgr_json_escape(name, name_e, sizeof(name_e)) ||
        dep_append(c, "%s{\"port\":%d,\"name\":\"%s\"%s%s%s}", c->written ? "," : "", n.port, name_e,
                   has_protocol ? ",\"protocol\":\"" : "", has_protocol ? protocol : "", has_protocol ? "\"" : "")) { dep_drop(c, "no room left"); return 0; }
    c->count++;
    c->written++;
    return 0;
}

static int extra_ports_member(const char *key, const char *start, const char *end, void *context) {
    DepContext *c = context;
    if (strcmp(key, "ports") || c->seen) return 0;
    c->seen = 1;
    if (*start != '[') { dep_drop(c, "not an array"); return 0; }
    size_t mark = c->used;
    if (dep_append(c, ",\"ports\":[")) return 0;
    c->written = 0;
    json_visit_array(start, end, extra_port_value, c);
    if (!c->written || dep_append(c, "]")) { c->used = mark; c->item->deps[mark] = 0; }
    return 0;
}

static void parse_dependencies(const char *start, const char *end, RepoPayload *item) {
    DepContext c = { item, "requires", 0, 0, 0, 0 };
    item->deps[0] = 0;
    json_visit_object(start, end, dependency_member, &c); /* required items count first */
    c.level = "recommends";
    c.seen = 0;
    json_visit_object(start, end, dependency_member, &c);
    /* Conflicts and process names have limits of their own. */
    c.level = "conflicts";
    c.seen = 0;
    c.count = 0;
    json_visit_object(start, end, dependency_member, &c);
    c.level = "process_names";
    c.seen = 0;
    c.count = 0;
    json_visit_object(start, end, process_names_member, &c);
    c.level = "ports";
    c.seen = 0;
    c.count = 0;
    json_visit_object(start, end, extra_ports_member, &c);
    char protocol[16];
    if (item->port && port_protocol(start, end, "port_protocol", protocol))
        dep_append(&c, ",\"port_protocol\":\"%s\"", protocol);
}

typedef struct {
    int (*found)(const char *id, void *context);
    void *context;
    int stop;
} ConflictVisit;

static int conflict_value(const char *start, const char *end, void *context) {
    ConflictVisit *v = context;
    char id[128];
    if (!v->stop && json_extract_string(start, end, "id", id, sizeof(id)) == JSON_STRING_OK && id[0])
        v->stop = v->found(id, v->context);
    return 0;
}

static int conflict_member(const char *key, const char *start, const char *end, void *context) {
    if (!strcmp(key, "conflicts") && *start == '[') json_visit_array(start, end, conflict_value, context);
    return 0;
}

int repository_catalog_updated(const char *json, size_t size, char *out, size_t out_size) {
    if (!out || out_size < 2) return 0;
    out[0] = 0;
    if (!json || !size) return 0;
    const char *p = json, *end = json + size;
    while (p < end && (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n')) p++;
    if (p >= end || *p != '{') return 0;
    char value[64];
    if (json_extract_string(p, end, "updated", value, sizeof(value)) != JSON_STRING_OK) return 0;
    /* An ISO 8601 time: "2026-12-11T13:43:00Z", with seconds, fractions or an offset. */
    size_t n = strlen(value);
    if (n < 10 || n > 35 || n >= out_size || value[4] != '-' || value[7] != '-') return 0;
    for (size_t i = 0; i < n; i++)
        if (!isdigit((unsigned char)value[i]) && !strchr("-:T.Z+", value[i])) return 0;
    memcpy(out, value, n + 1);
    return 1;
}

typedef struct {
    void (*found)(const char *name, void *context);
    void *context;
} NameVisit;

static int process_name_item(const char *start, const char *end, void *context) {
    NameVisit *v = context;
    char name[64];
    if (!json_decode_string(start, end, name, sizeof(name)) && name[0]) v->found(name, v->context);
    return 0;
}

static int process_names_list(const char *key, const char *start, const char *end, void *context) {
    if (!strcmp(key, "process_names") && *start == '[') json_visit_array(start, end, process_name_item, context);
    return 0;
}

void repository_process_names(const RepoPayload *item, void (*found)(const char *name, void *context), void *context) {
    if (!item || !item->deps[0] || !found) return;
    char text[sizeof(item->deps) + 2];
    snprintf(text, sizeof(text), "{%s}", item->deps + 1);
    NameVisit v = { found, context };
    json_visit_object(text, text + strlen(text), process_names_list, &v);
}

int repository_conflict_ids(const RepoPayload *item, int (*found)(const char *id, void *context), void *context) {
    if (!item || !item->deps[0] || !found) return 0;
    /* deps holds members with a leading comma: wrap them into an object and read it back. */
    char text[sizeof(item->deps) + 2];
    snprintf(text, sizeof(text), "{%s}", item->deps + 1);
    ConflictVisit v = { found, context, 0 };
    json_visit_object(text, text + strlen(text), conflict_member, &v);
    return v.stop;
}

int repository_checksum_valid(const char *checksum) {
    if (!checksum) return 0;
    if (!checksum[0]) return 1; /* Missing/empty remains optional. */
    if (strlen(checksum) != 64) return 0;
    for (size_t i = 0; i < 64; i++)
        if (!((checksum[i] >= '0' && checksum[i] <= '9') ||
              (checksum[i] >= 'a' && checksum[i] <= 'f') ||
              (checksum[i] >= 'A' && checksum[i] <= 'F'))) return 0;
    return 1;
}
int repository_entry_valid(const RepoPayload *entry) {
    if (!entry || !entry->filename[0] || entry->filename[0] == '.' ||
        strchr(entry->filename, '/') || strstr(entry->filename, "..") ||
        is_pldmgr_name(entry->id) || is_pldmgr_name(entry->name) || is_pldmgr_name(entry->filename) ||
        !repository_checksum_valid(entry->checksum)) return 0;
    const char *ext = strrchr(entry->filename, '.');
    return ext && (!strcasecmp(ext, ".elf") || !strcasecmp(ext, ".bin"));
}

/* ── JSON parsing ──────────────────────────────────────────── */

static const char *skip_top_level_wrapper(const char *json) {
    const char *p = json;
    int in_string = 0, escaped = 0;

    while (*p && isspace((unsigned char)*p)) p++;
    if (*p != '{') return json;

    const char *q = p + 1;
    int depth = 1, is_wrapper = 0;

    while (*q && depth > 0) {
        if (in_string) {
            if (escaped) escaped = 0;
            else if (*q == '\\') escaped = 1;
            else if (*q == '"') in_string = 0;
        } else {
            if (*q == '"') {
                in_string = 1;
                if (depth == 1 && strncmp(q, "\"payloads\"", 10) == 0) {
                    is_wrapper = 1;
                    break;
                }
            } else if (*q == '{') depth++;
            else if (*q == '}' && --depth == 0) break;
        }
        q++;
    }

    if (is_wrapper) return p + 1;
    return json;
}

static const char *find_next_object_start(const char *p) {
    int in_string = 0, escaped = 0;

    while (*p) {
        if (in_string) {
            if (escaped) escaped = 0;
            else if (*p == '\\') escaped = 1;
            else if (*p == '"') in_string = 0;
        } else {
            if (*p == '"') in_string = 1;
            else if (*p == '{') return p;
        }
        p++;
    }
    return NULL;
}

int parse_repository_payloads(const char *json, RepoPayload **out_items, size_t *out_count) {
    const char *p;
    RepoPayload *items = NULL;
    size_t count = 0, capacity = 0;

    if (!out_items || !out_count) return -1;
    *out_items = NULL;
    *out_count = 0;

    if (!json || strnlen(json, 16 * 1024 * 1024 + 1) > 16 * 1024 * 1024) return -1;
    p = skip_top_level_wrapper(json);
    if (!p) return 0;

    while ((p = find_next_object_start(p)) != NULL) {
        const char *end = p + 1;
        int depth = 1, in_string = 0, escaped = 0;

        while (*end && depth > 0) {
            if (in_string) {
                if (escaped) escaped = 0;
                else if (*end == '\\') escaped = 1;
                else if (*end == '"') in_string = 0;
            } else {
                if (*end == '"') in_string = 1;
                else if (*end == '{') depth++;
                else if (*end == '}') depth--;
            }
            if (depth > 0) end++;
        }

        if (!*end && depth > 0) { free(items); return -1; }

        RepoPayload entry;
        RepoPayload *item = &entry;

        memset(item, 0, sizeof(*item));
        if (json_extract_string(p, end + 1, "name", item->name, sizeof(item->name)) != 0 ||
            json_extract_string(p, end + 1, "filename", item->filename, sizeof(item->filename)) != 0 ||
            json_extract_string(p, end + 1, "url", item->url, sizeof(item->url)) != 0) {
            p = end + 1;
            continue;
        }

        /* Extract id or fallback to slug(name) */
        json_extract_string(p, end + 1, "id", item->id, sizeof(item->id));
        if (item->id[0] == '\0') {
            slot_slug(item->name, item->id, sizeof(item->id));
        }

        json_extract_string(p, end + 1, "source", item->source, sizeof(item->source));
        json_extract_string(p, end + 1, "source_direct", item->source_direct, sizeof(item->source_direct));
        json_extract_string_prefix(p, end + 1, "description", item->description, sizeof(item->description));
        json_extract_string(p, end + 1, "last_update", item->last_update, sizeof(item->last_update));
        json_extract_string(p, end + 1, "version", item->version, sizeof(item->version));
        int checksum_result = json_extract_string(p, end + 1, "checksum", item->checksum, sizeof(item->checksum));
        /* A supplied oversized/non-string hash must not turn into an absent,
         * optional checksum after extraction fails. Hex validation is separate. */
        if ((checksum_result != JSON_STRING_OK && checksum_result != JSON_STRING_MISSING) ||
            !repository_checksum_valid(item->checksum)) {
            p = end + 1;
            continue;
        }
        json_extract_string(p, end + 1, "author", item->author, sizeof(item->author));
        json_extract_string(p, end + 1, "details_url", item->details_url, sizeof(item->details_url));
        /* Optional "port" (integer 1..65535) and "stars" (integer); anything else means unknown. */
        item->port = 0;
        item->stars = -1;
        item->fw_min = item->fw_max = 0;
        json_visit_object(p, end + 1, number_member, item);

        int notes_result = json_extract_string_prefix(p, end + 1, "release_notes",
                                                     item->release_notes, sizeof(item->release_notes));
        if (notes_result == JSON_STRING_TRUNCATED) {
            size_t length = strlen(item->release_notes);
            if (length > sizeof(item->release_notes) - 4) length = sizeof(item->release_notes) - 4;
            while (length && ((unsigned char)item->release_notes[length] & 0xc0) == 0x80) length--;
            strcpy(item->release_notes + length, "...");
        }

        json_extract_string(p, end + 1, "icon_key", item->icon_key, sizeof(item->icon_key));

        if (json_extract_string(p, end + 1, "category", item->category, sizeof(item->category)) != 0 ||
            strlen(item->category) == 0) {
            strncpy(item->category, "Uncategorized", sizeof(item->category) - 1);
        }
        /* Optional; anything but a string that fits stays "" (never cut). */
        json_extract_string(p, end + 1, "group", item->group, sizeof(item->group));
        json_extract_string(p, end + 1, "added", item->added, sizeof(item->added));
        parse_dependencies(p, end + 1, item);

        RepoPayload *tmp = (RepoPayload *)collection_reserve(items, &capacity, count + 1, sizeof(RepoPayload));
        if (!tmp) {
            free(items);
            return -1;
        }
        items = tmp;
        items[count] = *item;
        count++;
        p = end + 1;
    }

    *out_items = items;
    *out_count = count;
    return 0;
}

int repository_ensure_fresh(int force_refresh) {
    return sources_ensure_fresh(REPOSITORY_SOURCE_URL, force_refresh);
}

size_t repository_list_json(char *json_buf, size_t buf_size, int force_refresh) {
    return sources_multi_repository_list_json(json_buf, buf_size, force_refresh);
}


/* Self-updates deliberately retain the pre-slot layout: old launchers scan it. */
static pthread_mutex_t self_update_mutex = PTHREAD_MUTEX_INITIALIZER;

static int self_version_valid(const char *version) {
    const char *p = version;
    if (!p) return 0;
    if (*p == 'v' || *p == 'V') p++;
    /* Stable major.minor.patch releases are understood by every old launcher. */
    for (int part = 0; part < 3; part++) {
        int digits = 0;
        while (*p >= '0' && *p <= '9') { p++; if (++digits > 9) return 0; }
        if (!digits) return 0;
        if (part < 2 && *p++ != '.') return 0;
    }
    return *p == '\0';
}

int repository_self_update_entry_valid(const RepoPayload *entry, const char *source_url) {
    if (!entry || !is_pldmgr_official_source(source_url) || strcmp(entry->id, "pldmgr") ||
        !is_pldmgr_name(entry->filename) || strchr(entry->filename, '/') ||
        strchr(entry->filename, '\\') || strstr(entry->filename, "..") ||
        !self_version_valid(entry->version) || !entry->checksum[0] ||
        !repository_checksum_valid(entry->checksum)) return 0;
    const char *ext = strrchr(entry->filename, '.');
    return ext && (!strcasecmp(ext, ".elf") || !strcasecmp(ext, ".bin"));
}

int repository_self_update_version_fd(int fd, char *version, size_t size) {
    struct stat st;
    unsigned char magic[4];
    if (!version || !size) return -1;
    version[0] = 0;
    if (fstat(fd, &st) || !S_ISREG(st.st_mode) || st.st_size <= 0 ||
        (uint64_t)st.st_size > PLDMGR_PAYLOAD_DOWNLOAD_LIMIT ||
        pread(fd, magic, 4, 0) != 4 || memcmp(magic, "\177ELF", 4)) return -1;
    /* Overlap covers a marker and its complete, bounded version across chunks. */
    char buffer[8192 + 74];
    size_t carry = 0;
    off_t offset = 0;
    while (offset < st.st_size) {
        ssize_t n = pread(fd, buffer + carry, 8192, offset);
        if (n < 0 && errno == EINTR) continue;
        if (n <= 0) return -1;
        size_t used = carry + (size_t)n;
        for (size_t i = 0; i + 11 < used; i++) {
            if (memcmp(buffer + i, "PLDMGR_VER:", 11)) continue;
            const char *v = buffer + i + 11;
            size_t available = used - i - 11;
            const char *end = memchr(v, 0, available < 64 ? available : 64);
            if (!end || (size_t)(end - v) >= size || *v < '0' || *v > '9' || !self_version_valid(v)) continue;
            strcpy(version, v);
            return 0;
        }
        offset += n;
        carry = used < 74 ? used : 74;
        memmove(buffer, buffer + used - carry, carry);
    }
    return -1;
}

static int check_self_update(char *out_path, size_t size, char *version, size_t version_size) {
    if (!out_path || !size || !version || version_size < 64) return 0;
    out_path[0] = 0;
    snprintf(version, version_size, "%s", MENU_VERSION);
    DIR *root = opendir(PAYLOADS_STORAGE_DIR);
    if (!root) return 0;
    struct dirent *dir;
    while ((dir = readdir(root))) {
        if (strcasecmp(dir->d_name, "pldmgr") && strcasecmp(dir->d_name, "payload-manager")) continue;
        char folder[768];
        snprintf(folder, sizeof(folder), "%s/%s", PAYLOADS_STORAGE_DIR, dir->d_name);
        DIR *d = opendir(folder);
        if (!d) continue;
        struct dirent *file;
        while ((file = readdir(d))) {
            char path[1024], candidate[64];
            snprintf(path, sizeof(path), "%s/%s", folder, file->d_name);
            int fd = slot_open_self_update(path);
            if (fd < 0) continue;
            int valid = repository_self_update_version_fd(fd, candidate, sizeof(candidate));
            close(fd);
            if (!valid && slot_version_compare(candidate, version) > 0 && strlen(path) < size) {
                strcpy(version, candidate);
                strcpy(out_path, path);
            }
        }
        closedir(d);
    }
    closedir(root);
    return out_path[0] != 0;
}

int repository_check_self_update(char *out_path, size_t size, char *version, size_t version_size) {
    pthread_mutex_lock(&self_update_mutex);
    int found = check_self_update(out_path, size, version, version_size);
    pthread_mutex_unlock(&self_update_mutex);
    return found;
}

int repository_install_self_update(const RepoPayload *entry, const char *source_url, const char *part_path) {
    if (!repository_self_update_entry_valid(entry, source_url)) return -1;
    int fd = open(part_path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
    if (fd < 0) return -1;
    char version[64], hash[65];
    int invalid = repository_self_update_version_fd(fd, version, sizeof(version)) ||
        slot_version_compare(version, entry->version) ||
        slot_version_compare(version, MENU_VERSION) <= 0 ||
        compute_sha256_file(part_path, hash) || strcasecmp(hash, entry->checksum) || fsync(fd);
    close(fd);
    if (invalid) return -1;
    pthread_mutex_lock(&self_update_mutex);
    char previous[1024], pending[64];
    check_self_update(previous, sizeof(previous), pending, sizeof(pending));
    int result = -1;
    if (slot_version_compare(version, pending) <= 0) goto done;
    const char *folder = PAYLOADS_STORAGE_DIR "/pldmgr";
    if (mkdir(folder, 0755) && errno != EEXIST) goto done;
    int parent_fd = open(PAYLOADS_STORAGE_DIR, O_RDONLY | O_DIRECTORY | O_NOFOLLOW);
    if (parent_fd < 0) goto done;
    int parent_sync = fsync(parent_fd);
    close(parent_fd);
    if (parent_sync) goto done;
    int dir_fd = open(folder, O_RDONLY | O_DIRECTORY | O_NOFOLLOW);
    if (dir_fd < 0) goto done;
    const char *v = version + (version[0] == 'v' || version[0] == 'V');
    char filename[128];
    snprintf(filename, sizeof(filename), "pldmgr_v%s.elf", v);
    if (renameat(AT_FDCWD, part_path, dir_fd, filename)) { close(dir_fd); goto done; }
    result = 0; /* Publication succeeded. Retain previous files if syncing fails. */
    if (fsync(dir_fd)) {
        pldmgr_log("[PLDMGR] Self-update published; directory sync failed.\n");
    } else {
        int scan_fd = dup(dir_fd);
        DIR *d = scan_fd >= 0 ? fdopendir(scan_fd) : NULL;
        if (!d && scan_fd >= 0) close(scan_fd);
        struct dirent *file;
        while (d && (file = readdir(d))) {
            const char *ext = strrchr(file->d_name, '.');
            if (strcmp(file->d_name, filename) && is_pldmgr_name(file->d_name) && ext &&
                (!strcasecmp(ext, ".elf") || !strcasecmp(ext, ".bin"))) {
                if (unlinkat(dir_fd, file->d_name, 0))
                    pldmgr_log("[PLDMGR] Could not remove previous self-update: %s\n", file->d_name);
            }
        }
        if (d) closedir(d);
        if (fsync(dir_fd)) pldmgr_log("[PLDMGR] Self-update cleanup sync failed.\n");
    }
    close(dir_fd);
done:
    pthread_mutex_unlock(&self_update_mutex);
    return result;
}
