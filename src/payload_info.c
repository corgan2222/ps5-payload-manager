/* Details of payloads the user added by hand (upload, USB): file facts, what
 * the ELF says about itself, and a name, description, icon, port and link the
 * user can give it. Nothing here runs or changes the payload file. */
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

#include "payload_info.h"
#include "elf_info.h"
#include "json_helpers.h"
#include "slot.h"
#include "pldmgr.h"

#define ELF_SCAN_LIMIT ((off_t)16 * 1024 * 1024)

static int find_local_slot(const char *slot_key, SlotMeta *out) {
    if (!slot_key || strncmp(slot_key, "local/", 6) || strstr(slot_key, "..")) return -1;
    SlotMeta *slots = NULL;
    size_t count = 0;
    if (slot_list_all(&slots, &count)) return -1;
    int found = -1;
    for (size_t i = 0; i < count && found; i++)
        if (!strcmp(slots[i].slot_key, slot_key)) { *out = slots[i]; found = 0; }
    slot_free_all(slots);
    return found;
}

static int error_body(char *out, size_t size, int status, const char *message) {
    json_format(out, size, "{\"ok\":false,\"message\":\"%s\"}", message);
    return status;
}

int payload_info_json(const char *slot_key, char *out, size_t size) {
    SlotMeta *meta = malloc(sizeof(*meta));
    ElfInfo *elf = malloc(sizeof(*elf));
    unsigned char *chunk = malloc(65536);
    int status = 500;
    if (!meta || !elf || !chunk) { status = error_body(out, size, 500, "Out of memory"); goto done; }
    if (find_local_slot(slot_key, meta)) { status = error_body(out, size, 404, "No such local payload"); goto done; }

    char checksum[65] = "";
    slot_update_local(meta->slot_key, NULL, 1, checksum);

    int fd = open(meta->payload_path, O_RDONLY | O_NOFOLLOW);
    struct stat st;
    if (fd < 0 || fstat(fd, &st) || !S_ISREG(st.st_mode)) {
        if (fd >= 0) close(fd);
        status = error_body(out, size, 404, "Payload file is missing");
        goto done;
    }
    elf_info_begin(elf, meta->filename);
    off_t read_total = 0;
    while (read_total < ELF_SCAN_LIMIT) {
        size_t want = 65536;
        if ((off_t)want > ELF_SCAN_LIMIT - read_total) want = (size_t)(ELF_SCAN_LIMIT - read_total);
        ssize_t n = read(fd, chunk, want);
        if (n < 0 && errno == EINTR) continue;
        if (n <= 0) break;
        elf_info_feed(elf, chunk, (size_t)n);
        read_total += n;
    }
    close(fd);
    elf_info_end(elf);

    JsonListBuilder jb = { out, size, 0, 1, 0 };
    char slot_e[6 * 128], file_e[6 * 256], at_e[6 * 64], origin_e[6 * 64], detail_e[6 * 1024];
    char name_e[6 * 256], desc_e[6 * 1024], icon_e[6 * 64], url_e[6 * 1024], version_e[6 * 32], title_e[6 * ELF_INFO_TEXT];
    json_escape_checked(&jb, meta->slot_key, slot_e, sizeof(slot_e));
    json_escape_checked(&jb, meta->filename, file_e, sizeof(file_e));
    json_escape_checked(&jb, meta->installed_at, at_e, sizeof(at_e));
    json_escape_checked(&jb, meta->origin, origin_e, sizeof(origin_e));
    json_escape_checked(&jb, meta->origin_detail, detail_e, sizeof(detail_e));
    json_escape_checked(&jb, meta->name, name_e, sizeof(name_e));
    json_escape_checked(&jb, meta->description, desc_e, sizeof(desc_e));
    json_escape_checked(&jb, meta->icon, icon_e, sizeof(icon_e));
    json_escape_checked(&jb, meta->details_url, url_e, sizeof(url_e));
    json_escape_checked(&jb, elf->version, version_e, sizeof(version_e));
    json_escape_checked(&jb, elf->title, title_e, sizeof(title_e));
    json_append(&jb, "{\"ok\":true,\"slot\":\"%s\",\"filename\":\"%s\",\"size\":%lld,\"modified\":%lld,"
                "\"sha256\":\"%s\",\"installed_at\":\"%s\",\"origin\":\"%s\",\"origin_detail\":\"%s\","
                "\"name\":\"%s\",\"description\":\"%s\",\"icon\":\"%s\",\"port\":%d,\"url\":\"%s\","
                "\"elf\":{\"valid\":%s,\"class\":%d,\"type\":%d,\"machine\":%d},"
                "\"found_version\":\"%s\",\"found_in\":\"%s\",\"scanned\":%lld,\"truncated\":%s,\"strings\":[",
                slot_e, file_e, (long long)st.st_size, (long long)st.st_mtime, checksum, at_e, origin_e, detail_e,
                name_e, desc_e, icon_e, meta->port, url_e,
                elf->is_elf ? "true" : "false", elf->elf_class, elf->elf_type, elf->machine,
                version_e, title_e, (long long)read_total, st.st_size > read_total ? "true" : "false");
    for (int i = 0; i < elf->string_count; i++) {
        char text_e[6 * ELF_INFO_TEXT];
        json_escape_checked(&jb, elf->strings[i], text_e, sizeof(text_e));
        json_append(&jb, "%s\"%s\"", i ? "," : "", text_e);
    }
    json_append(&jb, "],\"urls\":[");
    for (int i = 0; i < elf->url_count; i++) {
        char text_e[6 * 160];
        json_escape_checked(&jb, elf->urls[i], text_e, sizeof(text_e));
        json_append(&jb, "%s\"%s\"", i ? "," : "", text_e);
    }
    json_append(&jb, "]}");
    status = jb.error ? 500 : 200;
    if (jb.error && size) out[0] = '\0';
done:
    free(meta); free(elf); free(chunk);
    return status;
}

