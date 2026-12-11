## v0.7.7 (Payload Manager NG)

**Update**: Payload Manager NG updates itself: open Get Payloads, find *Payload Manager NG* in the *PS5 Payloads (NG)* source and press Update. New to NG? Send `pldmgr-ng_v0.7.7.elf` to your ELF loader once.

### 🚀 Features & UX Improvements
* **Lists load again by themselves**: A payload list that could not be loaded, for example because nanoDNS was not running yet when Payload Manager started, is tried again about once a minute in the background until it loads, also while no browser is open. Get Payloads says so ("Could not be loaded. Next attempt at 14:05") and shows the list as soon as it arrived, without reloading the page. A list that loaded before and now fails keeps its saved copy, marked as not updated. Opening the page no longer waits for a list that just failed, and startup and autoload never wait for the lists.
* **Updates in one place**: The dashboard's update section is where updates happen. Its "Update all" first lists every payload it will update with the installed and the new version, then updates them one after another and shows the state of each. A payload that needs more asks first; one that fails is marked "Not updated" and the rest goes on. In Get Payloads, "Show updates (N)" (before: "Update all") leads there, with the controller's focus on "Update all". "Show in Get Payloads" goes the other way, to the catalog entries with an update ("Updates" filter) and their details. The counter on *Get Payloads* in the menu counts the same updates.

<p align="center"><img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/show-updates.png" width="800" /></p>

* **USB files with a newer version**: The update section lists USB files the catalog has a newer version of in its own "On USB" group, with "Install from repo (vX)"; the file on the USB drive stays as it is, and "Update all" leaves the group out. A USB file older than an installed copy of the same payload is shown there as information only, without an action, and is not counted. The USB card's "Newer" hint, the update section and the autoload groups follow the same rule; a pre-release counts as newer than an older stable version, as for every update.
* **Uploaded payloads say more than "payload.elf"**:
  * An uploaded file that is byte for byte a catalog payload (same SHA-256) gets that payload's name, version, category and GitHub link, marked "Recognised: ...".
  * A details button on the card of an uploaded payload shows its size, upload time, source, SHA-256, the ELF header, and a version, text and links found in the file, read without starting it.
  * Give it your own name, description, icon, port and link there.
  * Running payloads: a process started from a file Payload Manager sent is shown as that payload, whatever the loader or the payload calls the process. Payloads that name themselves (`gta6-free-radio-fm`, names cut at 19 characters by the PS5) are matched to catalog and uploaded files by that name. A process nothing is known about shows its PID and since when it runs.

<p align="center"><img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/active-processes.png" width="800" /></p>

* **Starter pack "GTAVI - Free Radio FM"**: installs ps5-mvfg 0.10 with its auto-launcher and PS5 GTA VI Free Radio FM, in this order, into an autoload group of that name. The auto-launcher waits for the game by itself.

<p align="center"><img src="https://raw.githubusercontent.com/corgan2222/ps5-payload-manager/main/screenshots/free-radio-pack.png" width="800" /></p>

