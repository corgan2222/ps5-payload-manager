#ifndef PLDMGR_SELF_RESTART_H
#define PLDMGR_SELF_RESTART_H

#include <stddef.h>

/* Applying a downloaded self-update at runtime: the running Payload Manager sends the
 * pending ELF to the loader and stops once the transfer succeeded. The new process
 * finds a marker the old one wrote right before the transfer and skips autoload,
 * because the payloads of this boot are already running. */

/* Written right before the handoff, consumed by the next start. */
#define SELF_RESTART_MARKER_PATH PLDMGR_DATA_DIR "/self_update_restart.txt"
/* A marker older than this (seconds) is ignored: the handoff it belonged to failed. */
#define SELF_RESTART_MARKER_MAX_AGE 120

/* Called once from main: the PS5's boot time (seconds since the epoch, 0 = unknown), the main
 * loop's run flag (set to 0 after a successful handoff) and the loader transfer. Until then,
 * self_restart_request answers that the restart is not available. */
void self_restart_init(long boot_time, volatile int *keep_running, int (*launch)(const char *path));

/* Writes the marker: "<boot time>\t<written at>\t<version>\n". Returns 0 on success. */
int self_restart_marker_write(long boot_time, long now, const char *version);

/* Reads and deletes the marker. Returns 1 when it was written in this boot (same, known boot
 * time) at most SELF_RESTART_MARKER_MAX_AGE seconds ago, so autoload must be skipped; 0 when
 * there is none, or it is stale or malformed (deleted all the same). */
int self_restart_marker_consume(long boot_time, long now);

/* POST /self_update_restart: writes a JSON answer into out and returns the HTTP status.
 * 200 {"ok":true,"version":"X"}: the handoff starts in the background, shortly after the answer.
 * 409 {"ok":false,...}: nothing newer is pending, a restart is already running ("busy"), or this
 * is a DEV build ("dev"), which never replaces itself. 500/503 when it cannot start. */
int self_restart_request(char *out, size_t size);

/* For the self object of /list_payloads: "" (idle), "restarting" or "failed". */
const char *self_restart_state(void);

#endif
