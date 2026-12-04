#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <unistd.h>
#include "github_source.h"
#include "json_helpers.h"
#include "repository.h"
#include "slot.h"
#include "utils.h"

static int name_valid(const char *s, size_t length) {
    if (!length || length > 100) return 0;
    for (size_t i = 0; i < length; i++) {
        char c = s[i];
        if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ||
              c == '-' || c == '_' || c == '.')) return 0;
    }
    return strcmp(s, ".") && strcmp(s, "..");
}

int github_source_parse(const char *url, char *owner, size_t owner_size, char *repo, size_t repo_size) {
    static const char prefix[] = "https://github.com/";
    if (!url || strncasecmp(url, prefix, sizeof(prefix) - 1)) return 0;
    const char *o = url + sizeof(prefix) - 1, *slash = strchr(o, '/');
    if (!slash || slash > o + strcspn(o, "#")) return 0;
    const char *r = slash + 1, *end = r + strcspn(r, "/#");
    if (*end == '/' && end[1] && end[1] != '#') return 0; /* deeper paths (releases, tree, ...) are not a source */
    size_t ol = (size_t)(slash - o), rl = (size_t)(end - r);
    if (ol >= owner_size || rl >= repo_size) return 0;
    memcpy(owner, o, ol); owner[ol] = 0;
    memcpy(repo, r, rl); repo[rl] = 0;
    if (rl > 4 && !strcasecmp(repo + rl - 4, ".git")) repo[rl -= 4] = 0;
    return name_valid(owner, ol) && name_valid(repo, rl);
}

static int hex_value(char c) {
    return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1;
}

/* "#port=<n>&category=<percent-encoded name>" after the repository, as chosen when adding it. */
void github_source_options(const char *url, int *port, char *category, size_t category_size) {
    *port = 0;
    if (category_size) category[0] = 0;
    const char *p = url ? strchr(url, '#') : NULL;
    while (p && *p) {
        p++;
        const char *end = p + strcspn(p, "&");
        if (!strncmp(p, "port=", 5)) {
            int value = 0, digits = 0;
            for (const char *c = p + 5; c < end && *c >= '0' && *c <= '9' && value <= 6553; c++, digits++) value = value * 10 + (*c - '0');
            if (digits && p + 5 + digits == end && value >= 1 && value <= 65535) *port = value;
        } else if (!strncmp(p, "category=", 9) && category_size) {
            size_t n = 0;
            for (const char *c = p + 9; c < end && n + 1 < category_size; c++) {
                if (*c == '%' && c + 2 < end + 1 && hex_value(c[1]) >= 0 && hex_value(c[2]) >= 0) {
                    category[n++] = (char)(hex_value(c[1]) * 16 + hex_value(c[2])); c += 2;
                } else category[n++] = *c == '+' ? ' ' : *c;
            }
            category[n] = 0;
            for (size_t i = 0; i < n; i++) if ((unsigned char)category[i] < 32) { category[0] = 0; break; }
        }
        p = *end ? end : NULL;
    }
}

typedef struct {
    char tag[64], published[64];
    const char *assets_start, *assets_end;
} Release;

static int release_member(const char *key, const char *start, const char *end, void *context) {
    Release *release = context;
    if (!strcmp(key, "tag_name")) json_decode_string(start, end, release->tag, sizeof(release->tag));
    else if (!strcmp(key, "published_at")) json_decode_string(start, end, release->published, sizeof(release->published));
    else if (!strcmp(key, "assets") && *start == '[') { release->assets_start = start; release->assets_end = end; }
    return 0;
}

typedef struct {
    JsonListBuilder *jb;
    const char *owner, *repo, *version, *date, *description, *category;
    int port, elf_count, written;
} Output;

static int is_elf(const char *name) {
    size_t length = strlen(name);
    return length > 4 && !strcasecmp(name + length - 4, ".elf");
}

static int count_elf(const char *start, const char *end, void *context) {
    char name[256];
    if (*start == '{' && json_extract_string(start, end, "name", name, sizeof(name)) == JSON_STRING_OK && is_elf(name))
        ((Output *)context)->elf_count++;
    return 0;
}

