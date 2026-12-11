#include "elf_info.h"

#include <ctype.h>
#include <stdio.h>
#include <string.h>

/* Strings naming a compiler or library carry their own version numbers
 * ("clang version 18.1.8", "mbed TLS 3.6.0"); they never name the payload. */
static const char *const FOREIGN[] = {
    "clang", "gcc", "llvm", "gnu", "glibc", "libc", "musl", "freebsd", "curl", "mbed", "openssl",
    "zlib", "sqlite", "lua", "python", "miniz", "microhttpd", "sdk", "json", "bsd", "copyright",
};

static int has_letter_digit(int c) { return isalnum((unsigned char)c); }

void elf_info_begin(ElfInfo *info, const char *name_hint) {
    memset(info, 0, sizeof(*info));
    if (!name_hint) return;
    const char *base = strrchr(name_hint, '/');
    base = base ? base + 1 : name_hint;
    /* The stem ends where a version or the extension starts: "kstuff-1.15.elf" -> "kstuff". */
    size_t used = 0;
    for (const char *p = base; *p && used < sizeof(info->name) - 1; p++) {
        int separator = *p == '-' || *p == '_' || *p == ' ' || *p == '.';
        if (separator && (isdigit((unsigned char)p[1]) ||
                          ((p[1] == 'v' || p[1] == 'V') && isdigit((unsigned char)p[2])))) break;
        if (*p == '.' && !strchr(p + 1, '.')) break; /* extension */
        if (has_letter_digit(*p)) info->name[used++] = (char)tolower((unsigned char)*p);
    }
    info->name[used] = '\0';
    if (used < 4) info->name[0] = '\0'; /* too short to mean anything ("ps5") */
}

size_t elf_info_version_at(const char *text, size_t length) {
    size_t i = 0;
    if (i < length && (text[i] == 'v' || text[i] == 'V')) i++;
    for (int part = 0; part < 3; part++) {
        size_t digits = 0;
        while (i < length && isdigit((unsigned char)text[i]) && digits < 5) { i++; digits++; }
        if (!digits || (i < length && isdigit((unsigned char)text[i]))) return 0;
        if (part == 2 || i + 1 >= length || text[i] != '.' || !isdigit((unsigned char)text[i + 1])) {
            if (part == 0) return 0; /* a bare number is not a version */
            break;
        }
        i++; /* the dot */
    }
    /* A fourth group is an address or a build number, not a release version. */
    if (i + 1 < length && text[i] == '.' && isdigit((unsigned char)text[i + 1])) return 0;
    /* Optional "-beta2" / "+git" suffix. */
    if (i + 1 < length && (text[i] == '-' || text[i] == '+') && has_letter_digit(text[i + 1])) {
        size_t start = i++;
        while (i < length && i - start <= 12 && (has_letter_digit(text[i]) || text[i] == '.')) i++;
        while (i > start + 1 && text[i - 1] == '.') i--;
    }
    if (i < length && has_letter_digit(text[i])) return 0; /* "1.2x86": part of a longer word */
    return i;
}

static void copy_text(char *out, size_t size, const char *text, size_t length) {
    if (length >= size) length = size - 1;
    memcpy(out, text, length);
    out[length] = '\0';
}

static void note_url(ElfInfo *info, const char *s, size_t n) {
    for (size_t i = 0; i + 8 < n && info->url_count < ELF_INFO_URLS; i++) {
        if (strncmp(s + i, "http://", 7) && strncmp(s + i, "https://", 8)) continue;
        size_t end = i;
        while (end < n && s[end] != ' ' && s[end] != '"' && s[end] != '\'' && s[end] != '<' &&
               s[end] != '>' && s[end] != '`' && s[end] != '\\') end++;
        while (end > i && (s[end - 1] == '.' || s[end - 1] == ',' || s[end - 1] == ')')) end--;
        if (end - i < 12 || end - i >= sizeof(info->urls[0])) { i = end; continue; }
        char url[sizeof(info->urls[0])];
        copy_text(url, sizeof(url), s + i, end - i);
        int known = 0;
        for (int k = 0; k < info->url_count && !known; k++) known = !strcmp(info->urls[k], url);
        if (!known) strcpy(info->urls[info->url_count++], url);
        i = end;
    }
}

