#ifndef FETCH_RETRY_H
#define FETCH_RETRY_H

/* Retry bookkeeping for repository lists that failed to download.
 * Pure logic on a fixed-size table, no locking and no I/O: the caller owns
 * the table and its lock (sources.c), the host test drives it directly.
 *
 * A failed list is tried again FETCH_RETRY_SECONDS after the failure; after
 * FETCH_RETRY_SLOW_AFTER failures in a row the pause grows to
 * FETCH_RETRY_SLOW_SECONDS. A success clears the entry. A clock that jumps
 * backwards makes the entry due at once instead of waiting for the old time. */

#include <string.h>

#define FETCH_RETRY_SECONDS 60L
#define FETCH_RETRY_SLOW_SECONDS 300L
#define FETCH_RETRY_SLOW_AFTER 30
#define FETCH_RETRY_MAX 64

typedef struct {
    char key[16];        /* slot_source_hash of the list URL; "" = free */
    int failures;        /* failed attempts in a row */
    long last_attempt;   /* time of the last failed attempt */
    long next_attempt;   /* not before this time, unless forced */
} FetchRetry;

typedef struct {
    FetchRetry entries[FETCH_RETRY_MAX];
} FetchRetryTable;

static inline FetchRetry *fetch_retry_find(FetchRetryTable *table, const char *key, int create) {
    if (!table || !key || !key[0] || strlen(key) >= sizeof(table->entries[0].key)) return NULL;
    FetchRetry *free_entry = NULL;
    for (int i = 0; i < FETCH_RETRY_MAX; i++) {
        FetchRetry *entry = &table->entries[i];
        if (!strcmp(entry->key, key)) return entry;
        if (!entry->key[0] && !free_entry) free_entry = entry;
    }
    if (!create || !free_entry) return NULL;
    memset(free_entry, 0, sizeof(*free_entry));
    strcpy(free_entry->key, key);
    return free_entry;
}

/* 1 when a download may start now: no failure on record, forced, the pause
 * is over, or the clock went backwards past the last attempt. */
static inline int fetch_retry_due(const FetchRetry *entry, long now, int force) {
    if (!entry || !entry->failures || force) return 1;
    return now < entry->last_attempt || now >= entry->next_attempt;
}

static inline void fetch_retry_record(FetchRetryTable *table, const char *key, int ok, long now) {
    FetchRetry *entry = fetch_retry_find(table, key, !ok);
    if (!entry) return;
    if (ok) { memset(entry, 0, sizeof(*entry)); return; }
    if (entry->failures < 1000000) entry->failures++;
    entry->last_attempt = now;
    entry->next_attempt = now + (entry->failures > FETCH_RETRY_SLOW_AFTER ? FETCH_RETRY_SLOW_SECONDS : FETCH_RETRY_SECONDS);
}

/* Time of the next automatic attempt, 0 when the list is not failing. */
static inline long fetch_retry_next(const FetchRetryTable *table, const char *key) {
    if (!table || !key) return 0;
    for (int i = 0; i < FETCH_RETRY_MAX; i++)
        if (table->entries[i].key[0] && !strcmp(table->entries[i].key, key))
            return table->entries[i].failures ? table->entries[i].next_attempt : 0;
    return 0;
}

/* Forget lists that are no longer configured (removed by the user, or hidden
 * because multiple sources were turned off). keys holds count live keys. */
static inline void fetch_retry_keep(FetchRetryTable *table, const char (*keys)[16], int count) {
    if (!table) return;
    for (int i = 0; i < FETCH_RETRY_MAX; i++) {
        FetchRetry *entry = &table->entries[i];
        if (!entry->key[0]) continue;
        int live = 0;
        for (int k = 0; k < count && !live; k++) live = !strcmp(entry->key, keys[k]);
        if (!live) memset(entry, 0, sizeof(*entry));
    }
}

#endif
