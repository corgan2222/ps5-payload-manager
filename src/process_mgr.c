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
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include "process_records.h"

#include "process_mgr.h"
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
    int count = 0;
    while (process_record_next(&cursor, &remaining, &record) > 0) {
        app_info_t appinfo = {0};
        if (sceKernelGetAppInfo(record.pid, &appinfo)) memset(&appinfo, 0, sizeof(appinfo));
        int is_daemon = is_user_daemon(record.name, appinfo.app_id);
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
        if (json_append(&jb, "%s  {\"pid\":%d,\"name\":\"%s\",\"memory\":%.1f,\"is_daemon\":%s,"
                        "\"title_id\":\"%s\",\"title_name\":\"%s\",\"ppid\":%d,\"threads\":%d,"
                        "\"uptime\":%lld,\"cpu_ms\":%llu,\"state\":\"%s\",\"wchan\":\"%s\","
                        "\"port\":%d,\"listening\":%s}",
                        count ? ",\n" : "", (int)record.pid, name_e, mem_mib,
                        is_daemon ? "true" : "false", title_id, title_e, (int)record.ppid,
                        record.threads, uptime, (unsigned long long)(record.runtime_us / 1000),
                        state_name(record.stat), wmesg_e, port,
                        listening < 0 ? "null" : listening ? "true" : "false") != 0) break;
        count++;
    }
    free(data);
    json_append(&jb, "\n]}\n");
    return jb.pos;
}

int process_kill(int pid) {
    if (pid <= 0) return -1; /* Prevent killing kernel or init */

    /* Prevent killing our own process */
    if (pid == getpid()) return -1;

    if (kill(pid, SIGTERM) != 0) {
        if (errno == ESRCH) return -1;
        return kill(pid, SIGKILL) == 0 ? 0 : -1;
    }

    for (int i = 0; i < 30; i++) {
        if (kill(pid, 0) != 0) {
            if (errno == ESRCH) {
                return 0;
            }
            break;
        }
        usleep(50000);
    }

    if (kill(pid, 0) != 0 && errno == ESRCH) {
        return 0;
    }

    if (kill(pid, SIGKILL) == 0 || errno == ESRCH) {
        return 0;
    }
    return -1;
}
