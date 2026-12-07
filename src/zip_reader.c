/*
 * ZIP reader for package installs: central-directory validation and streamed
 * extraction with CRC-32 checks.
 *
 * Inflate uses tinfl from miniz (third_party/miniz) rather than puff: puff
 * needs the whole compressed entry and the whole output in memory, and a
 * single file inside an app archive can be well over 100 MB. tinfl streams
 * through a 32 KB dictionary window, so memory use stays at about 110 KB per
 * extraction regardless of entry size.
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <fcntl.h>
#include <unistd.h>
#include <sys/types.h>
#include <sys/stat.h>

#include "zip_reader.h"
#include "json_helpers.h"
#include "miniz.h"

#define ZIP_EOCD_SIG 0x06054b50u
#define ZIP_CENTRAL_SIG 0x02014b50u
#define ZIP_LOCAL_SIG 0x04034b50u
#define ZIP_EOCD_SIZE 22
#define ZIP_EOCD_SEARCH (ZIP_EOCD_SIZE + 65535)
#define ZIP_CENTRAL_SIZE 46
#define ZIP_LOCAL_SIZE 30
#define ZIP_MAX_CD_SIZE ((uint32_t)64 * 1024 * 1024)
#define ZIP_READ_SIZE 65536

enum { ZIP_IO_ERROR = -1, ZIP_DATA_ERROR = -2 };

static int fail(char *err, size_t size, const char *message, const char *name) {
    if (size) {
        if (name) snprintf(err, size, "%s: %.120s", message, name);
        else snprintf(err, size, "%s", message);
    }
    return -1;
}

static uint16_t le16(const unsigned char *p) { return (uint16_t)(p[0] | p[1] << 8); }
static uint32_t le32(const unsigned char *p) {
    return (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

static int read_at(FILE *f, uint64_t offset, void *buf, size_t size) {
    if (fseeko(f, (off_t)offset, SEEK_SET)) return -1;
    return fread(buf, 1, size, f) == size ? 0 : -1;
}

/* Rejects what could escape or confuse the destination folder: absolute
 * paths, "." and ".." parts, empty parts, backslashes, drive colons and
 * control characters. A trailing '/' marks a directory. */
static int name_valid(const char *name, size_t len) {
    if (!len || name[0] == '/') return 0;
    size_t end = name[len - 1] == '/' ? len - 1 : len, start = 0;
    if (!end) return 0;
    for (size_t i = 0; i <= end; i++) {
        if (i == end || name[i] == '/') {
            size_t n = i - start;
            if (!n || (n == 1 && name[start] == '.') ||
                (n == 2 && name[start] == '.' && name[start + 1] == '.')) return 0;
            start = i + 1;
            continue;
        }
        unsigned char c = (unsigned char)name[i];
        if (c < 0x20 || c == 0x7f || c == '\\' || c == ':') return 0;
    }
    return 1;
}

static int compare_names(const void *a, const void *b) {
    return strcmp(*(const char *const *)a, *(const char *const *)b);
}

void zip_free_index(ZipIndex *index) {
    if (!index) return;
    free(index->entries);
    memset(index, 0, sizeof(*index));
}

