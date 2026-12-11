#ifndef ELF_INFO_H
#define ELF_INFO_H

#include <stddef.h>

/* Facts read from a payload file without running it: the ELF header and
 * printable strings that name the program, its version and links. The file
 * is untrusted: bytes are only fed in, never interpreted as offsets, so the
 * scan cannot read outside what it was given. Feeding the same bytes in any
 * chunk sizes gives the same result. */

#define ELF_INFO_STRINGS 6
#define ELF_INFO_URLS 3
#define ELF_INFO_TEXT 96
#define ELF_INFO_RUN 200   /* longest printable run kept; longer runs are cut */

typedef struct {
    /* Header */
    int is_elf;              /* 1 when the file starts with the ELF magic */
    int elf_class;           /* 32 or 64, 0 unknown */
    int elf_type;            /* e_type: 2 executable, 3 shared/position independent */
    int machine;             /* e_machine: 62 = x86-64 */
    /* Strings */
    char version[32];        /* best guess, "" when nothing convincing was found */
    char title[ELF_INFO_TEXT];          /* the string the version came from */
    char strings[ELF_INFO_STRINGS][ELF_INFO_TEXT]; /* strings that mention the name */
    int string_count;
    char urls[ELF_INFO_URLS][160];
    int url_count;
    size_t scanned;          /* bytes fed */

    /* Scanner state */
    char name[64];           /* lowercase letters and digits of the file name stem */
    unsigned char header[64];
    size_t header_used;
    char run[ELF_INFO_RUN + 1];
    size_t run_used;
    int run_cut;
    int score;               /* rank of the current version guess */
} ElfInfo;

/* name_hint: the file name ("ps5-mvfg-1.2.elf"); its stem is the name the
 * strings are matched against. */
void elf_info_begin(ElfInfo *info, const char *name_hint);
void elf_info_feed(ElfInfo *info, const unsigned char *data, size_t length);
void elf_info_end(ElfInfo *info);

/* Exposed for tests: the version pattern at the start of text, or 0. */
size_t elf_info_version_at(const char *text, size_t length);

#endif
