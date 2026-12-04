#!/usr/bin/env python3
"""GitHub repository sources: URL detection and release-to-catalog conversion."""
import os
from pathlib import Path
import shlex
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault('ASAN_OPTIONS', 'detect_leaks=1:halt_on_error=1')
os.environ.setdefault('UBSAN_OPTIONS', 'halt_on_error=1:print_stacktrace=1')
with tempfile.TemporaryDirectory(prefix='pldmgr-github-') as temp:
    binary = Path(temp) / 'github_source_tests'
    flags = shlex.split(os.environ.get('HOST_CC', 'clang')) + [
        '-std=c11', '-D_DEFAULT_SOURCE', '-g', '-O1', '-Wall', '-Wextra', '-Iinclude',
        '-ffunction-sections', '-fdata-sections', '-Wl,--gc-sections',
        '-fsanitize=address,undefined', '-fno-omit-frame-pointer']
    subprocess.run(flags + ['src/github_source.c', 'src/json_helpers.c', 'src/utils.c', 'src/slot.c',
                            'tests/github_source_driver.c', '-o', str(binary)], cwd=ROOT, check=True)
    result = subprocess.run([str(binary)], capture_output=True, text=True, timeout=10)
    assert result.returncode == 0, result.stdout + result.stderr
    print(result.stdout.strip().splitlines()[-1])
