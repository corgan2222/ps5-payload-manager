#!/usr/bin/env python3
"""Retry state machine for failed repository lists (include/fetch_retry.h)."""
import os
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault('ASAN_OPTIONS', 'detect_leaks=0:halt_on_error=1' if sys.platform == 'darwin' else 'detect_leaks=1:halt_on_error=1')
os.environ.setdefault('UBSAN_OPTIONS', 'halt_on_error=1:print_stacktrace=1')

with tempfile.TemporaryDirectory(prefix='pldmgr-fetch-retry-') as temp:
    binary = Path(temp) / 'fetch_retry_tests'
    flags = shlex.split(os.environ.get('HOST_CC', 'clang')) + ['-std=c11', '-D_DEFAULT_SOURCE', '-g', '-O1',
        '-Wall', '-Wextra', '-Werror', '-Iinclude', '-fsanitize=address,undefined', '-fno-omit-frame-pointer']
    subprocess.run(flags + ['tests/fetch_retry_driver.c', '-o', str(binary)], cwd=ROOT, check=True)
    subprocess.run([str(binary)], check=True)
