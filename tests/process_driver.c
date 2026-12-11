#include <assert.h>
#include <errno.h>
#include <limits.h>
#include <signal.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <pthread.h>
#include <unistd.h>
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>
#include "process_mgr.h"
#include "history_mgr.h"
#include "process_records.h"
#include "utils.h"
#include <fcntl.h>

static unsigned char bytes[4096];
static size_t length;
static const char *scenario;
static int queries, fetches, app_calls, kills;

void pldmgr_log(const char *format, ...) { (void)format; }
/* One payload sent a second before pid 41 started (normal scenario), one long before. */
int history_mgr_launches(LaunchRecord *out, int max) {
    if (max < 2) return 0;
    memset(out, 0, 2 * sizeof(*out));
    snprintf(out[0].path, sizeof(out[0].path), "/data/pldmgr/payloads/local/tool/tool.elf");
    out[0].at = (long)time(NULL) - 101;
    snprintf(out[1].path, sizeof(out[1].path), "/data/pldmgr/payloads/local/old/old.elf");
    out[1].at = (long)time(NULL) - 5000;
    return 2;
}
void *test_malloc(size_t size) { return !strcmp(scenario, "alloc-fail") ? NULL : malloc(size); }
int test_usleep(useconds_t usec) { (void)usec; return 0; }
static int dead_pid;
int test_kill(pid_t pid, int signal) {
    if (pid == 777777) {
        errno = ESRCH;
        return -1;
    }
    if (signal == 0) {
        if (pid == dead_pid) {
            errno = ESRCH;
            return -1;
        }
        return 0;
    }
    kills++;
    /* 50 and 51 outlive every signal: a stopped process and a zombie in the table. */
    if (pid == 50 || pid == 51) return 0;
    if (signal == SIGTERM) {
        if (pid != 888888) dead_pid = pid;
        return 0;
    }
    if (signal == SIGKILL) {
        dead_pid = pid;
        return 0;
    }
    return 0;
}
/* Only the game's installed param.json exists; default language must win over the first entry. */
int test_read_file_text(const char *path, char **out_buf, size_t *out_size) {
    static const char json[] = "{\"localizedParameters\":{\"defaultLanguage\" : \"de-DE\","
        "\"ar-AE\":{\"titleName\":\"wrong\"},\"de-DE\": {\"titleName\": \"Spiel \\\"Q\\\"\"}}}";
    if (strcmp(path, "/user/appmeta/PPSA01234/param.json")) return -1;
    *out_buf = strdup(json);
    *out_size = strlen(json);
    return 0;
}
int sceKernelGetAppInfo(pid_t pid, void *info) {
    app_calls++;
    *(uint32_t *)info = pid == 42 ? 1 : 0;
    if (pid == 42) memcpy((char *)info + 16, "PPSA01234", 10);
    return pid == 43 ? -1 : 0;
}
int sysctl(const int *mib, unsigned int count, void *out, size_t *size, const void *input, size_t input_size) {
    (void)input; (void)input_size;
    assert(count == 4 && mib[0] == 1 && mib[1] == 14 && mib[2] == 8 && mib[3] == 0);
    if (!out) {
        queries++;
        if (!strcmp(scenario, "query-fail")) { errno = EIO; return -1; }
        *size = !strcmp(scenario, "query-large") ? 16u * 1024u * 1024u + 1 : length;
        if (!strcmp(scenario, "grow") && queries == 1) *size = 4;
        return 0;
    }
    fetches++;
    if (!strcmp(scenario, "fetch-fail")) { errno = EIO; return -1; }
    if (!strcmp(scenario, "grow-always") || (!strcmp(scenario, "grow") && fetches == 1)) {
        *size = length + 100; errno = ENOMEM; return -1;
    }
    assert(*size >= length);
    memcpy(out, bytes, length);
    *size = length + (!strcmp(scenario, "returned-large") ? 1 : 0);
    return 0;
}
static int always_there(pid_t pid, char *state, size_t size) { (void)pid; snprintf(state, size, "sleep"); return 1; }
static void add_record(int size, pid_t pid, const char *name, int64_t rss) {
    assert(size >= 467 && length + (size_t)size <= sizeof(bytes));
    unsigned char *start = bytes + length;
    memcpy(start, &size, 4);
    memcpy(start + 72, &pid, 4);
    memcpy(start + 264, &rss, 8);
    memcpy(start + 447, name, strlen(name) + 1);
    length += (size_t)size;
}
static void web_title_checks(void) {
    char title[16];
    const char *page = "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n<html><TITLE>\n Home Screen Manager </TITLE>";
    assert(web_page_title(page, strlen(page), title, sizeof(title)) == 1 && !strcmp(title, "Home Screen Man"));
    const char *bare = "HTTP/1.0 302 Found\r\nLocation: /ui\r\n\r\n";
    assert(web_page_title(bare, strlen(bare), title, sizeof(title)) == 1 && title[0] == '\0');
    const char *denied = "HTTP/1.1 403 Forbidden\r\n\r\n<title>x</title>";
    assert(web_page_title(denied, strlen(denied), title, sizeof(title)) == 0);
    assert(web_page_title("220 FTP ready\r\n", 15, title, sizeof(title)) == 0);
    assert(web_page_title("HTTP/1.1 200", 12, title, sizeof(title)) == 1);
    assert(web_page_title(page, 8, title, sizeof(title)) == 0);
    const char *open_tag = "HTTP/1.1 200 OK\r\n\r\n<title>cut off";
    assert(web_page_title(open_tag, strlen(open_tag), title, sizeof(title)) == 1 && !strcmp(title, "cut off"));
    /* Cache: kept 5 minutes; a rescan renews one older than 10 s; never scanned or a clock set back: due. */
    assert(web_ports_due(1000, 0, 0) && web_ports_due(1000, 2000, 0));
    assert(!web_ports_due(1299, 1000, 0) && web_ports_due(1300, 1000, 0));
    assert(!web_ports_due(1009, 1000, 1) && web_ports_due(1010, 1000, 1) && !web_ports_due(1010, 1000, 0));
}

