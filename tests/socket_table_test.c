/* The socket table reader with synthetic sysctl answers. */
#include <assert.h>
#include <errno.h>
#include <stdio.h>
#include <string.h>
#include "socket_table.h"
#include "socket_fixture.h"

static Fixture pcb_answer, file_answer;
static int pcblist_errno;

int sysctl(const int *mib, unsigned int count, void *out, size_t *size, const void *input, size_t input_size) {
    (void)input; (void)input_size;
    assert(count == 4);
    const Fixture *f;
    if (mib[0] == 4 && mib[1] == 2 && mib[2] == 6 && mib[3] == 11) {
        if (pcblist_errno) { errno = pcblist_errno; return -1; }
        f = &pcb_answer;
    } else {
        assert(mib[0] == 1 && mib[1] == 14 && mib[2] == 33);
        if (mib[3] != 77) { errno = ESRCH; return -1; }
        f = &file_answer;
    }
    if (out) { assert(*size >= f->length); memcpy(out, f->bytes, f->length); }
    *size = f->length;
    return 0;
}

static SocketTable table;

static void trusted(void) {
    Fixture f = {0};
    fx_gen(&f);
    fx_tcp(&f, 1312, 1128, 2, FX_ANY, 8084, 1, 0xA0);
    fx_tcp(&f, 1312, 1128, 2, FX_LOOP, 9180, 1, 0xB0);
    fx_tcp(&f, 1312, 1128, 2, FX_ANY, 9180, 1, 0xC0);
    fx_tcp(&f, 1312, 1128, 2, FX_LAN, 9120, 1, 0xD0);
    fx_tcp(&f, 1312, 1128, 2, FX_LAN, 50000, 0, 0xE0); /* connected, not listening */
    fx_gen(&f);
    assert(socket_table_parse_pcblist(f.bytes, f.length, &table) == SOCKET_PATH_TRUSTED);
    assert(table.records == 5 && table.listening == 4 && table.count == 4 && table.record_size == 1312);
    assert(table.sockets[0].port == 8084 && table.sockets[0].scope == SOCKET_SCOPE_WILDCARD && table.sockets[0].pcb == 0xA0);
    assert(table.sockets[1].port == 9180 && table.sockets[1].scope == SOCKET_SCOPE_LOOPBACK);
    assert(table.sockets[2].scope == SOCKET_SCOPE_WILDCARD && table.sockets[3].scope == SOCKET_SCOPE_ADDRESS);
    char text[64];
    socket_address_text(&table.sockets[3], text, sizeof(text));
    assert(!strcmp(text, "192.0.2.7"));
    /* Owners: by pcb; a vnode and a connected socket are skipped. */
    Fixture files = {0};
    fx_vnode(&files);
    fx_file(&files, 2, FX_ANY, 9180, 0xC0, 0);
    fx_file(&files, 2, FX_LAN, 50000, 0xE0, 443);
    socket_table_join_filedesc(&table, 77, files.bytes, files.length);
    assert(table.sockets[2].pid == 77 && !table.sockets[1].pid && table.joined_pcb == 1);
}

static void fallback(void) {
    /* A record longer than the SDK's: the xsocket is found by its length field. */
    Fixture f = {0};
    fx_gen(&f);
    fx_tcp(&f, 1400, 1208, 2, FX_ANY, 9180, 1, 0xC0);
    fx_tcp(&f, 1400, 1208, 2, FX_ANY, 7000, 0, 0xC8);
    fx_gen(&f);
    assert(socket_table_parse_pcblist(f.bytes, f.length, &table) == SOCKET_PATH_FALLBACK);
    assert(table.count == 1 && table.fallback_records == 2 && table.sockets[0].scope == SOCKET_SCOPE_UNKNOWN && !table.sockets[0].port);
    /* The descriptor table gives address and port. */
    Fixture files = {0};
    fx_file(&files, 2, FX_ANY, 9180, 0xC0, 0);
    socket_table_join_filedesc(&table, 77, files.bytes, files.length);
    assert(table.sockets[0].pid == 77 && table.sockets[0].port == 9180 && table.sockets[0].scope == SOCKET_SCOPE_WILDCARD);
    /* No socket record anywhere in a record: nothing can be trusted. */
    Fixture none = {0};
    fx_gen(&none);
    memset(none.bytes + none.length, 0, 600);
    fx_u64(none.bytes + none.length, 600);
    none.length += 600;
    fx_gen(&none);
    assert(socket_table_parse_pcblist(none.bytes, none.length, &table) == SOCKET_PATH_UNAVAILABLE && table.count == 0);
}

