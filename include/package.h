#ifndef PACKAGE_H
#define PACKAGE_H

#include <stddef.h>
#include <stdint.h>

/* ShadowMountPlus picks up apps from here. */
#ifndef PACKAGE_HOMEBREW_DIR
#define PACKAGE_HOMEBREW_DIR "/data/homebrew"
#endif
/* Every app the PS5 has registered has a folder here, also one ShadowMountPlus mounts from an image. */
#ifndef PACKAGE_REGISTERED_DIR
#define PACKAGE_REGISTERED_DIR "/user/app"
#endif
/* Kept free on /data beyond the ZIP and its unpacked size. */
#define PACKAGE_SPACE_MARGIN ((uint64_t)64 * 1024 * 1024)

typedef struct {
    char id[128];
    char kind[16];          /* "app" or "payloads" */
    char url[1024];
    char sha256[65];        /* empty when the catalog has none */
    char version[64];
    char name[256];
    char title_id[16];      /* app */
    char elf[512];          /* payloads: path of the chosen ELF inside the ZIP */
    uint64_t size, installed_size;
    int replace;            /* app: may overwrite a folder not installed by Payload Manager */
} PackageRequest;

typedef struct {
    char title_id[16];
    char id[128];
    char version[64];
    char installed_at[64];
} PackageRecord;

/* https://github.com/<owner>/<repo>/releases/download/<tag>/<file>.zip */
int package_url_valid(const char *url);

/* Parses and validates a /package_install body. Returns 0, or -1 with err set. */
int package_parse_request(const char *json, size_t len, PackageRequest *req, char *err, size_t err_size);

/* HTTP handlers: write a JSON body and return the HTTP status. */
int package_install_start(const char *json, size_t len, char *out, size_t out_size);
int package_remove(const char *json, size_t len, char *out, size_t out_size);
/* Return the bytes written, or 0 on failure. */
size_t package_status_json(char *out, size_t out_size);
size_t package_installed_json(char *out, size_t out_size);

/* Nonzero while a package install runs (a payload install should report busy). */
int package_install_busy(void);

/* The whole install in the calling thread; the HTTP route runs it in a
 * background thread. The result is in package_status_json. Returns 0 or -1. */
int package_install_run(const PackageRequest *req);

/* Records of apps installed into PACKAGE_HOMEBREW_DIR. A missing file is an
 * empty list. load returns 0 or -1 (unreadable or damaged file). */
int package_records_load(PackageRecord **out, size_t *count);
int package_records_put(const PackageRecord *record);
int package_records_delete(const char *title_id);

#endif
