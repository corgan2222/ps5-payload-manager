#include "history_mgr.h"
#include "json_helpers.h"
#include "pldmgr.h"
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include <pthread.h>
#include <time.h>

#define MAX_HISTORY_ITEMS 20
#define MAX_PATH_LEN 512
/* One line per launch, most recent first: "<send time>\t<path>\n". A path sent twice has a second line
 * further down with the send before; older versions keep the first line of a path and skip the rest. */
#define HISTORY_PATH PLDMGR_DATA_DIR "/launch_history.txt"

static char history[MAX_HISTORY_ITEMS][MAX_PATH_LEN];
static long history_at[MAX_HISTORY_ITEMS]; /* when each path was last sent to the loader */
/* The send before that, 0 when there was none: the process of the first start may still run when the
 * same file is started again, and it started near this time, not near the last one. */
static long history_prev[MAX_HISTORY_ITEMS];
static int history_count = 0;
static pthread_mutex_t history_mutex = PTHREAD_MUTEX_INITIALIZER;

/* Kept on disk so a new Payload Manager (self-update, restart) still knows which file started a
 * process. Called with history_mutex held. A failed write keeps the launch in memory only. */
static void history_save_locked(void) {
    char text[2 * MAX_HISTORY_ITEMS * (MAX_PATH_LEN + 24)];
    size_t used = 0;
    for (int i = 0; i < history_count; i++) {
        int n = snprintf(text + used, sizeof(text) - used, "%ld\t%s\n", history_at[i], history[i]);
        if (n < 0 || (size_t)n >= sizeof(text) - used) break;
        used += (size_t)n;
    }
    for (int i = 0; i < history_count; i++) {
        if (!history_prev[i]) continue;
        int n = snprintf(text + used, sizeof(text) - used, "%ld\t%s\n", history_prev[i], history[i]);
        if (n < 0 || (size_t)n >= sizeof(text) - used) break;
        used += (size_t)n;
    }
    if (!ensure_dir_recursive(PLDMGR_DATA_DIR)) (void)write_file_text(HISTORY_PATH, text, used);
}

int history_mgr_load(long boot_time) {
    pthread_mutex_lock(&history_mutex);
    history_count = 0;
    char *text = NULL;
    size_t size = 0;
    /* Without a known boot time no record can be told apart from one of an earlier boot. */
    if (boot_time > 0 && !read_file_text(HISTORY_PATH, &text, &size) && text) {
        for (char *line = text; *line; ) {
            char *end = strchr(line, '\n');
            if (end) *end = '\0';
            char *tab = strchr(line, '\t');
            char *stop = NULL;
            long at = tab ? strtol(line, &stop, 10) : 0;
            const char *path = tab ? tab + 1 : "";
            int clean = stop == tab && at >= boot_time && path[0] && strlen(path) < MAX_PATH_LEN;
            for (const char *p = path; clean && *p; p++) if ((unsigned char)*p < 0x20 || *p == 0x7f) clean = 0;
            /* A second line of a path is its send before, when that is older; any further one is dropped. */
            for (int i = 0; clean && i < history_count; i++) {
                if (strcmp(history[i], path)) continue;
                if (!history_prev[i] && at < history_at[i]) history_prev[i] = at;
                clean = 0;
            }
            if (clean && history_count < MAX_HISTORY_ITEMS) {
                snprintf(history[history_count], MAX_PATH_LEN, "%s", path);
                history_prev[history_count] = 0;
                history_at[history_count++] = at;
            }
            if (!end) break;
            line = end + 1;
        }
    }
    free(text);
    int count = history_count;
    pthread_mutex_unlock(&history_mutex);
    return count;
}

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
        long before = history_at[existing_idx];
        
        for (int i = existing_idx; i > 0; i--) {
            strncpy(history[i], history[i-1], MAX_PATH_LEN - 1);
            history[i][MAX_PATH_LEN - 1] = '\0';
            history_at[i] = history_at[i-1];
            history_prev[i] = history_prev[i-1];
        }
        strncpy(history[0], temp, MAX_PATH_LEN - 1);
        history[0][MAX_PATH_LEN - 1] = '\0';
        history_prev[0] = before;
    } else {
        /* Shift everything down */
        int shift_end = history_count < MAX_HISTORY_ITEMS ? history_count : MAX_HISTORY_ITEMS - 1;
        for (int i = shift_end; i > 0; i--) {
            strncpy(history[i], history[i-1], MAX_PATH_LEN - 1);
            history[i][MAX_PATH_LEN - 1] = '\0';
            history_at[i] = history_at[i-1];
            history_prev[i] = history_prev[i-1];
        }
        /* Insert at front */
        strncpy(history[0], path, MAX_PATH_LEN - 1);
        history[0][MAX_PATH_LEN - 1] = '\0';
        history_prev[0] = 0;
        if (history_count < MAX_HISTORY_ITEMS) {
            history_count++;
        }
    }
    history_at[0] = (long)time(NULL);
    history_save_locked();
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
    /* Then the sends before, as far as there is room. */
    for (int i = 0; i < history_count && count < max; i++) {
        if (!history_prev[i]) continue;
        memcpy(out[count].path, history[i], sizeof(out[count].path));
        out[count++].at = history_prev[i];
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
