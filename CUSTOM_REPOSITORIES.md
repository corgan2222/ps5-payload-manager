# Custom Payload Repositories

PS5 Payload Manager supports adding custom, third-party payload repositories (sources) in addition to the default official repository. This allows developers and communities to host and distribute their own payloads.

---

## JSON Format Specification

To create a repository, you must host a JSON file that conforms to the following schema.

### Core Rules:
1. Both formats are supported:
   - Object wrapper with top-level `"name"` and `"payloads"` array (recommended).
   - Bare array of payload objects `[ { ... }, { ... } ]`.
2. In the object wrapper, `"name"` is recommended for a readable catalog label. Field order does not matter; if the label is absent/empty, the source host is used.
3. The `"payloads"` field must be an array of payload objects.

### Example JSON:
```json
{
  "name": "My Custom Payloads",
  "icons_url": "icons.json",
  "payloads": [
    {
      "id": "ftpsrv",
      "name": "FTP Server",
      "filename": "ftpsrv_v0.19.elf",
      "url": "https://example.com/payloads/ftpsrv_v0.19.elf",
      "description": "A simple FTP server that accepts connections on port 2121",
      "version": "v0.19",
      "last_update": "2026-10-11",
      "category": "Networking",
      "checksum": "e6c1babbfd5e1b766d12b659853b514b9faedf6333cbe8cb514b1a3e79b7ce39",
      "author": "hippie68",
      "icon_key": "ftp-server"
    },
    {
      "id": "debug-tool",
      "name": "Debug Tool",
      "filename": "debug_tool.elf",
      "url": "https://example.com/payloads/debug_tool.elf",
      "description": "A helper utility to dump debug information.",
      "version": "v1.0"
    }
  ]
}
```