/* One printable string of the file. */
static void note_string(ElfInfo *info, const char *s, size_t n) {
    if (n < 4) return;
    char lower[ELF_INFO_RUN + 1], compact[ELF_INFO_RUN + 1];
    size_t compact_used = 0;
    for (size_t i = 0; i < n; i++) {
        lower[i] = (char)tolower((unsigned char)s[i]);
        if (has_letter_digit(s[i])) compact[compact_used++] = lower[i];
    }
    lower[n] = compact[compact_used] = '\0';
    int named = info->name[0] && strstr(compact, info->name) != NULL;
    note_url(info, s, n);

    if (named && info->string_count < ELF_INFO_STRINGS) {
        char text[ELF_INFO_TEXT];
        copy_text(text, sizeof(text), s, n);
        int known = 0;
        for (int k = 0; k < info->string_count && !known; k++) known = !strcmp(info->strings[k], text);
        if (!known) strcpy(info->strings[info->string_count++], text);
    }
    if (info->score >= 3) return;

    size_t at = 0, length = 0;
    for (size_t i = 0; i < n && !length; i++) {
        if (i > 0 && (has_letter_digit(s[i - 1]) || s[i - 1] == '.')) continue;
        if (isdigit((unsigned char)s[i]) || ((s[i] == 'v' || s[i] == 'V') && i + 1 < n && isdigit((unsigned char)s[i + 1])))
            if ((length = elf_info_version_at(s + i, n - i))) at = i;
    }
    if (!length) return;
    int foreign = 0;
    for (size_t k = 0; k < sizeof(FOREIGN) / sizeof(FOREIGN[0]) && !foreign; k++)
        foreign = strstr(lower, FOREIGN[k]) != NULL;
    int score = 0;
    if (named) score = 3;
    else if (!foreign && n <= 64 && at > 0 && s[at - 1] == ' ' && (s[at] == 'v' || s[at] == 'V')) score = 2;
    else if (!foreign && n <= 64 && strstr(lower, "version")) score = 1;
    if (score <= info->score) return;
    info->score = score;
    size_t skip = s[at] == 'v' || s[at] == 'V';
    copy_text(info->version, sizeof(info->version), s + at + skip, length - skip);
    copy_text(info->title, sizeof(info->title), s, n);
}

static void flush_run(ElfInfo *info) {
    info->run[info->run_used] = '\0';
    note_string(info, info->run, info->run_used);
    info->run_used = 0;
    info->run_cut = 0;
}

static unsigned read16(const unsigned char *p, int big) { return big ? (unsigned)(p[0] << 8 | p[1]) : (unsigned)(p[1] << 8 | p[0]); }

static void parse_header(ElfInfo *info) {
    const unsigned char *h = info->header;
    if (info->header_used < 4 || memcmp(h, "\177ELF", 4)) return;
    info->is_elf = 1;
    if (info->header_used < 20) return;
    info->elf_class = h[4] == 1 ? 32 : h[4] == 2 ? 64 : 0;
    int big = h[5] == 2;
    info->elf_type = (int)read16(h + 16, big);
    info->machine = (int)read16(h + 18, big);
}

void elf_info_feed(ElfInfo *info, const unsigned char *data, size_t length) {
    if (!info || !data) return;
    for (size_t i = 0; i < length; i++) {
        unsigned char c = data[i];
        if (info->header_used < sizeof(info->header)) info->header[info->header_used++] = c;
        if (c >= 0x20 && c < 0x7f) {
            if (info->run_used < ELF_INFO_RUN) info->run[info->run_used++] = (char)c;
            else info->run_cut = 1; /* the rest of an overlong run is dropped */
        } else if (info->run_used) {
            flush_run(info);
        }
    }
    info->scanned += length;
}

void elf_info_end(ElfInfo *info) {
    if (!info) return;
    if (info->run_used) flush_run(info);
    parse_header(info);
}
