#ifndef GITHUB_SOURCE_H
#define GITHUB_SOURCE_H

#include <stddef.h>

/* A source URL of the form https://github.com/<owner>/<repo> (optional trailing
 * slash) is a GitHub source: its catalog is built from the repository's latest
 * release. Returns 1 and fills owner/repo for such a URL, otherwise 0. */
int github_source_parse(const char *url, char *owner, size_t owner_size, char *repo, size_t repo_size);

/* Options chosen when the source was added: "#port=<n>&category=<percent-encoded>"
 * after the repository. Unset or invalid values give 0 / "". */
void github_source_options(const char *url, int *port, char *category, size_t category_size);

/* Build a Payload Manager catalog (JSON with "name" and "payloads") from the
 * GitHub API JSON of a latest release, one entry per .elf asset. repo_json is
 * the repository's API JSON for the description and may be NULL; port (0 = none)
 * and category ("" = none) are added to every entry.
 * Returns a malloc'd NUL-terminated catalog, or NULL when the release has no
 * .elf asset or the input is invalid. */
char *github_source_catalog(const char *owner, const char *repo,
                            const char *release_json, size_t release_size,
                            const char *repo_json, size_t repo_size,
                            int port, const char *category);

/* Download the latest release of a GitHub source and write its catalog to
 * out_path. Returns 0 on success, -1 on failure. */
int github_source_download(const char *url, const char *out_path, size_t limit);

#endif
