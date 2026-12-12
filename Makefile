# Payload Manager - Native PS5 ELF Daemon Makefile

# Tools
PYTHON := python3
HOST_CC ?= clang
CC     := /opt/ps5-payload-sdk/bin/prospero-clang
STRIP  := /opt/ps5-payload-sdk/bin/prospero-strip

# Paths
SDK      := /opt/ps5-payload-sdk
TARGET   := $(SDK)/target
INCLUDES := -Iinclude -Ithird_party/miniz -I$(TARGET)/include
LIBS     := $(TARGET)/lib/libcurl.a \
            $(TARGET)/lib/libmbedtls.a \
            $(TARGET)/lib/libmbedx509.a \
            $(TARGET)/lib/libmbedcrypto.a \
            $(TARGET)/lib/libmicrohttpd.a \
            -L$(TARGET)/lib -lpthread \
            -lSceNetCtl -lSceUserService -lSceSystemService \
            -lSceAppInstUtil -lSceHttp2 -lSceSsl -lSceNet

# Source Files
SRCS := src/main.c src/http_server.c src/config.c src/log_server.c \
        src/sha256.c src/json_helpers.c src/repository.c src/sources.c \
        src/payload_mgr.c src/process_mgr.c \
        src/ps5_launcher.c src/notification.c src/utils.c src/autoload.c \
        src/app_installer.c src/history_mgr.c src/slot.c \
        src/shell_ui.c src/payload_api.c src/payload_api_errors.c src/update_rules.c src/autoload_conflicts.c src/payload_names.c \
        src/github_source.c src/dns_fallback.c src/dns_fallback_ps5.c \
        src/package.c src/zip_reader.c src/elf_info.c src/payload_info.c src/self_restart.c src/catalog_seen.c \
        third_party/miniz/miniz_tinfl.c
OBJS := $(SRCS:.c=.o)
ELF  := pldmgr.elf

# Assets
FRONTEND_DIST := frontend/dist/index.html
ASSET_HEADER  := include/assets_index_html.h
CA_HEADER     := include/assets_cacert_pem.h
MANIFEST_HEADER := include/assets_cache_appcache.h
FRONTEND_MANIFEST := frontend/dist/cache.appcache
FAVICON_SVG_HEADER := include/assets_favicon_svg.h
ICON_PNG_HEADER := include/assets_icon_png.h




# Compiler Flags
CFLAGS := -Os -Wall -ffunction-sections -fdata-sections $(INCLUDES)
# Payload Manager NG: built-in PS5-Repository-List source (see include/pldmgr.h)
CFLAGS += -DPLDMGR_NG
# make DEV=1: test build that runs next to an installed Payload Manager (see include/pldmgr.h)
ifeq ($(DEV),1)
CFLAGS += -DPLDMGR_DEV
endif
LDFLAGS := -Wl,--gc-sections -Wl,--wrap=getaddrinfo

all: $(ELF)

# These tests execute the HTTP handler on the host with PS5 services stubbed.
# See DEVELOPMENT.md for the isolated container option and native build gate.
.PHONY: test-host test-frontend test
test-host:
	$(PYTHON) tests/run_gen_assets_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_json_escape_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_json_decode_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_json_backend_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_github_source_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_json_size_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_allocation_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_integrity_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_repository_icons_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_self_update_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_storage_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_package_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_autoload_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_launcher_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_local_ip_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_process_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_log_stream_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_config_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_update_rules_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_fetch_retry_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_local_info_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_catalog_seen_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_dns_fallback_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_payload_api_tests.py
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_http_tests.py --autoload-only
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_http_tests.py --logs-only
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_http_tests.py --config-only
	HOST_CC="$(HOST_CC)" $(PYTHON) tests/run_http_tests.py

test-frontend:
	cd frontend && npm run lint && npm test

test: test-host test-frontend

# Build the React frontend
.PHONY: frontend-build
frontend-build:
	@echo "Building frontend..."
	git submodule update --init --recursive
	cd frontend && npm install && npm run build