* **Payloads that need other payloads**: A catalog entry can say what it requires (does not work without it) and what it recommends, each with a minimum version. Installing it opens "This also needs…": required payloads are part of the install, recommended ones have a checkbox, and every item shows its version, its list and its state. A copy that is too old, or that came from another list, was uploaded or moved from USB, gets a clear choice: replace it and switch to the entry's list, or keep it. Nothing is replaced silently. Dependencies install first; a required one that fails stops the install with a message, a recommended one does not. A dependency no enabled list offers is shown as "Not available in your lists", and firmware limits are shown before anything is downloaded. Free Radio FM recommends ps5-mvfg 0.10.
  * The details of a payload list what it requires and recommends with their state, and a dependency lists what needs it.
  * Removing a payload keeps its dependencies; the ones nothing else needs are offered for removal, unticked.
  * An update asks again only when the new version needs more, for example a higher minimum version.
  * Adding a payload to an autoload group, or a starter pack building its group, offers to add its installed dependencies, placed before or after it as the catalog says.
  * Any catalog can use it: see [CUSTOM_REPOSITORIES.md](CUSTOM_REPOSITORIES.md#dependencies-requires-and-recommends). Other Payload Manager versions ignore the new fields.
* **Versions in autoload groups and starter packs**: Each entry shows its version, or "Installed: v1 → v2" when the list has a newer one.
* **Running, not installed**: A starter pack payload that runs, sent to the ELF loader directly, but has no copy in Payload Manager says so instead of only counting as missing.
* **For developers**: `/processes_list` has `start` and `launched_path`, local entries in `/list_payloads` have `checksum` and the user's details, `/repository_payloads` entries carry `requires` and `recommends`, and there are `GET /payload_info`, `POST /payload_meta` and `GET /repository_status` (see [PAYLOAD_API.md](PAYLOAD_API.md)). A candidate or DEV build shows a proper page title instead of a placeholder.
* **Payloads that must not run together**: A catalog entry can name payloads it conflicts with (`conflicts`), for example two ps5-mvfg builds on one game; the conflict counts both ways.
  * Adding one of them to the autoload list or a group while the other is in the same sequence asks first: "Replace <other>" puts it in the other's place, Cancel keeps everything. A pair saved before this version is marked on both rows with a button to remove one. Payload Manager also refuses to save a new pair that another client sends.
  * A starter pack says before installing when an installed payload conflicts with one of its members; that payload stays installed but does not go into the pack's autoload group.
  * Starting one while the other runs asks first, with Cancel selected.
  * The details of a payload list what it conflicts with and whether that runs.
* **Running payloads with other process names**: A catalog entry can list the names its processes run under (`process_names`), such as ps5-mvfg's auto-launcher `auto-ps5-mvfg.elf` and `ps5-mvfg.elf`. Such a process now counts as that payload on the dashboard and in starter packs, installed or not ("Running", "Running, not installed"). When several entries declare the same name, each says "A payload with this process name is running" instead of guessing. Both fields are described in [CUSTOM_REPOSITORIES.md](CUSTOM_REPOSITORIES.md#conflicts).
* **Named further ports**: A catalog entry can name ports besides its main one (`ports`). On Active Processes a web port found on the PS5 without a page title that is such a port of a running payload shows as "<payload> · <port name>" with the payload's icon, for example "ps-export-bridge · screenshots and videos" instead of "Port 9162". A port with its own page title keeps it. See [CUSTOM_REPOSITORIES.md](CUSTOM_REPOSITORIES.md#further-ports).
* **State of the payload list in the menu**: Under the version, the side menu shows when the app's own list (PS5 Payloads (NG)) last changed, for example "List 12/11, 03:10 PM"; its tooltip names the list, the number of payloads, when the PS5 fetched it, a failed fetch with its next attempt, and the other lists. A click opens the lists in Get Payloads. A list without that date shows when it was fetched. Any catalog can give the date as `updated`, see [CUSTOM_REPOSITORIES.md](CUSTOM_REPOSITORIES.md).
* **Build time for test builds**: A build that is not an official release shows "DEV" and when it was built next to its version, for example "v0.7.7 DEV 2026-12-11 11:52 UTC", in the menu, the page title and the start notification; its home-screen tile reads "v0.7.7 DEV". Releases show the plain version. Update checks compare the plain version in both cases.
* Translations for all new texts in the 20 languages (machine-translated).

### 🛠️ Bug Fixes
* **Web interfaces without a port scan**: Payload Manager no longer connects to every port on the PS5 to find web pages. It finds the ports a PC or phone can open by briefly reserving each port itself, which no program notices, and the page checks each port once more from your browser. A page that only the PS5 itself can reach no longer hides the page on the same port that the network gets. The list is kept for 5 minutes; opening Active Processes or its "Search again" button looks again. Where this cannot tell, the old search runs. A catalog port that is not HTTP (`port_protocol`, a further port's `protocol`) or that nobody holds is not shown, and a stopped payload names no port.
* **Stop says whether the process ended**: Stopping a process reported success as soon as the signal was sent, even when the process stayed, for example a payload stopped right after its start. Payload Manager now waits until it is gone and otherwise says so ("did not end: still there, state stop"); the row stays. A stopped payload process is marked "stopped" on the dashboard and on Active Processes.
* **Running payloads stay listed after Payload Manager updates itself**: Payloads whose process is not called "<name>.elf" (Free Radio FM, HomeScreenManager, and names the PS5 cuts at 19 characters such as `ps5-export-bridge.e`) disappeared from "Running" once the Payload Manager that started them was replaced. They now count by their name: a ".elf" name cut by the PS5, the file of an installed or USB payload, or a name a catalog declares. Apps and system processes stay out.
* **Which file started a process survives a restart**: Payload Manager keeps the record of what it sent to the loader in `/data/pldmgr/launch_history.txt` and reads it back after a self-update or restart, for the current boot only. Two processes both named `payload.elf` keep their own cards with their own names.
* **Active Processes names processes like the dashboard**: Both pages use the same attribution, so a process shows the same payload name, icon and version on both, or on both "May be: A or B".
* **Apps open their details**: A tile in the Apps tab of Get Payloads opens the same details view as a payload (click or the controller's confirm button): description, version, author, repository, sizes, release notes, README and the install, update and remove buttons.
* **Right card and port for a running payload**: A process that matches an installed payload and a USB file marks the installed one, and the copy in the autoload sequence before any other. Another process never gets Payload Manager's own port (8084) because its name resembles the page title "Payload Manager".
* **Old page after a new build**: The PS5 browser keeps the page in its application cache and loads it again only when the cache manifest changes. A build made without the release script left the manifest unchanged, so the browser went on showing the old page and title. The manifest now carries a hash of the embedded page, its title and the icons on every build path, is never taken from the HTTP cache, and the page reloads itself once into the new version.
* **Page title on a Windows checkout**: The version in the page title no longer ends in a line-break character.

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
