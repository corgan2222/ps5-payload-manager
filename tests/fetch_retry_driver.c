/* State machine of include/fetch_retry.h: when a failed repository list is
 * downloaded again, and that the table stays bounded. */
#include <stdio.h>
#include <stdlib.h>
#include "fetch_retry.h"

static int failures;
#define CHECK(cond) do { if (!(cond)) { fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #cond); failures++; } } while (0)

int main(void) {
    static FetchRetryTable table;
    long t = 1000000;

    /* Unknown list: due, no retry time. */
    CHECK(fetch_retry_due(fetch_retry_find(&table, "aaaa0001", 0), t, 0));
    CHECK(fetch_retry_next(&table, "aaaa0001") == 0);
    /* A success on an unknown list allocates nothing. */
    fetch_retry_record(&table, "aaaa0001", 1, t);
    CHECK(fetch_retry_find(&table, "aaaa0001", 0) == NULL);

    /* A failure blocks automatic attempts for a minute, not forced ones. */
    fetch_retry_record(&table, "aaaa0001", 0, t);
    FetchRetry *entry = fetch_retry_find(&table, "aaaa0001", 0);
    CHECK(entry && entry->failures == 1);
    CHECK(fetch_retry_next(&table, "aaaa0001") == t + FETCH_RETRY_SECONDS);
    CHECK(!fetch_retry_due(entry, t + 1, 0));
    CHECK(!fetch_retry_due(entry, t + FETCH_RETRY_SECONDS - 1, 0));
    CHECK(fetch_retry_due(entry, t + 1, 1));
    CHECK(fetch_retry_due(entry, t + FETCH_RETRY_SECONDS, 0));

    /* A clock that went backwards does not freeze the list. */
    CHECK(fetch_retry_due(entry, t - 5, 0));

    /* Fixed interval, then the slow interval after many failures. */
    for (int i = 1; i < FETCH_RETRY_SLOW_AFTER; i++) fetch_retry_record(&table, "aaaa0001", 0, t + i * 60);
    CHECK(entry->failures == FETCH_RETRY_SLOW_AFTER);
    CHECK(entry->next_attempt - entry->last_attempt == FETCH_RETRY_SECONDS);
    fetch_retry_record(&table, "aaaa0001", 0, t + 4000);
    CHECK(entry->next_attempt == t + 4000 + FETCH_RETRY_SLOW_SECONDS);

    /* Success clears the error; the next failure starts over at one minute. */
    fetch_retry_record(&table, "aaaa0001", 1, t + 5000);
    CHECK(fetch_retry_next(&table, "aaaa0001") == 0);
    CHECK(fetch_retry_due(fetch_retry_find(&table, "aaaa0001", 0), t + 5000, 0));
    fetch_retry_record(&table, "aaaa0001", 0, t + 6000);
    CHECK(fetch_retry_next(&table, "aaaa0001") == t + 6000 + FETCH_RETRY_SECONDS);

    /* Lists are independent. */
    fetch_retry_record(&table, "bbbb0002", 0, t + 6010);
    CHECK(fetch_retry_next(&table, "bbbb0002") == t + 6010 + FETCH_RETRY_SECONDS);
    CHECK(fetch_retry_next(&table, "aaaa0001") == t + 6000 + FETCH_RETRY_SECONDS);

    /* A removed list is forgotten: no more retries for it. */
    const char live[1][16] = {"bbbb0002"};
    fetch_retry_keep(&table, live, 1);
    CHECK(fetch_retry_next(&table, "aaaa0001") == 0);
    CHECK(fetch_retry_next(&table, "bbbb0002") != 0);
    fetch_retry_keep(&table, live, 0);
    CHECK(fetch_retry_next(&table, "bbbb0002") == 0);

    /* Bounded: a full table drops new failures instead of growing. */
    char key[16];
    for (int i = 0; i < FETCH_RETRY_MAX + 10; i++) {
        snprintf(key, sizeof(key), "k%07d", i);
        fetch_retry_record(&table, key, 0, t);
    }
    int used = 0;
    for (int i = 0; i < FETCH_RETRY_MAX; i++) used += table.entries[i].key[0] != 0;
    CHECK(used == FETCH_RETRY_MAX);
    snprintf(key, sizeof(key), "k%07d", FETCH_RETRY_MAX + 5);
    CHECK(fetch_retry_find(&table, key, 0) == NULL);
    CHECK(fetch_retry_due(fetch_retry_find(&table, key, 0), t, 0));

    /* Invalid keys never match or allocate. */
    CHECK(fetch_retry_find(&table, "", 1) == NULL);
    CHECK(fetch_retry_find(&table, "0123456789abcdefXX", 1) == NULL);
    CHECK(fetch_retry_find(NULL, "aaaa0001", 1) == NULL);

    if (failures) return 1;
    puts("Fetch retry: interval, backoff cap, clock jump, removal and bounds checked");
    return 0;
}