# The version without quotes and without the carriage return a Windows checkout
# leaves at the end of the line ("v0.7.6\r" in the page title otherwise).
MENU_VERSION := $(strip $(shell sed -n 's/^.define MENU_VERSION "\([^"]*\)".*/\1/p' include/pldmgr.h | tr -d '\r'))
# Only the release workflow sets RELEASE=1 (through build_release.sh). Every other
# build - plain make, a candidate (make ELF=...), DEV=1 - shows "DEV" and its build
# time next to the version in the menu, the page title and the start notification,
# so a forgotten flag never gives a local build a bare version. The time is the
# build host's clock with its zone: in the SDK container that is UTC unless
# docker gets -e TZ=<zone>. The home-screen tile gets " DEV" without the time: a
# new title reinstalls the tile, and that should not happen on every local build.
# MENU_VERSION in the C code stays bare, so update checks compare the bare version.
BUILD_TIME ?= $(shell date +"%Y-%m-%d %H:%M %Z")
BUILD_LABEL := $(if $(filter 1,$(RELEASE)),, DEV $(strip $(subst ',,$(BUILD_TIME))))
VERSION_LABEL := $(MENU_VERSION)$(BUILD_LABEL)
CFLAGS += -DPLDMGR_BUILD_LABEL='"$(BUILD_LABEL)"' -DPLDMGR_TILE_LABEL='"$(if $(filter 1,$(RELEASE)),, DEV)"'
# The page title and the manifest's build hash are filled in by the header rules
# below, so every ELF path gets them. The title file changes only when the title
# does; it makes both headers follow a switch between release and local builds.
PAGE_TITLE := Payload Manager - NG - v$(VERSION_LABEL) - by PLK - NG by Corgan
TITLE_FILE := include/assets_page_title.txt
EMBEDDED_ASSETS := $(FRONTEND_DIST) frontend/dist/favicon.svg frontend/dist/icon.png

.PHONY: FORCE
FORCE:
$(TITLE_FILE): FORCE
	@if [ -z "$(MENU_VERSION)" ]; then echo "ERROR: MENU_VERSION not found in include/pldmgr.h"; exit 1; fi
	@printf '%s\n' '$(PAGE_TITLE)' | cmp -s - $@ || printf '%s\n' '$(PAGE_TITLE)' > $@

$(ASSET_HEADER): $(FRONTEND_DIST) $(TITLE_FILE)
	@echo "Generating asset header..."
	@TMP=$$(mktemp "$${TMPDIR:-/tmp}/pldmgr.XXXXXX"); \
	sed "s|\[\[TITLE_PLACEHOLDER\]\]|$(PAGE_TITLE)|g" $(FRONTEND_DIST) > $$TMP && \
	$(PYTHON) tools/gen_assets.py $$TMP $(ASSET_HEADER) index_html; \
	STATUS=$$?; rm -f $$TMP; exit $$STATUS

# The manifest carries a hash of the embedded assets and the title: a build that
# changes any of them makes the browser drop its cached page (see tools/gen_manifest.py).
$(MANIFEST_HEADER): $(EMBEDDED_ASSETS) $(FRONTEND_MANIFEST) $(TITLE_FILE)
	@echo "Generating Manifest asset header..."
	@TMP=$$(mktemp "$${TMPDIR:-/tmp}/pldmgr.XXXXXX"); \
	$(PYTHON) tools/gen_manifest.py $(FRONTEND_MANIFEST) $$TMP '$(PAGE_TITLE)' $(EMBEDDED_ASSETS) && \
	$(PYTHON) tools/gen_assets.py $$TMP $(MANIFEST_HEADER) cache_appcache; \
	STATUS=$$?; rm -f $$TMP; exit $$STATUS

$(FAVICON_SVG_HEADER): $(FRONTEND_DIST)
	@echo "Generating Favicon SVG asset header..."
	$(PYTHON) tools/gen_assets.py frontend/dist/favicon.svg $(FAVICON_SVG_HEADER) favicon_svg

$(ICON_PNG_HEADER): $(FRONTEND_DIST)
	@echo "Generating Icon PNG asset header..."
	$(PYTHON) tools/gen_assets.py frontend/dist/icon.png $(ICON_PNG_HEADER) icon_png

$(CA_HEADER):
	@echo "Downloading CA bundle..."
	wget -O include/cacert.pem https://curl.se/ca/cacert.pem
	$(PYTHON) tools/gen_assets.py include/cacert.pem $(CA_HEADER) cacert_pem
	rm include/cacert.pem

$(FRONTEND_DIST):
	@echo "ERROR: frontend/dist/index.html not found!"
	@echo "Please run 'make frontend-build' locally on your host machine first."
	@exit 1

$(ELF): $(ASSET_HEADER) $(MANIFEST_HEADER) $(CA_HEADER) $(FAVICON_SVG_HEADER) $(ICON_PNG_HEADER) $(SRCS)
	@echo "Building $(ELF)..."
	$(CC) $(CFLAGS) $(LDFLAGS) -o $(ELF) $(SRCS) $(LIBS)
	@echo "Stripping $(ELF)..."
	$(STRIP) $(ELF)

clean:
	rm -f $(ELF) $(TITLE_FILE) $(ASSET_HEADER) $(MANIFEST_HEADER) $(CA_HEADER) $(FAVICON_SVG_HEADER) $(ICON_PNG_HEADER) src/*.o





dist-clean: clean
	rm -rf frontend/dist

.PHONY: all clean frontend-build dist-clean
