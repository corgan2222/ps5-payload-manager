#include "autoload_conflicts.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MAX_TOKENS 512
#define ID_SIZE 128

typedef struct {
    int seq;          /* 0 = what loads at startup; 1.. = one group each */
    char id[ID_SIZE];
} Token;

typedef struct {
    Token tokens[MAX_TOKENS];
    size_t count;
} Config;

/* "repo/<id>@<hash>" -> "<id>"; anything else gives "". */
static void slot_id(const char *entry, size_t length, char out[ID_SIZE]) {
    out[0] = 0;
    if (length < 6 || strncmp(entry, "repo/", 5)) return;
    const char *at = memchr(entry, '@', length);
    size_t n = at ? (size_t)(at - entry) - 5 : length - 5;
    if (!n || n >= ID_SIZE) return;
    memcpy(out, entry + 5, n);
    out[n] = 0;
}

static void add_token(Config *c, int seq, const char *id) {
    if (!id[0] || c->count >= MAX_TOKENS) return;
    c->tokens[c->count].seq = seq;
    snprintf(c->tokens[c->count].id, ID_SIZE, "%s", id);
    c->count++;
}

/* Calls visit(entry, length) for each entry of a list separated by commas or newlines. */
static void each_entry(const char *text, void (*visit)(const char *, size_t, void *), void *context) {
    for (const char *p = text ? text : ""; *p; ) {
        size_t n = strcspn(p, ",\r\n");
        const char *s = p, *e = p + n;
        while (s < e && (*s == ' ' || *s == '\t')) s++;
        while (e > s && (e[-1] == ' ' || e[-1] == '\t')) e--;
        if (e > s) visit(s, (size_t)(e - s), context);
        p += n;
        if (*p) p++;
    }
}

static void list_entry(const char *entry, size_t length, void *context) {
    char id[ID_SIZE];
    slot_id(entry, length, id);
    add_token(context, 0, id);
}

typedef struct { Config *config; int group; int autostart; } GroupParse;

static void group_entry(const char *entry, size_t length, void *context) {
    GroupParse *g = context;
    if (entry[0] == '[') {
        g->group++;
        g->autostart = length >= 2 && entry[length - 1] == '*' && entry[length - 2] == ']';
        return;
    }
    if (!g->group) return;
    char id[ID_SIZE];
    slot_id(entry, length, id);
    add_token(g->config, g->group, id);
    if (g->autostart) add_token(g->config, 0, id);
}

static void parse_config(const char *list, const char *groups, Config *out) {
    out->count = 0;
    each_entry(list, list_entry, out);
    GroupParse g = { out, 0, 0 };
    each_entry(groups, group_entry, &g);
}

/* Whether one sequence of the config holds both ids. */
static int together(const Config *c, const char *a, const char *b) {
    for (size_t i = 0; i < c->count; i++) {
        if (strcmp(c->tokens[i].id, a)) continue;
        for (size_t j = 0; j < c->count; j++)
            if (c->tokens[j].seq == c->tokens[i].seq && !strcmp(c->tokens[j].id, b)) return 1;
    }
    return 0;
}

typedef struct {
    const Config *fresh, *old;
    const char *const *ids;
    int found;
    char *a, *b;
    size_t size;
} PairCheck;

static void check_pair(size_t x, size_t y, void *context) {
    PairCheck *p = context;
    const char *a = p->ids[x], *b = p->ids[y];
    if (p->found || !strcmp(a, b) || !together(p->fresh, a, b) || together(p->old, a, b)) return;
    p->found = 1;
    snprintf(p->a, p->size, "%s", a);
    snprintf(p->b, p->size, "%s", b);
}

int autoload_conflict_new_pair(const char *new_list, const char *new_groups,
                               const char *old_list, const char *old_groups,
                               AutoloadPairs pairs, char *a, char *b, size_t size) {
    if (!pairs || !a || !b || !size) return 0;
    Config *fresh = malloc(sizeof(Config)), *old = malloc(sizeof(Config));
    const char **ids = malloc(MAX_TOKENS * sizeof(*ids));
    int found = 0;
    if (fresh && old && ids) {
        parse_config(new_list, new_groups, fresh);
        parse_config(old_list, old_groups, old);
        /* Only ids of the new config can form a new pair. */
        size_t count = 0;
        for (size_t i = 0; i < fresh->count; i++) {
            size_t k = 0;
            while (k < count && strcmp(ids[k], fresh->tokens[i].id)) k++;
            if (k == count) ids[count++] = fresh->tokens[i].id;
        }
        PairCheck check = { fresh, old, ids, 0, a, b, size };
        if (count > 1) pairs(ids, count, check_pair, &check);
        found = check.found;
    }
    free(fresh); free(old); free(ids);
    return found;
}
