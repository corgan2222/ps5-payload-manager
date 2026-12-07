/* Package installer on the host: ZIP parsing, validation, extraction, install
 * records and whole installs. Downloads copy a local fixture instead of using
 * the network; run_package_tests.py builds the fixtures and checks the result.
 *
 *   index <zip>                       entries, or "error: <message>"
 *   check <zip> app <TITLE_ID>        "ok" or "error: <message>"
 *   check <zip> payloads <elf>
 *   extract <zip> <dest> <prefix>     zip_extract_tree
 *   request <json>                    package_parse_request
 *   install <json>                    package_install_run, then the status JSON
 *   remove <json>                     HTTP status and body of package_remove
 *   installed                         package_installed_json
 *   records                           record file round trip
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdarg.h>
#include "package.h"
#include "zip_reader.h"
#include "repository.h"
#include "pldmgr.h"

void pldmgr_log(const char *fmt, ...) { (void)fmt; }
void pldmgr_notify(const char *fmt, ...) { (void)fmt; }
int pldmgr_autoload_update_config_entry(const char *a, const char *b) { (void)a; (void)b; return 0; }

/* The URL's last part names a file in PKG_TEST_FIXTURES. */
int download_to_file_progress(const char *url, const char *out_path, size_t limit,
                              DownloadProgress progress, void *context) {
    (void)limit;
    const char *dir = getenv("PKG_TEST_FIXTURES"), *name = strrchr(url, '/');
    if (!dir || !name) abort();
    char path[1024];
    snprintf(path, sizeof(path), "%s/%s", dir, name + 1);
    FILE *in = fopen(path, "rb"), *out = fopen(out_path, "wb");
    if (!in || !out) { if (in) fclose(in); if (out) fclose(out); remove(out_path); return -1; }
    char buf[65536];
    size_t n, total = 0;
    while ((n = fread(buf, 1, sizeof(buf), in))) {
        fwrite(buf, 1, n, out);
        total += n;
        progress(total, context);
    }
    fclose(in);
    return fclose(out) ? -1 : 0;
}

static FILE *open_index(const char *path, ZipIndex *index) {
    FILE *zip = fopen(path, "rb");
    char err[256];
    if (!zip) { printf("error: cannot open\n"); exit(2); }
    if (zip_read_index(zip, index, err, sizeof(err))) { printf("error: %s\n", err); exit(2); }
    return zip;
}

static int records_round_trip(void) {
    PackageRecord a = { "PPSA00001", "app-one", "1.0", "2026-01-01T00:00:00+0000" };
    PackageRecord b = { "PPSA00002", "quote\"back\\slash", "2.0 \xc3\xa4", "" };
    PackageRecord *items; size_t count;
    if (package_records_load(&items, &count) || count) return 1;
    if (package_records_put(&a) || package_records_put(&b)) return 2;
    snprintf(a.version, sizeof(a.version), "1.1");
    if (package_records_put(&a)) return 3;
    if (package_records_load(&items, &count) || count != 2) return 4;
    int ok = !strcmp(items[0].title_id, "PPSA00001") && !strcmp(items[0].version, "1.1") &&
             !strcmp(items[1].id, b.id) && !strcmp(items[1].version, b.version);
    free(items);
    if (!ok) return 5;
    if (package_records_delete("PPSA00001") || package_records_delete("PPSA09999")) return 6;
    if (package_records_load(&items, &count) || count != 1 || strcmp(items[0].title_id, "PPSA00002")) return 7;
    free(items);
    PackageRecord bad = { "../etc", "x", "1", "" };
    if (!package_records_put(&bad)) return 8;
    return 0;
}

int main(int argc, char **argv) {
    if (argc < 2) return 2;
    const char *cmd = argv[1];
    char err[256], out[65536];
    if (!strcmp(cmd, "index") && argc == 3) {
        ZipIndex index;
        FILE *zip = open_index(argv[2], &index);
        for (size_t i = 0; i < index.count; i++) {
            const ZipEntry *e = &index.entries[i];
            printf("%s\t%u\t%u\t%u\t%08x\n", e->name, e->method, e->csize, e->usize, e->crc32);
        }
        printf("total\t%llu\n", (unsigned long long)index.total_size);
        zip_free_index(&index); fclose(zip);
        return 0;
    }
    if (!strcmp(cmd, "check") && argc == 5) {
        ZipIndex index;
        FILE *zip = open_index(argv[2], &index);
        int rc = 0;
        if (!strcmp(argv[3], "app")) rc = zip_check_app(&index, argv[4], err, sizeof(err));
        else { const ZipEntry *e = zip_find(&index, argv[4]); rc = !e || e->is_dir; snprintf(err, sizeof(err), "not found"); }
        printf(rc ? "error: %s\n" : "ok\n", err);
        zip_free_index(&index); fclose(zip);
        return rc ? 2 : 0;
    }
    if (!strcmp(cmd, "extract") && argc == 5) {
        ZipIndex index;
        FILE *zip = open_index(argv[2], &index);
        int rc = zip_extract_tree(zip, &index, argv[4], argv[3], NULL, NULL, err, sizeof(err));
        printf(rc ? "error: %s\n" : "ok\n", err);
        zip_free_index(&index); fclose(zip);
        return rc ? 2 : 0;
    }
    if (!strcmp(cmd, "request") && argc == 3) {
        PackageRequest req;
        int rc = package_parse_request(argv[2], strlen(argv[2]), &req, err, sizeof(err));
        printf(rc ? "error: %s\n" : "ok\n", err);
        return rc ? 2 : 0;
    }
    if (!strcmp(cmd, "install") && argc == 3) {
        PackageRequest req;
        if (package_parse_request(argv[2], strlen(argv[2]), &req, err, sizeof(err))) { printf("error: %s\n", err); return 2; }
        int rc = package_install_run(&req);
        if (!package_status_json(out, sizeof(out))) return 3;
        printf("%s\n", out);
        return rc ? 2 : 0;
    }
    if (!strcmp(cmd, "remove") && argc == 3) {
        int status = package_remove(argv[2], strlen(argv[2]), out, sizeof(out));
        printf("%d %s\n", status, out);
        return 0;
    }
    if (!strcmp(cmd, "installed")) {
        if (!package_installed_json(out, sizeof(out))) return 3;
        printf("%s\n", out);
        return 0;
    }
    if (!strcmp(cmd, "records")) {
        int rc = records_round_trip();
        printf(rc ? "error: step %d\n" : "ok\n", rc);
        return rc ? 2 : 0;
    }
    return 2;
}
