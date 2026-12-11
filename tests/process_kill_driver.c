/* process_kill with real child processes and real signals (no hooks). The process table comes
 * from /proc here: the PS5's sysctl table does not exist on Linux. */
#include <assert.h>
#include <errno.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#include "process_mgr.h"
#include "history_mgr.h"

void pldmgr_log(const char *format, ...) { (void)format; }
int history_mgr_launches(LaunchRecord *out, int max) { (void)out; (void)max; return 0; }
int sceKernelGetAppInfo(pid_t pid, void *info) { (void)pid; (void)info; return -1; }
int sysctl(const int *mib, unsigned int count, void *out, size_t *size, const void *input, size_t input_size) {
    (void)mib; (void)count; (void)out; (void)size; (void)input; (void)input_size;
    errno = ENOSYS;
    return -1;
}

/* /proc/<pid>/stat: "pid (name) S ..."; Z is a zombie. */
static int proc_state(pid_t pid, char *state, size_t size) {
    char path[64], text[512];
    snprintf(path, sizeof(path), "/proc/%d/stat", (int)pid);
    FILE *f = fopen(path, "r");
    if (!f) return 0;
    size_t n = fread(text, 1, sizeof(text) - 1, f);
    fclose(f);
    text[n] = '\0';
    const char *close = strrchr(text, ')');
    char s = close && close[1] == ' ' ? close[2] : '?';
    if (s == 'Z') return 0;
    if (state && size) snprintf(state, size, "%s", s == 'T' ? "stop" : s == 'S' ? "sleep" : "run");
    return 1;
}

static pid_t child(int ignore_term) {
    pid_t pid = fork();
    assert(pid >= 0);
    if (pid == 0) {
        if (ignore_term) signal(SIGTERM, SIG_IGN);
        for (;;) pause();
    }
    struct timespec pause_ms = { 0, 100 * 1000 * 1000 };
    nanosleep(&pause_ms, NULL); /* let the child install its handler */
    return pid;
}

int main(void) {
    process_set_state_lookup(proc_state);
    char state[16];
    /* (a) ends on SIGTERM: gone, though only a zombie until it is collected below. */
    pid_t a = child(0);
    assert(process_kill_ex(a, state, sizeof(state)) == PROCESS_KILL_OK);
    assert(waitpid(a, NULL, 0) == a);
    /* (b) ignores SIGTERM: SIGKILL ends it after the first wait. */
    pid_t b = child(1);
    time_t started = time(NULL);
    assert(process_kill_ex(b, state, sizeof(state)) == PROCESS_KILL_OK);
    assert(time(NULL) - started >= 1);
    assert(waitpid(b, NULL, 0) == b);
    /* No such process. */
    assert(process_kill_ex(a, state, sizeof(state)) == PROCESS_KILL_FAILED);
    puts("{\"kill_real\":true}");
    return 0;
}