int zip_read_index(FILE *zip, ZipIndex *index, char *err, size_t err_size) {
    memset(index, 0, sizeof(*index));
    if (fseeko(zip, 0, SEEK_END)) return fail(err, err_size, "Cannot read the ZIP file", NULL);
    off_t end = ftello(zip);
    if (end < ZIP_EOCD_SIZE) return fail(err, err_size, "Not a ZIP archive", NULL);
    size_t tail = (uint64_t)end < ZIP_EOCD_SEARCH ? (size_t)end : ZIP_EOCD_SEARCH;
    unsigned char *buf = malloc(tail);
    if (!buf) return fail(err, err_size, "Out of memory", NULL);
    if (read_at(zip, (uint64_t)end - tail, buf, tail)) {
        free(buf); return fail(err, err_size, "Cannot read the ZIP file", NULL);
    }
    /* The end record is the last signature whose comment length reaches
     * exactly to the end of the file. */
    size_t at = tail - ZIP_EOCD_SIZE;
    int found = 0;
    for (;;) {
        if (le32(buf + at) == ZIP_EOCD_SIG && le16(buf + at + 20) == tail - at - ZIP_EOCD_SIZE) { found = 1; break; }
        if (!at--) break;
    }
    if (!found) { free(buf); return fail(err, err_size, "Not a ZIP archive", NULL); }
    const unsigned char *eocd = buf + at;
    uint64_t eocd_pos = (uint64_t)end - tail + at;
    uint16_t disk = le16(eocd + 4), cd_disk = le16(eocd + 6), disk_entries = le16(eocd + 8), entries = le16(eocd + 10);
    uint32_t cd_size = le32(eocd + 12), cd_offset = le32(eocd + 16);
    free(buf);
    if (entries == 0xFFFF || cd_size == 0xFFFFFFFFu || cd_offset == 0xFFFFFFFFu)
        return fail(err, err_size, "ZIP64 archives are not supported", NULL);
    if (disk || cd_disk || disk_entries != entries)
        return fail(err, err_size, "Split ZIP archives are not supported", NULL);
    if (!entries) return fail(err, err_size, "The ZIP archive is empty", NULL);
    if ((uint64_t)cd_offset + cd_size > eocd_pos || cd_size > ZIP_MAX_CD_SIZE)
        return fail(err, err_size, "The ZIP archive is damaged", NULL);

    unsigned char *cd = malloc(cd_size ? cd_size : 1);
    ZipEntry *list = calloc(entries, sizeof(ZipEntry));
    const char **names = calloc(entries, sizeof(char *));
    int rc = -1;
    if (!cd || !list || !names) { fail(err, err_size, "Out of memory", NULL); goto done; }
    if (read_at(zip, cd_offset, cd, cd_size)) { fail(err, err_size, "Cannot read the ZIP file", NULL); goto done; }

    uint64_t total = 0;
    size_t p = 0;
    for (size_t i = 0; i < entries; i++) {
        if (cd_size - p < ZIP_CENTRAL_SIZE || le32(cd + p) != ZIP_CENTRAL_SIG) {
            fail(err, err_size, "The ZIP archive is damaged", NULL); goto done;
        }
        const unsigned char *h = cd + p;
        uint16_t made_by = le16(h + 4), flags = le16(h + 8), method = le16(h + 10);
        uint32_t crc = le32(h + 16), csize = le32(h + 20), usize = le32(h + 24);
        uint16_t name_len = le16(h + 28), extra_len = le16(h + 30), comment_len = le16(h + 32), entry_disk = le16(h + 34);
        uint32_t external = le32(h + 38), offset = le32(h + 42);
        size_t record = (size_t)ZIP_CENTRAL_SIZE + name_len + extra_len + comment_len;
        if (cd_size - p < record || entry_disk) { fail(err, err_size, "The ZIP archive is damaged", NULL); goto done; }
        ZipEntry *e = &list[i];
        if (name_len >= sizeof(e->name) || memchr(h + ZIP_CENTRAL_SIZE, 0, name_len)) {
            fail(err, err_size, "Invalid file name in the ZIP", NULL); goto done;
        }
        memcpy(e->name, h + ZIP_CENTRAL_SIZE, name_len);
        e->name[name_len] = '\0';
        p += record;
        if (!name_valid(e->name, name_len)) { fail(err, err_size, "Unsafe path in the ZIP", e->name); goto done; }
        if (flags & 1) { fail(err, err_size, "Encrypted ZIP entries are not supported", e->name); goto done; }
        if (method != 0 && method != 8) { fail(err, err_size, "Unsupported compression method (only stored and deflate)", e->name); goto done; }
        if (csize == 0xFFFFFFFFu || usize == 0xFFFFFFFFu || offset == 0xFFFFFFFFu) {
            fail(err, err_size, "ZIP64 archives are not supported", NULL); goto done;
        }
        /* Unix file type in the upper half of the external attributes. */
        unsigned type = (external >> 16) & 0170000;
        if ((made_by >> 8) == 3 && type && type != 0100000 && type != 0040000) {
            fail(err, err_size, "Symlinks and special files are not allowed", e->name); goto done;
        }
        e->is_dir = e->name[name_len - 1] == '/';
        if ((e->is_dir && usize) || (method == 0 && csize != usize) ||
            (uint64_t)offset + ZIP_LOCAL_SIZE + csize > cd_offset) {
            fail(err, err_size, "The ZIP archive is damaged", e->name); goto done;
        }
        e->crc32 = crc; e->csize = csize; e->usize = usize; e->method = method;
        e->data_offset = offset;
        total += usize;
        names[i] = e->name;
    }
    qsort(names, entries, sizeof(char *), compare_names);
    for (size_t i = 1; i < entries; i++)
        if (!strcmp(names[i - 1], names[i])) { fail(err, err_size, "Duplicate file in the ZIP", names[i]); goto done; }

    index->entries = list; list = NULL;
    index->count = entries;
    index->total_size = total;
    index->cd_offset = cd_offset;
    rc = 0;
done:
    free(cd); free(list); free(names);
    return rc;
}

