/* github_source.c: URL detection and catalog building from GitHub API JSON. */
#include <assert.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "github_source.h"
#include "json_helpers.h"

int download_to_file_limited(const char *url, const char *path, size_t limit) { (void)url; (void)path; (void)limit; return -1; }
int repository_checksum_valid(const char *c) { size_t n = strlen(c); if (n && n != 64) return 0; for (size_t i = 0; i < n; i++) if (!strchr("0123456789abcdefABCDEF", c[i])) return 0; return 1; }

int main(void) {
    char o[128], r[128];
    assert(github_source_parse("https://github.com/drakmor/ShadowMountPlus", o, 128, r, 128) && !strcmp(o, "drakmor") && !strcmp(r, "ShadowMountPlus"));
    assert(github_source_parse("https://GitHub.com/a-b/c.d_e/", o, 128, r, 128) && !strcmp(r, "c.d_e"));
    assert(github_source_parse("https://github.com/a/b.git", o, 128, r, 128) && !strcmp(r, "b"));
    assert(!github_source_parse("https://github.com/a/b/releases", o, 128, r, 128));
    assert(!github_source_parse("https://github.com/a", o, 128, r, 128));
    assert(!github_source_parse("http://github.com/a/b", o, 128, r, 128));
    assert(!github_source_parse("https://example.com/a/b", o, 128, r, 128));
    assert(!github_source_parse("https://github.com/a/..", o, 128, r, 128));
    assert(!github_source_parse("https://github.com/a/b%2f", o, 128, r, 128));

    const char *release = "{\"tag_name\":\"v1.2\",\"published_at\":\"2026-11-30T10:00:00Z\",\"body\":\"x\","
        "\"assets\":[{\"name\":\"tool.elf\",\"browser_download_url\":\"https://github.com/o/r/releases/download/v1.2/tool.elf\","
        "\"digest\":\"sha256:" "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" "\"},"
        "{\"name\":\"notes.txt\",\"browser_download_url\":\"https://github.com/o/r/releases/download/v1.2/notes.txt\"},"
        "{\"name\":\"Tool \\\"Lite\\\".ELF\",\"browser_download_url\":\"https://github.com/o/r/releases/download/v1.2/lite.elf\",\"digest\":null},"
        "{\"name\":\"evil.elf\",\"browser_download_url\":\"https://evil.example/evil.elf\"}]}";
    const char *repo = "{\"description\":\"A \\\"great\\\" tool\",\"stargazers_count\":5}";
    char *catalog = github_source_catalog("o", "r", release, strlen(release), repo, strlen(repo), 2121, "Networking & Servers");
    assert(catalog);
    puts(catalog);
    const char *end = NULL;
    assert(!json_find_object_end(catalog, catalog + strlen(catalog), &end) && *end == 0);
    assert(strstr(catalog, "{\"name\":\"o/r\",\"payloads\":[{\"id\":\"r-tool.elf\",\"name\":\"r (tool.elf)\",\"filename\":\"tool.elf\""));
    assert(strstr(catalog, "\"version\":\"v1.2\",\"last_update\":\"2026-11-30\",\"author\":\"o\",\"description\":\"A \\\"great\\\" tool\""));
    assert(strstr(catalog, "\"checksum\":\"aaaaaaaa"));
    assert(strstr(catalog, "\"filename\":\"Tool \\\"Lite\\\".ELF\"") && strstr(catalog, "\"checksum\":\"\",\"category\""));
    assert(strstr(catalog, "\"source\":\"https://github.com/o/r/releases\""));
    assert(!strstr(catalog, "notes.txt") && !strstr(catalog, "evil"));
    assert(strstr(catalog, "\"category\":\"Networking & Servers\",\"port\":2121}"));
    free(catalog);

    const char *none = "{\"tag_name\":\"v1\",\"assets\":[{\"name\":\"a.zip\",\"browser_download_url\":\"https://github.com/o/r/a.zip\"}]}";
    assert(!github_source_catalog("o", "r", none, strlen(none), NULL, 0, 0, ""));
    assert(!github_source_catalog("o", "r", "{\"message\":\"Not Found\"}", 24, NULL, 0, 0, ""));
    assert(!github_source_catalog("o", "r", "not json", 8, NULL, 0, 0, ""));
    catalog = github_source_catalog("o", "r", release, strlen(release), NULL, 0, 0, NULL);
    assert(catalog && strstr(catalog, "\"category\":\"\"}") && !strstr(catalog, "\"port\""));
    free(catalog);

    /* Options in the fragment; the repository part stays the same. */
    int port; char category[128];
    assert(github_source_parse("https://github.com/o/r#port=2121&category=Networking%20%26%20Servers", o, 128, r, 128) && !strcmp(r, "r"));
    assert(github_source_parse("https://github.com/o/r/#port=1", o, 128, r, 128) && !strcmp(r, "r"));
    assert(!github_source_parse("https://github.com/o#x/r", o, 128, r, 128));
    github_source_options("https://github.com/o/r#port=2121&category=Networking%20%26%20Servers", &port, category, sizeof(category));
    assert(port == 2121 && !strcmp(category, "Networking & Servers"));
    github_source_options("https://github.com/o/r#port=70000&category=%0Abad", &port, category, sizeof(category));
    assert(port == 0 && !category[0]);
    github_source_options("https://github.com/o/r", &port, category, sizeof(category));
    assert(port == 0 && !category[0]);
    puts("GitHub source: URL parsing, .elf asset catalog, digests, escaping and rejection passed");
    return 0;
}
