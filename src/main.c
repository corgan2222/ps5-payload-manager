/*
 * Payload Manager Core - Main Entry Point
 *
 * This is a native PS5 ELF daemon that hosts a web server
 * to manage payloads and system settings.
 *
 * All HTTP routing lives in http_server.c.
 * This file handles: process init, signal setup, MHD lifecycle, and watchdog.
 */

#include <microhttpd.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <sys/sysctl.h>
#include <unistd.h>

#include "pldmgr.h"
#include "config.h"
#include "http_server.h"
#include "repository.h"
#include "sources.h"
#include "slot.h"
#include "ps5_launcher.h"
#include "app_installer.h"
#include "process_mgr.h"
#include "log_server.h"
#include "autoload_conflicts.h"
#include "payload_names.h"
#include "history_mgr.h"
#include "self_restart.h"
#include <sys/time.h>
#include <time.h>

#define DEFAULT_PORT MENU_PORT

/* Defined in http_server.c — set to 0 by /shutdown route */
extern volatile int http_keep_running;

static volatile sig_atomic_t resume_flag = 0;

static void handle_sigcont(int sig) { resume_flag = 1; }

/* PS5 System Calls (Internal) */
extern int sceNetCtlInit();
extern int sceUserServiceInitialize(void *);

__attribute__((used)) volatile const char pldmgr_version_sig[] = "PLDMGR_VER:" MENU_VERSION;

static struct MHD_Daemon *start_http_daemon(unsigned int port) {
    log_stream_start();
    struct MHD_Daemon *daemon = MHD_start_daemon(
        MHD_USE_THREAD_PER_CONNECTION | MHD_USE_DEBUG, port,
        NULL, NULL, &http_on_request, NULL,
        MHD_OPTION_NOTIFY_COMPLETED, &http_request_completed, NULL,
        MHD_OPTION_THREAD_STACK_SIZE, (size_t)(1024 * 1024),
        MHD_OPTION_END);
    if (!daemon) log_stream_stop();
    return daemon;
}

/* /set_config refuses a new pair of payloads the cached catalogs say must not run together. */
static void catalog_conflict_pairs(const char *const *ids, size_t count,
                                   void (*pair)(size_t a, size_t b, void *context), void *context) {
    (void)sources_conflict_pairs(ids, count, pair, context);
}

static int autoload_catalog_conflict(const char *new_list, const char *new_groups,
                                     const char *old_list, const char *old_groups,
                                     char *a, char *b, size_t size) {
    return autoload_conflict_new_pair(new_list, new_groups, old_list, old_groups, catalog_conflict_pairs, a, b, size);
}

/* When the PS5 booted (seconds since the epoch), 0 when unknown. */
static long boot_time(void) {
    int mib[2] = { CTL_KERN, KERN_BOOTTIME };
    struct timeval tv;
    size_t length = sizeof(tv);
    return sysctl(mib, 2, &tv, &length, NULL, 0) == 0 && length == sizeof(tv) ? (long)tv.tv_sec : 0;
}

static void stop_http_daemon(struct MHD_Daemon *daemon) {
    log_stream_stop();
    MHD_stop_daemon(daemon);
}

