/* Facts about self-uploaded payloads: the ELF string scan (src/elf_info.c)
 * on crafted, truncated and random files, and the start-time mapping of a
 * process to the payload Payload Manager sent (include/launch_match.h). */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "elf_info.h"
#include "launch_match.h"

static int failures;
#define CHECK(cond) do { if (!(cond)) { fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #cond); failures++; } } while (0)

static void scan(ElfInfo *info, const char *name, const unsigned char *data, size_t length, size_t chunk) {
    elf_info_begin(info, name);
    for (size_t at = 0; at < length; at += chunk)
        elf_info_feed(info, data + at, length - at < chunk ? length - at : chunk);
    elf_info_end(info);
}

/* An ELF header followed by strings separated by NUL bytes, like .rodata. */
static size_t build(unsigned char *out, size_t size, const char *const *strings, int count) {
    memset(out, 0, size);
    memcpy(out, "\177ELF", 4);
    out[4] = 2; out[5] = 1; out[16] = 2; out[18] = 62;
    size_t at = 64;
    for (int i = 0; i < count; i++) {
        size_t n = strlen(strings[i]);
        if (at + n + 2 > size) break;
        memcpy(out + at, strings[i], n);
        at += n + 1;
        out[at++] = 0x01;
    }
    return at;
}

static int same(const ElfInfo *a, const ElfInfo *b) {
    if (a->is_elf != b->is_elf || a->elf_class != b->elf_class || a->machine != b->machine ||
        strcmp(a->version, b->version) || strcmp(a->title, b->title) ||
        a->string_count != b->string_count || a->url_count != b->url_count) return 0;
    for (int i = 0; i < a->string_count; i++) if (strcmp(a->strings[i], b->strings[i])) return 0;
    for (int i = 0; i < a->url_count; i++) if (strcmp(a->urls[i], b->urls[i])) return 0;
    return 1;
}

static void version_pattern(void) {
    CHECK(elf_info_version_at("1.2", 3) == 3);
    CHECK(elf_info_version_at("v1.15", 5) == 5);
    CHECK(elf_info_version_at("0.10.3 ", 7) == 6);
    CHECK(elf_info_version_at("1.0-beta2", 9) == 9);
    CHECK(elf_info_version_at("12", 2) == 0);             /* a bare number */
    CHECK(elf_info_version_at("203.0.113.10", 12) == 0);  /* an address */
    CHECK(elf_info_version_at("1.2x86", 6) == 0);         /* part of a word */
    CHECK(elf_info_version_at("123456.1", 8) == 0);       /* too many digits */
    CHECK(elf_info_version_at("1.", 2) == 0);
    CHECK(elf_info_version_at("", 0) == 0);
}

static void crafted(void) {
    static unsigned char file[8192];
    ElfInfo whole, bytewise;
    const char *strings[] = {
        "clang version 18.1.8", "mbed TLS 3.6.0", "Listening on 203.0.113.10",
        "ps5-mvfg v0.10 by someone", "See https://github.com/example/ps5-mvfg.", "usage: ps5-mvfg [options]",
    };
    size_t length = build(file, sizeof(file), strings, 6);
    scan(&whole, "ps5-mvfg-0.10.elf", file, length, length);
    CHECK(whole.is_elf && whole.elf_class == 64 && whole.elf_type == 2 && whole.machine == 62);
    CHECK(!strcmp(whole.version, "0.10"));
    CHECK(!strcmp(whole.title, "ps5-mvfg v0.10 by someone"));
    CHECK(whole.string_count == 3);
    CHECK(whole.url_count == 1 && !strcmp(whole.urls[0], "https://github.com/example/ps5-mvfg"));
    /* Chunk boundaries do not change the result. */
    scan(&bytewise, "ps5-mvfg-0.10.elf", file, length, 1);
    CHECK(same(&whole, &bytewise));
    scan(&bytewise, "ps5-mvfg-0.10.elf", file, length, 7);
    CHECK(same(&whole, &bytewise));

    /* Without the name in any string: a " vX.Y" string wins, toolchain strings never do. */
    const char *other[] = {"clang version 18.1.8", "Free Radio FM v1.4.2", "GCC: (GNU) 11.2.0"};
    length = build(file, sizeof(file), other, 3);
    scan(&whole, "payload.elf", file, length, length);
    CHECK(!strcmp(whole.version, "1.4.2") && !strcmp(whole.title, "Free Radio FM v1.4.2"));
    const char *only_foreign[] = {"clang version 18.1.8", "mbed TLS 3.6.0", "zlib 1.3.1"};
    length = build(file, sizeof(file), only_foreign, 3);
    scan(&whole, "payload.elf", file, length, length);
    CHECK(whole.version[0] == '\0' && whole.title[0] == '\0');

    /* Not an ELF: strings are still read, the header says so. */
    memcpy(file, "MZ\0\0", 4);
    scan(&whole, "payload.bin", file, length, length);
    CHECK(!whole.is_elf && whole.elf_class == 0);

    /* A very long printable run is cut, not overflowed. */
    memset(file, 'A', sizeof(file));
    scan(&whole, "aaaa.elf", file, sizeof(file), 100);
    CHECK(whole.string_count == 1 && strlen(whole.strings[0]) == ELF_INFO_TEXT - 1);
}

