#ifndef PAYLOAD_INFO_H
#define PAYLOAD_INFO_H

#include <stddef.h>

/* GET /payload_info?slot=local/<key>: file facts (size, time, SHA-256),
 * the ELF header and strings found in the file, and the user's own name,
 * description, icon, port and link. Records the checksum on first use.
 * Writes JSON to out and returns the HTTP status. */
int payload_info_json(const char *slot_key, char *out, size_t size);

/* POST /payload_meta with {"slot","name","description","icon","port","url"}:
 * stores the user's facts in the local slot. Returns the HTTP status. */
int payload_meta_update(const char *body, size_t length, char *out, size_t size);

/* Records the checksum of up to max local slots that have none yet, so
 * uploads from older versions can be recognised by checksum too. */
void payload_info_backfill(int max);

#endif
