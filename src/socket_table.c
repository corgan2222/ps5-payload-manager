#include <errno.h>
#include <stdlib.h>
#include <string.h>
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <sys/sysctl.h>

#include "socket_table.h"

/* FreeBSD 11 amd64 layouts as the PS5 SDK declares them, read from bytes so a record never has to
 * be aligned or complete. The PS5 build checks every number against the SDK headers below; host
 * builds have no such headers and use the same numbers. */
#define XINPGEN_MIN       12     /* xig_len + xig_count */
#define XTCPCB_SIZE       1312   /* sizeof(struct xtcpcb) */
#define XT_SOCKET         1128   /* offsetof(struct xtcpcb, xt_socket) */
#define XT_LPORT          206    /* xt_inp.inp_inc.inc_ie.ie_lport, network order */
#define XT_LADDR          224    /* xt_inp.inp_inc.inc_ie.ie_dependladdr: in6_addr, IPv4 in its last 4 bytes */
#define XSOCKET_SIZE      152    /* sizeof(struct xsocket), also its xso_len */
#define XSO_OPTIONS       18
#define XSO_PCB           24
#define XSO_PROTOCOL      32
#define XSO_FAMILY        36
#define KF_TYPE           4
#define KF_SOCK_DOMAIN    36
#define KF_SOCK_PROTOCOL  44
#define KF_SA_LOCAL       48     /* struct sockaddr_storage: len, family, port, address */
#define KF_SA_PEER        176
#define KF_SOCK_PCB       304
#define KF_SOCKET_MIN     (KF_SOCK_PCB + 8)
#define KF_TYPE_SOCKET_ID 2
#define SO_ACCEPTCONN_BIT 0x0002
#define FAMILY_INET       2
#define FAMILY_INET6      28
#define PROTO_TCP         6
/* MIBs: net.inet.tcp.pcblist = {CTL_NET, PF_INET, IPPROTO_TCP, TCPCTL_PCBLIST},
 * kern.proc.filedesc.<pid> = {CTL_KERN, KERN_PROC, KERN_PROC_FILEDESC, pid}. */
#define MIB_CTL_NET 4
#define MIB_CTL_KERN 1
#define MIB_KERN_PROC 14
#define MIB_TCPCTL_PCBLIST 11
#define MIB_KERN_PROC_FILEDESC 33

#ifdef __PROSPERO__
#include <sys/socketvar.h>
#include <sys/user.h>
#include <netinet/in_pcb.h>
#include <netinet/tcp_var.h>
_Static_assert(sizeof(struct xtcpcb) == XTCPCB_SIZE, "check xtcpcb size");
_Static_assert(offsetof(struct xtcpcb, xt_socket) == XT_SOCKET, "check xtcpcb socket offset");
_Static_assert(offsetof(struct xtcpcb, xt_inp.inp_inc.inc_ie.ie_lport) == XT_LPORT, "check local port offset");
_Static_assert(offsetof(struct xtcpcb, xt_inp.inp_inc.inc_ie.ie_dependladdr) == XT_LADDR, "check local address offset");
_Static_assert(sizeof(struct xsocket) == XSOCKET_SIZE, "check xsocket size");
_Static_assert(offsetof(struct xsocket, so_options) == XSO_OPTIONS, "check so_options offset");
_Static_assert(offsetof(struct xsocket, so_pcb) == XSO_PCB, "check so_pcb offset");
_Static_assert(offsetof(struct xsocket, xso_protocol) == XSO_PROTOCOL, "check xso_protocol offset");
_Static_assert(offsetof(struct xsocket, xso_family) == XSO_FAMILY, "check xso_family offset");
_Static_assert(offsetof(struct xinpgen, xig_count) + sizeof(u_int) == XINPGEN_MIN, "check xinpgen header");
_Static_assert(offsetof(struct kinfo_file, kf_type) == KF_TYPE, "check kf_type offset");
_Static_assert(offsetof(struct kinfo_file, kf_sock_domain) == KF_SOCK_DOMAIN, "check kf_sock_domain offset");
_Static_assert(offsetof(struct kinfo_file, kf_sock_protocol) == KF_SOCK_PROTOCOL, "check kf_sock_protocol offset");
_Static_assert(offsetof(struct kinfo_file, kf_sa_local) == KF_SA_LOCAL, "check kf_sa_local offset");
_Static_assert(offsetof(struct kinfo_file, kf_sa_peer) == KF_SA_PEER, "check kf_sa_peer offset");
_Static_assert(offsetof(struct kinfo_file, kf_un.kf_sock.kf_sock_pcb) == KF_SOCK_PCB, "check kf_sock_pcb offset");
_Static_assert(KF_TYPE_SOCKET == KF_TYPE_SOCKET_ID && SO_ACCEPTCONN == SO_ACCEPTCONN_BIT, "check socket constants");
_Static_assert(AF_INET == FAMILY_INET && AF_INET6 == FAMILY_INET6 && IPPROTO_TCP == PROTO_TCP, "check families");
_Static_assert(CTL_NET == MIB_CTL_NET && CTL_KERN == MIB_CTL_KERN && KERN_PROC == MIB_KERN_PROC, "check MIB roots");
_Static_assert(TCPCTL_PCBLIST == MIB_TCPCTL_PCBLIST && KERN_PROC_FILEDESC == MIB_KERN_PROC_FILEDESC, "check MIB leaves");
#endif

