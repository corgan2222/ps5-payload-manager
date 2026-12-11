#ifndef LAUNCH_MATCH_H
#define LAUNCH_MATCH_H

/* Which payload Payload Manager sent to the loader started a process?
 * The ELF loader names every process it starts "payload.elf" and payloads
 * may rename themselves later, so the name says little. The start time
 * does: a process that started shortly after Payload Manager sent a file
 * came from that file. Pure logic; the host test drives it directly. */

#include <string.h>

#define LAUNCH_MATCH_BEFORE 2   /* seconds a process may seem to start before the send finished */
#define LAUNCH_MATCH_AFTER 10   /* seconds the loader may take to start it */

typedef struct {
    char path[512];   /* canonical payload path that was sent */
    long at;          /* time the transfer finished */
} LaunchRecord;

/* Index of the launch that started a process created at start_sec: the
 * launch inside the window closest to the start; at equal distance the one
 * sent before the start. Not simply the latest one: autoload sends the next
 * payload a second or two later, still inside the early window, and every
 * process would get the next file. -1 when none fits, when start_sec is
 * unknown, or when two different files were sent in the same second. */
static inline int launch_match(const LaunchRecord *records, int count, long start_sec) {
    if (!records || count <= 0 || start_sec <= 0) return -1;
    int best = -1, ambiguous = 0;
    long best_delta = 0;
    for (int i = 0; i < count; i++) {
        long delta = start_sec - records[i].at;
        if (!records[i].path[0] || records[i].at <= 0 ||
            delta < -LAUNCH_MATCH_BEFORE || delta > LAUNCH_MATCH_AFTER) continue;
        long distance = delta < 0 ? -delta : delta, best_distance = best_delta < 0 ? -best_delta : best_delta;
        if (best < 0 || distance < best_distance || (distance == best_distance && delta > best_delta)) {
            best = i; best_delta = delta; ambiguous = 0;
        } else if (records[i].at == records[best].at && strcmp(records[i].path, records[best].path)) ambiguous = 1;
    }
    return ambiguous ? -1 : best;
}

#endif
