#ifndef PAYLOAD_NAMES_H
#define PAYLOAD_NAMES_H

/* 1 when a process name stands for a payload this manager knows: the file of an installed
 * payload (any slot kind), a USB payload, or a "process_names" entry of a cached catalog
 * (see process_name_matches_file). The list is rebuilt when the slots or the cached catalogs
 * change, and at least every 30 seconds for USB drives; a call otherwise costs a few stat()s.
 * Used as the process list's name lookup (process_set_name_lookup). */
int payload_names_known(const char *proc_name);

#endif