/* One page on a loopback port; the background scan has to find it with its title. */
static int probe_listener;
static void *serve_probe(void *argument) {
    (void)argument;
    for (;;) {
        int client = accept(probe_listener, NULL, NULL);
        if (client < 0) return NULL;
        char request[512];
        (void)recv(client, request, sizeof(request), 0);
        static const char page[] = "HTTP/1.0 200 OK\r\nContent-Type: text/html\r\n\r\n<title>Probe Page</title>";
        (void)send(client, page, sizeof(page) - 1, 0);
        close(client);
    }
}
static int denied_listener;
static void *serve_denied(void *argument) {
    (void)argument;
    for (;;) {
        int client = accept(denied_listener, NULL, NULL);
        if (client < 0) return NULL;
        char request[512];
        (void)recv(client, request, sizeof(request), 0);
        static const char page[] = "HTTP/1.1 403 Forbidden\r\nContent-Type: application/json\r\n\r\n{\"error\":\"forbidden\"}";
        (void)send(client, page, sizeof(page) - 1, 0);
        close(client);
    }
}
static void web_scan_check(void) {
    struct sockaddr_in address = {0};
    socklen_t length = sizeof(address);
    address.sin_family = AF_INET;
    address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    probe_listener = socket(AF_INET, SOCK_STREAM, 0);
    assert(probe_listener >= 0 && !bind(probe_listener, (struct sockaddr *)&address, sizeof(address)) && !listen(probe_listener, 16));
    assert(!getsockname(probe_listener, (struct sockaddr *)&address, &length));
    pthread_t thread;
    assert(!pthread_create(&thread, NULL, serve_probe, NULL));
    /* A second loopback listener answering 403 with JSON, as 127.0.0.1:9180 does on the PS5. */
    struct sockaddr_in denied_address = address;
    denied_address.sin_port = 0;
    length = sizeof(denied_address);
    denied_listener = socket(AF_INET, SOCK_STREAM, 0);
    assert(denied_listener >= 0 && !bind(denied_listener, (struct sockaddr *)&denied_address, sizeof(denied_address)) &&
           !listen(denied_listener, 16) && !getsockname(denied_listener, (struct sockaddr *)&denied_address, &length));
    assert(!pthread_create(&thread, NULL, serve_denied, NULL));
    char output[16384], expected[64];
    snprintf(expected, sizeof(expected), "{\"port\":%u,\"title\":\"Probe Page\"}", ntohs(address.sin_port));
    assert(web_ports_json(output, sizeof(output)) && strstr(output, "\"scanning\":true"));
    for (int i = 0; i < 600 && strstr(output, "\"scanning\":true"); i++) {
        usleep(100000);
        assert(web_ports_json(output, sizeof(output)));
    }
    assert(strstr(output, "\"scanning\":false") && strstr(output, expected));
    snprintf(expected, sizeof(expected), "{\"port\":%u}", ntohs(denied_address.sin_port));
    char *other = strstr(output, "\"other\":[");
    assert(other && strstr(other, expected) && strstr(output, "\"source\":\"scan\""));
}