const ZipEntry *zip_find(const ZipIndex *index, const char *name) {
    for (size_t i = 0; index && name && i < index->count; i++)
        if (!strcmp(index->entries[i].name, name)) return &index->entries[i];
    return NULL;
}

int zip_title_id_valid(const char *id) {
    if (!id || strlen(id) != 9) return 0;
    for (int i = 0; i < 9; i++)
        if (i < 4 ? (id[i] < 'A' || id[i] > 'Z') : (id[i] < '0' || id[i] > '9')) return 0;
    return 1;
}

int zip_check_app(const ZipIndex *index, const char *title_id, char *err, size_t err_size) {
    if (!zip_title_id_valid(title_id)) return fail(err, err_size, "Invalid title ID", NULL);
    const char *top = NULL;
    size_t top_len = 0;
    for (size_t i = 0; i < index->count; i++) {
        const char *name = index->entries[i].name, *slash = strchr(name, '/');
        if (!slash) return fail(err, err_size, "File outside the app folder", name);
        size_t len = (size_t)(slash - name);
        if (!top) { top = name; top_len = len; }
        else if (len != top_len || strncmp(name, top, len))
            return fail(err, err_size, "The ZIP must hold exactly one app folder", NULL);
    }
    if (top_len != strlen(title_id) || strncmp(top, title_id, top_len))
        return fail(err, err_size, "The app folder in the ZIP does not match the title ID", title_id);
    const char *required[] = { "eboot.bin", "sce_sys/param.json" };
    for (size_t i = 0; i < 2; i++) {
        char path[64];
        snprintf(path, sizeof(path), "%s/%s", title_id, required[i]);
        const ZipEntry *e = zip_find(index, path);
        if (!e || e->is_dir) return fail(err, err_size, "The app is missing", path);
    }
    return 0;
}

/* Nibble-table CRC-32 (IEEE 802.3, as used by ZIP). */
uint32_t zip_crc32(uint32_t crc, const void *data, size_t size) {
    static const uint32_t table[16] = {
        0x00000000, 0x1db71064, 0x3b6e20c8, 0x26d930ac, 0x76dc4190, 0x6b6b51f4, 0x4db26158, 0x5005713c,
        0xedb88320, 0xf00f9344, 0xd6d6a3e8, 0xcb61b38c, 0x9b64c2b0, 0x86d3d2d4, 0xa00ae278, 0xbdbdf21c };
    const unsigned char *p = data;
    crc = ~crc;
    while (size--) {
        crc ^= *p++;
        crc = (crc >> 4) ^ table[crc & 15];
        crc = (crc >> 4) ^ table[crc & 15];
    }
    return ~crc;
}

typedef struct {
    int fd;
    uint32_t crc;
    uint64_t written, limit;
    ZipProgress progress;
    void *context;
} ZipSink;

/* Never writes more than the central directory announced, so a damaged or
 * hostile deflate stream cannot fill the disk past the checked free space. */
static int sink_put(ZipSink *s, const unsigned char *p, size_t n) {
    if (n > s->limit - s->written) return ZIP_DATA_ERROR;
    s->crc = zip_crc32(s->crc, p, n);
    s->written += n;
    while (n) {
        ssize_t w = write(s->fd, p, n);
        if (w < 0 && errno == EINTR) continue;
        if (w <= 0) return ZIP_IO_ERROR;
        if (s->progress) s->progress((uint64_t)w, s->context);
        p += w; n -= (size_t)w;
    }
    return 0;
}

typedef struct {
    tinfl_decompressor inflator;
    unsigned char in[ZIP_READ_SIZE];
    unsigned char out[TINFL_LZ_DICT_SIZE];
} ZipWork;