### Field Reference:

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| **`name`** (top-level) | String | Recommended | The display name of your repository catalog in the user interface (e.g. `"My Custom Payloads"`). |
| **`payloads`** (top-level) | Array | Yes | List of payload items available in this repository. |
| **`updated`** (top-level) | String | No | When the catalog's content last changed, ISO 8601 (`"2026-12-11T13:43:00Z"`). Payload Manager NG shows it under its version for its own list and in the list's tooltip; without it, it shows when the PS5 fetched the list. Put it before `payloads`, like `name` and `icons_url`. Anything else than an ISO time is ignored. |
| **`id`** (item-level) | String | Recommended | Stable identifier, unique within the repository, unchanged across versions (`[a-z0-9._-]`). Defaults to `slug(name)`. Stable IDs allow slots to maintain favorites and autoload entries across updates. |
| **`name`** (item-level) | String | Yes | Human-readable name of the specific payload. |
| **`filename`** (item-level) | String | Yes | The exact filename (including extension like `.elf`, `.bin`) when saved. |
| **`url`** (item-level) | String | Yes | Direct HTTP or HTTPS link where the payload binary can be downloaded. |
| **`version`** (item-level) | String | No | Version string used for update checks (e.g. `"v1.0"`). Follows version comparison rules described below. |
| **`last_update`** (item-level) | String | No | ISO 8601 date (e.g. `"2026-10-11"`). Serves as a tie-breaker when version strings compare equal. |
| **`added`** (item-level) | String | No | When the entry first appeared in the catalog, ISO 8601 UTC (`"2026-12-12T00:29:17Z"`); not the release date. Payload Manager NG marks the entry "New" in Get Payloads until its details are opened, and offers a "New" filter. Without it, an entry is never new. Package catalogs (Apps) use the same field. |
| **`description`** (item-level) | String | No | A description of what the payload does, displayed in the dashboard. |
| **`category`** (item-level) | String | No | The category name used to group payloads in the frontend (e.g. `"Networking"`). Defaults to `"Uncategorized"`. |
| **`checksum`** (item-level) | String | No | **SHA-256** hash: exactly 64 hexadecimal characters when nonempty. Missing/empty remains optional; malformed supplied values reject the entry. Every download attempt, including retries, is checked when a hash is supplied. If versions are identical but checksum differs, it is flagged as an update. |
| **`author`** (item-level) | String | No | Author or creator of the payload. |
| **`icons_url`** (top-level) | String | No | Relative or absolute HTTP/HTTPS URL of a separate icon catalog. Requires the object wrapper. |
| **`icon_key`** (item-level) | String | No | Key in the separate catalog’s `icons` map, up to 127 UTF-8 bytes. Multiple payloads can share one key. |
| **`details_url`** (item-level) | String | No | URL to documentation or README markdown for the payload. |
| **`release_notes`** (item-level) | String | No | Legacy inline release notes for this version. The frontend ignores this field and fetches current notes directly from GitHub for the catalog download tag or version, shown in the collapsible Release details section above the README. It never substitutes GitHub’s latest release. The backend field holds up to 2047 UTF-8 bytes, with UTF-8-safe truncation and an ellipsis when exceeded. This is a byte budget, not 2000 Unicode characters. |
| **`source`** (item-level) | String | No | Link to the upstream source repository or releases page. |
| **`requires`** (item-level) | Array | No | Payloads this one does not work without. See [Dependencies](#dependencies-requires-and-recommends). |
| **`recommends`** (item-level) | Array | No | Payloads that are useful together with this one, but optional. Same format as `requires`. |
| **`conflicts`** (item-level) | Array | No | Payloads that must not run together with this one. See [Conflicts](#conflicts). |
| **`process_names`** (item-level) | Array of strings | No | Names the payload's processes run under when they differ from its file name. See [Process names](#process-names). |
| **`ports`** (item-level) | Array | No | Further ports besides `port`, each with a name. See [Further ports](#further-ports). |
| **`port_protocol`** (item-level) | String | No | What `port` speaks when it is not HTTP: 1 to 10 lower-case letters (`"tcp"`, `"ftp"`, `"https"`). Absent means `http`. See [Further ports](#further-ports). |

---

## Dependencies: `requires` and `recommends`

A payload entry can name other payloads it needs. `requires` means it does not
work without them; `recommends` means they are useful but optional.

```json
{
  "id": "gta6-free-radio-fm",
  "name": "PS5 GTA VI Free Radio FM",
  "filename": "gta6-free-radio-fm.elf",
  "url": "https://example.com/payloads/gta6-free-radio-fm.elf",
  "version": "v1.0",
  "requires":   [ { "id": "elfldr" } ],
  "recommends": [ { "repo": "Swordpdf/ps5-mvfg", "file": "auto-mvfg120*.elf", "min_version": "0.10",
                    "order": "before", "note": "for the in-game menu and the now-playing card" } ]
}
```

| Field | Required | Description |
| :--- | :--- | :--- |
| **`id`** | One of `id`, `repo` | Catalog id of the needed payload, `[a-z0-9._-]`, up to 127 bytes. Looked up in the same catalog first, then in the user's other enabled catalogs in their order. |
| **`repo`** | One of `id`, `repo` | GitHub repository `owner/name`. Matches catalog entries whose `source`, `source_direct` or `url` points to that repository (case-insensitive). |
| **`file`** | No | Only with `repo`: file name pattern for the entry's `filename`, `*` is the only wildcard, case-insensitive. Up to 127 bytes, no `/` or `\`. |
| **`min_version`** | No | Lowest version that works, compared by the [version rules](#version-comparison-rules) (`v0.10` meets `0.10`). Up to 31 characters of `A-Z a-z 0-9 . _ + -`. |
| **`order`** | No | `before` (default) or `after`: where the dependency goes in an autoload group relative to this payload. |
| **`note`** | No | Short plain text shown to the user, no control characters. Catalogs should keep it to 160 characters; Payload Manager cuts it at 480 bytes. |

Rules:

- Unknown keys inside a dependency are ignored. A malformed dependency is
  dropped with a log line; the payload entry itself stays.
- At most 8 dependencies per entry, `requires` counted first. A dependency on the
  entry itself is dropped.
- Put `requires` and `recommends` **after all other keys** of the entry. Payload
  Manager versions up to 0.5.x find a key by a text search for the first `"id"`
  inside the entry; a dependency's `"id"` placed earlier would be read as the
  entry's own.
- A dependency can only point to entries of catalogs the user has enabled. It
  never carries a download URL of its own, and every entry it leads to is
  checked against its own `checksum` like any install.

A catalog builder can take the declaration from two places. The
[PS5-Repository-List](https://github.com/corgan2222/PS5-Repository-List) builder
reads a file `ps5-payload.json` in the root of a payload's GitHub repository
(default branch), so the payload's author declares it once:

```json
{ "payloads": [ { "file": "*.elf", "recommends": [ { "repo": "Swordpdf/ps5-mvfg", "min_version": "0.10" } ] } ] }
```

The first item whose `file` pattern matches the release asset applies. The
catalog maintainer's own list (`json/payload-deps.json`, keyed by entry id)
wins: each level it declares replaces that level from the project file as a
whole, and an empty array removes it. Where a `repo` + `file` reference resolves
inside the built catalog, the builder also writes the resolved `id`.

What Payload Manager NG does with them:

| State of the needed payload | Shown as | Offered |
| :--- | :--- | :--- |
| Installed from the entry's catalog, version ≥ `min_version` | Installed | nothing |
| Installed from another catalog, uploaded or moved from USB, version ≥ `min_version` or unknown | Installed vX from … | "Replace and switch to <catalog>" or "Keep mine" (default) |
| Installed, but older than `min_version` | Installed vX from …, needs vY or newer | "Replace and switch" (default) or "Keep mine" |
| Not installed | Will be installed | installed first; a recommendation can be unticked |
| No enabled catalog offers it | Not available in your lists | nothing; the payload still installs, with a warning for `requires` |

Dependencies of dependencies are followed up to three levels; a cycle is cut
where it closes, and a payload reached twice is listed once (required wins over
recommended, the higher `min_version` wins). Below a recommended item everything
counts as recommended. A required dependency that fails to install stops the
install of the payload; a recommended one does not.

## Conflicts

`conflicts` names payloads that must not run together with this one, for
example two frame generation builds on one game. Each item names the other
entry like a dependency does: `id`, or `repo` with an optional `file`, and an
optional `note`. `min_version` and `order` do not apply and are left out. At
most 8 items. A conflict counts both ways: when A names B, B conflicts with A
as well, so only one of the two entries has to declare it.

```json
"conflicts": [ { "id": "ps5-mvfg-auto-mvfg120", "note": "Both are ps5-mvfg builds; only one may run." } ]
```

What Payload Manager NG does with them:

- Adding a payload to the autoload list or to a group asks first when its
  partner is already in the same sequence (the base list together with the
  groups loaded at startup, or the group itself): "Replace <partner>" puts it in
  the partner's place, Cancel leaves everything as it was. A pair saved by an
  older version is marked on both rows with a button to remove one of them.
- `/set_config` refuses a change that puts a new conflicting pair into one
  sequence (HTTP 409, `{"error":…,"conflict":["<id>","<id>"]}`). A pair the
  stored lists already had keeps loading and saving. The daemon checks catalog
  ids only, so a conflict should carry an `id`; the PS5-Repository-List builder
  adds it where a `repo` + `file` reference resolves.
- A starter pack names an installed payload that conflicts with one of its
  members before it installs anything; that payload stays installed but does
  not go into the pack's autoload group.
- Starting a payload by hand while its partner runs asks first, with Cancel
  focused.
- The details of a payload list "Conflicts with" and the partner's state.

## Process names

`process_names` lists the names a payload's processes run under, when they
differ from its file name: an auto-launcher and the payload it starts, for
example. Up to 8 names of at most 31 characters, letters, digits, `.`, `_` and
`-`. A name with or without `.elf` matches; the PS5 keeps 19 characters of a
process name, and a name cut there matches too.

```json
"process_names": [ "auto-ps5-mvfg.elf", "ps5-mvfg.elf" ]
```

A running process with a declared name counts as that payload, for an installed
copy and for one that runs without being installed. When several entries
declare the same name, each shows "A payload with this process name is running"
instead of claiming one, unless Payload Manager started the process itself and
knows its file.

Put `conflicts` and `process_names` after `requires` and `recommends`, as the
last keys of the entry, for the same reason as above. Payload Manager versions
that do not know them skip them.

## Further ports

`ports` names the ports a payload opens besides its main `port`, each with a
short name:

```json
"port": 9161,
"ports": [ { "port": 9162, "name": "screenshots and videos" } ]
```

Each item needs a `port` (integer 1 to 65535, not the main port, not listed
twice) and a `name` (1 to 60 characters, no control characters). At most 8; a
malformed item is dropped on its own. On Active Processes, a web port found on
the PS5 without a page title that is such a port of a running payload is shown
as "<payload> · <name>" with the payload's icon; a port with its own page title
keeps it. A port the PS5's port search did not find is not listed. One the
payload listens on that gives no page is listed with the catalog name only when
it speaks HTTP: an item can say what it speaks with `protocol`, the main port
with `port_protocol` (1 to 10 lower-case letters, absent means `http`):

```json
"port": 9120, "port_protocol": "tcp",
"ports": [ { "port": 9115, "name": "package installer", "protocol": "tcp" } ]
```

`ports` comes last in the entry, after `requires`, `recommends`, `conflicts` and
`process_names`.

Payload Manager versions without this feature, including the original by PLK
(0.6 and later read each entry with a parser that skips unknown members, arrays
and nested objects included), ignore both fields.

---

### Payload Icons

Declare `icons_url` on the object wrapper, such as `"icons_url": "icons.json"`.
Relative URLs resolve against the payload catalog URL; absolute HTTP/HTTPS URLs
are also supported. HTTPS catalogs cannot downgrade to HTTP for icons. Sources
without `icons_url`, including bare arrays, use the normal generated fallback.
Inline item-level `icon` data is not supported.

The separate file has this shape:

```json
{
  "icons": {
    "ftp-server": "data:image/svg+xml;base64,PHN2ZyB4bWxucz0naHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmcnIHdpZHRoPScxMjgnIGhlaWdodD0nMTI4Jz48cmVjdCB3aWR0aD0nMTI4JyBoZWlnaHQ9JzEyOCcgcng9JzI0JyBmaWxsPScjM2I4MmY2Jy8+PHRleHQgeD0nNjQnIHk9JzgyJyBmb250LWZhbWlseT0nQXJpYWwsc2Fucy1zZXJpZicgZm9udC1zaXplPSc0NCcgZm9udC13ZWlnaHQ9J2JvbGQnIGZpbGw9JyNmZmYnIHRleHQtYW5jaG9yPSdtaWRkbGUnPkZUUDwvdGV4dD48L3N2Zz4="
  }
}
```

Values must be base64 PNG, JPEG or SVG data URIs, each at most 12,288 characters.
Direct image URLs and WebP are unsupported. Use square images around 128×128.
An icon catalog must be smaller than 4 MiB, with at most 4,096 unique keys;
keys are nonempty and at most 127 UTF-8 bytes. Malformed JSON, duplicate keys, unsupported data URIs or exceeded limits reject
that icon update while preserving the last valid cache and the payload catalog.
Images that fail to decode in the browser use the generated fallback.

The PS5 caches each source's icon catalog persistently. It checks for a refresh
when the source is listed and the cache is seven days old, or when a referenced
key is missing. Changed `icons_url` values trigger a refresh too. Failed updates
and still-missing keys are retried at most hourly unless a different missing-key
set is discovered. Catalog refreshes do not otherwise force icon refreshes.
When a catalog refresh fails, a valid cached payload list remains available with
a source error indicator. Cached icons are served locally to the browser, separately from payload metadata;
the browser reuses them while their content revision is unchanged.

**Settings → Repository Cache → Clear Cache** removes downloaded catalogs, icons
and their freshness records, then reloads them. Installed payloads, configured
sources, favorites, autoload and settings are preserved.

## Version Comparison Rules

Payload Manager implements a strict version comparison algorithm:

1. Whitespace is trimmed, and any leading `v` or `V` prefix is dropped (e.g. `v1.2` equals `1.2`).
2. The version string is tokenized into numeric runs (`0-9`) and alphabetical runs (`a-z`, `A-Z`). Separators like `.`, `-`, and `_` separate tokens.
3. Numeric tokens compare numerically without leading zeros (e.g. `1.11` > `1.2`, and `20261011` > `20260901`).
4. Alphabetical tokens compare case-insensitively. A numeric token takes precedence over an alphabetical token at the same position (`1.1` > `1.a`).
5. When one version string runs out of tokens first:
   - If the next token on the other version is alphabetical, that version is treated as a pre-release and is considered **lower** (e.g. `1.7` > `1.7beta3`, `1.0` > `1.0-alpha`).
   - If the next token is numeric, it is treated as a sub-version and is considered **higher** (e.g. `1.0.1` > `1.0`).
6. If the version strings compare equal, `last_update` is used as a tie-breaker (newer date takes precedence).

---

## Hosting Your Repository

1. **Accessibility**: Upload your JSON file and your payload binaries to any static hosting provider (e.g., GitHub Pages, Vercel, Netlify, or your own VPS). The PS5 must be able to resolve and reach the host IP.
2. **CORS Headers**: Catalog and binary downloads happen in the PS5 daemon and do not require browser CORS. The frontend fetches README/details content directly, so that content's host must allow cross-origin browser GETs when it is on another origin. For public documentation, for example:
   ```http
   Access-Control-Allow-Origin: *
   ```

## Integrity, Storage and Markdown

HTTP and HTTPS custom sources remain supported. HTTPS validates the certificate
and hostname and permits only HTTPS redirects; certificate failures do not retry
with verification disabled. A supplied hash checks file integrity, not the
identity or safety of its author: a manifest publisher controls both the binary
URL and its hash. Use sources you trust; mandatory hashes or LAN authentication
are separate policies that are not enabled here.

Catalog downloads are bounded at 16 MiB; payload downloads at 512 MiB.
Collections also have 4,096-item and 64 MiB allocation limits. Required string
fields must fit their backend buffers. A failed/over-limit serialized response
returns an error instead of a broken partial JSON document.

Managed installations use slots under `/data/pldmgr/payloads/repo/`;
uploads/USB imports use `/data/pldmgr/payloads/local/`. Payload and metadata
publication uses staging/recovery so a failed install does not silently replace
a valid previous version. Favorites/autoload use stable slot keys. The manager
hides its own payload in custom repositories and rejects self-installation from
them, uploads and USB. Only the official repository can offer `id: "pldmgr"`
(or `name: "pldmgr"` when the ID is omitted) as a self-update. Self-updates require
a SHA-256 checksum and a stable major.minor.patch ELF version matching the
manifest (the manifest may prefix the version with `v`). They are stored at
`/data/pldmgr/payloads/pldmgr/pldmgr_vX.Y.Z.elf`, outside slots, and apply at the
next startup. They cannot be launched through payload/autoload APIs.

README and release-note markdown preserves safe links, code, headings and tables
through DOM sanitization. Arbitrary images, remote media, styles and scripts are
excluded even if they use absolute URLs. Emoji use bundled local artwork.
Loaded content and browser-cached README responses can remain readable without
WAN; uncached remote documentation still requires a connection. Repository icons
are a separate data-URI feature, not an exception for raw markdown images.

---

## Adding the Source in Payload Manager

1. Open the Payload Manager dashboard.
2. Navigate to **Settings** (gear icon) and select **Manage Sources**.
3. Click **Add Source**, paste the direct HTTP/HTTPS URL to your `payloads.json` file, and press **Add**.
4. The dashboard will validate the source and add it to your catalog list.
