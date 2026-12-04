#ifndef PROCESS_MGR_H
#define PROCESS_MGR_H

#include <stddef.h>
#include <sys/types.h>

/* Build a JSON list of all running processes.
 * Returns complete bytes written, or 0 on query/record/serialization failure. */
size_t process_list_json(char *buf, size_t max_size);
/* Same, and with probe_ports also checks the known ports of well-known payloads. */
size_t process_list_json_ex(char *buf, size_t max_size, int probe_ports);

/* Match the process name used by startup, excluding self/nonpositive PIDs.
 * Returns a matching PID, or -1 on no match/query/record failure. */
pid_t process_find_pid(const char *name);

/* Kill a process by PID. Returns 0 on success, -1 on failure. */
int process_kill(int pid);

#endif
