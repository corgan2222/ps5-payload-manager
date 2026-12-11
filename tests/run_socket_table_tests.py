#!/usr/bin/env python3
"""Socket table reader: synthetic net.inet.tcp.pcblist and kern.proc.filedesc answers."""
import json
import os
from pathlib import Path
import shlex
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault('ASAN_OPTIONS', 'detect_leaks=1:halt_on_error=1')
os.environ.setdefault('UBSAN_OPTIONS', 'halt_on_error=1:print_stacktrace=1')
with tempfile.TemporaryDirectory(prefix='pldmgr-sockets-') as temp:
    build = Path(temp)
    (build / 'sys').mkdir()
    (build / 'sys/sysctl.h').write_text('#include <stddef.h>\n'
                                        'int sysctl(const int *, unsigned int, void *, size_t *, const void *, size_t);\n')
    binary = build / 'socket_table_tests'
    subprocess.run(shlex.split(os.environ.get('HOST_CC', 'clang')) + [
        '-std=c11', '-D_DEFAULT_SOURCE', '-g', '-O1', '-Wall', '-Wextra', '-Werror', '-I' + str(build), '-Iinclude', '-Itests',
        '-fsanitize=address,undefined', '-fno-omit-frame-pointer',
        'src/socket_table.c', 'tests/socket_table_test.c', '-o', str(binary)], cwd=ROOT, check=True)
    result = subprocess.run([str(binary)], capture_output=True, text=True, timeout=10)
    assert result.returncode == 0 and json.loads(result.stdout) == {'socket_table': True}, result.stderr
    print('Socket table: trusted layout, fallback by the socket record, truncated and garbage answers, zero records, owners joined')