static void broken(void) {
    Fixture f = {0};
    fx_gen(&f);
    fx_tcp(&f, 1312, 1128, 2, FX_ANY, 8084, 1, 0xA0);
    fx_gen(&f);
    /* Cut before the trailer, inside a record, inside the header. */
    assert(socket_table_parse_pcblist(f.bytes, f.length - 32, &table) == SOCKET_PATH_UNAVAILABLE && table.count == 0);
    assert(socket_table_parse_pcblist(f.bytes, 32 + 700, &table) == SOCKET_PATH_UNAVAILABLE);
    assert(socket_table_parse_pcblist(f.bytes, 7, &table) == SOCKET_PATH_UNAVAILABLE);
    assert(socket_table_parse_pcblist(NULL, 0, &table) == SOCKET_PATH_UNAVAILABLE);
    /* Garbage lengths: a huge record, one shorter than its length field, a header of 5. */
    Fixture g = f;
    fx_u64(g.bytes + 32, 1u << 30);
    assert(socket_table_parse_pcblist(g.bytes, g.length, &table) == SOCKET_PATH_UNAVAILABLE);
    g = f;
    fx_u64(g.bytes + 32, 3);
    assert(socket_table_parse_pcblist(g.bytes, g.length, &table) == SOCKET_PATH_UNAVAILABLE);
    g = f;
    fx_u64(g.bytes, 5);
    assert(socket_table_parse_pcblist(g.bytes, g.length, &table) == SOCKET_PATH_UNAVAILABLE);
    /* Zero records: header and trailer only. */
    Fixture empty = {0};
    fx_gen(&empty);
    fx_gen(&empty);
    assert(socket_table_parse_pcblist(empty.bytes, empty.length, &table) == SOCKET_PATH_TRUSTED && table.count == 0 && table.records == 0);
}

static void join_by_address(void) {
    /* The kernel hides pcb addresses: the join takes the local address and port of an unconnected socket. */
    Fixture f = {0};
    fx_gen(&f);
    fx_tcp(&f, 1312, 1128, 2, FX_ANY, 9161, 1, 0);
    fx_tcp(&f, 1312, 1128, 2, FX_LOOP, 9162, 1, 0);
    fx_gen(&f);
    assert(socket_table_parse_pcblist(f.bytes, f.length, &table) == SOCKET_PATH_TRUSTED);
    Fixture files = {0};
    fx_file(&files, 2, FX_ANY, 9161, 0, 5555);  /* connected on the same port: not the listener */
    fx_file(&files, 2, FX_LOOP, 9161, 0, 0);    /* other address */
    fx_file(&files, 2, FX_ANY, 9161, 0, 0);
    socket_table_join_filedesc(&table, 77, files.bytes, files.length);
    assert(table.sockets[0].pid == 77 && table.joined_address == 1 && !table.sockets[1].pid);
    /* A malformed descriptor table stops the join and keeps what was joined. */
    int bad = 1 << 20;
    memcpy(files.bytes, &bad, 4);
    socket_table_join_filedesc(&table, 78, files.bytes, files.length);
    assert(table.sockets[0].pid == 77 && !table.sockets[1].pid);
}