static uint64_t u64_at(const unsigned char *p) { uint64_t v; memcpy(&v, p, 8); return v; }
static int i32_at(const unsigned char *p) { int32_t v; memcpy(&v, p, 4); return v; }
static unsigned short be16_at(const unsigned char *p) { return (unsigned short)((p[0] << 8) | p[1]); }

const char *socket_path_name(int path) {
    return path == SOCKET_PATH_TRUSTED ? "trusted" : path == SOCKET_PATH_FALLBACK ? "fallback"
         : path == SOCKET_PATH_FILEDESC ? "filedesc" : "unavailable";
}

const char *socket_scope_name(int scope) {
    static const char *names[] = { "unknown", "wildcard", "loopback", "address" };
    return scope >= 0 && scope <= SOCKET_SCOPE_ADDRESS ? names[scope] : "unknown";
}

static void classify(ListenSocket *s) {
    static const unsigned char zero[16], loop6[16] = { [15] = 1 };
    if (s->family == FAMILY_INET) {
        s->scope = !memcmp(s->addr, zero, 4) ? SOCKET_SCOPE_WILDCARD : s->addr[0] == 127 ? SOCKET_SCOPE_LOOPBACK : SOCKET_SCOPE_ADDRESS;
    } else {
        s->scope = !memcmp(s->addr, zero, 16) ? SOCKET_SCOPE_WILDCARD : !memcmp(s->addr, loop6, 16) ? SOCKET_SCOPE_LOOPBACK : SOCKET_SCOPE_ADDRESS;
    }
}

void socket_address_text(const ListenSocket *s, char *out, size_t size) {
    if (!size) return;
    out[0] = '\0';
    if (s->scope == SOCKET_SCOPE_UNKNOWN) return;
    if (!inet_ntop(s->family == FAMILY_INET ? AF_INET : AF_INET6, s->addr, out, (socklen_t)size)) out[0] = '\0';
}

/* A socket record at off: its own length field says sizeof(struct xsocket), and it is TCP over IP. */
static int xsocket_at(const unsigned char *rec, size_t length, size_t off) {
    if (off + XSOCKET_SIZE > length || u64_at(rec + off) != XSOCKET_SIZE) return 0;
    int family = i32_at(rec + off + XSO_FAMILY);
    return i32_at(rec + off + XSO_PROTOCOL) == PROTO_TCP && (family == FAMILY_INET || family == FAMILY_INET6);
}

