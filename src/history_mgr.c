#include "history_mgr.h"
#include "json_helpers.h"
#include "pldmgr.h"
#include <string.h>
#include <stdio.h>
#include <pthread.h>
#include <time.h>

#define MAX_HISTORY_ITEMS 20
#define MAX_PATH_LEN 512

static char history[MAX_HISTORY_ITEMS][MAX_PATH_LEN];
static long history_at[MAX_HISTORY_ITEMS]; /* when each path was last sent to the loader */
static int history_count = 0;
static pthread_mutex_t history_mutex = PTHREAD_MUTEX_INITIALIZER;

void history_mgr_add(const char *path) {
    if (!path || path[0] == '\0' || strlen(path) >= MAX_PATH_LEN) return;

    pthread_mutex_lock(&history_mutex);
    /* Check if already in history */
    int existing_idx = -1;
    for (int i = 0; i < history_count; i++) {
        if (strcmp(history[i], path) == 0) {
            existing_idx = i;
            break;
        }
    }

    if (existing_idx != -1) {
        /* Move existing item to the front (index 0 is most recent) */
        char temp[MAX_PATH_LEN];
        strncpy(temp, history[existing_idx], MAX_PATH_LEN - 1);
        temp[MAX_PATH_LEN - 1] = '\0';
        
        for (int i = existing_idx; i > 0; i--) {
            strncpy(history[i], history[i-1], MAX_PATH_LEN - 1);
            history[i][MAX_PATH_LEN - 1] = '\0';
            history_at[i] = history_at[i-1];
        }
        strncpy(history[0], temp, MAX_PATH_LEN - 1);
        history[0][MAX_PATH_LEN - 1] = '\0';
    } else {
        /* Shift everything down */
        int shift_end = history_count < MAX_HISTORY_ITEMS ? history_count : MAX_HISTORY_ITEMS - 1;
        for (int i = shift_end; i > 0; i--) {
            strncpy(history[i], history[i-1], MAX_PATH_LEN - 1);
            history[i][MAX_PATH_LEN - 1] = '\0';
            history_at[i] = history_at[i-1];
        }
        /* Insert at front */
        strncpy(history[0], path, MAX_PATH_LEN - 1);
        history[0][MAX_PATH_LEN - 1] = '\0';
        if (history_count < MAX_HISTORY_ITEMS) {
            history_count++;
        }
    }
    history_at[0] = (long)time(NULL);
    pthread_mutex_unlock(&history_mutex);
}

int history_mgr_launches(LaunchRecord *out, int max) {
    if (!out || max <= 0) return 0;
    pthread_mutex_lock(&history_mutex);
    int count = history_count < max ? history_count : max;
    for (int i = 0; i < count; i++) {
        memcpy(out[i].path, history[i], sizeof(out[i].path));
        out[i].at = history_at[i];
    }
    pthread_mutex_unlock(&history_mutex);
    return count;
}

size_t history_mgr_to_json(char *buf, size_t max_size) {
    if (!buf || !max_size) return 0;
    char snapshot[MAX_HISTORY_ITEMS][MAX_PATH_LEN];
    pthread_mutex_lock(&history_mutex);
    int count = history_count;
    memcpy(snapshot, history, sizeof(snapshot));
    pthread_mutex_unlock(&history_mutex);
    JsonListBuilder jb = { buf, max_size, 0, 1, 0 };
    buf[0] = '\0';

    json_append(&jb, "{\"history\":[\n");

    for (int i = 0; i < count; i++) {
        char path_escaped[6 * 512];
        json_escape_checked(&jb, snapshot[i], path_escaped, sizeof(path_escaped));
        json_append(&jb, "%s  \"%s\"", (i > 0) ? ",\n" : "", path_escaped);
    }

    json_append(&jb, "\n]}\n");
    return jb.pos;
}