/* A listener on address:port (port 0: any); returns the socket, the port in *port. */
static int listen_on(in_addr_t address, unsigned short *port) {
    struct sockaddr_in a = {0};
    socklen_t length = sizeof(a);
    a.sin_family = AF_INET;
    a.sin_addr.s_addr = address;
    a.sin_port = htons(*port);
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0 || bind(fd, (struct sockaddr *)&a, sizeof(a)) || listen(fd, 16) || getsockname(fd, (struct sockaddr *)&a, &length)) {
        if (fd >= 0) close(fd);
        return -1;
    }
    *port = ntohs(a.sin_port);
    return fd;
}

/* The machine's LAN address, 0 when it has none (a container without a network). */
static in_addr_t lan_address(void) {
    char ip[64];
    struct in_addr lan;
    if (pldmgr_get_local_ip(ip, sizeof(ip)) || inet_pton(AF_INET, ip, &lan) != 1) return 0;
    return lan.s_addr;
}

/* Three listeners next to each other in a high range: wildcard, loopback only, LAN address only
 * (without a LAN address the third is left out: fds[2] = -1). */
static unsigned short three_listeners(in_addr_t lan, int fds[3]) {
    for (unsigned base = 40000 + (unsigned)(getpid() % 2000) * 10; base < 60000; base += 10) {
        unsigned short p[3] = { (unsigned short)(base + 1), (unsigned short)(base + 3), (unsigned short)(base + 5) };
        fds[0] = listen_on(htonl(INADDR_ANY), &p[0]);
        fds[1] = fds[0] < 0 ? -1 : listen_on(htonl(INADDR_LOOPBACK), &p[1]);
        fds[2] = fds[1] < 0 || !lan ? -1 : listen_on(lan, &p[2]);
        if (fds[1] >= 0 && (fds[2] >= 0 || !lan)) return (unsigned short)base;
        for (int i = 0; i < 3; i++) if (fds[i] >= 0) close(fds[i]);
    }
    assert(!"no free port range");
    return 0;
}

