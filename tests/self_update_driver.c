#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <fcntl.h>
#include <errno.h>
#include <sys/socket.h>
#include "pldmgr.h"
#include "repository.h"
#include "sources.h"
#include "slot.h"
#include "payload_mgr.h"
#include "ps5_launcher.h"
#include "self_restart.h"
#include <time.h>

static int sockets, history;
void pldmgr_log(const char *fmt, ...) { (void)fmt; }
void pldmgr_notify(const char *fmt, ...) { (void)fmt; }
int pldmgr_autoload_update_config_entry(const char *a, const char *b) { (void)a; (void)b; return 0; }
void history_mgr_add(const char *path) { (void)path; history++; }
int self_test_socket(int domain, int type, int protocol) {
    (void)domain; (void)type; (void)protocol; sockets++;
    return getenv("FAIL_LAUNCH") ? -1 : open("/dev/null", O_WRONLY);
}
int self_test_connect(int fd, const struct sockaddr *addr, socklen_t length) { (void)fd; (void)addr; (void)length; return 0; }
ssize_t self_test_send(int fd, const void *buf, size_t length, int flags) { (void)fd; (void)buf; (void)flags; return length; }
int self_test_renameat(int from, const char *src, int to, const char *dst) {
    if (getenv("FAIL_RENAME")) { errno = EIO; return -1; }
    return renameat(from, src, to, dst);
}
int self_test_fsync(int fd) {
    if (getenv("FAIL_SYNC")) { errno = EIO; return -1; }
    return fsync(fd);
}
int download_to_file(const char *url, const char *path) {
    /* Only local fixtures. Manifest refresh fails, leaving the cached fixture. */
    if (strcmp(url, "fixture://update")) return -1;
    const char *input = getenv("UPDATE_FIXTURE");
    FILE *in = input ? fopen(input, "rb") : NULL;
    if (!in) return -1;
    FILE *out = fopen(path, "wb");
    if (!out) { fclose(in); return -1; }
    char buf[4096]; size_t n; int rc = 0;
    while ((n = fread(buf, 1, sizeof(buf), in))) if (fwrite(buf, 1, n, out) != n) { rc = -1; break; }
    if (ferror(in)) rc = -1;
    fclose(in); if (fclose(out)) rc = -1;
    return rc;
}
int download_to_file_limited(const char *url, const char *path, size_t limit) { (void)limit; return download_to_file(url, path); }
int main(int argc, char **argv) {
    if (argc < 2) return 2;
    char out[131072], path[1024], version[64];
    if (!strcmp(argv[1], "scan")) {
        int found = repository_check_self_update(path, sizeof(path), version, sizeof(version));
        printf("%d %s\n%s\n", found, version, path);
    } else if (!strcmp(argv[1], "install")) {
        if (argc < 3) return 2;
        sources_repo_install(argv[2], argc > 4 ? argv[4] : "pldmgr", argc > 3 ? argv[3] : NULL, NULL, out, sizeof(out));
        puts(out);
    } else if (!strcmp(argv[1], "list")) {
        if (!payload_mgr_list_json(out, sizeof(out))) return 3;
        puts(out);
    } else if (!strcmp(argv[1], "catalog")) {
        if (!sources_multi_repository_list_json(out, sizeof(out), 0)) return 3;
        puts(out);
    } else if (!strcmp(argv[1], "migrate")) {
        printf("%d %d\n", slot_storage_recover(), slot_migrate_legacy());
    } else if (!strcmp(argv[1], "launch") || !strcmp(argv[1], "self")) {
        if (argc < 3) return 2;
        int rc = !strcmp(argv[1], "self") ? ps5_launch_self_update(argv[2]) : ps5_launch_elf(argv[2]);
        printf("%d %d %d\n", rc, sockets, history);
    } else if (!strcmp(argv[1], "marker-write") || !strcmp(argv[1], "marker-consume")) {
        if (argc < 4) return 2;
        long boot = atol(argv[2]), now = atol(argv[3]);
        int rc = !strcmp(argv[1], "marker-write") ? self_restart_marker_write(boot, now, "92.0.0")
                                                  : self_restart_marker_consume(boot, now);
        printf("%d %d\n", rc, access(SELF_RESTART_MARKER_PATH, F_OK) == 0);
    } else if (!strcmp(argv[1], "restart")) {
        /* The real route function and worker, with the real launcher against recorded sockets. */
        static volatile int keep_running = 1;
        if (!getenv("NO_INIT")) self_restart_init(1000, &keep_running, ps5_launch_self_update);
        int status = self_restart_request(out, sizeof(out));
        printf("%d %s\n", status, out);
        for (int i = 0; i < 500 && keep_running && strcmp(self_restart_state(), "failed") && status == 200; i++)
            usleep(10000);
        printf("%d %s %d\n", keep_running, self_restart_state(), access(SELF_RESTART_MARKER_PATH, F_OK) == 0);
        int again = self_restart_request(out, sizeof(out));
        printf("%d %s\n", again, out);
        /* A second accepted request (after a failure) finishes before the process exits. */
        for (int i = 0; i < 500 && again == 200 && !strcmp(self_restart_state(), "restarting") && keep_running; i++)
            usleep(10000);
    } else if (!strcmp(argv[1], "guards")) {
        if (argc < 4) return 2;
        int check = payload_mgr_check_existing(argv[2], out, sizeof(out));
        int upload = payload_mgr_import_to_storage_mode(argv[2], argv[3], "new", "web_upload", NULL, out, sizeof(out), path, sizeof(path));
        int usb_check = payload_mgr_usb_check(argv[3], out, sizeof(out));
        int usb_move = payload_mgr_usb_move(argv[3], "new", 0, out, sizeof(out));
        printf("%d %d %d %d\n", check, upload, usb_check, usb_move);
    } else return 2;
    return 0;
}
