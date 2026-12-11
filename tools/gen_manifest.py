#!/usr/bin/env python3
"""Fill in the application cache manifest for one build.

The browser only reloads a cached page when the manifest text changes. The
manifest therefore carries a hash of everything the ELF serves from its
embedded assets (the page, its title, the icons): any change to one of them
yields another manifest, and a rebuild of the same content yields the same one.

Usage: gen_manifest.py <template> <output> <page title> <asset> [<asset> ...]
"""
import hashlib
import re
import sys


def main():
    if len(sys.argv) < 5:
        print("Usage: gen_manifest.py <template> <output> <page title> <asset> [<asset> ...]")
        sys.exit(1)
    template, output, title, assets = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
    digest = hashlib.sha256(title.encode("utf-8"))
    for path in assets:
        with open(path, "rb") as f:
            digest.update(hashlib.sha256(f.read()).digest())
    with open(template, "r", encoding="utf-8", newline="") as f:
        text = f.read()
    if "[[BUILD_DATE]]" not in text:
        print(f"Error: {template} has no [[BUILD_DATE]] line for the build hash.")
        sys.exit(1)
    text = text.replace("[[BUILD_DATE]]", digest.hexdigest()[:16])
    left = re.findall(r"\[\[[A-Z_]+\]\]", text)
    if left:
        print(f"Error: {template} still contains {', '.join(left)}.")
        sys.exit(1)
    with open(output, "w", encoding="utf-8", newline="") as f:
        f.write(text)


if __name__ == "__main__":
    main()