static void bind_scope_checks(void) {
    /* The classification table. */
    assert(port_scope_classify(0, 0) == PORT_SCOPE_FREE);
    assert(port_scope_classify(EADDRINUSE, EADDRINUSE) == PORT_SCOPE_NETWORK);
    assert(port_scope_classify(EADDRINUSE, 0) == PORT_SCOPE_LOOPBACK);
    assert(port_scope_classify(0, EADDRINUSE) == PORT_SCOPE_LAN);
    assert(port_scope_classify(EACCES, EACCES) == PORT_SCOPE_UNKNOWN && port_scope_classify(EADDRINUSE, EACCES) == PORT_SCOPE_UNKNOWN);
    assert(!strcmp(port_scope_name(PORT_SCOPE_NETWORK), "all") && !strcmp(port_scope_name(PORT_SCOPE_LOOPBACK), "console"));
    /* A socket whose bind failed is still unbound and binds to the next port: probe sockets are reused. */
    in_addr_t lan = lan_address();
    int fds[3];
    unsigned short base = three_listeners(lan, fds);
    /* Without a LAN address 127.0.0.2 stands in for it (on Linux all of 127/8 is local): wildcard
     * and loopback-only listeners still tell apart; the LAN-only case is skipped. */
    in_addr_t other = lan ? lan : htonl(0x7f000002);
    if (!lan) fprintf(stderr, "no LAN address: LAN-only case skipped; ");
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    struct sockaddr_in a = {0};
    a.sin_family = AF_INET;
    a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    a.sin_port = htons((unsigned short)(base + 1));
    assert(bind(fd, (struct sockaddr *)&a, sizeof(a)) != 0 && errno == EADDRINUSE);
    a.sin_port = htons((unsigned short)(base + 2));
    assert(bind(fd, (struct sockaddr *)&a, sizeof(a)) == 0);
    close(fd);
    /* Scopes in the range, and nobody saw a connection (no accept is pending). */
    PortScope held[16];
    long long elapsed = -1;
    int n = port_scopes(other, base, base + 9, held, 16, &elapsed);
    assert(n == (lan ? 3 : 2) && elapsed >= 0);
    assert(held[0].port == base + 1 && held[0].scope == PORT_SCOPE_NETWORK);
    assert(held[1].port == base + 3 && held[1].scope == PORT_SCOPE_LOOPBACK);
    assert(!lan || (held[2].port == base + 5 && held[2].scope == PORT_SCOPE_LAN));
    for (int i = 0; i < (lan ? 3 : 2); i++) {
        int flags = fcntl(fds[i], F_GETFL, 0);
        assert(fcntl(fds[i], F_SETFL, flags | O_NONBLOCK) == 0 && accept(fds[i], NULL, NULL) < 0 && errno == EAGAIN);
        close(fds[i]);
    }
    /* The full range, timed as the PS5 runs it. */
    assert(port_scopes(other, 1, 65535, held, 16, &elapsed) >= 0);
    fprintf(stderr, "bind probe of 65535 ports: %lld ms\n", elapsed);
}

/* The bind probe in the background search: the probe page on the wildcard (it stands for Payload
 * Manager's own port), a 403 on the wildcard ("other"), a loopback-only page (in neither list).
 * Without a LAN address binding cannot tell, and the connect scan has to run instead. */
static void web_bind_check(void) {
    in_addr_t lan = lan_address();
    unsigned short probe = 0, denied = 0, inside = 0;
    probe_listener = listen_on(htonl(INADDR_ANY), &probe);
    denied_listener = listen_on(htonl(INADDR_ANY), &denied);
    int inside_fd = listen_on(htonl(INADDR_LOOPBACK), &inside);
    assert(probe_listener >= 0 && denied_listener >= 0 && inside_fd >= 0);
    pthread_t thread;
    assert(!pthread_create(&thread, NULL, serve_probe, NULL) && !pthread_create(&thread, NULL, serve_denied, NULL));
    unsigned short low = probe < denied ? probe : denied, high = probe > denied ? probe : denied;
    if (inside < low) low = inside;
    if (inside > high) high = inside;
    web_ports_set_bind_range(low, high, probe);
    char output[16384], expected[160];
    assert(web_ports_json(output, sizeof(output)) && strstr(output, "\"scanning\":true"));
    for (int i = 0; i < 100 && strstr(output, "\"scanning\":true"); i++) {
        usleep(100000);
        assert(web_ports_json(output, sizeof(output)));
    }
    if (!lan) {
        snprintf(expected, sizeof(expected), "{\"port\":%u,\"title\":\"Probe Page\"}", probe);
        assert(strstr(output, "\"scanning\":false") && strstr(output, "\"source\":\"scan\"") && strstr(output, expected));
        assert(port_scope_diag_json(output, sizeof(output)) && strstr(output, "\"lan\":\"\",\"elapsed_ms\":0,\"held\":0"));
        fprintf(stderr, "no LAN address: connect scan instead");
        close(inside_fd);
        return;
    }
    snprintf(expected, sizeof(expected), "\"source\":\"bind\",\"ports\":[{\"port\":%u,\"title\":\"Probe Page\"}],\"other\":[{\"port\":%u}]}",
             probe, denied);
    assert(strstr(output, "\"scanning\":false") && strstr(output, expected));
    snprintf(expected, sizeof(expected), "\"port\":%u", inside);
    assert(!strstr(output, expected));
    /* The diagnosis lists the loopback-only port as "console". */
    snprintf(expected, sizeof(expected), "{\"port\":%u,\"scope\":\"console\"}", inside);
    assert(port_scope_diag_json(output, sizeof(output)) && strstr(output, expected) && strstr(output, "\"own_scope\":\"all\""));
    close(inside_fd);
}

