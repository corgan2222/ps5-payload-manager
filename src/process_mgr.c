#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <unistd.h>
#include <signal.h>
#include <sys/types.h>
#include <sys/sysctl.h>
#include <stdint.h>
#include <errno.h>
#include <time.h>
#include <fcntl.h>
#include <poll.h>
#include <pthread.h>
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include "process_records.h"
#include "utils.h"

#include "process_mgr.h"
#include "history_mgr.h"
#include "json_helpers.h"
#include "pldmgr.h"

#define MiB(x) ((x) / (1024.0 * 1024))

typedef struct app_info {
    uint32_t app_id;
    uint64_t unknown1;
    char     title_id[14];
    char     unknown2[0x3c];
} app_info_t;

extern int sceKernelGetAppInfo(pid_t pid, app_info_t *info);

static int is_user_daemon(const char *name, uint32_t app_id) {
    if (!name) return 0;

    /* Specifically exclude mini-syscore.elf */
    if (strcmp(name, "mini-syscore.elf") == 0) return 0;

    /* Must have app_id == 0000 */
    if (app_id != 0) return 0;

    const char *ext = strrchr(name, '.');
    if (ext && strcasecmp(ext, ".elf") == 0) return 1;

    return 0;
}

/* The PS5 keeps PROCESS_NAME_LIMIT characters of a process name. */
#define PROCESS_NAME_LIMIT 19

static size_t stem_length(const char *name) {
    size_t n = strlen(name);
    if (n > 4 && (!strcasecmp(name + n - 4, ".elf") || !strcasecmp(name + n - 4, ".bin"))) n -= 4;
    return n;
}

int process_name_matches_file(const char *proc, const char *file) {
    if (!proc || !file) return 0;
    const char *base = strrchr(file, '/');
    base = base ? base + 1 : file;
    size_t proc_len = strlen(proc), proc_stem = stem_length(proc), base_stem = stem_length(base);
    if (!proc_stem || !base_stem) return 0;
    /* Same name with or without ".elf" ... */
    if (proc_stem == base_stem && !strncasecmp(proc, base, proc_stem)) return 1;
    /* ... or the file's name cut at the limit, extension included ("ps5-export-bridge.e"). */
    return proc_len == PROCESS_NAME_LIMIT && strlen(base) > proc_len && !strncasecmp(proc, base, proc_len);
}

static ProcessNameLookup name_lookup;
void process_set_name_lookup(ProcessNameLookup lookup) { name_lookup = lookup; }

/* A ".elf" name cut at the limit: "<19 characters>" ending in ".", ".e" or ".el". */
static int cut_elf_name(const char *name) {
    size_t n = strlen(name);
    if (n != PROCESS_NAME_LIMIT) return 0;
    return name[n - 1] == '.' || (name[n - 2] == '.' && (name[n - 1] == 'e' || name[n - 1] == 'E')) ||
           (name[n - 3] == '.' && !strncasecmp(name + n - 2, "el", 2));
}

int process_is_payload(const char *name, uint32_t app_id, pid_t ppid, const pid_t *parents, size_t parent_count) {
    if (!name || !name[0] || app_id != 0) return 0;
    if (is_user_daemon(name, app_id)) return 1;
    /* Never a system process: the kernel's own (parent 0) and the system's processes, which are
     * named Sce* or are mini-syscore; the rules below only ever match a name of a known payload. */
    if (ppid <= 0 || !strncmp(name, "Sce", 3) || !strcmp(name, "mini-syscore.elf")) return 0;
    /* Started by a payload process, usually the ELF loader. */
    for (size_t i = 0; i < parent_count; i++) if (parents[i] == ppid) return 1;
    /* A ".elf" name cut by the kernel, or the name of a payload this manager knows (installed, on
     * USB, or declared in a catalog's process_names). After the payload that started it exits, the
     * PS5 hands such a process to pid 1, so the parent rule no longer sees it. */
    if (cut_elf_name(name)) return 1;
    return name_lookup && name_lookup(name);
}

/* Value of the first string member `key` at or after `from` (a flat text scan,
 * enough for param.json). Returns a pointer past the value, or NULL. */