int main(int argc, char *argv[]) {
    struct MHD_Daemon *daemon;
    unsigned short port = DEFAULT_PORT;
    pid_t pid;

    syscall(SYS_thr_set_name, -1, PLDMGR_PROCESS_NAME);

    while ((pid = process_find_pid(PLDMGR_PROCESS_NAME)) > 0) {
        if (kill(pid, SIGKILL)) {
            pldmgr_log("[PLDMGR] kill failed for pid %d\n", pid);
            break;
        }
        sleep(1);
    }

    pldmgr_log("[PLDMGR] Starting Payload Manager NG v%s on port %d...\n",
               pldmgr_version_sig + 11, port);

    if (slot_storage_recover() != 0) {
        pldmgr_log("[PLDMGR] Storage recovery failed; startup stopped to preserve payloads.\n");
        return 1;
    }

    /* Run one-time migration to layout v2 if needed */
    slot_migrate_legacy();
    config_set_conflict_check(autoload_catalog_conflict);
    /* Payload processes whose name lacks ".elf" stay listed after their parent exits. */
    process_set_name_lookup(payload_names_known);
    /* Which file started which process survives a restart of Payload Manager, within one boot. */
    long boot = boot_time();
    pldmgr_log("[PLDMGR] Launch records kept from this boot: %d\n", history_mgr_load(boot));
    /* POST /self_update_restart hands a pending update to the loader; a successful transfer ends the main loop. */
    self_restart_init(boot, &http_keep_running, ps5_launch_self_update);

    /* The loader transfer may encounter a closed socket before services start. */
    signal(SIGPIPE, SIG_IGN);
#ifndef PLDMGR_DEV /* a test build must never replace itself with a release */
    char update_path[1024], update_version[64];
    if (repository_check_self_update(update_path, sizeof(update_path), update_version, sizeof(update_version))) {
        pldmgr_log("[PLDMGR] Handing off to self-update %s\n", update_version);
        if (ps5_launch_self_update(update_path) == 0) return 0;
        pldmgr_log("[PLDMGR] Self-update handoff failed; continuing startup.\n");
    }
#endif

    /* Initialize PS5 System Services */
    pldmgr_log("[PLDMGR] Initializing system services...\n");
    if (sceNetCtlInit() == 0) {
        pldmgr_log("[PLDMGR] Network Controller initialized.\n");
    }

    int user_prio = 256;
    if (sceUserServiceInitialize(&user_prio) == 0) {
        pldmgr_log("[PLDMGR] User Service initialized.\n");
    }

    /* Read startup config */
    PldmgrConfig cfg;
    config_read(&cfg);

#ifndef PLDMGR_DEV /* the installed Payload Manager owns the home-screen app and the disc player */
    /* Install app if requested */
    if (cfg.auto_install_app) {
        pldmgr_install_app_if_needed();
    }

    /* Kill Disc Player if running (BD-JB host) and enabled in config */
    if (cfg.kill_disc_player) {
        ps5_kill_disc_player();
    }
#endif

    /* Signal Resilience */
    signal(SIGPIPE, SIG_IGN);
    signal(SIGHUP, SIG_IGN);
    signal(SIGTERM, SIG_IGN);
    signal(SIGALRM, SIG_IGN);
    signal(SIGCONT, handle_sigcont);

    /* Start the MHD daemon with a 1MB stack per connection thread */
    daemon = start_http_daemon(port);
    /* A new version started while the old one still runs (sent from its own dashboard, before the old one
       shuts down): wait up to 30 seconds for the port instead of giving up at once. */
    for (int tries = 0; daemon == NULL && tries < 30; tries++) {
        sleep(1);
        daemon = start_http_daemon(port);
    }

    if (NULL == daemon) {
        pldmgr_log("[PLDMGR] Failed to start HTTP daemon!\n");
        pldmgr_notify("Error: HTTP Server Failed\nPort %d may be busy", port);
        return 1;
    }

    pldmgr_log("[PLDMGR] Server is running. Visit /shutdown to exit.\n");

    /* Repository lists load in the background and failed ones are retried
     * about once a minute; startup and autoload never wait for the network. */
    if (sources_retry_start() != 0)
        pldmgr_log("[PLDMGR] Repository retry worker could not start.\n");

    /* Startup Notification - Only show if browser autostart is off */
    char current_ip[64] = "unknown";
    pldmgr_get_local_ip(current_ip, sizeof(current_ip));

    if (!cfg.auto_browser_open) {
        if (strcmp(current_ip, "unknown") != 0) {
            pldmgr_notify("Payload Manager NG v%s\nIP: %s\nPort: %d", MENU_VERSION_LABEL,
                          current_ip, port);
        } else {
            pldmgr_notify("Payload Manager NG v%s\nWaiting for Network...", MENU_VERSION_LABEL);
        }
    }

#ifndef PLDMGR_DEV /* payloads were already loaded by the installed Payload Manager */
    /* Started by a running Payload Manager that applied an update in this boot: its payloads
     * already run, a second autoload would start them twice. */
    if (self_restart_marker_consume(boot, (long)time(NULL)))
        pldmgr_log("[PLDMGR] Restarted after a self-update; autoload already ran in this boot, skipped.\n");
    else
        /* Start Autoload Sequence (if config exists) */
        pldmgr_autoload_start();
#endif

    if (cfg.auto_browser_open) {
        char browser_url[128];
        snprintf(browser_url, sizeof(browser_url), "http://127.0.0.1:%d", port);
        ps5_launch_browser(browser_url);
    }

    /* Watchdog and main loop */
    int network_check_timer = 0;
    while (http_keep_running) {
        usleep(100000); /* 100ms sleep */

        /* Immediate Wake-up Recovery */
        if (resume_flag) {
            resume_flag = 0;
            pldmgr_log("[PLDMGR] Console resumed from standby. Restarting "
                       "server...\n");
            pldmgr_autoload_reset();

            /* Force full server restart — the old socket is likely dead */
            if (daemon)
                stop_http_daemon(daemon);

            usleep(1000000); /* 1s for network stack to stabilize */

            daemon = start_http_daemon(port);

            if (daemon) {
                /* Re-read current IP */
                if (pldmgr_get_local_ip(current_ip, sizeof(current_ip)) != 0)
                    strcpy(current_ip, "unknown");
                pldmgr_log("[PLDMGR] Server restarted after standby. IP: %s\n",
                           current_ip);
            } else {
                pldmgr_log("[PLDMGR] !!! Failed to restart server after standby!\n");
                pldmgr_notify("Payload Manager NG: Server restart failed after standby");
                strcpy(current_ip, "unknown");
            }

            /* Reset timer so we don't immediately re-check */
            network_check_timer = 0;
        }

        /* Network Watchdog (every 5 seconds) */
        if (++network_check_timer >= 50) {
            network_check_timer = 0;
            char new_ip[64] = "unknown";
            int has_ip = (pldmgr_get_local_ip(new_ip, sizeof(new_ip)) == 0);

            if (has_ip && (strcmp(new_ip, current_ip) != 0 ||
                           strcmp(current_ip, "unknown") == 0)) {
                pldmgr_log("[PLDMGR] Network state refresh: %s -> %s. Restarting "
                           "server...\n",
                           current_ip, new_ip);
                if (daemon)
                    stop_http_daemon(daemon);

                usleep(800000);

                daemon = start_http_daemon(port);

                if (daemon) {
                    strcpy(current_ip, new_ip);
                    pldmgr_log("[PLDMGR] Server restored on %s:%d\n", current_ip, port);
                    pldmgr_notify("Payload Manager NG: Service Restored\nIP: %s", current_ip);
                } else {
                    pldmgr_log("[PLDMGR] !!! Failed to restore server!\n");
                }
            } else if (!has_ip && strcmp(current_ip, "unknown") != 0) {
                pldmgr_log("[PLDMGR] Network lost (was %s). Restarting server "
                           "for loopback...\n", current_ip);
                strcpy(current_ip, "unknown");

                /* Restart daemon to ensure clean socket for loopback */
                if (daemon)
                    stop_http_daemon(daemon);

                usleep(300000);

                daemon = start_http_daemon(port);

                if (daemon) {
                    pldmgr_log("[PLDMGR] Server restarted after network loss "
                               "(loopback only)\n");
                } else {
                    pldmgr_log("[PLDMGR] !!! Failed to restart server after "
                               "network loss!\n");
                    pldmgr_notify("Payload Manager NG: Server restart failed");
                }
            }
        }
    }

    pldmgr_log("[PLDMGR] Shutting down...\n");
    pldmgr_autoload_stop();

    if (daemon)
        stop_http_daemon(daemon);

    sleep(1);

    return 0;
}
