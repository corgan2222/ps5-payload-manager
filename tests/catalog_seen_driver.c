/* The "new" marks file (src/catalog_seen.c) with real storage in a temporary
 * directory: first start, marking seen, mark all, malformed files and bad requests. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include "catalog_seen.h"
#include "pldmgr.h"

static int failures;
#define CHECK(cond) do { if (!(cond)) { fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #cond); failures++; } } while (0)

void pldmgr_log(const char *fmt, ...) { (void)fmt; }

static time_t now = 1797069600; /* 2026-12-12T10:00:00Z */
static time_t fixed_clock(time_t *out) { if (out) *out = now; return now; }

static char out[CATALOG_SEEN_RESPONSE_SIZE];

static void write_raw(const char *text) {
    FILE *f = fopen(CATALOG_SEEN_PATH, "wb");
    fputs(text, f);
    fclose(f);
}

static char *read_raw(void) {
    static char text[CATALOG_SEEN_RESPONSE_SIZE];
    FILE *f = fopen(CATALOG_SEEN_PATH, "rb");
    if (!f) { text[0] = '\0'; return text; }
    size_t n = fread(text, 1, sizeof(text) - 1, f);
    text[n] = '\0';
    fclose(f);
    return text;
}

static int post(const char *body) { return catalog_seen_update(body, strlen(body), out, sizeof(out)); }

int main(void) {
    catalog_seen_clock = fixed_clock;
    unlink(CATALOG_SEEN_PATH);

    /* First start: entries of the last seven days count as new, and the time is kept. */
    CHECK(catalog_seen_json(out, sizeof(out)) == 200);
    CHECK(!strcmp(out, "{\"since\":\"2026-12-05T10:00:00Z\",\"seen\":[]}"));
    CHECK(!strcmp(read_raw(), "2026-12-05T10:00:00Z\n"));
    now += 3600;
    CHECK(catalog_seen_json(out, sizeof(out)) == 200);
    CHECK(strstr(out, "2026-12-05T10:00:00Z"));

    /* Mark seen: the list is replaced, duplicates collapse. */
    CHECK(post("{\"seen\":[\"https://a.test/p.json|ftpsrv\",\"https://b.test/p.json|ftpsrv\",\"https://a.test/p.json|ftpsrv\"]}") == 200);
    CHECK(!strcmp(out, "{\"since\":\"2026-12-05T10:00:00Z\",\"seen\":[\"https://a.test/p.json|ftpsrv\",\"https://b.test/p.json|ftpsrv\"]}"));
    CHECK(!strcmp(read_raw(), "2026-12-05T10:00:00Z\nhttps://a.test/p.json|ftpsrv\nhttps://b.test/p.json|ftpsrv\n"));
    CHECK(post("{\"seen\":[\"https://b.test/p.json|ftpsrv\"]}") == 200);
    CHECK(!strcmp(read_raw(), "2026-12-05T10:00:00Z\nhttps://b.test/p.json|ftpsrv\n"));

    /* Bad requests change nothing. */
    const char *bad[] = { "", "nope", "{}", "[]", "{\"seen\":\"x\"}", "{\"seen\":[1]}", "{\"seen\":[\"\"]}",
                          "{\"seen\":[\"a\\\"b\"]}", "{\"seen\":[\"a\\nb\"]}", "{\"all\":false}", "{\"seen\":[\"a\"]" };
    for (size_t i = 0; i < sizeof(bad) / sizeof(bad[0]); i++) {
        CHECK(catalog_seen_update(bad[i], strlen(bad[i]), out, sizeof(out)) == 400);
        CHECK(!strcmp(read_raw(), "2026-12-05T10:00:00Z\nhttps://b.test/p.json|ftpsrv\n"));
    }
    /* Too many keys or a key too long. */
    size_t cap = (CATALOG_SEEN_MAX_KEYS + 1) * 16 + 32;
    char *many = malloc(cap);
    size_t pos = (size_t)snprintf(many, cap, "{\"seen\":[");
    for (int i = 0; i <= CATALOG_SEEN_MAX_KEYS; i++) pos += (size_t)snprintf(many + pos, cap - pos, "%s\"k|%d\"", i ? "," : "", i);
    snprintf(many + pos, cap - pos, "]}");
    CHECK(post(many) == 400);
    free(many);
    char *longkey = malloc(CATALOG_SEEN_MAX_KEY + 32);
    snprintf(longkey, CATALOG_SEEN_MAX_KEY + 32, "{\"seen\":[\"%0*d\"]}", CATALOG_SEEN_MAX_KEY + 1, 0);
    CHECK(post(longkey) == 400);
    free(longkey);
    CHECK(!strcmp(read_raw(), "2026-12-05T10:00:00Z\nhttps://b.test/p.json|ftpsrv\n"));
    CHECK(post("{\"seen\":[]}") == 200);
    CHECK(!strcmp(out, "{\"since\":\"2026-12-05T10:00:00Z\",\"seen\":[]}"));

    /* Mark all as seen: "new since" becomes now, the list empty. */
    CHECK(post("{\"seen\":[\"x|y\"]}") == 200);
    CHECK(post(" { \"all\" : true } ") == 200);
    CHECK(!strcmp(out, "{\"since\":\"2026-12-12T11:00:00Z\",\"seen\":[]}"));
    CHECK(!strcmp(read_raw(), "2026-12-12T11:00:00Z\n"));

    /* Malformed file: start over like a first start. */
    write_raw("garbage\nx|y\n");
    CHECK(catalog_seen_json(out, sizeof(out)) == 200);
    CHECK(!strcmp(out, "{\"since\":\"2026-12-05T11:00:00Z\",\"seen\":[]}"));
    write_raw("");
    CHECK(catalog_seen_json(out, sizeof(out)) == 200);
    CHECK(strstr(out, "2026-12-05T11:00:00Z"));
    /* Windows line ends work; bad key lines are dropped, the rest kept. */
    write_raw("2026-12-01T00:00:00Z\r\nx|1\r\nbad\"key\r\n\r\nx|2\n");
    CHECK(catalog_seen_json(out, sizeof(out)) == 200);
    CHECK(!strcmp(out, "{\"since\":\"2026-12-01T00:00:00Z\",\"seen\":[\"x|1\",\"x|2\"]}"));

    unlink(CATALOG_SEEN_PATH);
    if (failures) { fprintf(stderr, "%d catalog seen check(s) failed\n", failures); return 1; }
    printf("Catalog seen tests passed\n");
    return 0;
}
