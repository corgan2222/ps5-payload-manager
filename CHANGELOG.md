## v0.7.9 (Payload Manager NG)

**Update**: Payload Manager NG updates itself: open Get Payloads, find *Payload Manager NG* in the *PS5 Payloads (NG)* source and press Update. New to NG? Send `pldmgr-ng_v0.7.9.elf` to your ELF loader once.

### ✨ New in the catalog

<p align="center"><img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/new-badge.png" width="800" /></p>

* **"New" on the card**: payloads and apps that were added to the catalog recently show "New" until you open their details once.
* **New filter**: "New (N)" next to "Updates" in Get Payloads, and in the Apps tab, shows only those. "Mark all as seen" clears them.
* **The same on every device**: the PS5 keeps what you have seen, not the browser.
* **First start**: entries added in the last seven days count as new.
* Translations for the new texts in the 20 languages (machine-translated).

### 🛠️ Bug Fixes

* A failed network request, for example one a browser extension cancels, no longer shows the error screen "Unhandled Promise Rejection".

### 📝 For developers

* Catalogs: new optional field `added` per entry, see [CUSTOM_REPOSITORIES.md](https://github.com/corgan2222/ps5-payload-manager/blob/main/CUSTOM_REPOSITORIES.md).
* API: new `GET /catalog_seen` and `POST /catalog_seen_set`. See [PAYLOAD_API.md](https://github.com/corgan2222/ps5-payload-manager/blob/main/PAYLOAD_API.md).

## v0.7.8 (Payload Manager NG)

**Update**: Payload Manager NG updates itself: open Get Payloads, find *Payload Manager NG* in the *PS5 Payloads (NG)* source and press Update. New to NG? Send `pldmgr-ng_v0.7.8.elf` to your ELF loader once.

### 🔄 Updates apply at once

<p align="center"><img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/self-update-restarting.png" width="440" /> <img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/self-update-failed.png" width="440" /></p>

* **No PS5 restart**: after the download Payload Manager restarts itself into the new version. The page shows "Restarting into v0.7.8…" and reloads by itself once the new version answers.
* **Payloads keep running**: the restart does not run autoload again, so nothing starts twice. The list of which file started which process stays.
* **When it fails**: if the ELF loader does not take the new version, the running one stays, says so and offers "Try again". The same happens after 60 seconds without an answer.
* **Downloaded earlier**: an update that is downloaded but not running yet shows "Restart now to apply vX" on the dashboard and in its details.
* **Still on 0.7.5 to 0.7.7?** Your version applies this update on the next start of Payload Manager, for example after the next PS5 restart. From 0.7.8 on it restarts by itself.
* Translations for the new texts in the 20 languages (machine-translated).

### 🧩 Refreshed cards

* **Refreshed cards** on the dashboard: version under the icon, file name, author and category, and the description on wide screens.
* **Shortened category names**: Tools, Network, Monitoring.
* **Translations**: the descriptions of system processes and a few other texts were still English in 17 languages.

### 🛠️ Bug Fixes

* Fixed a bug that incorrectly assigned the cards: after autoload, a running payload could show another payload's name, version and port (since 0.7.7).

### 📝 For developers

* API: new `POST /self_update_restart`; the `self` object of `/list_payloads` has `restart` (`""`, `"restarting"`, `"failed"`). See [PAYLOAD_API.md](https://github.com/corgan2222/ps5-payload-manager/blob/main/PAYLOAD_API.md).

## v0.7.7 (Payload Manager NG)

**Update**: Payload Manager NG updates itself: open Get Payloads, find *Payload Manager NG* in the *PS5 Payloads (NG)* source and press Update. New to NG? Send `pldmgr-ng_v0.7.7.elf` to your ELF loader once.

### 🎧 GTA VI: [Free Radio FM](https://github.com/corgan2222/PS5-Free-Radio-FM) with ps5-mvfg, in one step

[Free Radio FM](https://github.com/corgan2222/PS5-Free-Radio-FM)'s in-game menu and now-playing card need ps5-mvfg 0.10. Payload Manager now offers it with the radio.

<p align="center"><img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/this-also-needs.png" width="460" /></p>

<p align="center"><img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/free-radio-pack.png" width="700" /></p>

* **Recommended payload**: installing [Free Radio FM](https://github.com/corgan2222/PS5-Free-Radio-FM) offers ps5-mvfg 0.10, ticked, and installs it first. The radio also plays without it.
* **Starter pack "GTAVI - Free Radio FM"**: ps5-mvfg 0.10 with its auto-launcher, then [Free Radio FM](https://github.com/corgan2222/PS5-Free-Radio-FM), in one autoload group. The auto-launcher waits for the game.
* **Right version**: an installed ps5-mvfg older than 0.10, or one from another list, is offered for replacement, never replaced silently.
* **No double ps5-mvfg**: two ps5-mvfg builds cannot share an autoload sequence; Payload Manager offers "Replace" and asks before starting one while the other runs.

### 🔄 Updates

<p align="center"><img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/dashboard-updates.png" width="800" /></p>

* **One place for updates**: the update section on the dashboard. "Get Payloads › Show updates (N)" leads there.
* **Update all**: lists every payload with old → new version, then updates them one by one and shows each result. One failure does not stop the rest.
* **On USB**: a USB file with a newer catalog version gets "Install from repo"; the file on the stick stays. A USB file older than your installed copy is only shown as a note.
* **Lists retry by themselves**: a list that failed to load (for example before nanoDNS was up) is tried again every minute and appears without a page reload. Startup and autoload never wait for a list.
* **List date in the menu**: below the version, when the PS5 Payloads (NG) list last changed. The tooltip shows every list with its payload count and last fetch.

### 📦 Dependencies for every payload

* **This also needs…**: installing a payload shows what it requires and recommends, with version, list and state. Required payloads install first; recommended ones are optional.
* **Remove**: offers the dependencies nothing else needs, unticked.
* **Autoload groups**: adding a payload offers its installed dependencies, in the right order.
* **Conflicts**: any two payloads a catalog marks as conflicting are handled like the two ps5-mvfg builds.
* **Versions** in autoload groups and starter packs, with "Installed: v1 → v2" when a newer one exists.

### 🖥️ Running payloads and web interfaces

<p align="center"><img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/active-processes.png" width="800" /></p>

* **Web interfaces without a port scan**: Payload Manager finds open ports by briefly reserving each one, in about a second, instead of connecting to all 65535 every minute.
* **Only reachable pages**: listed are ports a PC or phone can open. A port that is not HTTP is never offered as a page.
* **Named ports**: a catalog can name further ports, for example "ps-export-bridge · screenshots and videos" instead of "Port 9162".
* **Search again**: the list is kept for 5 minutes; opening Active Processes or the refresh button looks again.
* **Payloads by process name**: a payload whose process is named differently from its file (`auto-ps5-mvfg.elf`, `gta6-free-radio-fm`, names the PS5 cuts at 19 characters) is still recognised, also after Payload Manager updated itself.
* **Started files are remembered** until the PS5 restarts, so two processes named `payload.elf` keep their own names.
* **Stop tells the truth**: a process that does not end shows "did not end: still there, state stop" and keeps its row. A stopped payload is marked "stopped".
* **Uploaded payloads**: a file identical to a catalog payload (same SHA-256) gets its name, version and link. Its details show size, source, SHA-256 and what the file says about itself; you can give it your own name, icon, port and link.
* **Running, not installed**: a starter pack payload sent to the loader directly says so instead of counting as missing.

### 🧩 Smaller changes

* **Apps** in Get Payloads open their details, also with the controller.
* **Test builds** show "DEV" and their build time next to the version; releases show the plain version.
* **Dashboard and Active Processes** give every process the same name, icon and version.
* Translations for all new texts in the 20 languages (machine-translated).

### 📝 For list authors and developers

* New optional catalog keys: `requires`, `recommends`, `conflicts`, `process_names`, `ports`, `port_protocol`, `updated`. Older versions ignore them. See [CUSTOM_REPOSITORIES.md](https://github.com/corgan2222/ps5-payload-manager/blob/main/CUSTOM_REPOSITORIES.md).
* API: `/processes_list` has `start` and `launched_path`; new are `GET /payload_info`, `POST /payload_meta` and `GET /repository_status`; `/process_kill` answers 409 when the process stays. See [PAYLOAD_API.md](https://github.com/corgan2222/ps5-payload-manager/blob/main/PAYLOAD_API.md).

### 🛠️ Bug Fixes

* The PS5 browser no longer shows the old page after an update: it reloads itself once into the new version.
* A process whose name resembles "Payload Manager" no longer gets port 8084.
* A process that matches an installed payload and a USB file is shown as the installed one.
* The page title of a build made on Windows no longer ends in a line break.

## v0.7.5 (Payload Manager NG)

**Update**: Payload Manager NG updates itself: open Get Payloads, find *Payload Manager NG* in the *PS5 Payloads (NG)* source and press Update. New to NG? Send `pldmgr-ng_v0.7.5.elf` to your ELF loader once.

### 🚀 Features & UX Improvements
* **Apps**: A new tab in Get Payloads with about 200 homebrew apps from ZIP releases: recomp ports, emulators, media players, AI tools. Install checks the ZIP and unpacks it to `/data/homebrew`, where ShadowMountPlus puts it on the home screen. Installed apps can be updated and removed.
* **What's new**: Every update card opens the GitHub release notes of all versions since yours.
* **Groups**: A category in Get Payloads opens a second row with its groups, such as Controllers or Audio.
* **GTA VI**: "PPSA38500" now reads "GTA VI", and the GTA VI starter pack includes [PS Export Bridge](https://github.com/corgan2222/ps-export-bridge).

<p align="center"><img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/apps.png" width="800" /></p>

<p align="center"><img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/whats-new.png" width="800" /></p>

## v0.7.4 (Payload Manager NG)

**Update**: Payload Manager NG updates itself: open Get Payloads, find *Payload Manager NG* in the *PS5 Payloads (NG)* source and press Update; the new version starts with the next launch. New to NG? Send `pldmgr-ng_v0.7.4.elf` to your ELF loader once. What NG adds over the original: [v0.7.1](https://github.com/corgan2222/ps5-payload-manager/releases/tag/v0.7.1) (catalog, dashboard, processes, GitHub sources, USB, autoload groups) and [v0.7.2](https://github.com/corgan2222/ps5-payload-manager/releases/tag/v0.7.2) (starter packs, firmware check, clean-up).

### 🚀 Features & UX Improvements
* **Updates on the dashboard**: A new section above "Installed" lists every payload with an update: its installed and new version, the source, a link to its repository, and buttons to update it on its own or to skip this version. "Update all" updates the listed ones one after another. A skipped version stays hidden until a newer one comes out; "Show skipped" brings them back. Skipped versions are kept per browser. "Update all" in Get Payloads leaves skipped versions out too.
* **Two new categories**: **AI** and **Dev & Debug** join the categories for payloads and for GitHub sources added by hand; a README about language models or debuggers is suggested for them.
* **Address in the sidebar**: Under the firmware the sidebar shows the console's IP address and port, the address to open Payload Manager from a PC or phone.
* **Version on the home screen**: The home-screen tile reads "Payload Manager NG v0.7.4". After each update Payload Manager re-installs the tile once, so it always shows the running version.
* **Running section**: The dashboard lists the running payloads in their own section above "Installed", also those installed another way (another store, sent to the loader directly). A card without a known port takes the web interface whose page title matches the payload's name. It replaces the "Running payloads first" button.
* **Collapsible sections**: Updates, Running, Installed and USB on the dashboard, USB Storage in Get Payloads and the new Web interfaces list open and close with a click on their title. Each keeps its state for the next visit.
* **Web interfaces**: Active Processes lists every port on the console that answers with a web page, with the page's title and a link to open it. The console looks for them itself, so payloads that are not in a catalog show up too.
* **Card titles**: A payload name as long as "ShadowMountPlus" fits on one line of a dashboard card; the "launched recently" check moved next to the version.
* **Sharper small text on the PS5**: In the console browser the category filters, file names and badges are one size larger, so they no longer look blurry on the TV. Other browsers are unchanged.
* **Middle click opens a new tab**: In a desktop browser the middle mouse button opens menu entries, payload cards and repository links in a new tab.

<p align="center"><img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/updates.png" width="800" /></p>

### 🛠️ Bug Fixes
* **Payloads without ".elf" in their process name**: A payload that names its process differently (Home Screen Manager runs as "HomeScreenManager") was not counted as a payload. A process that a payload started, usually the ELF loader, now counts.
* **Starting a new version**: A Payload Manager started while another one still holds port 8084 waits up to 30 seconds for the port instead of giving up, so a new version can take over from the running one.

## v0.7.3 (Payload Manager NG)

A bug-fix release: it brings in the two fixes from the original Payload Manager v0.6.6 by PLK. Recommended for everyone who uses nanoDNS or a custom secondary DNS server, and for anyone who saw repeated "Service Restored" notifications.

**Update**: Payload Manager NG updates itself: open Get Payloads, find *Payload Manager NG* in the *PS5 Payloads (NG)* source and press Update; the new version starts with the next launch. New to NG? Send `pldmgr-ng_v0.7.3.elf` to your ELF loader once. What NG adds over the original: [v0.7.1](https://github.com/corgan2222/ps5-payload-manager/releases/tag/v0.7.1) (catalog, dashboard, processes, GitHub sources, USB, autoload groups) and [v0.7.2](https://github.com/corgan2222/ps5-payload-manager/releases/tag/v0.7.2) (starter packs, firmware check, clean-up).

### 🛠️ Bug Fixes
* **Stuck "Could not resolve hostname"**: After one failed lookup the PS5 resolver stuck to the secondary DNS server; with `127.0.0.2` there (common in nanoDNS setups) the catalogs stayed unreachable until a restart. A failed lookup now asks the primary and secondary DNS servers from the console's network settings directly ([itsPLK#183](https://github.com/itsPLK/ps5-payload-manager/issues/183), [itsPLK#186](https://github.com/itsPLK/ps5-payload-manager/pull/186)).
* **"Service Restored" notifications**: Removed the web server health check from v0.6.4. On some setups (e.g. a phone hotspot without internet that is turned off after the jailbreak) it restarted the server every few seconds and showed "Service Restored" each time ([itsPLK#190](https://github.com/itsPLK/ps5-payload-manager/issues/190)). After Rest Mode, toggling the network still brings a dead server back.

## v0.7.2 (Payload Manager NG)

PLDMGR-NG is now called **Payload Manager NG**. This release adds starter packs for new users, a firmware check, a clean-up for hand-added payloads and a new home-screen icon.

**Update**: Payload Manager NG updates itself: open Get Payloads, find *Payload Manager NG* in the *PS5 Payloads* source and press Update; the new version starts with the next launch. New to NG? Send `pldmgr-ng_v0.7.2.elf` to your ELF loader once; the [v0.7.1 notes](https://github.com/corgan2222/ps5-payload-manager/releases/tag/v0.7.1) list everything NG adds over the original Payload Manager.

<p align="center"><img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/starter-packs.png" width="800" /></p>

### 🚀 Features & UX Improvements
* **Name and icon**: Payload Manager NG in the interface, in PS5 notifications, on the home screen and in the browser title (`Payload Manager - NG - v<version> - by PLK - NG by Corgan`). The home-screen icon spells out "Payload Manager NG".
* **Starter packs**: Get Payloads suggests six curated sets: *Basics* (ShadowMountPlus, kstuff-ng, elfldr, nanoDNS, onionHEN, NoUpdate), *Files* (ps5upload, PKG-Manager, web file manager), *GTA VI* (VI-Patch, LPZ-Framegen, ps-patch-system, ps5-mvfg), *Backup & saves*, *Comfort & maintenance* and *Developer*. Payloads you already have count as installed, whatever their source. One button installs what is missing and collects the set in an autoload group of its name, which is not loaded at startup. Every entry links to its GitHub repository and shows its stars.
* **Firmware check**: The sidebar shows the console's system firmware. Catalog entries can state a supported firmware range (`fw_min` / `fw_max`); cards show it in green when the console is inside it and in red when not. The PS5-Repository-List catalog carries the ranges the authors state for about 60 payloads.
* **Clean up local copies**: A button on the dashboard lists payloads that were added by hand (upload, USB) although a repository offers them too. Each row says what happens: switch to the repository version, which then updates automatically, or remove only the extra copy when the repository version is already installed. Autoload entries and favorites follow the swap; copies that look newer than the repository version start unticked; a trash button removes a copy without replacement.
* **GitHub links** open directly in a desktop or phone browser; the PS5 browser still asks first.
* **Stars** also show for catalog entries hosted outside GitHub when another catalog lists the same payload.
* Translations for all new texts in the 20 languages (machine-translated).

<p align="center"><img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/cleanup.png" width="800" /></p>

## v0.7.1 (PLDMGR-NG)

### 🐛 Bug Fixes
* **Dashboard**: A running payload is marked on one card only (the one launched last, else the installed one) instead of on every installed and USB copy with the same file name.
* **Favicon**: Browsers that still showed the original icon from their cache load the PLDMGR-NG one.

## v0.7.0 (PLDMGR-NG)

First PLDMGR-NG release, based on Payload Manager v0.6.5 by PLK.

### 🚀 Features & UX Improvements
* **PLDMGR-NG**: New name, icon and coral accent colour. The PS5-Repository-List catalog ships as a second built-in source.
* **Dashboard**: Redesigned cards with running state, port and GitHub links and a card menu (start/stop, port, repository); sections for installed and USB payloads; "running first" order; category filter.
* **Active Processes**: Shows the payload, game or system service a process belongs to; optional details (uptime, CPU time, threads, parent, state, port with reachability check).
* **Get Payloads**: Category filter, "Update all", sort by GitHub stars, GitHub info in the details, links to repository and releases, ELF file and full version on cards.
* **Sources**: GitHub repositories as sources (latest release's `.elf` files), with port and category suggested from the README; optional `port` and `stars` catalog fields.
* **USB payloads**: Matched to catalog entries (icon, name, newer version hint), "Install from repo", blacklist setting.
* **Autoload groups**: Named groups on top of the base list, each optionally loaded at startup or by hand.
* **Other**: ShadowMountPlus install progress bar, fullscreen option (where the browser supports it), version in the sidebar, translations for all new texts.

## v0.6.5

### 🚀 Features & UX Improvements
* **Payload API**: Other payloads can now check for and install their own updates, and start installed payloads, through a small HTTP API (`/api/v1/`) instead of touching Payload Manager's files. Updates come from the same catalog the payload was installed from. It can be turned off with the new **Payload API** setting. See [PAYLOAD_API.md](PAYLOAD_API.md) for details ([#170](https://github.com/itsPLK/ps5-payload-manager/issues/170)).
* **New Payload Categories**: Added translations for the **Games**, **Files & Saves** and **Monitoring & Debugging** categories used by the official repository.

**Full Changelog**: [v0.6.4...v0.6.5](https://github.com/itsPLK/ps5-payload-manager/compare/v0.6.4...v0.6.5)

## v0.6.4

### 🚀 Features & UX Improvements
* **Go Home After Autoload**: Added an optional **Go Home After Autoload** setting, disabled by default. About 3 seconds after all payloads load successfully, Payload Manager goes to the PS5 home screen and the browser closes. It only applies when Payload Manager opened the browser itself, and the browser stays open if any payload fails or is skipped ([#145](https://github.com/itsPLK/ps5-payload-manager/issues/145)).
* **New Language**:
  * **Hungarian** (thanks to isty1974)

### 🛠️ Bug Fixes
* **Unreadable Payload Folders**: A single unreadable payload folder (for example on a damaged storage block) no longer empties the payload list, breaks autoload, or makes installs fail with "Failed to scan installed slots". Such folders are now skipped and named in the logs ([#151](https://github.com/itsPLK/ps5-payload-manager/issues/151), [#168](https://github.com/itsPLK/ps5-payload-manager/issues/168)).
* **Payloads After elfldr in Autoload**: Payloads launched right after elfldr in the autoload sequence no longer fail with "0 bytes sent". Launching elfldr replaces the running loader, and Payload Manager now retries the connection for up to 5 seconds while the new one starts ([#154](https://github.com/itsPLK/ps5-payload-manager/issues/154)).
* **Web Server Health Check**: Payload Manager now checks every few seconds that its web server still responds and restarts it if it doesn't, including when it failed to start earlier. This should fix rare cases where it stayed unreachable, for example after waking from Rest Mode until the network was toggled ([#166](https://github.com/itsPLK/ps5-payload-manager/issues/166)).
* **Wake-up Notification**: Fixed an extra server restart and an "IP: 0.0.0.0" notification while the network reconnects after Rest Mode.
* **Updates Pinned in Get Payloads**: Payloads with an available update are pinned to the top of **Get Payloads** again in every sort mode. This was lost in v0.6.0 ([#165](https://github.com/itsPLK/ps5-payload-manager/issues/165), [#162](https://github.com/itsPLK/ps5-payload-manager/pull/162), thanks to [Dang3rZone](https://github.com/Dang3rZone)).

### 📖 Documentation
* Added an **Autoload** section to the README explaining delays and where to place elfldr in the sequence.

**Full Changelog**: [v0.6.3...v0.6.4](https://github.com/itsPLK/ps5-payload-manager/compare/v0.6.3...v0.6.4)

## v0.6.3

### 🛠️ Bug Fixes
* Hotfix for v0.6.2: fixed emojis not appearing on PS5.

**Full Changelog**: [v0.6.2...v0.6.3](https://github.com/itsPLK/ps5-payload-manager/compare/v0.6.2...v0.6.3)

## v0.6.2

### 🚀 Features & UX Improvements
* **Autoload Return to Dashboard**: Added an optional **Return After Autoload** setting, disabled by default, to return to the dashboard about 3 seconds after all payloads load successfully. Results stay visible if any payload fails or is skipped ([#123](https://github.com/itsPLK/ps5-payload-manager/issues/123)).
* **Dashboard Icon Setting**: Added an option to hide payload icons on the dashboard, leaving more space for text while keeping card sizes unchanged. Icons remain visible in **Get Payloads** ([#131](https://github.com/itsPLK/ps5-payload-manager/issues/131)).
* **Release Details**: Added a collapsible **Release details** section above the README on payload details pages. Release notes are fetched directly from GitHub for the release tag or version offered by the payload catalog ([#133](https://github.com/itsPLK/ps5-payload-manager/issues/133)).
* **New Languages**:
  * **Traditional Chinese**
  * **Romanian**

### 🛠️ Performance & Bug Fixes
* **Smaller ELF**: Replaced bundled emoji artwork with Twemoji images loaded from a version-pinned public CDN, reducing the payload size. Downloaded emoji are cached for offline reuse ([#130](https://github.com/itsPLK/ps5-payload-manager/issues/130)).
* **Mobile Upload Controls**: Fixed the upload button appearing outside the visible area in portrait mode. Repository controls now wrap to fit narrow screens, including when search is open ([#126](https://github.com/itsPLK/ps5-payload-manager/issues/126)).
* **Payload Icon Caching**: Payload icons and catalog metadata now persist across browser sessions, so cached icons appear immediately when reopening the app instead of waiting for a catalog refresh.

**Full Changelog**: [v0.6.1...v0.6.2](https://github.com/itsPLK/ps5-payload-manager/compare/v0.6.1...v0.6.2)

## v0.6.1

### 🛠️ Backend & Bug Fixes
- Restored automatic Disc Player termination on startup for BD-JB users, which was removed in v0.6.0.  
This is still useful for users on older BD-JB autoloader builds (lower than v1.4.0).

**Full Changelog**: [v0.6.0...v0.6.1](https://github.com/itsPLK/ps5-payload-manager/compare/v0.6.0...v0.6.1)

## v0.6.0

### 🚀 Features & UX Improvements
* **Repository Browser Overhaul**: Rebuilt **Get Payloads** into a full store experience with a card grid, search, source filtering, and live install status badges.
* **Payload Details**: Added a dedicated details page showing payload README documentation and version info.
* **Cross-Browser Favorites**: Dashboard favorites are now stored on the console, keeping your favorites and custom order synced across all browsers and devices.
* **Controller & History Navigation**: Pressing Back / Circle on your PS5 controller or browser now closes modals, details, and edit modes instead of exiting the browser. Added URL links for direct navigation.
* **UI Polish & Quality of Life**: Refreshed Autoload screen styling with improved auto-saving, redesigned payload launch overlay, support for custom repository payload icons and source badges, and cleaner notification toasts.
* **New Language**:
  * **Dutch** (thanks to JensJ56)
* **Translations**: Updated localization files across all 17 supported languages.

### 🛠️ Backend & Bug Fixes
* **Autoload Network Resilience**: Fixed repository network timeouts on boot delaying the autoload sequence ([#109](https://github.com/itsPLK/ps5-payload-manager/pull/109), thanks to [kianborg](https://github.com/kianborg)).
* **Fresh PS5 Install Fix**: Fixed installer failing on brand new PS5 systems ([#108](https://github.com/itsPLK/ps5-payload-manager/issues/108)).
* **Security & Verification**: Added checksum verification for repository downloads and restricted actions to POST requests with origin validation.
* **Stability Improvements**: Resolved crashes with large repository catalogs, improved memory handling, fixed connection cleanup, and other minor stability improvements and bug fixes.

**Full Changelog**: [v0.5.2...v0.6.0](https://github.com/itsPLK/ps5-payload-manager/compare/v0.5.2...v0.6.0)

## v0.5.2
- Rebuilt with latest SDK

## v0.5.1

### 🚀 Features & UX Improvements
* **Translations**: Updated localization files across supported languages.
* **New Languages**:
  * **Arabic** (thanks to mohamad.z.k28, abdoulacadat, DumDum143, HoussamLovy, c0ncerta, sgs2ofameer)
  * **Thai** (thanks to Modmycon, hpokemon776)

**Full Changelog**: [v0.5.0...v0.5.1](https://github.com/itsPLK/ps5-payload-manager/compare/v0.5.0...v0.5.1)

## v0.5.0

### 🚀 Features & UX Improvements
* **Payload Favorites / Pinning**: Added support for pinning favorite payloads to the top of the dashboard with a dedicated edit mode ([#65](https://github.com/itsPLK/ps5-payload-manager/pull/65), thanks to @techsociology).
* **Payload Launch Indicator**: Introduced a visual checkmark indicator for payloads launched during the active session ([#44](https://github.com/itsPLK/ps5-payload-manager/issues/44)).
* **New Languages**:
  * **French** (thanks to Oblik20, Chronoss)
  * **Japanese** (thanks to Jane101KR)
  * **Korean** (thanks to Jane101KR)
* **Translations**: Updated localization files across supported languages.

### 🛠️ Backend & API Updates
* **Launch History Tracking**: Added an in-memory session payload history manager and `/history_list` endpoint to track executed payloads.

**Full Changelog**: [v0.4.2...v0.5.0](https://github.com/itsPLK/ps5-payload-manager/compare/v0.4.2...v0.5.0)

## v0.4.2

### 🚀 Features & UX Improvements
* **System Language Support**: Added a "System Default" option in Settings to dynamically follow the OS/browser language ([#69](https://github.com/itsPLK/ps5-payload-manager/pull/69)).
* **New Languages**:
  * **German** (thanks to xEasy4Breezy)
  * **Persian** (thanks to Epinor)
  * **Spanish** (thanks to Slayver95, kXmpX)
  * **Turkish** (thanks to Sezar61)
  * **Ukrainian** (thanks to Mikeeee)

### 🛠️ Backend & Bug Fixes
* **Build Script**: Fixed an issue where translation files could sometimes be missing when compiling releases from source (thanks to @owendswang).

**Full Changelog**: [v0.4.1...v0.4.2](https://github.com/itsPLK/ps5-payload-manager/compare/v0.4.1...v0.4.2)

## v0.4.1
### 🚀 Features & UX Improvements
* **Translations**: Updated existing translations and added new languages.
* **New Languages**:
  * **Italian** (thanks to Leon90)
  * **Portuguese (Brazilian)** (thanks to matmarson, slipttees, marcusvrb)
  * **Russian** (thanks to Akela-1979)

**Full Changelog**: [v0.4.0...v0.4.1](https://github.com/itsPLK/ps5-payload-manager/compare/v0.4.0...v0.4.1)

## v0.4.0

### 🚀 Features & UX Improvements
* **Translations**: Added localization support (i18n) for the web dashboard.
* **New Languages**: 
  * **Chinese Simplified** (thanks to @owendswang)
  * **Polish**

### 🛠️ Backend & Bug Fixes
* **Static Linking**: Statically link third-party dependencies in the build script to prevent dynamic linking issues (thanks to @owendswang in [#66](https://github.com/itsPLK/ps5-payload-manager/pull/66)).

**Full Changelog**: [v0.3.3...v0.4.0](https://github.com/itsPLK/ps5-payload-manager/compare/v0.3.3...v0.4.0)

## v0.3.3

### 🚀 Features & UX Improvements
* **Cloud Repository Search & Sort**: Added search functionality and sorting options (Category, Update Time, Name) to the Cloud Repository view. Sort preferences are persisted across sessions.
* **Custom Payload Categories**: Added support for custom payload categories in third-party repositories and increased source limits.
* **Media App Category**: Moved the Payload Manager launcher icon to the "Media" tab on the PS5 home screen to keep the Games tab clean (thanks to @lucaszhongsj).  
  *Note: You may need to remove your existing Payload Manager shortcut from the home screen first for the new one to correctly appear in the Media tab.*
* **Repository Version Display**: When a custom repository explicitly defines a version, the frontend now displays it instead of trying to guess it from the filename (thanks to @lucaszhongsj).

### 🛠️ Backend & Bug Fixes
* **Standby Recovery**: Fixed an issue where the HTTP server would become unresponsive after waking the console from Rest Mode or dropping the network connection. The daemon now cleanly restarts the socket to recover the connection (fixes [#61](https://github.com/itsPLK/ps5-payload-manager/issues/61)).
* **SSL Verification Fixes**: Resolved intermittent SSL verification failures with mbedTLS and added a fallback to insecure downloads on SSL verification failure (fixes [#42](https://github.com/itsPLK/ps5-payload-manager/issues/42)).
* **App Installer Cleanup**: Added missing termination calls for the application installer utility (`sceAppInstUtil`) to ensure it closes properly.
* **iOS File Upload**: Removed the `accept` attribute on the file input to help mitigate an issue where payloads were greyed out for some iOS users ([#39](https://github.com/itsPLK/ps5-payload-manager/issues/39)).

**Full Changelog**: [v0.3.1...v0.3.3](https://github.com/itsPLK/ps5-payload-manager/compare/v0.3.1...v0.3.3)

## v0.3.1

- Fixed an issue where installed payloads were not showing on the dashboard for some users ([#28](https://github.com/itsPLK/ps5-payload-manager/issues/28)).
- Restored the USB scanning limit strictly to the root level.
- Added options to copy instead of move when importing payloads from USB.

**Full Changelog**: [v0.3.0...v0.3.1](https://github.com/itsPLK/ps5_next_menu/compare/v0.3.0...v0.3.1)

## v0.3.0

### 🚀 Features & UX Improvements
* **Multi-Source Payload Repositories**: Added support for adding, removing, and reordering third-party payload repository URLs via a new **Manage Sources** settings view. Payloads within the **Storage Hub** are now grouped by source with dedicated catalogs and origin badges. ([f4c76fb](https://github.com/itsPLK/ps5_next_menu/commit/f4c76fb))
* **Active Processes Management**: Added a dedicated **Active Processes** dashboard tab to view real-time processes, PIDs, and memory footprint, with support for terminating them via SIGKILL. ([631e7de](https://github.com/itsPLK/ps5_next_menu/commit/631e7de))
* **Alphabetical Sorting & Repository Polish**: As the payload repository grew larger, sorting by payload update date became cluttered. Repository payloads are now sorted alphabetically by name (with available updates pinned to the top), and also display payload version/update information. ([293f44b](https://github.com/itsPLK/ps5_next_menu/commit/293f44b))
* **UI & Mobile Layout Polish**:
  * Optimized card layouts on mobile to eliminate wasted vertical space and prevent overlapping text on narrow viewports. ([af72c9b](https://github.com/itsPLK/ps5_next_menu/commit/af72c9b))
  * Refined Settings, Log Viewer, and Manage Sources UI elements to fit narrower viewports and mobile screens. ([b3fe1b5](https://github.com/itsPLK/ps5_next_menu/commit/b3fe1b5))

### 🛠️ Backend, Performance & Refactoring
* **Daemon Codebase Decomposition**: Decomposed monolithic `main.c` and `payload_mgr.c` into 8 separate, single-responsibility modules (`http_server`, `repository`, `sources`, `config`, `log_server`, `json_helpers`, `sha256`, and `process_mgr`) for easier maintainability. ([2189ee9](https://github.com/itsPLK/ps5_next_menu/commit/2189ee9))
* **Disc Player Kill (for BD-JB users)**: Reduced total wait time from 8s to 2s during the disc player suspension process. ([7a001e4](https://github.com/itsPLK/ps5_next_menu/commit/7a001e4))
* **Log Polish**: Polling-related logs (`/list_payloads`, etc.) are now muted under normal operating conditions to prevent spamming output, and explicit logs are printed for process kill requests. ([0bf2b5e](https://github.com/itsPLK/ps5_next_menu/commit/0bf2b5e))

### ⚙️ Documentation & Polish
* **Custom Repositories Guide**: Created a comprehensive documentation guide (`CUSTOM_REPOSITORIES.md`) explaining the JSON structure required to host third-party payload repositories. ([0e0a434](https://github.com/itsPLK/ps5_next_menu/commit/0e0a434))

**Full Changelog**: [v0.2.0...v0.3.0](https://github.com/itsPLK/ps5_next_menu/compare/v0.2.0...v0.3.0)

## v0.2.0

### 🚀 Features & UX Improvements
* **Sidebar State Persistence**: The sidebar's expanded/collapsed state is now persisted in `localStorage` across page reloads. ([7570084](https://github.com/itsPLK/ps5_next_menu/commit/7570084))
* **Settings Page Redesign**: Updated `SettingsView` layout to a responsive grid for better visual alignment and UI consistency. ([2e7de34](https://github.com/itsPLK/ps5_next_menu/commit/2e7de34))
* **UX & Navigation Enhancements**:
  * Added automatic scrolling to the **USB Storage** section when clicking the redirect button in the Autoload section. ([6d14acf](https://github.com/itsPLK/ps5_next_menu/commit/6d14acf))
  * Added automatic scrolling to the top of the main container when changing views. ([75b20ce](https://github.com/itsPLK/ps5_next_menu/commit/75b20ce))
* **Visual Polish**:
  * Added dedicated favicon and application icons. ([c8c380b](https://github.com/itsPLK/ps5_next_menu/commit/c8c380b))
  * Fixed alignment and spacing on the `DonateView`. ([10c4233](https://github.com/itsPLK/ps5_next_menu/commit/10c4233))
  * Refined download modal title. ([7dee294](https://github.com/itsPLK/ps5_next_menu/commit/7dee294))

### 🛠️ Backend & Bug Fixes
* **Directory Cleanup**: Empty directories are now automatically cleaned up after deleting a payload (fixes [#24](https://github.com/itsPLK/ps5-payload-manager/issues/24)). ([5ff5295](https://github.com/itsPLK/ps5_next_menu/commit/5ff5295))
* **USB Payload Loading**: Fixed loading and scanning payloads from the root directory of a USB drive, limiting root scans strictly to the root level. ([bfc4d09](https://github.com/itsPLK/ps5_next_menu/commit/bfc4d09))
* **Daemon Reliability**: Daemon startup now safely replaces existing instances. ([a34ecff](https://github.com/itsPLK/ps5_next_menu/commit/a34ecff))
* **Error Reporting**: Improved launch error reporting back to the user when a payload fails to execute. ([38b1124](https://github.com/itsPLK/ps5_next_menu/commit/38b1124))
* **Log Reduction**: Removed verbose payload scanning status logs under normal operating conditions to prevent spam. ([0380757](https://github.com/itsPLK/ps5_next_menu/commit/0380757))

### ⚙️ CI/CD & Build System
* **GitHub Releases**: Added an on-demand automated release workflow (`release.yml`) to compile, package, and upload the build ELF binary. ([10b786b](https://github.com/itsPLK/ps5_next_menu/commit/10b786b))
* **Docker Build Strategy**: Migrated the SDK image reference to a dedicated `ps5-payload-sdk-pldmgr` tag to avoid image conflicts. ([cfba6b8](https://github.com/itsPLK/ps5_next_menu/commit/cfba6b8))
* **Build Portability**: Made frontend build scripts (`sed` commands) compatible and portable across macOS and Linux environment hosts. ([54c2728](https://github.com/itsPLK/ps5_next_menu/commit/54c2728))
* **Script Housekeeping**: Removed deprecated curl shutdown steps from `deploy.sh`. ([1ebcf98](https://github.com/itsPLK/ps5_next_menu/commit/1ebcf98))

**Full Changelog**: [v0.1.1...v0.2.0](https://github.com/itsPLK/ps5_next_menu/compare/v0.1.1...v0.2.0)

## v0.1.1

- Resolved legacy WebKit (PS5 4.03 / Safari 12) compatibility bugs.
- Improved autoload countdown synchronization.


## v0.1.0

- Initial release