static int write_asset(const char *start, const char *end, void *context) {
    Output *out = context;
    char name[256] = "", url[1024] = "", digest[80] = "";
    if (*start != '{' || json_extract_string(start, end, "name", name, sizeof(name)) != JSON_STRING_OK || !is_elf(name) ||
        json_extract_string(start, end, "browser_download_url", url, sizeof(url)) != JSON_STRING_OK ||
        strncmp(url, "https://github.com/", 19)) return 0;
    json_extract_string(start, end, "digest", digest, sizeof(digest));
    const char *checksum = !strncmp(digest, "sha256:", 7) && repository_checksum_valid(digest + 7) ? digest + 7 : "";

    /* Repo slug, plus the asset slug when the release has several .elf files. */
    char repo_slug[128], asset_slug[128], id[128], title[256];
    slot_slug(out->repo, repo_slug, sizeof(repo_slug));
    slot_slug(name, asset_slug, sizeof(asset_slug));
    if (out->elf_count > 1) {
        snprintf(id, sizeof(id), "%s-%s", repo_slug, asset_slug);
        snprintf(title, sizeof(title), "%s (%s)", out->repo, name);
    } else {
        snprintf(id, sizeof(id), "%s", repo_slug);
        snprintf(title, sizeof(title), "%s", out->repo);
    }
    char id_e[6 * 128], title_e[6 * 256], name_e[6 * 256], url_e[6 * 1024], version_e[6 * 64], date_e[6 * 16];
    char owner_e[6 * 128], repo_e[6 * 128], description_e[6 * 1024], category_e[6 * 128];
    char date[16]; snprintf(date, sizeof(date), "%.10s", out->date);
    json_escape_checked(out->jb, id, id_e, sizeof(id_e));
    json_escape_checked(out->jb, title, title_e, sizeof(title_e));
    json_escape_checked(out->jb, name, name_e, sizeof(name_e));
    json_escape_checked(out->jb, url, url_e, sizeof(url_e));
    json_escape_checked(out->jb, out->version, version_e, sizeof(version_e));
    json_escape_checked(out->jb, date, date_e, sizeof(date_e));
    json_escape_checked(out->jb, out->owner, owner_e, sizeof(owner_e));
    json_escape_checked(out->jb, out->repo, repo_e, sizeof(repo_e));
    json_escape_checked(out->jb, out->description, description_e, sizeof(description_e));
    json_escape_checked(out->jb, out->category, category_e, sizeof(category_e));
    json_append(out->jb, "%s{\"id\":\"%s\",\"name\":\"%s\",\"filename\":\"%s\",\"url\":\"%s\",\"source_direct\":\"%s\","
                "\"source\":\"https://github.com/%s/%s/releases\",\"version\":\"%s\",\"last_update\":\"%s\","
                "\"author\":\"%s\",\"description\":\"%s\",\"checksum\":\"%s\",\"category\":\"%s\"",
                out->written++ ? "," : "", id_e, title_e, name_e, url_e, url_e, owner_e, repo_e,
                version_e, date_e, owner_e, description_e, checksum, category_e);
    if (out->port) json_append(out->jb, ",\"port\":%d", out->port);
    json_append(out->jb, "}");
    return 0;
}

char *github_source_catalog(const char *owner, const char *repo,
                            const char *release_json, size_t release_size,
                            const char *repo_json, size_t repo_size,
                            int port, const char *category) {
    if (!owner || !repo || !release_json) return NULL;
    Release release = {0};
    const char *release_end = NULL;
    if (json_find_object_end(release_json, release_json + release_size, &release_end) ||
        json_visit_object(release_json, release_end, release_member, &release) || !release.assets_start) return NULL;

    char description[1024] = "";
    const char *repo_end = NULL;
    if (repo_json && !json_find_object_end(repo_json, repo_json + repo_size, &repo_end))
        json_extract_string_prefix(repo_json, repo_end, "description", description, sizeof(description));

    size_t capacity = release_size + 16384;
    char *buf = malloc(capacity);
    if (!buf) return NULL;
    JsonListBuilder jb = { buf, capacity, 0, 1, 0 };
    Output out = { &jb, owner, repo, release.tag, release.published, description, category ? category : "", port, 0, 0 };
    char name_e[6 * 256], title[256];
    snprintf(title, sizeof(title), "%s/%s", owner, repo);
    json_escape_checked(&jb, title, name_e, sizeof(name_e));
    json_append(&jb, "{\"name\":\"%s\",\"payloads\":[", name_e);
    json_visit_array(release.assets_start, release.assets_end, count_elf, &out);
    json_visit_array(release.assets_start, release.assets_end, write_asset, &out);
    json_append(&jb, "]}");
    if (jb.error || !out.written) { free(buf); return NULL; }
    return buf;
}

/* GitHub's API needs a User-Agent (download_to_file_limited sends one). */
int github_source_download(const char *url, const char *out_path, size_t limit) {
    char owner[128], repo[128], api[512], tmp[600];
    if (!github_source_parse(url, owner, sizeof(owner), repo, sizeof(repo))) return -1;
    char *release = NULL, *info = NULL, *catalog = NULL;
    size_t release_size = 0, info_size = 0;
    int result = -1;

    snprintf(tmp, sizeof(tmp), "%s.gh", out_path);
    snprintf(api, sizeof(api), "https://api.github.com/repos/%s/%s/releases/latest", owner, repo);
    if (download_to_file_limited(api, tmp, limit) || read_file_text(tmp, &release, &release_size)) goto done;
    /* The description is optional: a failed request still gives a usable catalog. */
    snprintf(api, sizeof(api), "https://api.github.com/repos/%s/%s", owner, repo);
    if (!download_to_file_limited(api, tmp, limit)) read_file_text(tmp, &info, &info_size);

    int port; char category[128];
    github_source_options(url, &port, category, sizeof(category));
    catalog = github_source_catalog(owner, repo, release, release_size, info, info_size, port, category);
    /* No catalog: the latest release has no .elf asset or GitHub answered with an error. */
    if (catalog && !write_file_text(out_path, catalog, strlen(catalog))) result = 0;
done:
    remove(tmp);
    free(release); free(info); free(catalog);
    return result;
}
