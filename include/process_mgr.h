#ifndef PROCESS_MGR_H
#define PROCESS_MGR_H

#include <stddef.h>
#include <stdint.h>
#include <sys/types.h>
#include <time.h>

/* Build a JSON list of all running processes.
 * Returns complete bytes written, or 0 on query/record/serialization failure. */
size_t process_list_json(char *buf, size_t max_size);
/* Same, and with probe_ports also checks the known ports of well-known payloads. */
size_t process_list_json_ex(char *buf, size_t max_size, int probe_ports);

/* JSON list of the local TCP ports that answer with a web page, each with its <title>:
 * {"scanning":false,"ports":[{"port":9797,"title":"Home Screen Manager"}]}. Answers at once from the
 * last scan; an older one than 5 minutes starts a new scan in the background ("scanning":true). */
size_t web_ports_json(char *buf, size_t max_size);
/* Ports come from bind probing ("source":"bind"): only ports held for the network (on loopback and on
 * the LAN address, a wildcard listener). Such a port without a page on loopback goes to "other"
 * ({port}). When binding cannot tell, the loopback connect scan runs ("source":"scan"); its "other"
 * holds open ports without a page. */

/* rescan: start a new search when the last one is older than 10 s instead of 5 minutes. */
size_t web_ports_json_ex(char *buf, size_t max_size, int rescan);
int web_ports_due(time_t now, time_t scanned, int rescan);

/* Who holds a TCP port, from a bind on 127.0.0.1 and one on the LAN address (in_addr_t, network
 * order), each closed at once: no program sees a connection. */
enum { PORT_SCOPE_FREE = 0, PORT_SCOPE_NETWORK, PORT_SCOPE_LOOPBACK, PORT_SCOPE_LAN, PORT_SCOPE_UNKNOWN };
typedef struct { unsigned short port; unsigned char scope; } PortScope;
int port_scope_classify(int loopback_error, int lan_error);
const char *port_scope_name(int scope);
/* The ports in [first, last] that are not free, at most room; -1 when no socket can be made. */
int port_scopes(uint32_t lan, unsigned first, unsigned last, PortScope *out, int room, long long *elapsed_ms);
/* Tests: the probed range and the port that has to show as held for the network (MENU_PORT). */
void web_ports_set_bind_range(unsigned first, unsigned last, unsigned short own);
/* The bind probe as it runs, for diagnosis: every held port with its scope, and the time. */
size_t port_scope_diag_json(char *buf, size_t max_size);
/* 1 when an HTTP answer counts as a web page (status 200-399 or 401); copies its <title>. */
int web_page_title(const char *answer, size_t length, char *title, size_t size);

/* Match the process name used by startup, excluding self/nonpositive PIDs.
 * Returns a matching PID, or -1 on no match/query/record failure. */
pid_t process_find_pid(const char *name);

/* Whether a running process is a payload ("is_daemon" in the list). app_id must be 0. Then:
 * a ".elf" name except mini-syscore.elf; or, for a process with a parent and a name not
 * starting with "Sce": started by a payload process (parents[]), a ".elf" name cut at the
 * PS5's 19-character limit, or a name the lookup knows. */
int process_is_payload(const char *name, uint32_t app_id, pid_t ppid, const pid_t *parents, size_t parent_count);

/* 1 when a process name stands for this file: the same name with or without ".elf"/".bin"
 * (any letter case), or the file name cut at 19 characters. file may be a path. */
int process_name_matches_file(const char *proc, const char *file);

/* Names of payloads the manager knows, asked for processes without a ".elf" name. Returns 1
 * for an exact match (see process_name_matches_file) only. Set once at startup. */
typedef int (*ProcessNameLookup)(const char *proc_name);
void process_set_name_lookup(ProcessNameLookup lookup);

/* Kill a process by PID: SIGTERM, up to 1.5 s, then SIGKILL and up to 1.5 s more.
 * PROCESS_KILL_OK only when it is gone (not in the process table, or a zombie);
 * PROCESS_KILL_STILL_THERE when it outlived SIGKILL, with its state name ("stop") in state;
 * PROCESS_KILL_FAILED for no such process, a forbidden PID or a refused signal. */
enum { PROCESS_KILL_OK = 0, PROCESS_KILL_FAILED = -1, PROCESS_KILL_STILL_THERE = -2 };
int process_kill_ex(int pid, char *state, size_t size);
int process_kill(int pid);

/* Whether a process is still there and its state: 1 with the state name copied, 0 when it is gone
 * or a zombie. The default reads the process table; tests can set their own (NULL: the default). */
typedef int (*ProcessStateLookup)(pid_t pid, char *state, size_t size);
void process_set_state_lookup(ProcessStateLookup lookup);

#endif
