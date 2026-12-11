#!/usr/bin/env python3
"""An ELF never embeds a page whose title placeholder was left unfilled."""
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


def main():
    code, written, output = generate(b"<title>[[TITLE_PLACEHOLDER]]</title>")
    assert code == 1 and not written and "make" in output, (code, written, output)
    code, written, _ = generate(b"<title>Payload Manager - NG - v1.0.0 - candidate</title>")
    assert code == 0 and written
    makefile = (ROOT / "Makefile").read_text()
    rule = makefile[makefile.index("$(ASSET_HEADER): $(FRONTEND_DIST)"):]
    assert "TITLE_PLACEHOLDER" in rule.split("\n\n")[0], "the index header rule fills in the title on every ELF path"
    print("Assets: unfilled page titles are refused; the index header rule fills them in")


if __name__ == "__main__":
    main()
