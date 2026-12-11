#ifndef AUTOLOAD_CONFLICTS_H
#define AUTOLOAD_CONFLICTS_H

#include <stddef.h>

/* Catalog entries can declare "conflicts": payloads that must not run together.
 * What runs together: the base autoload list with every group marked to load at
 * startup, and each group on its own. Lists and groups arrive as stored
 * (one entry per line) or as sent (comma separated); group headers are
 * "[Name]" or "[Name]*" (load at startup). Only repository slots
 * ("repo/<id>@<hash>") carry a catalog id; other entries are not checked. */

/* Reports catalog conflicts among ids[]: pair(a, b) when ids[a] and ids[b] conflict. */
typedef void (*AutoloadPairs)(const char *const *ids, size_t count,
                              void (*pair)(size_t a, size_t b, void *context), void *context);

/* 1 when the new list and groups put a conflicting pair into one sequence that the
 * old ones did not have anywhere (an older config keeps loading and saving), and
 * copies the two catalog ids into a and b (size bytes each); 0 otherwise. */
int autoload_conflict_new_pair(const char *new_list, const char *new_groups,
                               const char *old_list, const char *old_groups,
                               AutoloadPairs pairs, char *a, char *b, size_t size);

#endif