static void truncated_and_garbage(void) {
    unsigned char file[4096];
    ElfInfo info;
    const char *strings[] = {"tool 1.2.3", "tool version 2.0"};
    size_t length = build(file, sizeof(file), strings, 2);
    for (size_t cut = 0; cut <= length; cut++) {
        scan(&info, "tool.elf", file, cut, 3);
        CHECK(info.scanned == cut);
        CHECK(info.is_elf == (cut >= 4));
        CHECK(strlen(info.version) < sizeof(info.version) && strlen(info.title) < sizeof(info.title));
    }
    unsigned seed = 12345;
    for (int round = 0; round < 300; round++) {
        size_t n = (size_t)(round * 13 % sizeof(file));
        for (size_t i = 0; i < n; i++) { seed = seed * 1103515245u + 12345u; file[i] = (unsigned char)(seed >> 16); }
        if (round % 3 == 0 && n >= 4) memcpy(file, "\177ELF", 4);
        scan(&info, round % 2 ? "x.elf" : NULL, file, n, (size_t)(round % 17) + 1);
        CHECK(info.string_count <= ELF_INFO_STRINGS && info.url_count <= ELF_INFO_URLS);
        for (int i = 0; i < info.string_count; i++) CHECK(strlen(info.strings[i]) < ELF_INFO_TEXT);
    }
    elf_info_begin(&info, "");
    elf_info_feed(&info, NULL, 10);
    elf_info_end(&info);
    CHECK(info.scanned == 0 && !info.is_elf);
}

static void launches(void) {
    LaunchRecord records[4];
    memset(records, 0, sizeof(records));
    strcpy(records[0].path, "/data/pldmgr/payloads/local/b/b.elf"); records[0].at = 1000;
    strcpy(records[1].path, "/data/pldmgr/payloads/local/a/a.elf"); records[1].at = 990;
    strcpy(records[2].path, "/mnt/usb0/pldmgr/c.elf"); records[2].at = 500;
    CHECK(launch_match(records, 3, 1001) == 0);   /* a second after b was sent */
    CHECK(launch_match(records, 3, 999) == 0);    /* clock granularity: just before */
    CHECK(launch_match(records, 3, 995) == 1);    /* before b, after a */
    CHECK(launch_match(records, 3, 1011) == -1);  /* too long after any send */
    CHECK(launch_match(records, 3, 400) == -1);   /* started before every send */
    CHECK(launch_match(records, 3, 0) == -1);     /* unknown start time */
    CHECK(launch_match(records, 3, 503) == 2);
    /* Two different files sent in the same second cannot be told apart. */
    strcpy(records[3].path, "/data/pldmgr/payloads/local/d/d.elf"); records[3].at = 1000;
    CHECK(launch_match(records, 4, 1002) == -1);
    /* The same file twice in one second is still that file. */
    strcpy(records[3].path, records[0].path);
    CHECK(launch_match(records, 4, 1002) >= 0);
    CHECK(launch_match(NULL, 3, 1000) == -1 && launch_match(records, 0, 1000) == -1);

    /* An autoload sequence sends the next payload a second or two later. A process belongs to the send at or
       before its start, not to the next one that is still inside the early window (send times from a PS5). */
    LaunchRecord seq[6];
    memset(seq, 0, sizeof(seq));
    const char *files[] = { "kstuff.elf", "smp.elf", "ps5upload.elf", "noupdate.elf", "hsm.elf", "mvfg.elf" };
    const long sent[] = { 36, 38, 40, 41, 43, 44 };
    for (int i = 0; i < 6; i++) { strcpy(seq[i].path, files[i]); seq[i].at = 1797016000 + sent[i]; }
    CHECK(launch_match(seq, 6, 1797016038) == 1);  /* ShadowMountPlus, not ps5upload sent 2 s later */
    CHECK(launch_match(seq, 6, 1797016043) == 4);  /* HomeScreenManager, not ps5-mvfg sent 1 s later */
    CHECK(launch_match(seq, 6, 1797016045) == 5);  /* ps5-mvfg's own process, a second after its send */
    CHECK(launch_match(seq, 6, 1797016035) == 0);  /* before every send: the closest one ahead */
}

int main(void) {
    version_pattern();
    crafted();
    truncated_and_garbage();
    launches();
    if (failures) return 1;
    puts("Local payload info: version pattern, string scan, truncated/garbage files and launch mapping checked");
    return 0;
}
