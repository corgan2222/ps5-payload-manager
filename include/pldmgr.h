#pragma once

/* Test build (make DEV=1): runs next to an installed Payload Manager without
 * touching it: own process name, data directory and port; no self-update,
 * home-screen app install, disc-player kill or autoload (see main.c). */
#ifdef PLDMGR_DEV
#define MENU_PORT 8085
#define PLDMGR_DATA_DIR "/data/pldmgr-dev"
#define PLDMGR_PROCESS_NAME "pldmgr-dev.elf"
#else
#define MENU_PORT 8084
#define PLDMGR_DATA_DIR "/data/pldmgr"
#define PLDMGR_PROCESS_NAME "pldmgr.elf"
#endif

/* Network Settings */
#define ELFLDR_PORT 9021

/* Routes */
#define ROUTE_INDEX "/"
#define ROUTE_INDEX_HTML "/index.html"
#define ROUTE_LIST_PAYLOADS "/list_payloads"
#define ROUTE_UPLOAD "/manage:upload"
#define ROUTE_CHECK "/manage:check"
#define ROUTE_DELETE "/manage:delete"
#define ROUTE_LOAD_PAYLOAD "/loadpayload:"
#define ROUTE_SHUTDOWN "/shutdown"
#define ROUTE_LOG "/log"
#define ROUTE_VERSION "/version"
#define ROUTE_GETIP "/getip"
#define ROUTE_GET_CONFIG "/get_config"
#define ROUTE_SET_CONFIG "/set_config"
#define ROUTE_ABORT "/abort"
#define ROUTE_AUTOLOAD_STATUS "/autoload_status"
#define ROUTE_AUTOLOAD_CLEAR "/autoload_clear"
#define ROUTE_REPO_ICONS "/repository_icons"
#define ROUTE_REPO_CACHE_CLEAR "/repository_cache_clear"
#define ROUTE_REPO_LIST "/repository_payloads"
#define ROUTE_REPO_REFRESH "/repository_refresh"
#define ROUTE_REPO_STATUS "/repository_status"
#define ROUTE_REPO_INSTALL "/repository_install"
#define ROUTE_UPDATE_CHECK "/update_check"
#define ROUTE_SOURCES_LIST "/sources_list"
#define ROUTE_SOURCES_SET "/sources_set"
#define ROUTE_SOURCES_ADD "/sources_add"
#define ROUTE_SOURCES_REMOVE "/sources_remove"
#define ROUTE_USB_MOVE_CHECK "/usb_move_check"
#define ROUTE_USB_MOVE_PERFORM "/usb_move_perform"
#define ROUTE_CACHE_MANIFEST "/cache.appcache"

#define ROUTE_PROCESSES_LIST "/processes_list"
#define ROUTE_WEB_PORTS "/web_ports"
#define ROUTE_PORT_SCOPE_DIAG "/port_scope_diag" /* DEV build only */
#define ROUTE_PROCESS_KILL "/process_kill"
#define ROUTE_HISTORY_LIST "/history_list"
#define ROUTE_PACKAGE_INSTALL "/package_install"
#define ROUTE_PACKAGE_STATUS "/package_status"
#define ROUTE_PACKAGE_INSTALLED "/package_installed"
#define ROUTE_PACKAGE_REMOVE "/package_remove"
#define ROUTE_PAYLOAD_INFO "/payload_info"
#define ROUTE_PAYLOAD_META "/payload_meta"
#define ROUTE_SELF_UPDATE_RESTART "/self_update_restart"
#define ROUTE_CATALOG_SEEN "/catalog_seen"
#define ROUTE_CATALOG_SEEN_SET "/catalog_seen_set"

#define MENU_VERSION "0.7.9"
/* Set by the Makefile: empty for the release build, " DEV <build time>" for every other
 * one (PLDMGR_TILE_LABEL: " DEV" without the time, so the home-screen tile is not
 * reinstalled on every local build). For display only: update checks compare the bare
 * MENU_VERSION. */
#ifndef PLDMGR_BUILD_LABEL
#define PLDMGR_BUILD_LABEL ""
#endif
#ifndef PLDMGR_TILE_LABEL
#define PLDMGR_TILE_LABEL ""
#endif
#define MENU_VERSION_LABEL MENU_VERSION PLDMGR_BUILD_LABEL
#define AUTOLOAD_CONFIG_PATH PLDMGR_DATA_DIR "/autoload.txt"
#define FAVORITES_CONFIG_PATH PLDMGR_DATA_DIR "/favorites.txt"
#define USB_BLACKLIST_PATH PLDMGR_DATA_DIR "/usb_blacklist.txt"
/* Autoload groups, one line each: "[Name]" starts a group, "[Name]*" one that
 * loads at startup after the base list; the following lines are its entries. */
#define AUTOLOAD_GROUPS_PATH PLDMGR_DATA_DIR "/autoload_groups.txt"
#define USB_BLACKLIST_DEFAULT "$RECYCLE"
#define PLDMGR_CONFIG_PATH PLDMGR_DATA_DIR "/pldmgr_config.txt"
#define REPOSITORY_CACHE_PATH PLDMGR_DATA_DIR "/repository_cache.json"
#define PAYLOADS_STORAGE_DIR PLDMGR_DATA_DIR "/payloads"
/* Package installs: downloaded ZIPs are staged here, and the record of apps
 * Payload Manager put into /data/homebrew is kept next to it. */
#define PACKAGES_DOWNLOAD_DIR PLDMGR_DATA_DIR "/packages"
#define PACKAGES_RECORD_PATH PLDMGR_DATA_DIR "/packages.json"
#define PACKAGE_SOURCE_URL "https://corgan2222.github.io/PS5-Repository-List/json/package_all.json"
#define PACKAGE_SOURCE_NAME "PS5 Packages (NG)"
#define REPOSITORY_SOURCE_URL                                                  \
  "https://itsplk.github.io/ps5-payloads-mirror/payloads_v2.json"
/* PLDMGR-NG ships the PS5-Repository-List catalog as a second built-in source
 * (make sets PLDMGR_NG; host tests build without it, i.e. like upstream). */
#define NG_SOURCE_ID "pldmgr_ng"
#define NG_SOURCE_NAME "PS5 Payloads (NG)"
#define NG_SOURCE_URL "https://corgan2222.github.io/PS5-Repository-List/json/payload_all.json"
#define LEGACY_REPOSITORY_SOURCE_URL                                           \
  "https://itsplk.github.io/ps5-payloads-mirror/payloads.json"
#define REPOSITORY_REFRESH_INTERVAL_SEC 10800

/* Logging (implementation in log_server.c) */
void pldmgr_log(const char *fmt, ...);
int pldmgr_server_is_active();

#include "autoload.h"
#include "notification.h"
#include "utils.h"

/* Paths */
#define BASE_DATA_DIR PLDMGR_DATA_DIR
#define SOURCES_CONFIG_PATH PLDMGR_DATA_DIR "/sources.json"
#define MAX_SOURCES 50

/* Scan Locations (Internal + 8 USB ports) */
static const char *SCAN_DIRS[] = {
    PLDMGR_DATA_DIR,    "/mnt/usb0/pldmgr", "/mnt/usb1/pldmgr",
    "/mnt/usb2/pldmgr", "/mnt/usb3/pldmgr", "/mnt/usb4/pldmgr",
    "/mnt/usb5/pldmgr", "/mnt/usb6/pldmgr", "/mnt/usb7/pldmgr"};
#define SCAN_DIRS_COUNT 9

/* Messages */
#define MSG_OK "OK"
