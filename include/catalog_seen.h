#ifndef CATALOG_SEEN_H
#define CATALOG_SEEN_H

#include <stddef.h>
#include <time.h>

/* Which catalog entries the user has already seen, kept on the PS5 so every
 * browser agrees. Text file, first line the "new since" time (UTC, ISO 8601),
 * then one entry key per line ("<source url>|<entry id>"). A catalog entry is
 * new when its `added` time is after "new since" and its key is not listed. */
#define CATALOG_SEEN_PATH PLDMGR_DATA_DIR "/catalog_seen.txt"
#define CATALOG_SEEN_MAX_KEYS 400
#define CATALOG_SEEN_MAX_KEY 512
/* Enough for the time and every key at full length: keys are never escaped. */
#define CATALOG_SEEN_RESPONSE_SIZE (64 + CATALOG_SEEN_MAX_KEYS * (CATALOG_SEEN_MAX_KEY + 3))

/* GET /catalog_seen: {"since":"...","seen":[...]}. A missing or malformed
 * file starts over with "new since" seven days before now and is written.
 * Returns the HTTP status. */
int catalog_seen_json(char *out, size_t size);

/* POST /catalog_seen_set with {"seen":[keys]} (replaces the list) or
 * {"all":true} ("new since" becomes now, the list empty). Answers like GET. */
int catalog_seen_update(const char *body, size_t length, char *out, size_t size);

/* The clock, replaceable by tests. */
extern time_t (*catalog_seen_clock)(time_t *);

#endif
