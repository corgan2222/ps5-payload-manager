#ifndef ZIP_READER_H
#define ZIP_READER_H

#include <stddef.h>
#include <stdint.h>
#include <stdio.h>

/* One central-directory entry that passed zip_read_index's checks. */
typedef struct {
    char name[512];          /* path inside the archive, '/' separated */
    uint64_t data_offset;    /* offset of the local file header */
    uint32_t crc32, csize, usize;
    uint16_t method;         /* 0 stored, 8 deflate */
    int is_dir;              /* name ends with '/' */
} ZipEntry;

typedef struct {
    ZipEntry *entries;
    size_t count;
    uint64_t total_size;     /* sum of the uncompressed sizes */
    uint64_t cd_offset;      /* entry data must end before the central directory */
} ZipIndex;

/* Reads and validates the central directory: no ZIP64, no encryption, only
 * stored or deflated entries, no absolute paths, "..", backslashes or empty
 * path parts, no symlinks or other special files, no duplicate names. The
 * whole archive is never loaded into memory. Returns 0, or -1 with err set. */
int zip_read_index(FILE *zip, ZipIndex *index, char *err, size_t err_size);
void zip_free_index(ZipIndex *index);

const ZipEntry *zip_find(const ZipIndex *index, const char *name);

/* Four upper-case letters and five digits, e.g. PPSA01234. */
int zip_title_id_valid(const char *title_id);

/* An app archive holds exactly one top folder, named title_id, with files
 * <title_id>/eboot.bin and <title_id>/sce_sys/param.json. */
int zip_check_app(const ZipIndex *index, const char *title_id, char *err, size_t err_size);

uint32_t zip_crc32(uint32_t crc, const void *data, size_t size);

/* Called with the number of bytes just written. */
typedef void (*ZipProgress)(uint64_t written, void *context);

/* Streams one file entry to out_fd and checks its size and CRC-32. */
int zip_extract_entry(FILE *zip, const ZipIndex *index, const ZipEntry *entry, int out_fd,
                      ZipProgress progress, void *context);

/* Extracts every entry whose name starts with prefix into dest_dir, without
 * the prefix. dest_dir must exist and be empty; files are created exclusively. */
int zip_extract_tree(FILE *zip, const ZipIndex *index, const char *prefix, const char *dest_dir,
                     ZipProgress progress, void *context, char *err, size_t err_size);

#endif
