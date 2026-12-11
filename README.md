<p align="center">
 <img src="./assets/icon0.png" width="128" />
</p>
<h1 align="center">Payload Manager NG</h1>

<p align="center">A web-based dashboard to manage, import and automatically load payloads on your PS5.<br>
A fork of <a href="https://github.com/itsPLK/ps5-payload-manager">PS5 Payload Manager</a> by PLK with more features and a bigger payload list.</p>


<p align="center">
 <img src="./screenshots/dashboard.png" width="800" />
</p>

## What is new in NG

### Bigger payload list, built in
The [PS5-Repository-List](https://corgan2222.github.io/PS5-Repository-List/) catalog ships as a second source next to the official one: about 240 payloads with categories, ports and GitHub stars. Get Payloads has a category filter, "Update all", sorting by stars and links to each repository and its releases. Picking a category opens a second row with its groups, such as Controllers, Audio or Video players.

<p align="center"><img src="./screenshots/get-payloads.png" width="800" /></p>

### Apps from ZIP releases
The "Apps" tab in Get Payloads lists about 200 homebrew apps from ZIP releases: recomp ports, emulators, media players, AI tools and more. Apps get their own tile on the PS5 home screen; payloads run in the background without one. Install downloads the ZIP to the PS5, checks it and unpacks it to `/data/homebrew`, where ShadowMountPlus puts it on the home screen. Installed apps can be updated and removed; apps installed another way show as "On the PS5".

<p align="center"><img src="./screenshots/apps.png" width="800" /></p>

### GTA VI category (PPSA38500)
Everything for GTA VI in one place. The category, "GTA VI" in the filter, comes from the game's title ID `PPSA38500` and collects the payloads made for it: [LPZ-Framegen](https://github.com/Lilpez/LPZ-Framegen) and [ps5-mvfg](https://github.com/Swordpdf/ps5-mvfg) (frame generation), [ps5-fpsunlocker-gta6](https://github.com/HSgod/ps5-fpsunlocker-gta6) (ViceTuner), [VI-Patch](https://github.com/ZiZc3/VI-Patch) and [vice-mod-menu-ps5](https://github.com/Kuroosh/vice-mod-menu-ps5). Pick the category on the dashboard or in Get Payloads to see only these.

<p align="center"><img src="./screenshots/gta6.png" width="800" /></p>

### Starter packs
Not sure what to install? Get Payloads suggests seven curated sets:

| Set | Payloads |
|---|---|
| Basics | ShadowMountPlus, kstuff-ng, elfldr, nanoDNS, onionHEN, NoUpdate |
| Files | ps5upload, PKG-Manager, ps5-web-file-manager |
| GTA VI | VI-Patch, LPZ-Framegen, ps-patch-system, ps5-mvfg, PS Export Bridge |
| GTAVI - Free Radio FM | ps5-mvfg custom (V0.10 with auto-launcher), PS5 GTA VI Free Radio FM |
| Backup & saves | garlic-savemgr, ps5-app-dumper, ps5-patchdl |
| Comfort & maintenance | ps5-cooling-system-center-pro, PS5-Cleanup |
| Developer | klogsrv, shsrv, gdbsrv, ps5debug-NG |

Payloads you already have count as installed, wherever they came from. One button installs what is missing and puts the set into an autoload group of its name, so you can load it with "Load now"; it is not loaded at startup unless you turn that on. Every entry links to its GitHub repository and shows its stars.

<p align="center"><img src="./screenshots/starter-packs.png" width="800" /></p>

### Firmware check
The sidebar shows the console's system firmware. Where an author states which firmware a payload supports, the card shows the range: green when your console is inside it, red when it is not. The ranges come from the READMEs and release notes and are kept in the PS5-Repository-List catalog.

<p align="center"><img src="./screenshots/firmware.png" width="800" /></p>

### Clean up local copies
Payloads you once copied from USB or uploaded by hand never update. The dashboard (eraser button, top right) lists the ones a repository offers too and says for each what happens: switch to the repository version, which then updates automatically, or just remove your extra copy when the repository version is already installed. Autoload entries and favorites follow; nothing else changes. Copies that look newer than the repository version stay unticked, and the trash button removes a copy without replacement.

<p align="center"><img src="./screenshots/cleanup.png" width="800" /></p>

### Updates at a glance
Above "Installed", the dashboard lists every payload with an update: installed and new version, the source and a link to the repository. Update one, update all, or skip a version until the next one comes out. "What's new" shows the GitHub release notes of every version since yours. "Show in Get Payloads", the counter on Get Payloads in the menu and the newer-version hint on a USB card open Get Payloads with only the payloads that have an update.

<p align="center"><img src="./screenshots/updates.png" width="800" /></p>

<p align="center"><img src="./screenshots/whats-new.png" width="800" /></p>

### Dashboard
Every card shows whether the payload is running (green border and dot) and has its own row of actions: start or stop, open the payload's port, open its GitHub repository. Installed and USB payloads have their own sections; favorites carry a star. Filter by category or put running payloads first.

### Uploaded payloads
A file you uploaded or copied from USB is more than "payload.elf": when its SHA-256 matches a catalog payload, the card takes that payload's name, version and link ("Recognised: ..."). The details button shows size, upload time, source, SHA-256, the ELF header and a version, text and links found in the file, read without starting it, and lets you give the payload a name, description, icon, port and link. A process started from a file Payload Manager sent shows as that payload, whatever it calls itself; one nothing is known about shows its PID and start time.

### Active Processes
Shows which payload, game or system service a process belongs to. "More Details" adds uptime, CPU time, threads, parent process, state and the payload's port.

<p align="center"><img src="./screenshots/processes.png" width="800" /></p>

### Lists that load again by themselves
A payload list that cannot be loaded, for example while nanoDNS is not up yet, is tried again about once a minute in the background. Get Payloads shows when the next attempt is due and the list as soon as it arrives.

### GitHub repositories as sources
Paste `https://github.com/<owner>/<repo>` and get the `.elf` files of its latest release, with updates. Port and category are suggested from the repository's README.

<p align="center"><img src="./screenshots/github-source.png" width="800" /></p>

### USB payloads
Files on a USB drive are matched to the catalog: icon, name, the version you have installed, and "Install from repo" when a source offers the same payload. A blacklist in Settings hides files you do not want to see.

<p align="center"><img src="./screenshots/usb.png" width="800" /></p>

### Autoload groups
Named groups on top of the base autoload list. Load a group at startup or by hand with "Load now".

<p align="center"><img src="./screenshots/autoload-groups.png" width="800" /></p>

### Also new
- **ShadowMountPlus**: a bar shows a running game install, because payload installs wait for it.
- **Settings**: USB blacklist, fullscreen button (where the browser supports it).
- **Sidebar**: version and the console's firmware.
- **GitHub links** open right away in a desktop or phone browser; the PS5 browser asks first.
- **Home screen**: new icon that spells out "Payload Manager NG".
- **Translations**: the new texts in all 20 languages (machine-translated).

<p align="center"><img src="./screenshots/settings.png" width="800" /></p>

Everything from the original is still there: import from USB or repositories, autoload, home screen shortcut, favorites.

Payload Manager NG is a drop-in replacement: it uses the same process name, port (8084) and data directory as the original, so your installed payloads and settings stay. It updates itself from the PS5-Repository-List catalog.

## Installation

### Using an Autoloader (Recommended)
It is highly recommended to use **Payload Manager NG** together with an **Autoloader**:

[Y2JB](https://github.com/itsPLK/ps5-y2jb-autoloader) | [BD-JB](https://github.com/itsPLK/ps5-bdjb-autoloader) | [Lua](https://github.com/itsPLK/ps5-lua-autoloader)

The Autoloaders start the original Payload Manager. Switching to Payload Manager NG takes one file, and it works the same whether the original comes from Y2JB, BD-JB, Lua or a WebKit host:
1. Download `pldmgr-ng_v<version>.elf` from the [Releases](https://github.com/corgan2222/ps5-payload-manager/releases) page.
2. Copy it over FTP to `/data/pldmgr/payloads/pldmgr/` on the PS5 (create the `pldmgr` folder if it is missing) and name it `pldmgr_v<version>.elf`, e.g. `pldmgr_v0.7.6.elf`.
3. Restart the PS5 and run your jailbreak as usual.

The original Payload Manager (v0.6.0 or newer) checks that folder at every start and hands over to the newest version it finds. From then on, Payload Manager NG updates itself.

Alternatively, if your Autoloader reads a `ps5_autoloader` folder (USB root or `/data/ps5_autoloader`), put the NG file there as `pldmgr.elf` and make `pldmgr.elf` the only entry in `autoload.txt`.

### Standalone / Manual Loading
You can also manually load the manager like any other `.elf` file. Grab the latest version from the [Releases](https://github.com/corgan2222/ps5-payload-manager/releases) page.

## Autoload
The **Autoload** tab runs a sequence of payloads every time Payload Manager starts.

- **Autoload Delay** (in Settings) is the wait *before* the sequence starts.
- **Add Delay** inserts a pause *between* two entries, for payloads that need time to start before the next one is sent.

**If `elfldr` is in your autoload list**, put it at the end of the list or add a delay of a few seconds right after it. Launching `elfldr` replaces the loader that is already running, and the new one needs a moment to start. Payloads sent during that moment can fail. You only need `elfldr` in the list if you want to send payloads remotely from other devices.

## Custom Repositories
You can add third-party payload repositories to the manager. To learn how to create your own repository JSON and host it, see the [Custom Repositories Guide](CUSTOM_REPOSITORIES.md).

## Translations
Payload Manager NG supports multiple languages. For the list of supported languages, how to report translation issues or suggest improvements, and past community translators, see [TRANSLATIONS.md](TRANSLATIONS.md).

## Credits
- [PLK](https://github.com/itsPLK) - for [PS5 Payload Manager](https://github.com/itsPLK/ps5-payload-manager), which Payload Manager NG is based on.
- [John Törnblom](https://github.com/john-tornblom) - for the [PS5 Payload SDK](https://github.com/ps5-payload-dev/sdk) and homebrew samples used as reference.
- [Rich Geldreich](https://github.com/richgel999) - for [miniz](https://github.com/richgel999/miniz); its inflate code (`third_party/miniz`, MIT license) unpacks package ZIPs.
- [All contributors](https://github.com/itsPLK/ps5-payload-manager/graphs/contributors) - for their contributions to the project.
- Everyone else contributing to the PS5 homebrew scene.

## Donations
If you'd like to support PLK's work on the original, please check out the [DONATE.md](DONATE.md) file.

## Development
For build instructions and deployment details, see [DEVELOPMENT.md](DEVELOPMENT.md).
