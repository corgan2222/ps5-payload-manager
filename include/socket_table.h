#ifndef SOCKET_TABLE_H
#define SOCKET_TABLE_H

#include <stddef.h>
#include <stdint.h>
#include <sys/types.h>

/* Listening TCP sockets from the kernel: net.inet.tcp.pcblist says which sockets listen, each
 * process's descriptor table (kern.proc.filedesc) says who owns them. No socket is touched. */

#define SOCKET_TABLE_MAX 64

/* How the pcblist records were read: at the offsets of the SDK headers, by finding the socket
 * record inside a record of unknown layout, or not at all (the caller falls back). */
enum { SOCKET_PATH_UNAVAILABLE = 0, SOCKET_PATH_TRUSTED, SOCKET_PATH_FALLBACK };
/* Where a listener is bound. UNKNOWN until an address is known (fallback before the join). */
enum { SOCKET_SCOPE_UNKNOWN = 0, SOCKET_SCOPE_WILDCARD, SOCKET_SCOPE_LOOPBACK, SOCKET_SCOPE_ADDRESS };

typedef struct {
    uint64_t pcb;             /* kernel address of the protocol block; the join key, 0 if hidden */
    int family;               /* 2 (IPv4) or 28 (IPv6) */
    unsigned char addr[16];   /* IPv4 in the first four bytes, network order */
    unsigned short port;      /* host order, 0 while unknown */
    int scope;
    pid_t pid;                /* owner, 0 while unknown */
} ListenSocket;

typedef struct {
    int path;
    int pcblist_errno;        /* 0 when the sysctl answered */
    size_t pcblist_bytes;
    size_t record_size;       /* size of the last record seen */
    size_t record_expected;   /* sizeof(struct xtcpcb) in the SDK */
    int records, listening, fallback_records;
    int filedesc_read, filedesc_failed, filedesc_errno; /* errno of the last failure */
    int joined_pcb, joined_address;
    int count;                /* listeners kept, at most SOCKET_TABLE_MAX */
    ListenSocket sockets[SOCKET_TABLE_MAX];
} SocketTable;

/* Parse a net.inet.tcp.pcblist answer into table (count, path, record fields). Returns table->path. */
int socket_table_parse_pcblist(const unsigned char *buf, size_t length, SocketTable *table);
/* Join one process's kern.proc.filedesc answer: owner by pcb address, else by address and port;
 * a listener without an address (fallback path) takes the descriptor's local address. */
void socket_table_join_filedesc(SocketTable *table, pid_t pid, const unsigned char *buf, size_t length);
/* Both sysctls: pcblist once, then the descriptor table of every pid in pids. */
int socket_table_read(SocketTable *table, const pid_t *pids, int count);

const char *socket_path_name(int path);
const char *socket_scope_name(int scope);
/* "0.0.0.0", "127.0.0.1", "::" ...; empty while the address is unknown. */
void socket_address_text(const ListenSocket *s, char *out, size_t size);

#endif
