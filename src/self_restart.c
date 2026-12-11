#include "self_restart.h"
#include "pldmgr.h"
#include "repository.h"
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

/* The answer to the request leaves before the old process starts handing off. */
#ifndef PLDMGR_RESTART_DELAY_MS
#define PLDMGR_RESTART_DELAY_MS 500
#endif

enum { RESTART_IDLE, RESTART_RUNNING, RESTART_FAILED };

static pthread_mutex_t restart_mutex = PTHREAD_MUTEX_INITIALIZER;
static int restart_status = RESTART_IDLE;
static long restart_boot;
static volatile int *restart_keep_running;
static int (*restart_launch)(const char *path);
#ifndef PLDMGR_DEV
static char restart_path[1024], restart_version[64];
#endif

void self_restart_init(long boot_time, volatile int *keep_running, int (*launch)(const char *path)) {
    pthread_mutex_lock(&restart_mutex);
    restart_boot = boot_time;
    restart_keep_running = keep_running;
    restart_launch = launch;
    pthread_mutex_unlock(&restart_mutex);
}

int self_restart_marker_write(long boot_time, long now, const char *version) {
    FILE *file = fopen(SELF_RESTART_MARKER_PATH, "w");
    if (!file) return -1;
    int failed = fprintf(file, "%ld\t%ld\t%s\n", boot_time, now, version ? version : "") < 0;
    failed |= fclose(file) != 0;
    if (failed) remove(SELF_RESTART_MARKER_PATH);
    return failed ? -1 : 0;
}

int self_restart_marker_consume(long boot_time, long now) {
    FILE *file = fopen(SELF_RESTART_MARKER_PATH, "r");
    if (!file) return 0;
    long boot = 0, written = 0;
    int fields = fscanf(file, "%ld\t%ld", &boot, &written);
    fclose(file);
    remove(SELF_RESTART_MARKER_PATH);
    return fields == 2 && boot_time > 0 && boot == boot_time &&
           now >= written && now - written <= SELF_RESTART_MARKER_MAX_AGE;
}

#ifndef PLDMGR_DEV /* a test build never replaces itself */
static void restart_finish(int status) {
    pthread_mutex_lock(&restart_mutex);
    restart_status = status;
    pthread_mutex_unlock(&restart_mutex);
}

static void *restart_worker(void *unused) {
    (void)unused;
    usleep(PLDMGR_RESTART_DELAY_MS * 1000);
    pldmgr_log("[PLDMGR] Restarting into self-update %s\n", restart_version);
    /* Without the marker the new process would run autoload a second time. */
    if (self_restart_marker_write(restart_boot, (long)time(NULL), restart_version)) {
        pldmgr_log("[PLDMGR] Self-update restart stopped: the restart marker could not be written.\n");
        pldmgr_notify("Payload Manager NG: update to v%s not applied\nCould not write to the PS5's storage", restart_version);
        restart_finish(RESTART_FAILED);
        return NULL;
    }
    if (restart_launch(restart_path) != 0) {
        remove(SELF_RESTART_MARKER_PATH);
        pldmgr_log("[PLDMGR] Self-update restart failed: the loader did not take %s; this version keeps running.\n", restart_path);
        pldmgr_notify("Payload Manager NG: update to v%s not applied\nThe ELF loader on port %d did not take it", restart_version, ELFLDR_PORT);
        restart_finish(RESTART_FAILED);
        return NULL;
    }
    pldmgr_log("[PLDMGR] Self-update %s handed to the loader; this version stops.\n", restart_version);
    *restart_keep_running = 0;
    return NULL;
}
#endif

int self_restart_request(char *out, size_t size) {
#ifdef PLDMGR_DEV
    snprintf(out, size, "{\"ok\":false,\"dev\":true,\"message\":\"A test build never replaces itself\"}");
    return 409;
#else
    pthread_mutex_lock(&restart_mutex);
    int status = 200;
    if (!restart_launch || !restart_keep_running) {
        snprintf(out, size, "{\"ok\":false,\"message\":\"Restart is not available\"}");
        status = 503;
    } else if (restart_status == RESTART_RUNNING) {
        snprintf(out, size, "{\"ok\":false,\"busy\":true,\"message\":\"A restart is already running\"}");
        status = 409;
    } else if (!repository_check_self_update(restart_path, sizeof(restart_path), restart_version, sizeof(restart_version))) {
        snprintf(out, size, "{\"ok\":false,\"message\":\"No newer Payload Manager is waiting\"}");
        status = 409;
    } else {
        pthread_t thread;
        pthread_attr_t attr;
        int started = 0;
        if (!pthread_attr_init(&attr)) {
            /* The worker takes restart_mutex only after its delay, so the state below is set first. */
            started = !pthread_attr_setdetachstate(&attr, PTHREAD_CREATE_DETACHED) &&
                      !pthread_create(&thread, &attr, restart_worker, NULL);
            pthread_attr_destroy(&attr);
        }
        if (started) {
            restart_status = RESTART_RUNNING;
            /* Versions are validated numeric ("1.2.3"): safe inside JSON. */
            snprintf(out, size, "{\"ok\":true,\"version\":\"%s\"}", restart_version);
        } else {
            snprintf(out, size, "{\"ok\":false,\"message\":\"Restart could not start\"}");
            status = 500;
        }
    }
    pthread_mutex_unlock(&restart_mutex);
    return status;
#endif
}

const char *self_restart_state(void) {
    pthread_mutex_lock(&restart_mutex);
    int status = restart_status;
    pthread_mutex_unlock(&restart_mutex);
    return status == RESTART_RUNNING ? "restarting" : status == RESTART_FAILED ? "failed" : "";
}