int socket_table_parse_pcblist(const unsigned char *buf, size_t length, SocketTable *t) {
    t->path = SOCKET_PATH_UNAVAILABLE;
    t->count = t->records = t->listening = t->fallback_records = 0;
    t->record_size = 0;
    t->record_expected = XTCPCB_SIZE;
    if (!buf || length < 8) return t->path;
    /* xinpgen header, the records, an xinpgen trailer; every record starts with its length. */
    uint64_t head = u64_at(buf);
    if (head < XINPGEN_MIN || head > length) return t->path;
    for (size_t pos = (size_t)head;;) {
        if (length - pos < 8) { t->count = 0; return t->path; } /* cut before the trailer */
        uint64_t size = u64_at(buf + pos);
        if (size < 8 || size > length - pos) { t->count = 0; return t->path; }
        if (size <= head) break; /* the trailer */
        const unsigned char *rec = buf + pos;
        t->records++;
        t->record_size = (size_t)size;
        size_t so = 0;
        int trusted = size == XTCPCB_SIZE && xsocket_at(rec, size, XT_SOCKET);
        if (trusted) {
            so = XT_SOCKET;
        } else {
            /* Unknown layout: the socket record is found by its length field, 8-byte aligned. */
            for (size_t off = 8; off + XSOCKET_SIZE <= size && !so; off += 8)
                if (xsocket_at(rec, size, off)) so = off;
            if (!so) { t->count = 0; return t->path; }
            t->fallback_records++;
        }
        int16_t options;
        memcpy(&options, rec + so + XSO_OPTIONS, 2);
        if (options & SO_ACCEPTCONN_BIT) {
            t->listening++;
            if (t->count < SOCKET_TABLE_MAX) {
                ListenSocket *s = &t->sockets[t->count++];
                memset(s, 0, sizeof(*s));
                s->pcb = u64_at(rec + so + XSO_PCB);
                s->family = i32_at(rec + so + XSO_FAMILY);
                if (trusted) {
                    s->port = be16_at(rec + XT_LPORT);
                    if (s->family == FAMILY_INET) memcpy(s->addr, rec + XT_LADDR + 12, 4);
                    else memcpy(s->addr, rec + XT_LADDR, 16);
                    classify(s);
                }
            }
        }
        pos += (size_t)size;
    }
    t->path = t->fallback_records ? SOCKET_PATH_FALLBACK : SOCKET_PATH_TRUSTED;
    return t->path;
}

/* The next TCP socket over IPv4 or IPv6 in a kern.proc.filedesc answer: 1 with its local address in
 * *local, its pcb address and whether it has no peer (address and port zero); 0 at the end or at a
 * malformed record (what came before stays valid). */
static int next_tcp_socket(const unsigned char *buf, size_t length, size_t *pos, ListenSocket *local, uint64_t *pcb, int *no_peer) {
    while (buf && length - *pos >= 4) {
        int size = i32_at(buf + *pos);
        if (size < 4 || (size_t)size > length - *pos) return 0;
        const unsigned char *kf = buf + *pos;
        *pos += (size_t)size;
        if ((size_t)size < KF_SOCKET_MIN || i32_at(kf + KF_TYPE) != KF_TYPE_SOCKET_ID || i32_at(kf + KF_SOCK_PROTOCOL) != PROTO_TCP) continue;
        int family = i32_at(kf + KF_SOCK_DOMAIN);
        if ((family != FAMILY_INET && family != FAMILY_INET6) || kf[KF_SA_LOCAL + 1] != family) continue;
        memset(local, 0, sizeof(*local));
        local->family = family;
        local->port = be16_at(kf + KF_SA_LOCAL + 2);
        size_t at = family == FAMILY_INET ? 4 : 8, n = family == FAMILY_INET ? 4 : 16;
        memcpy(local->addr, kf + KF_SA_LOCAL + at, n);
        classify(local);
        *pcb = u64_at(kf + KF_SOCK_PCB);
        static const unsigned char zero[16];
        *no_peer = be16_at(kf + KF_SA_PEER + 2) == 0 && !memcmp(kf + KF_SA_PEER + at, zero, n);
        return 1;
    }
    return 0;
}

void socket_table_listeners_from_filedesc(SocketTable *t, pid_t pid, const unsigned char *buf, size_t length) {
    ListenSocket local;
    uint64_t pcb;
    int no_peer;
    for (size_t pos = 0; next_tcp_socket(buf, length, &pos, &local, &pcb, &no_peer);) {
        t->tcp_sockets++;
        if (!no_peer) continue;
        t->zero_peer++;
        /* ponytail: kinfo_file in this SDK has no listen flag or queue lengths (only sockbuf states), so
         * a bound TCP socket without a peer counts as a listener; pcblist would tell them apart. */
        if (!local.port) continue;
        int known = 0;
        for (int i = 0; i < t->count && !known; i++)
            known = t->sockets[i].family == local.family && t->sockets[i].port == local.port && !memcmp(t->sockets[i].addr, local.addr, 16);
        if (known || t->count == SOCKET_TABLE_MAX) continue;
        local.pcb = pcb;
        local.pid = pid;
        t->sockets[t->count++] = local;
    }
}

