<p align="center">
 <img src="./assets/icon0.png" width="128" />
</p>
<h1 align="center">PLDMGR-NG</h1>

<p align="center">A web-based dashboard to manage, import and automatically load payloads on your PS5.<br>
A fork of <a href="https://github.com/itsPLK/ps5-payload-manager">PS5 Payload Manager</a> by PLK with more features and a bigger payload list.</p>


<p align="center">
 <img src="./pldmgr-ng_screenshot.jpg" width="700" />
</p>

## What is new in NG
- **Bigger payload list built in**: the [PS5-Repository-List](https://corgan2222.github.io/PS5-Repository-List/) catalog ships as a second source next to the official one, with categories, ports and GitHub stars.
- **Dashboard**: shows what is running, with start/stop, a link to the payload's port and its GitHub repository on every card. Sections for installed and USB payloads, category filter, "running first" order.
- **Active Processes**: which payload, game or system service a process belongs to; optional details (uptime, CPU time, threads, port check).
- **Get Payloads**: category filter, "Update all", sort by GitHub stars, links to repository and releases.
- **GitHub repositories as sources**: add `https://github.com/<owner>/<repo>` and get the `.elf` files of its latest release.
- **USB payloads**: matched to the catalog (icon, name, newer version hint), "Install from repo", blacklist for unwanted files.
- **Autoload groups**: named groups on top of the base list, loaded at startup or by hand.
- **ShadowMountPlus**: a bar shows a running game install, because payload installs wait for it.
- **Translations**: the new texts in all 20 languages (machine-translated).

Everything from the original is still there: import from USB or repositories, autoload, home screen shortcut, favorites.

PLDMGR-NG is a drop-in replacement: it uses the same process name, port (8084) and data directory as the original, so your installed payloads and settings stay. It updates itself from the PS5-Repository-List catalog.

## Installation

### Using an Autoloader (Recommended)
It is highly recommended to use **Payload Manager** together with an **Autoloader**:

[Y2JB](https://github.com/itsPLK/ps5-y2jb-autoloader) | [BD-JB](https://github.com/itsPLK/ps5-bdjb-autoloader) | [Lua](https://github.com/itsPLK/ps5-lua-autoloader)

The Autoloaders ship the original `pldmgr.elf`. To use PLDMGR-NG instead:
1. Download `pldmgr-ng_v<version>.elf` from the [Releases](https://github.com/corgan2222/ps5-payload-manager/releases) page, rename it to `pldmgr.elf` and put it into your `autoload` directory (replacing the original).
2. Add `pldmgr.elf` as the only entry in your `autoload.txt` config file.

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
PLDMGR-NG supports multiple languages. For the list of supported languages, how to report translation issues or suggest improvements, and past community translators, see [TRANSLATIONS.md](TRANSLATIONS.md).

## Credits
- [PLK](https://github.com/itsPLK) - for [PS5 Payload Manager](https://github.com/itsPLK/ps5-payload-manager), which PLDMGR-NG is based on.
- [John Törnblom](https://github.com/john-tornblom) - for the [PS5 Payload SDK](https://github.com/ps5-payload-dev/sdk) and homebrew samples used as reference.
- [All contributors](https://github.com/itsPLK/ps5-payload-manager/graphs/contributors) - for their contributions to the project.
- Everyone else contributing to the PS5 homebrew scene.

## Donations
If you'd like to support PLK's work on the original, please check out the [DONATE.md](DONATE.md) file.

## Development
For build instructions and deployment details, see [DEVELOPMENT.md](DEVELOPMENT.md).
