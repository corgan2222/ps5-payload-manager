#ifndef CONFIG_H
#define CONFIG_H

#include <stddef.h>

/* Consolidated configuration state for pldmgr_config.txt */
typedef struct PldmgrConfig {
    int  autoload_enabled;       /* Default: 0  (off) */
    long last_repository_update; /* Default: 0 */
    int  auto_browser_open;      /* Default: 1  (on) */
    int  autoload_return_to_dashboard; /* Default: 0 (off) */
    int  autoload_return_home;   /* Default: 0 (off) */
    int  autoload_delay;         /* Default: 5  (seconds) */
    int  kill_disc_player;       /* Default: 1  (on) */
    int  scan_usb_payloads;      /* Default: 0  (off) */
    int  auto_install_app;       /* Default: 1  (on) */
    int  show_dashboard_icons;   /* Default: 1  (on) */
    int  multi_sources_enabled;  /* Default: 0  (off) */
    int  payload_api_enabled;    /* Default: 1  (on)  /api/v1/, see PAYLOAD_API.md */
} PldmgrConfig;

/* Read all config values from PLDMGR_CONFIG_PATH.
 * Missing file / keys → defaults above. */
void config_read(PldmgrConfig *cfg);

/* Write all config values to PLDMGR_CONFIG_PATH.
 * Returns 0 on success, -1 on failure. */
int config_write(const PldmgrConfig *cfg);

/* Read a single boolean (0/1) key from the config file.
 * Returns default_val if the key or file is missing. */
int config_read_bool(const char *key, int default_val);

enum { CONFIG_INVALID = -2 };

/* Apply a JSON config update sent from the frontend /set_config route.
 * Handles AUTOLOAD_ENABLED, AUTO_BROWSER_OPEN, AUTOLOAD_DELAY,
 * KILL_DISC_PLAYER_ON_STARTUP, SCAN_USB_PAYLOADS, AUTO_INSTALL_APP,
 * MULTI_SOURCES_ENABLED, SHOW_DASHBOARD_ICONS, AUTOLOAD_RETURN_TO_DASHBOARD,
 * AUTOLOAD_RETURN_HOME, PAYLOAD_API_ENABLED,
 * and AUTOLOAD_LIST.
 * Booleans must be JSON booleans; delay is an integer from 0 to 3600 seconds.
 * Returns 0, CONFIG_INVALID for bad input, or -1 for persistence failure.
 * All input is validated first; each file publishes atomically, but a multi-file
 * I/O failure may retain earlier publications. */
int config_handle_set_json(const char *json_data);

/* Checks a change of AUTOLOAD_LIST or AUTOLOAD_GROUPS before it is written: given the
 * new and the stored list and groups (CSV or one entry per line), returns nonzero and
 * names the two catalog ids when the change puts payloads that conflict into one
 * sequence. Set once at startup; without it nothing is checked. */
typedef int (*ConfigConflictCheck)(const char *new_list, const char *new_groups,
                                   const char *old_list, const char *old_groups,
                                   char *a, char *b, size_t size);
void config_set_conflict_check(ConfigConflictCheck check);
enum { CONFIG_CONFLICT = -3 };
/* config_handle_set_json that also returns CONFIG_CONFLICT with the pair in a and b. */
int config_handle_set_json_checked(const char *json_data, char *a, char *b, size_t size);

/* Upsert a single key=value line in the config file.
 * Returns 0 on success, -1 on failure. */
int config_upsert_value(const char *key, const char *value);

/* Read the LAST_REPOSITORY_UPDATE timestamp from the config file.
 * Sets *out_ts to 0 if missing; returns -1 on read failure. */
int config_read_last_update(long *out_ts);

/* Write the LAST_REPOSITORY_UPDATE timestamp to the config file. */
int config_write_last_update(long ts);

/* Serialized, atomic replacement/removal of matching list entries. */
int config_update_list_entry(const char *path, const char *old_key, const char *new_key);

/* Favorites management */
int config_get_favorites_csv(char *out_buf, size_t max_size, int *out_file_exists);
/* USB files whose name contains one of these entries (case-insensitive) are hidden.
 * Set with USB_BLACKLIST in /set_config; USB_BLACKLIST_DEFAULT until first saved. */
int config_get_usb_blacklist_csv(char *out_buf, size_t max_size);
/* Autoload groups file as CSV (see AUTOLOAD_GROUPS_PATH); set with AUTOLOAD_GROUPS in /set_config. */
int config_get_autoload_groups_csv(char *out_buf, size_t max_size);
int config_save_favorites_csv(const char *csv);
int pldmgr_favorites_update_entry(const char *old_key, const char *new_key);

#endif
