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

        index, first = build_headers(work, page, "ELF=scratch/pldmgr-candidate.elf")
        title = re.search(rb"<title>(.*?)</title>", index).group(1)
        assert title == b"Payload Manager - NG - v9.8.7 - by PLK - NG by Corgan - candidate", title
        for data in (index, first):
            assert not re.search(rb"\[\[[A-Z_]+\]\]", data), data
        assert first.startswith(b"CACHE MANIFEST"), first

        # The same content again: the same manifest, so the browser keeps its cache.
        _, again = build_headers(work, page, "ELF=scratch/pldmgr-candidate.elf")
        assert again == first
        # Other frontend content: another manifest.
        _, changed = build_headers(work, page.replace(b"one", b"two"), "ELF=scratch/pldmgr-candidate.elf")
        assert changed != first
        # Same content, another build path (DEV): another title, so another manifest too.
        index_dev, dev = build_headers(work, page.replace(b"one", b"two"), "DEV=1", "ELF=scratch/pldmgr-dev.elf")
        assert b" - DEV</title>" in index_dev and dev != changed
        # A release build after a DEV build regenerates the headers without the suffix.
        index_release, _ = build_headers(work, page.replace(b"one", b"two"))
        assert b"by Corgan</title>" in index_release, index_release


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