static int extract_entry(FILE *zip, const ZipIndex *index, const ZipEntry *e, int fd,
                         ZipProgress progress, void *context) {
    if (e->is_dir) return ZIP_DATA_ERROR;
    unsigned char h[ZIP_LOCAL_SIZE];
    if (read_at(zip, e->data_offset, h, sizeof(h)) || le32(h) != ZIP_LOCAL_SIG) return ZIP_DATA_ERROR;
    uint64_t data = e->data_offset + ZIP_LOCAL_SIZE + le16(h + 26) + le16(h + 28);
    if (data + e->csize > index->cd_offset || fseeko(zip, (off_t)data, SEEK_SET)) return ZIP_DATA_ERROR;
    ZipWork *w = malloc(sizeof(*w));
    if (!w) return ZIP_IO_ERROR;
    ZipSink sink = { fd, 0, 0, e->usize, progress, context };
    uint32_t remaining = e->csize;
    int rc = 0;
    if (e->method == 0) {
        while (remaining && !rc) {
            size_t n = remaining < ZIP_READ_SIZE ? remaining : ZIP_READ_SIZE;
            if (fread(w->in, 1, n, zip) != n) rc = ZIP_DATA_ERROR;
            else rc = sink_put(&sink, w->in, n);
            remaining -= (uint32_t)n;
        }
    } else {
        /* The output buffer is tinfl's circular dictionary: each produced
         * chunk is written out at once and the position wraps at 32 KB. */
        tinfl_init(&w->inflator);
        size_t in_pos = 0, in_avail = 0, out_pos = 0;
        for (;;) {
            if (!in_avail && remaining) {
                size_t n = remaining < ZIP_READ_SIZE ? remaining : ZIP_READ_SIZE;
                if (fread(w->in, 1, n, zip) != n) { rc = ZIP_DATA_ERROR; break; }
                in_pos = 0; in_avail = n; remaining -= (uint32_t)n;
            }
            size_t in_bytes = in_avail, out_bytes = TINFL_LZ_DICT_SIZE - out_pos;
            tinfl_status status = tinfl_decompress(&w->inflator, w->in + in_pos, &in_bytes, w->out,
                                                   w->out + out_pos, &out_bytes,
                                                   remaining ? TINFL_FLAG_HAS_MORE_INPUT : 0);
            in_pos += in_bytes; in_avail -= in_bytes;
            if (out_bytes && (rc = sink_put(&sink, w->out + out_pos, out_bytes))) break;
            out_pos = (out_pos + out_bytes) & (TINFL_LZ_DICT_SIZE - 1);
            if (status == TINFL_STATUS_DONE) break;
            if (status < 0) { rc = ZIP_DATA_ERROR; break; }
        }
    }
    free(w);
    if (!rc && (sink.written != e->usize || sink.crc != e->crc32)) rc = ZIP_DATA_ERROR;
    return rc;
}

int zip_extract_entry(FILE *zip, const ZipIndex *index, const ZipEntry *entry, int out_fd,
                      ZipProgress progress, void *context) {
    return extract_entry(zip, index, entry, out_fd, progress, context) ? -1 : 0;
}

int zip_extract_tree(FILE *zip, const ZipIndex *index, const char *prefix, const char *dest_dir,
                     ZipProgress progress, void *context, char *err, size_t err_size) {
    size_t prefix_len = strlen(prefix);
    for (size_t i = 0; i < index->count; i++) {
        const ZipEntry *e = &index->entries[i];
        if (strncmp(e->name, prefix, prefix_len) || !e->name[prefix_len]) continue;
        char path[1024];
        if (snprintf(path, sizeof(path), "%s/%s", dest_dir, e->name + prefix_len) >= (int)sizeof(path))
            return fail(err, err_size, "Path too long", e->name);
        if (e->is_dir) {
            path[strlen(path) - 1] = '\0';
            if (ensure_dir_recursive(path)) return fail(err, err_size, "Could not create folder", e->name);
            continue;
        }
        char *slash = strrchr(path, '/');
        *slash = '\0';
        int dir_failed = ensure_dir_recursive(path);
        *slash = '/';
        if (dir_failed) return fail(err, err_size, "Could not create folder", e->name);
        /* The PS5 refuses to start an app whose eboot.bin and modules lack the execute bits
         * (launch error 0x80aa001a), so every file gets 0777 as FTP and other installers give it;
         * fchmod because the process umask would clear bits from open()'s mode. */
        int fd = open(path, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0777);
        if (fd < 0) return fail(err, err_size, "Could not create file", e->name);
        if (fchmod(fd, 0777)) { close(fd); return fail(err, err_size, "Could not set file permissions", e->name); }
        int rc = extract_entry(zip, index, e, fd, progress, context);
        if (!rc && fsync(fd)) rc = ZIP_IO_ERROR;
        if (close(fd) && !rc) rc = ZIP_IO_ERROR;
        if (rc == ZIP_DATA_ERROR) return fail(err, err_size, "Damaged file in the ZIP (CRC or size mismatch)", e->name);
        if (rc) return fail(err, err_size, "Could not write file", e->name);
    }
    return 0;
}