static void read_both(void) {
    pcb_answer.length = 0;
    fx_gen(&pcb_answer);
    fx_tcp(&pcb_answer, 1312, 1128, 2, FX_ANY, 8084, 1, 0xA0);
    fx_gen(&pcb_answer);
    file_answer.length = 0;
    fx_file(&file_answer, 2, FX_ANY, 8084, 0xA0, 0);
    pid_t pids[] = { 76, 77 };
    assert(socket_table_read(&table, pids, 2) == SOCKET_PATH_TRUSTED);
    assert(table.sockets[0].pid == 77 && table.filedesc_read == 1 && table.filedesc_failed == 1 && table.filedesc_errno == ESRCH);
    assert(table.pcblist_bytes == pcb_answer.length && !table.pcblist_errno);
    /* Without pcblist the descriptor tables are read anyway; failures are counted by errno. */
    pcblist_errno = ENOENT;
    assert(socket_table_read(&table, pids, 2) == SOCKET_PATH_FILEDESC && table.pcblist_errno == ENOENT && table.filedesc_read == 1);
    assert(table.count == 1 && table.sockets[0].pid == 77 && table.sockets[0].port == 8084 && table.tcp_sockets == 1 && table.zero_peer == 1);
    assert(table.errno_kinds == 1 && table.errno_values[0] == ESRCH && table.errno_counts[0] == 1);
    file_answer.length = 0;
    fx_vnode(&file_answer);
    assert(socket_table_read(&table, pids, 2) == SOCKET_PATH_UNAVAILABLE && table.count == 0 && table.filedesc_read == 1);
    pcblist_errno = 0;
}

static void filedesc_only(void) {
    static const unsigned char any6[16], loop6[16] = { [15] = 1 };
    Fixture f = {0};
    fx_file(&f, 2, FX_ANY, 9180, 0, 0);          /* listener on the wildcard */
    fx_file(&f, 2, FX_LAN, 9180, 0, 51000);      /* connected: peer port */
    fx_file(&f, 2, FX_LOOP, 9180, 0, 0);         /* loopback listener on the same port: its own entry */
    fx_file(&f, 2, FX_ANY, 0, 0, 0);             /* socket without a port yet */
    fx_file(&f, 2, FX_ANY, 5353, 0, 0);
    fx_i32(f.bytes + f.length - 312 + 44, 17);   /* UDP: never a listener */
    fx_file(&f, 28, any6, 9161, 0, 0);           /* IPv6 wildcard */
    fx_file(&f, 28, loop6, 9162, 0, 0);
    fx_file(&f, 2, FX_ANY, 9180, 0, 0);          /* the same listener again (a second descriptor) */
    memset(&table, 0, sizeof(table));
    socket_table_listeners_from_filedesc(&table, 42, f.bytes, f.length);
    assert(table.count == 4 && table.tcp_sockets == 7 && table.zero_peer == 6);
    assert(table.sockets[0].port == 9180 && table.sockets[0].scope == SOCKET_SCOPE_WILDCARD && table.sockets[0].pid == 42);
    assert(table.sockets[1].port == 9180 && table.sockets[1].scope == SOCKET_SCOPE_LOOPBACK);
    assert(table.sockets[2].port == 9161 && table.sockets[2].family == 28 && table.sockets[2].scope == SOCKET_SCOPE_WILDCARD);
    assert(table.sockets[3].port == 9162 && table.sockets[3].scope == SOCKET_SCOPE_LOOPBACK);
    char text[64];
    socket_address_text(&table.sockets[2], text, sizeof(text));
    assert(!strcmp(text, "::"));
    /* Truncated: the cut record and everything after it are ignored, what came before stays. */
    memset(&table, 0, sizeof(table));
    socket_table_listeners_from_filedesc(&table, 42, f.bytes, 312 + 100);
    assert(table.count == 1 && table.tcp_sockets == 1);
    memset(&table, 0, sizeof(table));
    socket_table_listeners_from_filedesc(&table, 42, f.bytes, 3);
    assert(table.count == 0 && table.tcp_sockets == 0);
}

int main(void) {
    trusted();
    fallback();
    broken();
    join_by_address();
    read_both();
    filedesc_only();
    puts("{\"socket_table\":true}");
    return 0;
}
