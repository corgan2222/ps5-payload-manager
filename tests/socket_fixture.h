#ifndef TEST_SOCKET_FIXTURE_H
#define TEST_SOCKET_FIXTURE_H
/* Synthetic net.inet.tcp.pcblist and kern.proc.filedesc answers in the PS5 SDK layout (FreeBSD 11
 * amd64): xtcpcb 1312 bytes with its xsocket at 1128, local port at 206, local address at 224;
 * kinfo_file with the local sockaddr at 48, the peer at 176, the pcb address at 304. */
#include <stdint.h>
#include <string.h>

typedef struct { unsigned char bytes[32768]; size_t length; } Fixture;

static void fx_u64(unsigned char *p, uint64_t v) { memcpy(p, &v, 8); }
static void fx_i32(unsigned char *p, int32_t v) { memcpy(p, &v, 4); }

/* xinpgen header or trailer */
static void fx_gen(Fixture *f) {
    memset(f->bytes + f->length, 0, 32);
    fx_u64(f->bytes + f->length, 32);
    f->length += 32;
}

/* A TCP record of `size` bytes with its xsocket at `so` (1312 and 1128 for the SDK layout). */
static void fx_tcp(Fixture *f, size_t size, size_t so, int family, const unsigned char *addr, unsigned short port,
                   int listening, uint64_t pcb) {
    unsigned char *r = f->bytes + f->length;
    memset(r, 0, size);
    fx_u64(r, size);
    fx_u64(r + so, 152);
    int16_t options = listening ? 2 : 0;
    memcpy(r + so + 18, &options, 2);
    fx_u64(r + so + 24, pcb);
    fx_i32(r + so + 32, 6);
    fx_i32(r + so + 36, family);
    r[206] = (unsigned char)(port >> 8);
    r[207] = (unsigned char)port;
    if (family == 2) memcpy(r + 224 + 12, addr, 4);
    else memcpy(r + 224, addr, 16);
    f->length += size;
}

/* A socket descriptor; peer_port 0 for a listener. */
static void fx_file(Fixture *f, int family, const unsigned char *addr, unsigned short port, uint64_t pcb, unsigned short peer_port) {
    unsigned char *r = f->bytes + f->length;
    memset(r, 0, 312);
    fx_i32(r, 312);
    fx_i32(r + 4, 2);
    fx_i32(r + 36, family);
    fx_i32(r + 40, 1);
    fx_i32(r + 44, 6);
    r[48] = family == 2 ? 16 : 28;
    r[49] = (unsigned char)family;
    r[50] = (unsigned char)(port >> 8);
    r[51] = (unsigned char)port;
    memcpy(r + (family == 2 ? 52 : 56), addr, family == 2 ? 4 : 16);
    r[177] = (unsigned char)family;
    r[178] = (unsigned char)(peer_port >> 8);
    r[179] = (unsigned char)peer_port;
    fx_u64(r + 304, pcb);
    f->length += 312;
}

/* A vnode descriptor: skipped by the join. */
static void fx_vnode(Fixture *f) {
    memset(f->bytes + f->length, 0, 376);
    fx_i32(f->bytes + f->length, 376);
    fx_i32(f->bytes + f->length + 4, 1);
    f->length += 376;
}

static const unsigned char FX_ANY[16], FX_LOOP[4] = { 127, 0, 0, 1 }, FX_LAN[4] = { 192, 0, 2, 7 };
#endif
