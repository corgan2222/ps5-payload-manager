/* "New" marks for catalog entries: the "new since" time and the keys of the
 * entries the user opened, in one small text file (see catalog_seen.h). */
#include <errno.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "catalog_seen.h"
#include "json_helpers.h"
#include "pldmgr.h"

#define FIRST_START_WINDOW (7 * 24 * 60 * 60)
#define TIME_LEN 20 /* 2026-12-12T00:29:17Z */

time_t (*catalog_seen_clock)(time_t *) = time;
static pthread_mutex_t seen_lock = PTHREAD_MUTEX_INITIALIZER;

typedef struct {
    char since[TIME_LEN + 1];
    int count;
    char keys[CATALOG_SEEN_MAX_KEYS][CATALOG_SEEN_MAX_KEY + 1];
} SeenState;

static void format_time(time_t t, char *out) {
    struct tm tm;
    gmtime_r(&t, &tm);
    if (strftime(out, TIME_LEN + 1, "%Y-%m-%dT%H:%M:%SZ", &tm) != TIME_LEN) out[0] = '\0';
}

static int time_valid(const char *s, size_t n) {
    static const char shape[] = "dddd-dd-ddTdd:dd:ddZ";
    if (n != TIME_LEN) return 0;
    for (size_t i = 0; i < n; i++)
        if (shape[i] == 'd' ? (s[i] < '0' || s[i] > '9') : s[i] != shape[i]) return 0;
    return 1;
}

/* Keys go into the file one per line and into JSON without escaping. */
static int key_valid(const char *s, size_t n) {
    if (!n || n > CATALOG_SEEN_MAX_KEY) return 0;
    for (size_t i = 0; i < n; i++) {
        unsigned char c = (unsigned char)s[i];
        if (c < 0x20 || c == 0x7f || c == '"' || c == '\\') return 0;
    }
    return 1;
}

static int add_key(SeenState *st, const char *s, size_t n) {
    if (!key_valid(s, n)) return -1;
    for (int i = 0; i < st->count; i++)
        if (strlen(st->keys[i]) == n && !memcmp(st->keys[i], s, n)) return 0;
    if (st->count >= CATALOG_SEEN_MAX_KEYS) return -1;
    memcpy(st->keys[st->count], s, n);
    st->keys[st->count++][n] = '\0';
    return 0;
}

static int save(const SeenState *st) {
    size_t cap = TIME_LEN + 2 + (size_t)st->count * (CATALOG_SEEN_MAX_KEY + 1), pos = 0;
    char *text = malloc(cap);
    if (!text) return -1;
    pos += (size_t)snprintf(text, cap, "%s\n", st->since);
    for (int i = 0; i < st->count; i++)
        pos += (size_t)snprintf(text + pos, cap - pos, "%s\n", st->keys[i]);
    if (mkdir_if_missing(PLDMGR_DATA_DIR)) { free(text); return -1; }
    int rc = write_file_text(CATALOG_SEEN_PATH, text, pos);
    free(text);
    return rc;
}

/* A first line that is not a time means the file is not ours: start over.
 * Bad key lines are dropped, the rest kept. */
static int load(SeenState *st) {
    memset(st, 0, sizeof(*st));
    char *text = NULL;
    size_t size = 0;
    int ok = 0;
    if (!read_file_text(CATALOG_SEEN_PATH, &text, &size)) {
        const char *p = text, *end = text + size;
        for (int line = 0; p < end; line++) {
            const char *nl = memchr(p, '\n', (size_t)(end - p));
            const char *stop = nl ? nl : end;
            size_t n = (size_t)(stop - p);
            if (n && p[n - 1] == '\r') n--;
            if (line == 0) {
                if (!time_valid(p, n)) break;
                memcpy(st->since, p, n);
                st->since[n] = '\0';
                ok = 1;
            } else if (n) {
                add_key(st, p, n);
            }
            p = stop + 1;
        }
        free(text);
    } else if (errno != ENOENT) {
        pldmgr_log("[PLDMGR] Could not read %s, starting over\n", CATALOG_SEEN_PATH);
    }
    if (ok) return 0;
    memset(st, 0, sizeof(*st));
    format_time(catalog_seen_clock(NULL) - FIRST_START_WINDOW, st->since);
    return save(st);
}

static int write_json(const SeenState *st, char *out, size_t size) {
    JsonListBuilder jb = { out, size, 0, 1, 0 };
    json_append(&jb, "{\"since\":\"%s\",\"seen\":[", st->since);
    for (int i = 0; i < st->count; i++)
        json_append(&jb, "%s\"%s\"", i ? "," : "", st->keys[i]);
    json_append(&jb, "]}");
    if (jb.error) { if (size) out[0] = '\0'; return 500; }
    return 200;
}

static int error_body(char *out, size_t size, int status, const char *message) {
    json_format(out, size, "{\"ok\":false,\"message\":\"%s\"}", message);
    return status;
}

int catalog_seen_json(char *out, size_t size) {
    SeenState *st = malloc(sizeof(*st));
    if (!st) return error_body(out, size, 500, "Out of memory");
    pthread_mutex_lock(&seen_lock);
    /* A failed first-start write still answers: the next read tries again. */
    load(st);
    int status = write_json(st, out, size);
    pthread_mutex_unlock(&seen_lock);
    free(st);
    return status;
}

typedef struct { SeenState *st; int all, has_seen, invalid; } Request;

static int seen_item(const char *start, const char *end, void *context) {
    Request *req = context;
    char key[CATALOG_SEEN_MAX_KEY + 1];
    if (json_decode_string(start, end, key, sizeof(key)) || add_key(req->st, key, strlen(key))) req->invalid = 1;
    return 0;
}

static int member(const char *key, const char *start, const char *end, void *context) {
    Request *req = context;
    if (!strcmp(key, "all")) {
        req->all = (size_t)(end - start) == 4 && !memcmp(start, "true", 4);
    } else if (!strcmp(key, "seen")) {
        req->has_seen = 1;
        req->st->count = 0;
        if (*start != '[' || json_visit_array(start, end, seen_item, req)) req->invalid = 1;
    }
    return 0;
}

int catalog_seen_update(const char *body, size_t length, char *out, size_t size) {
    if (!body || !length) return error_body(out, size, 400, "Empty request");
    SeenState *st = malloc(sizeof(*st));
    if (!st) return error_body(out, size, 500, "Out of memory");
    pthread_mutex_lock(&seen_lock);
    int status;
    load(st);
    Request req = { st, 0, 0, 0 };
    if (json_visit_object(body, body + length, member, &req) || req.invalid || (!req.all && !req.has_seen)) {
        status = error_body(out, size, 400, "Invalid request");
    } else {
        if (req.all) {
            st->count = 0;
            format_time(catalog_seen_clock(NULL), st->since);
        }
        status = save(st) ? error_body(out, size, 500, "Could not save") : write_json(st, out, size);
    }
    pthread_mutex_unlock(&seen_lock);
    free(st);
    return status;
}