void socket_table_join_filedesc(SocketTable *t, pid_t pid, const unsigned char *buf, size_t length) {
    ListenSocket local;
    uint64_t pcb;
    int unconnected;
    for (size_t pos = 0; next_tcp_socket(buf, length, &pos, &local, &pcb, &unconnected);) {
        int family = local.family;
        t->tcp_sockets++;
        t->zero_peer += unconnected;
        for (int i = 0; i < t->count; i++) {
            ListenSocket *s = &t->sockets[i];
            if (s->pid) continue;
            if (pcb && s->pcb == pcb) {
                if (s->scope == SOCKET_SCOPE_UNKNOWN) { memcpy(s->addr, local.addr, 16); s->port = local.port; s->scope = local.scope; }
                s->pid = pid;
                t->joined_pcb++;
                break;
            }
            /* No pcb to join by: the same local address and port, and no peer (a listener). */
            if ((!pcb || !s->pcb) && unconnected && s->scope != SOCKET_SCOPE_UNKNOWN && s->family == family &&
                s->port == local.port && !memcmp(s->addr, local.addr, 16)) {
                s->pid = pid;
                t->joined_address++;
                break;
            }
        }
    }
}

/* The size first, then the bytes with room for growth in between; NULL with errno on failure. */
static unsigned char *sysctl_bytes(const int *mib, unsigned count, size_t *length) {
    size_t size = 0;
    if (sysctl(mib, count, NULL, &size, NULL, 0) != 0) return NULL;
    size += size / 4 + 4096;
    if (size > 8u * 1024 * 1024) { errno = EFBIG; return NULL; }
    unsigned char *buf = malloc(size);
    if (!buf) { errno = ENOMEM; return NULL; }
    if (sysctl(mib, count, buf, &size, NULL, 0) != 0) { int e = errno; free(buf); errno = e; return NULL; }
    *length = size;
    return buf;
}

int socket_table_read(SocketTable *t, const pid_t *pids, int count) {
    memset(t, 0, sizeof(*t));
    t->record_expected = XTCPCB_SIZE;
    const int pcblist[4] = { MIB_CTL_NET, FAMILY_INET, PROTO_TCP, MIB_TCPCTL_PCBLIST };
    size_t length = 0;
    unsigned char *buf = sysctl_bytes(pcblist, 4, &length);
    if (!buf) { t->pcblist_errno = errno ? errno : EIO; return socket_table_read_filedesc(t, pids, count); }
    t->pcblist_bytes = length;
    socket_table_parse_pcblist(buf, length, t);
    free(buf);
    return socket_table_read_filedesc(t, pids, count);
}

int socket_table_read_filedesc(SocketTable *t, const pid_t *pids, int count) {
    /* Every process, whether pcblist answered or not: owners for its listeners, or without it the
     * listener candidates themselves. */
    int with_pcblist = t->path != SOCKET_PATH_UNAVAILABLE;
    if (!with_pcblist) t->count = 0;
    for (int i = 0; i < count; i++) {
        const int mib[4] = { MIB_CTL_KERN, MIB_KERN_PROC, MIB_KERN_PROC_FILEDESC, (int)pids[i] };
        size_t length = 0;
        unsigned char *buf = sysctl_bytes(mib, 4, &length);
        if (!buf) {
            int e = errno ? errno : EIO, k = 0;
            t->filedesc_failed++;
            t->filedesc_errno = e;
            while (k < t->errno_kinds && t->errno_values[k] != e) k++;
            if (k < SOCKET_ERRNO_KINDS) {
                if (k == t->errno_kinds) { t->errno_values[k] = e; t->errno_kinds++; }
                t->errno_counts[k]++;
            }
            continue;
        }
        t->filedesc_read++;
        if (with_pcblist) socket_table_join_filedesc(t, pids[i], buf, length);
        else socket_table_listeners_from_filedesc(t, pids[i], buf, length);
        free(buf);
    }
    if (!with_pcblist && t->count) t->path = SOCKET_PATH_FILEDESC;
    return t->path;
}
