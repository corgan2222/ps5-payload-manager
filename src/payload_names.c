#include "payload_names.h"

#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <time.h>

#include "payload_mgr.h"
#include "pldmgr.h"
#include "process_mgr.h"
#include "slot.h"
#include "sources.h"

#define NAMES_MAX 512
#define NAME_SIZE 256
#define REBUILD_SECONDS 30

static char names[NAMES_MAX][NAME_SIZE];
static size_t name_count;
static long names_stamp;
static time_t names_built;
static pthread_mutex_t names_mutex = PTHREAD_MUTEX_INITIALIZER;

static void add_name(const char *name, void *context) {
    (void)context;
    const char *base = strrchr(name, '/');
    base = base ? base + 1 : name;
    if (!base[0] || strlen(base) >= NAME_SIZE || name_count >= NAMES_MAX) return;
    for (size_t i = 0; i < name_count; i++) if (!strcmp(names[i], base)) return;
    snprintf(names[name_count++], NAME_SIZE, "%s", base);
}

/* Adding or removing a slot changes its kind's directory; an update in place is caught by the
 * periodic rebuild. */
static long slots_stamp(void) {
    static const char *const dirs[] = { PAYLOADS_STORAGE_DIR "/repo", PAYLOADS_STORAGE_DIR "/local" };
    long stamp = 0;
    for (size_t i = 0; i < sizeof(dirs) / sizeof(dirs[0]); i++) {
        struct stat st;
        stamp = stamp * 31 + (stat(dirs[i], &st) ? -1 : (long)st.st_mtime);
    }
    return stamp;
}

static void rebuild(void) {
    name_count = 0;
    SlotMeta *slots = NULL;
    size_t slot_count = 0;
    if (!slot_list_all(&slots, &slot_count)) {
        for (size_t i = 0; i < slot_count; i++) add_name(slots[i].filename, NULL);
        slot_free_all(slots);
    }
    char **usb = NULL;
    size_t usb_count = 0;
    if (!payload_mgr_usb_paths(&usb, &usb_count)) {
        for (size_t i = 0; i < usb_count; i++) { add_name(usb[i], NULL); free(usb[i]); }
        free(usb);
    }
    (void)sources_declared_process_names(add_name, NULL);
}

int payload_names_known(const char *proc_name) {
    if (!proc_name || !proc_name[0]) return 0;
    pthread_mutex_lock(&names_mutex);
    time_t now = time(NULL);
    long stamp = sources_cache_stamp() * 31 + slots_stamp();
    if (!names_built || stamp != names_stamp || now - names_built >= REBUILD_SECONDS || now < names_built) {
        rebuild();
        names_stamp = stamp;
        names_built = now;
    }
    int known = 0;
    for (size_t i = 0; i < name_count && !known; i++) known = process_name_matches_file(proc_name, names[i]);
    pthread_mutex_unlock(&names_mutex);
    return known;
}
