#ifndef PLDMGR_HISTORY_MGR_H
#define PLDMGR_HISTORY_MGR_H

#include <stddef.h>
#include "launch_match.h"

/* Adds a payload path to the history, moving it to the most recent spot if it already exists.
 * The history is written to PLDMGR_DATA_DIR "/launch_history.txt" each time. */
void history_mgr_add(const char *path);

/* Replaces the history with the saved one, keeping only launches since boot_time (the PS5's
 * boot, seconds since the epoch): a launch of an earlier boot must never name a process of
 * this one. boot_time <= 0 (unknown) keeps none. Malformed lines are skipped. Returns the count. */
int history_mgr_load(long boot_time);

/* Copies up to max recent launches (path and send time, most recent first). */
int history_mgr_launches(LaunchRecord *out, int max);

/* Returns complete history JSON length, or 0 on serialization failure. */
size_t history_mgr_to_json(char *buf, size_t max_size);

#endif /* PLDMGR_HISTORY_MGR_H */