static const char *string_after(const char *from, const char *key, char *out, size_t size) {
    char pattern[48];
    snprintf(pattern, sizeof(pattern), "\"%s\"", key);
    for (const char *k = strstr(from, pattern); k; k = strstr(k + 1, pattern)) {
        const char *p = k + strlen(pattern);
        while (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n') p++;
        if (*p++ != ':') continue;
        while (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n') p++;
        if (*p != '"') continue;
        const char *q = p + 1;
        while (*q && *q != '"') q += (*q == '\\' && q[1]) ? 2 : 1;
        if (*q != '"' || json_decode_string(p, q + 1, out, size)) return NULL;
        return q + 1;
    }
    return NULL;
}

/* Game/app name from the app's param.json, in its default language. Installed
 * PS5 games keep it in /user/appmeta (checked on a console); system apps in sce_sys. PS4 titles have none.
 * ponytail: re-read on every process list; cache per title ID if it ever shows up as slow. */
static void app_title_name(const char *title_id, char *out, size_t size) {
    static const char *const paths[] = {"/user/appmeta/%s/param.json", "/system_ex/app/%s/sce_sys/param.json",
                                        "/system/vsh/app/%s/sce_sys/param.json"};
    out[0] = '\0';
    for (size_t i = 0; i < sizeof(paths) / sizeof(paths[0]) && !out[0]; i++) {
        char path[128], lang[16], *buf;
        size_t length;
        snprintf(path, sizeof(path), paths[i], title_id);
        if (read_file_text(path, &buf, &length)) continue;
        const char *from = buf;
        if (string_after(buf, "defaultLanguage", lang, sizeof(lang))) {
            char key[24];
            snprintf(key, sizeof(key), "\"%s\"", lang);
            for (const char *k = strstr(buf, key); k; k = strstr(k + 1, key)) {
                const char *p = k + strlen(key);
                while (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n') p++;
                if (*p == ':') { from = p; break; }
            }
        }
        if (!string_after(from, "titleName", out, size)) string_after(buf, "titleName", out, size);
        free(buf);
    }
}

static int title_id_valid(const char *id) {
    size_t n = 0;
    for (; id[n]; n++) if (!((id[n] >= 'A' && id[n] <= 'Z') || (id[n] >= '0' && id[n] <= '9'))) return 0;
    return n >= 4 && n <= 12;
}

/* TCP ports of well-known payloads (from their descriptions). Loaders are never
 * probed: an empty connection could count as a payload upload. */
static const struct { const char *prefix; unsigned short port; int probe; } KNOWN_PORTS[] = {
    {"ftpsrv", 2121, 1}, {"shsrv", 2323, 1}, {"klogsrv", 3232, 1}, {"websrv", 8080, 1},
    {"GWEN-RePLAY", 8787, 1}, {"elfldr", 9021, 0}, {"pldmgr-dev", 8085, 0}, {"pldmgr", 8084, 0},
};

static int known_port(const char *name, int *probe) {
    for (size_t i = 0; i < sizeof(KNOWN_PORTS) / sizeof(KNOWN_PORTS[0]); i++)
        if (!strncmp(name, KNOWN_PORTS[i].prefix, strlen(KNOWN_PORTS[i].prefix))) {
            *probe = KNOWN_PORTS[i].probe;
            return KNOWN_PORTS[i].port;
        }
    return 0;
}

/* Loopback TCP connect, closed right away. 1 = listening, 0 = not, -1 = not probed. */
static int port_listening(unsigned short port) {
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) return -1;
    int open = 0, flags = fcntl(fd, F_GETFL, 0);
    struct sockaddr_in address = {0};
    address.sin_family = AF_INET;
    address.sin_port = htons(port);
    address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    if (flags >= 0 && fcntl(fd, F_SETFL, flags | O_NONBLOCK) == 0) {
        if (connect(fd, (struct sockaddr *)&address, sizeof(address)) == 0) open = 1;
        else if (errno == EINPROGRESS) {
            struct pollfd p = { .fd = fd, .events = POLLOUT };
            int error = 0;
            socklen_t length = sizeof(error);
            open = poll(&p, 1, 150) > 0 && !getsockopt(fd, SOL_SOCKET, SO_ERROR, &error, &length) && !error;
        }
    }
    close(fd);
    return open;
}

static const char *state_name(char stat) {
    switch (stat) {
    case 1: return "idle";
    case 2: return "run";
    case 3: return "sleep";
    case 4: return "stop";
    case 5: return "zombie";
    case 6: return "wait";
    case 7: return "lock";
    default: return "";
    }
}

/* Query/fetch can race process creation. Retry ENOMEM a bounded number of
 * times, never parse a returned length beyond the allocation, and validate the
 * entire snapshot before exposing entries or returning a PID to startup. */
#define PROCESS_SNAPSHOT_LIMIT (16u * 1024u * 1024u)
static int process_snapshot(unsigned char **out, size_t *length) {
    int mib[4] = {CTL_KERN, KERN_PROC, KERN_PROC_PROC, 0};
    *out = NULL;
    *length = 0;
    for (int attempt = 0; attempt < 3; attempt++) {
        size_t capacity = 0;
        if (sysctl(mib, 4, NULL, &capacity, NULL, 0) != 0 ||
            capacity > PROCESS_SNAPSHOT_LIMIT) return -1;
        if (!capacity) return 0;
        unsigned char *data = malloc(capacity);
        if (!data) return -1;
        size_t used = capacity;
        int result = sysctl(mib, 4, data, &used, NULL, 0);
        int saved_errno = errno;
        if (result != 0 || used > capacity) {
            free(data);
            if (result != 0 && saved_errno == ENOMEM) continue;
            return -1;
        }
        const unsigned char *cursor = data;
        size_t remaining = used;
        ProcessRecord record;
        int next;
        while ((next = process_record_next(&cursor, &remaining, &record)) > 0) {}
        if (next < 0) { free(data); return -1; }
        *out = data;
        *length = used;
        return 0;
    }
    return -1;
}

pid_t process_find_pid(const char *name) {
    if (!name) return -1;
    unsigned char *data;
    size_t remaining;
    if (process_snapshot(&data, &remaining) != 0) {
        pldmgr_log("[PLDMGR] Process snapshot failed\n");
        return -1;
    }
    const unsigned char *cursor = data;
    ProcessRecord record;
    pid_t found = -1, self = getpid();
    while (process_record_next(&cursor, &remaining, &record) > 0) {
        if (record.pid > 0 && record.pid != self && !strcmp(name, record.name)) found = record.pid;
    }
    free(data);
    return found;
}

size_t process_list_json(char *buf, size_t max_size) {
    return process_list_json_ex(buf, max_size, 0);
}

size_t process_list_json_ex(char *buf, size_t max_size, int probe_ports) {
    if (!buf || !max_size) return 0;
    time_t now = time(NULL);
    buf[0] = '\0';
    unsigned char *data;
    size_t remaining;
    if (process_snapshot(&data, &remaining) != 0) return 0;
    JsonListBuilder jb = { buf, max_size, 0, 1, 0 };
    json_append(&jb, "{\"processes\":[\n");
    const unsigned char *cursor = data;
    ProcessRecord record;
    /* Some payloads name their process without ".elf" (HomeScreenManager). One still counts when a
     * payload process, usually the ELF loader, started it: system processes come from the kernel
     * (parent 0) or from the system core, never from a payload. */
    pid_t parents[256];
    size_t parent_count = 0, rest = remaining;
    while (parent_count < sizeof(parents) / sizeof(parents[0]) && process_record_next(&cursor, &rest, &record) > 0)
        if (record.pid > 0 && is_user_daemon(record.name, 0)) parents[parent_count++] = record.pid;
    cursor = data;
    int count = 0;
    /* Payloads this manager sent to the loader, matched to processes by start time. */
    LaunchRecord launches[40]; /* 20 paths, each with its last send and the one before */
    int launch_count = history_mgr_launches(launches, (int)(sizeof(launches) / sizeof(launches[0])));
    while (process_record_next(&cursor, &remaining, &record) > 0) {
        app_info_t appinfo = {0};
        if (sceKernelGetAppInfo(record.pid, &appinfo)) memset(&appinfo, 0, sizeof(appinfo));
        int is_daemon = process_is_payload(record.name, appinfo.app_id, record.ppid, parents, parent_count);
        char name_e[6 * sizeof(record.name)];
        json_escape_checked(&jb, record.name, name_e, sizeof(name_e));
        /* Convert before multiplying, avoiding signed page-count overflow. */
        double mem_mib = MiB((double)record.rss_pages * PAGE_SIZE);
        char title_id[sizeof(appinfo.title_id) + 1] = {0}, title[128] = {0};
        memcpy(title_id, appinfo.title_id, sizeof(appinfo.title_id));
        if (!title_id_valid(title_id)) title_id[0] = '\0';
        else app_title_name(title_id, title, sizeof(title));
        char title_e[6 * sizeof(title)];
        json_escape_checked(&jb, title, title_e, sizeof(title_e));
        char wmesg_e[6 * sizeof(record.wmesg)];
        json_escape_checked(&jb, record.wmesg, wmesg_e, sizeof(wmesg_e));
        long long uptime = record.start_sec > 0 && now > record.start_sec ? (long long)(now - record.start_sec) : 0;
        int probe = 0, port = known_port(record.name, &probe);
        int listening = port && probe && probe_ports ? port_listening((unsigned short)port) : -1;
        int launched = is_daemon ? launch_match(launches, launch_count, (long)record.start_sec) : -1;
        /* Only present when matched: the list must stay within its 64 KiB response. */
        char launched_e[6 * sizeof(launches[0].path)] = "", launched_member[sizeof(launched_e) + 24] = "";
        if (launched >= 0) {
            json_escape_checked(&jb, launches[launched].path, launched_e, sizeof(launched_e));
            snprintf(launched_member, sizeof(launched_member), ",\"launched_path\":\"%s\"", launched_e);
        }
        if (json_append(&jb, "%s  {\"pid\":%d,\"name\":\"%s\",\"memory\":%.1f,\"is_daemon\":%s,"
                        "\"title_id\":\"%s\",\"title_name\":\"%s\",\"ppid\":%d,\"threads\":%d,"
                        "\"uptime\":%lld,\"start\":%lld,\"cpu_ms\":%llu,\"state\":\"%s\",\"wchan\":\"%s\","
                        "\"port\":%d,\"listening\":%s%s}",
                        count ? ",\n" : "", (int)record.pid, name_e, mem_mib,
                        is_daemon ? "true" : "false", title_id, title_e, (int)record.ppid,
                        record.threads, uptime, (long long)(record.start_sec > 0 ? record.start_sec : 0),
                        (unsigned long long)(record.runtime_us / 1000),
                        state_name(record.stat), wmesg_e, port,
                        listening < 0 ? "null" : listening ? "true" : "false", launched_member) != 0) break;
        count++;
    }
    free(data);
    json_append(&jb, "\n]}\n");
    return jb.pos;
}

/* State of a process from the process table: 1 and its state name while it is there, 0 when it is
 * not in the table or is a zombie (it ended, only its parent has not collected it yet). A table
 * that cannot be read counts as "there": success is only reported for a process known to be gone. */
static int table_state(pid_t pid, char *state, size_t size) {
    unsigned char *data;
    size_t remaining;
    if (state && size) snprintf(state, size, "%s", "unknown");
    if (process_snapshot(&data, &remaining) != 0) return 1;
    const unsigned char *cursor = data;
    ProcessRecord record;
    int there = 0;
    while (process_record_next(&cursor, &remaining, &record) > 0) {
        if (record.pid != pid) continue;
        there = record.stat != 5; /* 5: zombie */
        if (there && state && size) snprintf(state, size, "%s", state_name(record.stat)[0] ? state_name(record.stat) : "unknown");
        break;
    }
    free(data);
    return there;
}

static ProcessStateLookup state_lookup = table_state;
void process_set_state_lookup(ProcessStateLookup lookup) { state_lookup = lookup ? lookup : table_state; }

/* Gone: no such process any more, or only its zombie is left. */
static int process_gone(pid_t pid, char *state, size_t size) {
    if (kill(pid, 0) != 0 && errno == ESRCH) return 1;
    return !state_lookup(pid, state, size);
}

/* Up to 1.5 s for the process to go. */
static int wait_gone(pid_t pid, char *state, size_t size) {
    for (int i = 0; i < 30; i++) {
        if (process_gone(pid, state, size)) return 1;
        usleep(50000);
    }
    return process_gone(pid, state, size);
}

int process_kill_ex(int pid, char *state, size_t size) {
    if (state && size) state[0] = '\0';
    if (pid <= 0) return PROCESS_KILL_FAILED; /* Prevent killing kernel or init */

    /* Prevent killing our own process */
    if (pid == getpid()) return PROCESS_KILL_FAILED;

    if (kill(pid, SIGTERM) != 0) {
        if (errno == ESRCH) return PROCESS_KILL_FAILED;
    } else if (wait_gone(pid, state, size)) {
        return PROCESS_KILL_OK;
    }

    /* A sent SIGKILL is not the end yet: a stopped process, for one, can stay. */
    if (kill(pid, SIGKILL) != 0 && errno != ESRCH) return PROCESS_KILL_FAILED;
    if (wait_gone(pid, state, size)) return PROCESS_KILL_OK;
    return PROCESS_KILL_STILL_THERE;
}

int process_kill(int pid) {
    return process_kill_ex(pid, NULL, 0);
}

/* ── Web pages on local ports ─────────────────────────────── */

int web_page_title(const char *answer, size_t length, char *title, size_t size) {
    if (!answer || !title || !size) return 0;
    title[0] = '\0';
    int status = 0;
    if (length < 12 || strncmp(answer, "HTTP/", 5)) return 0;
    const char *space = memchr(answer, ' ', length < 16 ? length : 16);
    if (!space || sscanf(space + 1, "%3d", &status) != 1) return 0;
    if (!((status >= 200 && status < 400) || status == 401)) return 0;
    /* <title> in any letter case; the answer is not NUL terminated. */
    for (size_t i = 0; i + 7 <= length; i++) {
        if (strncasecmp(answer + i, "<title>", 7)) continue;
        size_t start = i + 7, end = start;
        while (end < length && answer[end] != '<') end++;
        while (start < end && (unsigned char)answer[start] <= ' ') start++;
        while (end > start && (unsigned char)answer[end - 1] <= ' ') end--;
        size_t n = end - start < size - 1 ? end - start : size - 1;
        for (size_t k = 0; k < n; k++) {
            char c = answer[start + k];
            title[k] = (c == '\r' || c == '\n' || c == '\t') ? ' ' : c;
        }
        title[n] = '\0';
        break;
    }
    return 1;
}

/* Never connected to: loaders run whatever arrives as a payload (9020, 9021). */
static int web_port_skipped(unsigned short port) {
    return port == 9020 || port == 9021;
}

static int loopback_connect(unsigned short port, int timeout_ms) {
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) return -1;
    int flags = fcntl(fd, F_GETFL, 0);
    struct sockaddr_in address = {0};
    address.sin_family = AF_INET;
    address.sin_port = htons(port);
    address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    if (flags < 0 || fcntl(fd, F_SETFL, flags | O_NONBLOCK) != 0) { close(fd); return -1; }
    if (connect(fd, (struct sockaddr *)&address, sizeof(address)) == 0) return fd;
    if (errno != EINPROGRESS) { close(fd); return -1; }
    struct pollfd p = { .fd = fd, .events = POLLOUT };
    int error = 0;
    socklen_t length = sizeof(error);
    if (poll(&p, 1, timeout_ms) > 0 && !getsockopt(fd, SOL_SOCKET, SO_ERROR, &error, &length) && !error) return fd;
    close(fd);
    return -1;
}

/* Reads into buf until the peer closes, the buffer is full or no byte comes for timeout_ms. */
static size_t read_some(int fd, char *buf, size_t size, int timeout_ms) {
    size_t used = 0;
    while (used < size) {
        struct pollfd p = { .fd = fd, .events = POLLIN };
        if (poll(&p, 1, timeout_ms) <= 0) break;
        ssize_t n = recv(fd, buf + used, size - used, 0);
        if (n <= 0) break;
        used += (size_t)n;
    }
    return used;
}

/* An open port is asked for "/" only if it stays silent first: FTP, telnet and other banner
 * protocols speak at once and are left alone. */
static int web_port_title(unsigned short port, char *title, size_t size) {
    int fd = loopback_connect(port, 100);
    if (fd < 0) return 0;
    char answer[8192];
    int web = 0;
    if (read_some(fd, answer, sizeof(answer), 150) == 0) {
        static const char request[] = "GET / HTTP/1.0\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n";
        if (send(fd, request, sizeof(request) - 1, 0) == (ssize_t)(sizeof(request) - 1)) {
            size_t used = read_some(fd, answer, sizeof(answer), 1000);
            web = web_page_title(answer, used, title, size);
        }
    }
    close(fd);
    return web;
}

#define WEB_PORTS_MAX 64
/* web: answered "/" with a page. */
typedef struct { unsigned short port; char title[96]; int web; } WebPort;
static WebPort web_ports[WEB_PORTS_MAX];
static int web_port_count, web_ports_scanning, web_ports_by_binding;
static time_t web_ports_scanned;
static pthread_mutex_t web_ports_mutex = PTHREAD_MUTEX_INITIALIZER;

static long long monotonic_ms(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (long long)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}

/* Open ports among [first, last]: one non-blocking connect each, all waited for together. The PS5
 * drops a connect to a closed port instead of refusing it, so every batch waits its full window;
 * a listening port on loopback answers within a millisecond. */
#define WEB_SCAN_BATCH 256
#define WEB_SCAN_WINDOW_MS 30
static int open_ports_in(unsigned first, unsigned last, unsigned short *out, int room) {
    struct pollfd fds[WEB_SCAN_BATCH];
    unsigned short ports[WEB_SCAN_BATCH];
    int n = 0, found = 0;
    for (unsigned port = first; port <= last && n < WEB_SCAN_BATCH; port++) {
        if (web_port_skipped((unsigned short)port)) continue;
        int fd = socket(AF_INET, SOCK_STREAM, 0);
        if (fd < 0) break;
        int flags = fcntl(fd, F_GETFL, 0);
        struct sockaddr_in address = {0};
        address.sin_family = AF_INET;
        address.sin_port = htons((unsigned short)port);
        address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
        if (flags < 0 || fcntl(fd, F_SETFL, flags | O_NONBLOCK) != 0 ||
            (connect(fd, (struct sockaddr *)&address, sizeof(address)) != 0 && errno != EINPROGRESS)) {
            close(fd);
            continue;
        }
        fds[n] = (struct pollfd){ .fd = fd, .events = POLLOUT };
        ports[n++] = (unsigned short)port;
    }
    long long deadline = monotonic_ms() + WEB_SCAN_WINDOW_MS;
    for (int pending = n; pending > 0;) {
        long long left = deadline - monotonic_ms();
        if (left <= 0 || poll(fds, (nfds_t)n, (int)left) <= 0) break;
        for (int i = 0; i < n; i++) {
            if (fds[i].fd < 0 || !fds[i].revents) continue;
            int error = 0;
            socklen_t length = sizeof(error);
            if (!getsockopt(fds[i].fd, SOL_SOCKET, SO_ERROR, &error, &length) && !error && found < room)
                out[found++] = ports[i];
            close(fds[i].fd);
            fds[i].fd = -1; /* poll skips negative descriptors */
            pending--;
        }
    }
    for (int i = 0; i < n; i++) if (fds[i].fd >= 0) close(fds[i].fd);
    return found;
}

/* Fallback when binding cannot tell: connect to every loopback port. A port without a page on
 * loopback is kept with web = 0 ("other"): its page may be one only the network gets. */
static int web_ports_by_connect(WebPort *found) {
    unsigned short open[WEB_PORTS_MAX * 4];
    int open_count = 0;
    for (unsigned first = 1; first <= 65535 && open_count < (int)(sizeof(open) / sizeof(open[0])); first += WEB_SCAN_BATCH) {
        unsigned last = first + WEB_SCAN_BATCH - 1 > 65535 ? 65535 : first + WEB_SCAN_BATCH - 1;
        open_count += open_ports_in(first, last, open + open_count, (int)(sizeof(open) / sizeof(open[0])) - open_count);
    }
    int count = 0;
    for (int i = 0; i < open_count && count < WEB_PORTS_MAX; i++) {
        memset(&found[count], 0, sizeof(found[count]));
        found[count].web = web_port_title(open[i], found[count].title, sizeof(found[count].title));
        found[count++].port = open[i];
    }
    return count;
}

/* ── Port scopes by binding ───────────────────────────────── */

/* Which addresses hold a port, from two bind attempts: errno of the bind on 127.0.0.1 and on the
 * LAN address (0 when the bind succeeded, so the port was free there). */
int port_scope_classify(int loopback_error, int lan_error) {
    if (!loopback_error && !lan_error) return PORT_SCOPE_FREE;
    if (loopback_error == EADDRINUSE && lan_error == EADDRINUSE) return PORT_SCOPE_NETWORK;
    if (loopback_error == EADDRINUSE && !lan_error) return PORT_SCOPE_LOOPBACK;
    if (lan_error == EADDRINUSE && !loopback_error) return PORT_SCOPE_LAN;
    return PORT_SCOPE_UNKNOWN; /* EACCES for a low port and the like */
}

const char *port_scope_name(int scope) {
    static const char *names[] = { "free", "all", "console", "lan", "unknown" };
    return scope >= 0 && scope <= PORT_SCOPE_UNKNOWN ? names[scope] : "unknown";
}

/* Bind address:port and let it go at once: 0 when the port was free there, else the errno. *fd is
 * an unbound socket to try; a failed bind leaves it unbound for the next port, a successful one
 * uses it up (a bound socket cannot be bound again). No listen, no SO_REUSEADDR: no program ever
 * sees anything. */
static int bind_probe(int *fd, in_addr_t address, unsigned short port) {
    if (*fd < 0 && (*fd = socket(AF_INET, SOCK_STREAM, 0)) < 0) return errno ? errno : EMFILE;
    struct sockaddr_in a;
    memset(&a, 0, sizeof(a));
    a.sin_family = AF_INET;
    a.sin_port = htons(port);
    a.sin_addr.s_addr = address;
    if (bind(*fd, (struct sockaddr *)&a, sizeof(a)) == 0) {
        close(*fd);
        *fd = -1;
        return 0;
    }
    return errno ? errno : EIO;
}

int port_scopes(uint32_t lan, unsigned first, unsigned last, PortScope *out, int room, long long *elapsed_ms) {
    long long started = monotonic_ms();
    int loop_fd = -1, lan_fd = -1, count = 0;
    for (unsigned port = first; port && port <= last && port <= 65535; port++) {
        int loopback_error = bind_probe(&loop_fd, htonl(INADDR_LOOPBACK), (unsigned short)port);
        if (loopback_error == EMFILE || loopback_error == ENFILE) { count = -1; break; }
        int scope = port_scope_classify(loopback_error, bind_probe(&lan_fd, lan, (unsigned short)port));
        if (scope != PORT_SCOPE_FREE && count < room) out[count++] = (PortScope){ (unsigned short)port, (unsigned char)scope };
    }
    if (loop_fd >= 0) close(loop_fd);
    if (lan_fd >= 0) close(lan_fd);
    if (elapsed_ms) *elapsed_ms = monotonic_ms() - started;
    return count;
}

static unsigned bind_first = 1, bind_last = 65535;
static unsigned short bind_own = MENU_PORT;
void web_ports_set_bind_range(unsigned first, unsigned last, unsigned short own) {
    bind_first = first;
    bind_last = last;
    bind_own = own;
}

#define PORT_SCOPES_MAX 512
/* The ports held for the network, -1 when binding cannot tell: no LAN address, or Payload
 * Manager's own listener (held on every address) does not show as held for the network. */
static int web_ports_by_bind(WebPort *found) {
    char ip[INET_ADDRSTRLEN];
    struct in_addr lan;
    if (pldmgr_get_local_ip(ip, sizeof(ip)) != 0 || inet_pton(AF_INET, ip, &lan) != 1 || !lan.s_addr) return -1;
    PortScope *held = malloc(sizeof(*held) * PORT_SCOPES_MAX);
    if (!held) return -1;
    long long elapsed = 0;
    int n = port_scopes(lan.s_addr, bind_first, bind_last, held, PORT_SCOPES_MAX, &elapsed);
    int own = 0;
    for (int i = 0; i < n && !own; i++) own = held[i].port == bind_own && held[i].scope == PORT_SCOPE_NETWORK;
    pldmgr_log("[PLDMGR] Port scopes by binding: %d held in %lld ms, own port %u %s\n", n, elapsed, bind_own,
               own ? "seen" : "not seen, connect scan instead");
    int count = own ? 0 : -1;
    for (int i = 0; own && i < n && count < WEB_PORTS_MAX; i++) {
        if (held[i].scope != PORT_SCOPE_NETWORK || web_port_skipped(held[i].port)) continue;
        memset(&found[count], 0, sizeof(found[count]));
        found[count].port = held[i].port;
        found[count].web = web_port_title(held[i].port, found[count].title, sizeof(found[count].title));
        count++;
    }
    free(held);
    return count;
}

/* In the background, at most every 5 minutes: ports held for the network by binding, each asked
 * for "/" once on loopback for its title. When binding cannot tell: the connect scan. */
static void *web_ports_scan(void *argument) {
    (void)argument;
    WebPort found[WEB_PORTS_MAX];
    int count = web_ports_by_bind(found), by_bind = count >= 0;
    if (!by_bind) count = web_ports_by_connect(found);
    pthread_mutex_lock(&web_ports_mutex);
    memcpy(web_ports, found, sizeof(found[0]) * (size_t)count);
    web_port_count = count;
    web_ports_by_binding = by_bind;
    web_ports_scanned = time(NULL);
    web_ports_scanning = 0;
    pthread_mutex_unlock(&web_ports_mutex);
    return NULL;
}

size_t port_scope_diag_json(char *buf, size_t max_size) {
    if (!buf || !max_size) return 0;
    char ip[INET_ADDRSTRLEN] = "";
    struct in_addr lan = { 0 };
    int have_lan = pldmgr_get_local_ip(ip, sizeof(ip)) == 0 && inet_pton(AF_INET, ip, &lan) == 1 && lan.s_addr;
    PortScope *held = malloc(sizeof(*held) * PORT_SCOPES_MAX);
    if (!held) return 0;
    long long elapsed = 0;
    int n = have_lan ? port_scopes(lan.s_addr, bind_first, bind_last, held, PORT_SCOPES_MAX, &elapsed) : 0;
    const char *own = "free";
    for (int i = 0; i < n; i++) if (held[i].port == bind_own) own = port_scope_name(held[i].scope);
    JsonListBuilder jb = { buf, max_size, 0, 1, 0 };
    json_append(&jb, "{\"lan\":\"%s\",\"elapsed_ms\":%lld,\"held\":%d,\"own_port\":%u,\"own_scope\":\"%s\",\"ports\":[",
                have_lan ? ip : "", elapsed, n, bind_own, own);
    for (int i = 0; i < n; i++)
        json_append(&jb, "%s{\"port\":%u,\"scope\":\"%s\"}", i ? "," : "", held[i].port, port_scope_name(held[i].scope));
    json_append(&jb, "]}\n");
    free(held);
    return jb.error ? 0 : jb.pos;
}

/* A connect scan costs every port a connect (the kernel rate-limits its RST answers), and every
 * listed port gets a request, so a result is kept for 5 minutes. A rescan request (the user opened the list) renews one older than 10 s. */
int web_ports_due(time_t now, time_t scanned, int rescan) {
    if (!scanned || now < scanned) return 1;
    return now - scanned >= 300 || (rescan && now - scanned >= 10);
}

size_t web_ports_json(char *buf, size_t max_size) {
    return web_ports_json_ex(buf, max_size, 0);
}

size_t web_ports_json_ex(char *buf, size_t max_size, int rescan) {
    if (!buf || !max_size) return 0;
    pthread_mutex_lock(&web_ports_mutex);
    time_t now = time(NULL);
    if (!web_ports_scanning && web_ports_due(now, web_ports_scanned, rescan)) {
        pthread_t thread;
        pthread_attr_t attr;
        pthread_attr_init(&attr);
        pthread_attr_setdetachstate(&attr, PTHREAD_CREATE_DETACHED);
        pthread_attr_setstacksize(&attr, 256 * 1024);
        if (pthread_create(&thread, &attr, web_ports_scan, NULL) == 0) web_ports_scanning = 1;
        pthread_attr_destroy(&attr);
    }
    JsonListBuilder jb = { buf, max_size, 0, 1, 0 };
    json_append(&jb, "{\"scanning\":%s,\"source\":\"%s\"", web_ports_scanning ? "true" : "false",
                web_ports_by_binding ? "bind" : "scan");
    /* "ports": pages; "other": ports held for the network that gave no page on loopback. */
    for (int pass = 1; pass >= 0; pass--) {
        json_append(&jb, pass ? ",\"ports\":[" : ",\"other\":[");
        int first = 1;
        for (int i = 0; i < web_port_count; i++) {
            if (web_ports[i].web != pass) continue;
            char title_e[6 * sizeof(web_ports[i].title)];
            json_escape_checked(&jb, web_ports[i].title, title_e, sizeof(title_e));
            json_append(&jb, "%s{\"port\":%u", first ? "" : ",", web_ports[i].port);
            if (pass) json_append(&jb, ",\"title\":\"%s\"", title_e);
            json_append(&jb, "}");
            first = 0;
        }
        json_append(&jb, "]");
    }
    json_append(&jb, "}\n");
    pthread_mutex_unlock(&web_ports_mutex);
    return jb.error ? 0 : jb.pos;
}
