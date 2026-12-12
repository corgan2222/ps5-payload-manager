#!/usr/bin/env python3
"""The "new" marks file (src/catalog_seen.c) with storage in a temporary directory."""
import os
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault('ASAN_OPTIONS', 'detect_leaks=0:halt_on_error=1' if sys.platform == 'darwin' else 'detect_leaks=1:halt_on_error=1')
os.environ.setdefault('UBSAN_OPTIONS', 'halt_on_error=1:print_stacktrace=1')

with tempfile.TemporaryDirectory(prefix='pldmgr-catalog-seen-') as temp:
    build = Path(temp)
    storage = build / 'data'
    storage.mkdir()
    (build / 'pldmgr.h').write_text((ROOT / 'include/pldmgr.h').read_text().replace('/data/pldmgr', str(storage)))
    binary = build / 'catalog_seen_tests'
    flags = shlex.split(os.environ.get('HOST_CC', 'clang')) + ['-std=c11', '-D_DEFAULT_SOURCE', '-g', '-O1',
        '-Wall', '-Wextra', '-Werror', '-pthread', '-I' + str(build), '-Iinclude',
        '-fsanitize=address,undefined', '-fno-omit-frame-pointer']
    subprocess.run(flags + ['src/catalog_seen.c', 'src/json_helpers.c', 'src/utils.c', 'tests/catalog_seen_driver.c',
                            '-o', str(binary)], cwd=ROOT, check=True)
    subprocess.run([str(binary)], cwd=ROOT, check=True)