typedef struct { int port; int found; int invalid; } PortMember;
static int port_member(const char *key, const char *start, const char *end, void *context) {
    PortMember *member = context;
    if (strcmp(key, "port")) return 0;
    member->found = 1;
    int value = 0;
    const char *p = start;
    if (p < end && *p == '"') { p++; end--; } /* "9120" as a string works too */
    if (p >= end) { member->port = 0; return 0; }
    for (; p < end; p++) {
        if (*p < '0' || *p > '9' || value > 65535) { member->invalid = 1; return 0; }
        value = value * 10 + (*p - '0');
    }
    if (value > 65535) member->invalid = 1;
    else member->port = value;
    return 0;
}

static int icon_valid(const char *icon) {
    for (const char *p = icon; *p; p++)
        if (!((*p >= 'a' && *p <= 'z') || (*p >= '0' && *p <= '9') || *p == '-' || *p == '_')) return 0;
    return 1;
}

static int has_control(const char *text) {
    for (const unsigned char *p = (const unsigned char *)text; *p; p++)
        if (*p < 0x20 && *p != '\n') return 1;
    return 0;
}

int payload_meta_update(const char *body, size_t length, char *out, size_t size) {
    if (!body || !length) return error_body(out, size, 400, "Empty request");
    char slot[128] = "";
    SlotLocalInfo info;
    memset(&info, 0, sizeof(info));
    const char *end = body + length;
    PortMember port = {0, 0, 0};
    if (json_extract_string(body, end, "slot", slot, sizeof(slot)) ||
        json_visit_object(body, end, port_member, &port) || port.invalid)
        return error_body(out, size, 400, "Invalid request");
    const struct { const char *key; char *value; size_t size; } fields[] = {
        {"name", info.name, sizeof(info.name)}, {"description", info.description, sizeof(info.description)},
        {"icon", info.icon, sizeof(info.icon)}, {"url", info.url, sizeof(info.url)},
    };
    for (size_t i = 0; i < sizeof(fields) / sizeof(fields[0]); i++) {
        int rc = json_extract_string(body, end, fields[i].key, fields[i].value, fields[i].size);
        if (rc != JSON_STRING_OK && rc != JSON_STRING_MISSING) return error_body(out, size, 400, "Text too long or invalid");
        if (has_control(fields[i].value)) return error_body(out, size, 400, "Text contains control characters");
    }
    if (!icon_valid(info.icon)) return error_body(out, size, 400, "Invalid icon");
    if (info.url[0] && strncmp(info.url, "http://", 7) && strncmp(info.url, "https://", 8))
        return error_body(out, size, 400, "Link must start with http:// or https://");
    info.port = port.port;
    if (slot_update_local(slot, &info, 0, NULL)) return error_body(out, size, 404, "No such local payload");
    json_format(out, size, "{\"ok\":true}");
    return 200;
}

void payload_info_backfill(int max) {
    SlotMeta *slots = NULL;
    size_t count = 0;
    if (max <= 0 || slot_list_all(&slots, &count)) return;
    for (size_t i = 0; i < count && max > 0; i++) {
        if (strcmp(slots[i].kind, SLOT_KIND_LOCAL) || slots[i].checksum[0]) continue;
        slot_update_local(slots[i].slot_key, NULL, 1, NULL);
        max--;
    }
    slot_free_all(slots);
}