/* Installed gta6-free-radio-fm.elf and HomeScreenManager.elf, a catalog that declares ps5-mvfg.elf. */
static int known_lookup(const char *name) {
    static const char *const known[] = { "gta6-free-radio-fm.elf", "HomeScreenManager.elf", "ps5-mvfg.elf" };
    for (size_t i = 0; i < sizeof(known) / sizeof(known[0]); i++) if (process_name_matches_file(name, known[i])) return 1;
    return 0;
}
static void classify_checks(void) {
    pid_t loader = 41, parents[] = { 41 };
    /* Names standing for a file: with or without ".elf", any case, or the file name cut at 19. */
    assert(process_name_matches_file("gta6-free-radio-fm", "/data/pldmgr/payloads/repo/x@1/gta6-free-radio-fm.elf"));
    assert(process_name_matches_file("ps5-export-bridge.e", "ps5-export-bridge.elf"));
    assert(process_name_matches_file("HOMESCREENMANAGER", "HomeScreenManager.elf"));
    assert(!process_name_matches_file("gta6-free-radio", "gta6-free-radio-fm.elf"));
    assert(!process_name_matches_file("radio", "gta6-free-radio-fm.elf") && !process_name_matches_file("", "a.elf"));
    process_set_name_lookup(NULL);
    /* ".elf" names as before; app_id and mini-syscore.elf still exclude. */
    assert(process_is_payload("tool.elf", 0, 1, NULL, 0) && process_is_payload("tool.elf", 0, 0, NULL, 0));
    assert(!process_is_payload("tool.elf", 1, 1, NULL, 0) && !process_is_payload("mini-syscore.elf", 0, 1, NULL, 0));
    /* Rule 4: started by a payload, as long as that parent lives. */
    assert(process_is_payload("HomeScreenManager", 0, loader, parents, 1));
    /* Rule 1: a ".elf" name cut at 19 characters, also after the parent exited (pid 1). */
    assert(process_is_payload("ps5-export-bridge.e", 0, 1, NULL, 0));
    assert(process_is_payload("abcdefghijklmnopqr.", 0, 1, NULL, 0) && process_is_payload("abcdefghijklmnop.el", 0, 1, NULL, 0));
    assert(!process_is_payload("abcdefghijklmnopq.x", 0, 1, NULL, 0) && !process_is_payload("short.e", 0, 1, NULL, 0));
    /* Without a lookup, a reparented name without ".elf" is not recognised. */
    assert(!process_is_payload("gta6-free-radio-fm", 0, 1, NULL, 0));
    process_set_name_lookup(known_lookup);
    /* Rules 2 and 3: an installed or USB file, or a declared name, after the parent exited. */
    assert(process_is_payload("gta6-free-radio-fm", 0, 1, NULL, 0));
    assert(process_is_payload("HomeScreenManager", 0, 1, NULL, 0));
    assert(process_is_payload("ps5-mvfg", 0, 1, NULL, 0));
    /* Exclusions win over every rule: an app, a kernel process (parent 0), Sce*, other names. */
    assert(!process_is_payload("gta6-free-radio-fm", 7, 1, NULL, 0));
    assert(!process_is_payload("gta6-free-radio-fm", 0, 0, NULL, 0));
    assert(!process_is_payload("SceShellCore", 0, 1, NULL, 0) && !process_is_payload("SceShellCoreUtil.e", 0, loader, parents, 1));
    assert(!process_is_payload("SceSysAvControl.el", 0, 1, NULL, 0));
    assert(!process_is_payload("intr", 0, 0, NULL, 0) && !process_is_payload("GnmCompositor", 0, 1, NULL, 0));
    assert(!process_is_payload("eboot.bin", 9, loader, parents, 1));
}

