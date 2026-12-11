#!/usr/bin/env python3
"""Embedded assets: no unfilled placeholder, a clean page title, and a cache
manifest that changes with every build that changes what the page serves."""
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def generate(page):
    with tempfile.TemporaryDirectory(prefix="pldmgr-assets-") as temp:
        source, header = Path(temp) / "index.html", Path(temp) / "index.h"
        source.write_bytes(page)
        result = subprocess.run([sys.executable, str(ROOT / "tools/gen_assets.py"), str(source), str(header), "index_html"],
                                capture_output=True, text=True)
        return result.returncode, header.exists(), result.stdout


def header_bytes(path):
    return bytes(int(x, 16) for x in re.findall(r"0x([0-9a-f]{2})", path.read_text().split("{", 1)[1]))


def build_headers(work, page, *make_args):
    """Run the Makefile's own header rules on a fake frontend build."""
    dist = work / "frontend/dist"
    (dist / "index.html").write_bytes(page)
    subprocess.run(["make", "-s", "include/assets_index_html.h", "include/assets_cache_appcache.h", *make_args],
                   cwd=work, check=True, capture_output=True, text=True)
    return header_bytes(work / "include/assets_index_html.h"), header_bytes(work / "include/assets_cache_appcache.h")


def check_make_rules():
    with tempfile.TemporaryDirectory(prefix="pldmgr-make-") as temp:
        work = Path(temp)
        (work / "include").mkdir()
        (work / "tools").mkdir()
        (work / "frontend/dist").mkdir(parents=True)
        shutil.copy(ROOT / "Makefile", work)
        for tool in ("gen_assets.py", "gen_manifest.py"):
            shutil.copy(ROOT / "tools" / tool, work / "tools")
        # A Windows checkout: the version line ends in CR LF.
        (work / "include/pldmgr.h").write_bytes(b'#pragma once\r\n#define MENU_VERSION "9.8.7"\r\n')
        (work / "frontend/dist/cache.appcache").write_bytes((ROOT / "frontend/public/cache.appcache").read_bytes())
        (work / "frontend/dist/favicon.svg").write_bytes(b"<svg/>")
        (work / "frontend/dist/icon.png").write_bytes(b"png")
        page = b"<html manifest=\"/cache.appcache\"><title>[[TITLE_PLACEHOLDER]]</title><p>one</p></html>"

        local = ("BUILD_TIME=2026-12-11 11:52 UTC", "ELF=scratch/pldmgr-candidate.elf")
        index, first = build_headers(work, page, *local)
        title = re.search(rb"<title>(.*?)</title>", index).group(1)
        assert title == b"Payload Manager - NG - v9.8.7 DEV 2026-12-11 11:52 UTC - by PLK - NG by Corgan", title
        for data in (index, first):
            assert not re.search(rb"\[\[[A-Z_]+\]\]", data), data
        assert first.startswith(b"CACHE MANIFEST"), first

        # The same content again: the same manifest, so the browser keeps its cache.
        _, again = build_headers(work, page, *local)
        assert again == first
        # Other frontend content: another manifest.
        _, changed = build_headers(work, page.replace(b"one", b"two"), *local)
        assert changed != first
        # Same content, built a minute later: another title, so another manifest too.
        index_later, later = build_headers(work, page.replace(b"one", b"two"), "BUILD_TIME=2026-12-11 11:53 UTC", "DEV=1")
        assert b"v9.8.7 DEV 2026-12-11 11:53 UTC - by" in index_later and later != changed
        # Only RELEASE=1 gives the bare version, and the headers follow the switch.
        index_release, _ = build_headers(work, page.replace(b"one", b"two"), "RELEASE=1")
        assert b"- v9.8.7 - by PLK - NG by Corgan</title>" in index_release, index_release
        check_labels(work)


def make_flags(work, *make_args):
    result = subprocess.run(["make", "-s", "--eval", "print-cflags: ; @echo $(CFLAGS)", "print-cflags", *make_args],
                            cwd=work, check=True, capture_output=True, text=True)
    return result.stdout


def check_labels(work):
    """Every local build carries "DEV <time>" for the C code too; the tile only " DEV"."""
    for args in ((), ("DEV=1",), ("ELF=scratch/pldmgr-candidate.elf",)):
        flags = make_flags(work, *args)
        label = re.search(r"-DPLDMGR_BUILD_LABEL=\" DEV (\d{4}-\d\d-\d\d \d\d:\d\d [A-Z+0-9-]+)\"", flags)
        assert label and "\r" not in flags, (args, flags)
        assert "-DPLDMGR_TILE_LABEL=\" DEV\"" in flags, (args, flags)
    flags = make_flags(work, "RELEASE=1")
    assert "-DPLDMGR_BUILD_LABEL=\"\"" in flags and "-DPLDMGR_TILE_LABEL=\"\"" in flags, flags


def main():
    code, written, output = generate(b"<title>[[TITLE_PLACEHOLDER]]</title>")
    assert code == 1 and not written and "make" in output, (code, written, output)
    code, written, output = generate(b"CACHE MANIFEST\n# Build: [[BUILD_DATE]]\n")
    assert code == 1 and not written and "BUILD_DATE" in output, (code, written, output)
    code, written, output = generate(b"<title>Payload Manager - NG - v0.7.6\r - candidate</title>")
    assert code == 1 and not written and "control character" in output, (code, written, output)
    code, written, _ = generate(b"<title>Payload Manager - NG - v1.0.0 - candidate</title>")
    assert code == 0 and written
    makefile = (ROOT / "Makefile").read_text()
    rule = makefile[makefile.index("$(ASSET_HEADER): $(FRONTEND_DIST)"):]
    assert "TITLE_PLACEHOLDER" in rule.split("\n\n")[0], "the index header rule fills in the title on every ELF path"
    check_make_rules()
    print("Assets: placeholders and control characters refused; title without CR; manifest follows the content")


if __name__ == "__main__":
    main()