int main(int argc, char **argv) {
    assert(argc == 2); scenario = argv[1];
    if (!strcmp(scenario, "classify")) { classify_checks(); puts("{\"classify\":true}"); return 0; }
    if (!strcmp(scenario, "web-title")) { web_title_checks(); puts("{\"web_title\":true}"); return 0; }
    if (!strcmp(scenario, "web-scan")) { web_scan_check(); puts("{\"web_scan\":true}"); return 0; }
    if (!strcmp(scenario, "bind-scopes")) { bind_scope_checks(); puts("{\"bind_scopes\":true}"); return 0; }
    if (!strcmp(scenario, "web-bind")) { web_bind_check(); puts("{\"web_bind\":true}"); return 0; }
    if (!strcmp(scenario, "empty")) length = 0;
    else if (!strcmp(scenario, "short-header")) length = 3;
    else if (!strcmp(scenario, "zero")) {
        add_record(467, 41, "pldmgr.elf", 0); memset(bytes, 0, 4);
    }
    else if (!strcmp(scenario, "child")) {
        /* A payload without ".elf" counts when a payload started it; kernel threads and apps do not. */
        pid_t parent = 41, none = 0;
        add_record(467, 41, "elfldr.elf", 0);
        add_record(467, 45, "HomeScreenManager", 0); memcpy(bytes + length - 467 + 76, &parent, 4);
        add_record(467, 46, "intr", 0); memcpy(bytes + length - 467 + 76, &none, 4);
        add_record(467, 42, "eboot.bin", 0); memcpy(bytes + length - 467 + 76, &parent, 4);
    }
    else if (!strcmp(scenario, "kill-states")) {
        /* A payload that stayed stopped, and one that ended but was not collected yet. */
        pid_t loader = 41;
        add_record(467, 41, "elfldr.elf", 0);
        add_record(467, 50, "payload.elf", 0); memcpy(bytes + length - 467 + 76, &loader, 4); bytes[length - 467 + 388] = 4;
        add_record(467, 51, "payload.elf", 0); memcpy(bytes + length - 467 + 76, &loader, 4); bytes[length - 467 + 388] = 5;
    }
    else if (!strcmp(scenario, "reparented")) {
        /* The manager that started them was replaced: its children now belong to pid 1. */
        pid_t init = 1, none = 0;
        process_set_name_lookup(known_lookup);
        add_record(467, 45, "gta6-free-radio-fm", 0); memcpy(bytes + length - 467 + 76, &init, 4);
        add_record(467, 46, "ps5-export-bridge.e", 0); memcpy(bytes + length - 467 + 76, &init, 4);
        add_record(467, 47, "HomeScreenManager", 0); memcpy(bytes + length - 467 + 76, &init, 4);
        add_record(467, 48, "SceShellCore", 0); memcpy(bytes + length - 467 + 76, &init, 4);
        add_record(467, 49, "intr", 0); memcpy(bytes + length - 467 + 76, &none, 4);
        add_record(467, 42, "eboot.bin", 0); memcpy(bytes + length - 467 + 76, &init, 4);
    }
    else if (!strcmp(scenario, "negative") ||
             !strcmp(scenario, "short") || !strcmp(scenario, "short-list") || !strcmp(scenario, "oversized")) {
        int size = !strcmp(scenario, "zero") ? 0 : !strcmp(scenario, "negative") ? -1 :
                   !strcmp(scenario, "oversized") ? INT_MAX : 4;
        memcpy(bytes, &size, 4); length = 4;
    } else {
        add_record(467, getpid(), "pldmgr.elf", 100);
        add_record(1088, 41, "pldmgr.elf", 1024);
        {   /* Detail fields of the full-size record (offsets from process_sdk_stub.h). */
            unsigned char *r = bytes + 467;
            pid_t ppid = 7; int threads = 3; uint64_t runtime = 2500000; int64_t start = (int64_t)time(NULL) - 100;
            memcpy(r + 76, &ppid, 4); memcpy(r + 596, &threads, 4); memcpy(r + 328, &runtime, 8);
            memcpy(r + 336, &start, 8); r[388] = 3; memcpy(r + 411, "accept\0\0", 9);
        }
        add_record(469, 42, "game.elf", 2048);
        add_record(467, 43, "mini-syscore.elf", 0);
        add_record(467, 44, "a\"\\\n.elf", 1);
        if (!strcmp(scenario, "unterminated")) memset(bytes + 447, 'X', 20);
        if (!strcmp(scenario, "negative-rss")) { int64_t rss = -1; memcpy(bytes + 264, &rss, 8); }
        if (!strcmp(scenario, "huge-rss")) { int64_t rss = INT64_MAX; memcpy(bytes + 264, &rss, 8); }
        if (!strcmp(scenario, "max-name")) memcpy(bytes + 447, "abcdefghijklmno.elf", 20);
        if (!strcmp(scenario, "trailing")) bytes[length++] = 1;
        if (!strcmp(scenario, "bad-after-match")) { memset(bytes + length, 0, 4); length += 4; }
        if (!strcmp(scenario, "nonpositive")) { pid_t pid = -5; memcpy(bytes + 467 + 72, &pid, 4); }
        if (!strcmp(scenario, "thread-only")) {
            memcpy(bytes + 467 + 394, "pldmgr.elf", 11);
            memcpy(bytes + 467 + 447, "other.elf\0", 10);
        }
    }
    pid_t found = !strcmp(scenario, "short-list") ? -1 : process_find_pid("pldmgr.elf");
    int lookup_queries = queries, lookup_fetches = fetches;
    queries = fetches = 0;
    char output[8192]; memset(output, 'X', sizeof(output));
    size_t used = process_list_json(output, !strcmp(scenario, "small-output") ? 32 : sizeof(output));
    assert(used ? output[used] == '\0' : output[0] == '\0');
    int list_queries = queries, list_fetches = fetches;
    if (!strcmp(scenario, "kill-states")) {
        /* The table decides after the signals: stopped is still there, a zombie is gone. */
        char state[16];
        dead_pid = 0; kills = 0;
        assert(process_kill_ex(50, state, sizeof(state)) == PROCESS_KILL_STILL_THERE && !strcmp(state, "stop") && kills == 2);
        dead_pid = 0; kills = 0;
        assert(process_kill_ex(51, state, sizeof(state)) == PROCESS_KILL_OK && kills == 1);
        printf("{\"kill_states\":true}\n");
        return 0;
    }
    dead_pid = 0; kills = 0;
    assert(process_kill(0) == -1 && process_kill(-1) == -1 && process_kill(getpid()) == -1 && kills == 0);
    assert(process_kill(999999) == 0 && kills == 1);
    if (!strcmp(scenario, "normal")) {
        /* Outlives SIGTERM (the table still has it), ends with SIGKILL. */
        process_set_state_lookup(always_there);
        dead_pid = 0; kills = 0;
        assert(process_kill(888888) == 0 && kills == 2);
        process_set_state_lookup(NULL);
        dead_pid = 0; kills = 0;
        assert(process_kill(777777) == -1 && kills == 0);
    }
    queries = list_queries; fetches = list_fetches;
    printf("{\"found\":%d,\"length\":%zu,\"queries\":%d,\"fetches\":%d,\"lookup_queries\":%d,\"lookup_fetches\":%d,\"app_calls\":%d,\"data\":%s}\n",
           (int)found, used, queries, fetches, lookup_queries, lookup_fetches, app_calls, used ? output : "null");
}
