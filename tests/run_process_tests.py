#!/usr/bin/env python3
"""Actual process listing/startup lookup with synthetic SDK-layout sysctl bytes."""
import argparse
import json
import os
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--baseline', action='store_true')
args = parser.parse_args()
os.environ.setdefault('ASAN_OPTIONS', 'detect_leaks=0:halt_on_error=1' if sys.platform == 'darwin' else 'detect_leaks=1:halt_on_error=1')
os.environ.setdefault('UBSAN_OPTIONS', 'halt_on_error=1:print_stacktrace=1')
with tempfile.TemporaryDirectory(prefix='pldmgr-process-') as temp:
    build = Path(temp)
    (build / 'sys').mkdir()
    # Measured with the PS5 target compiler. Production asserts these same
    # offsets against the actual SDK; this shim only supplies host types.
    (build / 'sys/proc.h').write_text('#include <stdint.h>\n')
    (build / 'sys/user.h').write_text((ROOT / 'tests/process_sdk_stub.h').read_text())
    (build / 'sys/sysctl.h').write_text('''#include <stddef.h>
#define CTL_KERN 1
#define KERN_PROC 14
#define KERN_PROC_PROC 8
int sysctl(const int *, unsigned int, void *, size_t *, const void *, size_t);
''')
    flags = shlex.split(os.environ.get('HOST_CC', 'clang')) + [
        '-std=c11', '-D_DEFAULT_SOURCE', '-g', '-O1', '-Wall', '-Wextra',
        '-I' + str(build), '-Iinclude', '-fsanitize=address,undefined', '-fno-omit-frame-pointer']
    sources = ['src/process_mgr.c']
    if args.baseline:
        def previous(path):
            return subprocess.check_output(['git', 'show', '9ffd392:' + path], cwd=ROOT, text=True)
        old = build / 'process_old.c'
        old.write_text(previous('src/process_mgr.c'))
        main = previous('src/main.c')
        function = main[main.index('static pid_t find_pid('):main.index('/* PS5 System Calls')]
        startup = build / 'startup_old.c'
        startup.write_text('#include <stdint.h>\n#include <stdlib.h>\n#include <string.h>\n#include <unistd.h>\n#include <sys/sysctl.h>\n#include "pldmgr.h"\n' +
                           function.replace('static pid_t find_pid(', 'pid_t process_find_pid('))
        sources = [str(old), str(startup)]
    objects = []
    for index, source in enumerate(sources):
        obj = build / f'process-{index}.o'
        subprocess.run(flags + ['-include', 'tests/process_hooks.h', '-c', source, '-o', str(obj)], cwd=ROOT, check=True)
        objects.append(str(obj))
    binary = build / 'process_tests'
    subprocess.run(flags + objects + ['src/json_helpers.c', 'src/utils.c', 'tests/process_driver.c', '-o', str(binary)], cwd=ROOT, check=True)
    if args.baseline:
        result = subprocess.run([str(binary), 'short'], capture_output=True, text=True, timeout=5)
        assert result.returncode != 0 and ('AddressSanitizer' in result.stderr or 'runtime error' in result.stderr), result.stderr
        print('Baseline: startup lookup reads beyond a four-byte record (sanitizer reproduced)')
        result = subprocess.run([str(binary), 'short-list'], capture_output=True, text=True, timeout=5)
        assert result.returncode != 0 and ('AddressSanitizer' in result.stderr or 'runtime error' in result.stderr), result.stderr
        print('Baseline: process listing reads beyond a four-byte record (sanitizer reproduced)')
        try:
            subprocess.run([str(binary), 'zero'], capture_output=True, text=True, timeout=2)
        except subprocess.TimeoutExpired:
            print('Baseline: startup zero-size record loops indefinitely (timeout reproduced)')
        else:
            raise AssertionError('baseline zero-size startup scan did not loop')
    else:
        errors = ['short-header', 'zero', 'negative', 'short', 'oversized', 'unterminated',
                  'negative-rss', 'trailing', 'bad-after-match', 'query-fail', 'fetch-fail',
                  'query-large', 'returned-large', 'alloc-fail', 'grow-always']
        valid = ['normal', 'empty', 'grow', 'huge-rss', 'nonpositive', 'thread-only', 'max-name', 'small-output']
        for scenario in errors + valid:
            result = subprocess.run([str(binary), scenario], capture_output=True, text=True, timeout=5)
            assert result.returncode == 0, scenario + ': ' + result.stderr
            actual = json.loads(result.stdout)
            if scenario in errors:
                assert actual['found'] == -1 and actual['length'] == 0 and actual['app_calls'] == 0, (scenario, actual)
            else:
                assert actual['found'] == (-1 if scenario in ['empty', 'nonpositive', 'thread-only'] else 41), (scenario, actual)
                if scenario == 'small-output':
                    assert actual['length'] == 0, actual
                else:
                    entries = actual['data']['processes']
                    assert len(entries) == (0 if scenario == 'empty' else 5), actual
                    if entries:
                        if scenario == 'max-name':
                            assert entries[0]['name'] == 'abcdefghijklmno.elf', actual
                        if scenario == 'huge-rss':
                            assert entries[0]['memory'] > 0, actual
                        assert entries[1]['pid'] == ( -5 if scenario == 'nonpositive' else 41), actual
                        assert entries[1]['memory'] == 16.0, actual
                        assert entries[1]['is_daemon'] is True, actual
                        assert entries[2]['is_daemon'] is False and entries[3]['is_daemon'] is False, actual
                        assert entries[2]['title_id'] == 'PPSA01234' and entries[2]['title_name'] == 'Spiel "Q"', actual
                        assert entries[1]['title_id'] == '' and entries[1]['title_name'] == '', actual
                        if scenario != 'nonpositive':
                            e = entries[1]
                            assert e['ppid'] == 7 and e['threads'] == 3 and e['cpu_ms'] == 2500, actual
                            assert e['state'] == 'sleep' and e['wchan'] == 'accept' and 99 <= e['uptime'] <= 105, actual
                            assert e['port'] == (8084 if e['name'] == 'pldmgr.elf' else 0) and e['listening'] is None, actual
                            # Started a second after Payload Manager sent tool.elf: mapped to that file.
                            assert e['launched_path'] == '/data/pldmgr/payloads/local/tool/tool.elf' and e['start'] > 0, actual
                        assert all('launched_path' not in x for x in entries[2:] + entries[:1]), actual
                        assert entries[2]['threads'] == 0 and entries[2]['port'] == 0, actual
                        assert entries[4]['name'] == 'a"\\\n.elf' and entries[4]['is_daemon'] is True, actual
            attempts = 3 if scenario == 'grow-always' else 2 if scenario == 'grow' else 1
            assert actual['queries'] == actual['lookup_queries'] == attempts, (scenario, actual)
            assert actual['fetches'] <= attempts and actual['lookup_fetches'] <= attempts, (scenario, actual)
            print('Process records:', scenario, 'passed')
        print(f'Process records: {len(errors) + len(valid)} sanitizer scenarios passed')
        result = subprocess.run([str(binary), 'child'], capture_output=True, text=True, timeout=5)
        assert result.returncode == 0, 'child: ' + result.stderr
        daemons = {e['name']: e['is_daemon'] for e in json.loads(result.stdout)['data']['processes']}
        assert daemons == {'elfldr.elf': True, 'HomeScreenManager': True, 'intr': False, 'eboot.bin': False}, daemons
        print('Process records: payload started by a payload passed')
        result = subprocess.run([str(binary), 'classify'], capture_output=True, text=True, timeout=5)
        assert result.returncode == 0 and json.loads(result.stdout) == {'classify': True}, result.stderr
        result = subprocess.run([str(binary), 'reparented'], capture_output=True, text=True, timeout=5)
        assert result.returncode == 0, 'reparented: ' + result.stderr
        daemons = {e['name']: e['is_daemon'] for e in json.loads(result.stdout)['data']['processes']}
        assert daemons == {'gta6-free-radio-fm': True, 'ps5-export-bridge.e': True, 'HomeScreenManager': True,
                           'SceShellCore': False, 'intr': False, 'eboot.bin': False}, daemons
        print('Process records: payloads handed to pid 1 stay payloads; system processes and apps stay out')
        result = subprocess.run([str(binary), 'kill-states'], capture_output=True, text=True, timeout=10)
        assert result.returncode == 0 and json.loads(result.stdout) == {'kill_states': True}, result.stderr
        print('Process kill: a stopped process that outlives SIGKILL is reported with its state; a zombie counts as gone')
        # Real children and real signals: the same process_mgr.c without the test hooks.
        real = build / 'process_kill_tests'
        subprocess.run(flags + ['src/process_mgr.c', 'src/json_helpers.c', 'src/utils.c', 'tests/process_kill_driver.c', '-o', str(real)], cwd=ROOT, check=True)
        result = subprocess.run([str(real)], capture_output=True, text=True, timeout=20)
        assert result.returncode == 0 and json.loads(result.stdout) == {'kill_real': True}, result.stderr
        print('Process kill: a child ending on SIGTERM and one ignoring it until SIGKILL are reported gone')
        result = subprocess.run([str(binary), 'web-title'], capture_output=True, text=True, timeout=5)
        assert result.returncode == 0 and json.loads(result.stdout) == {'web_title': True}, result.stderr
        print('Web ports: status and title parsing passed')
        result = subprocess.run([str(binary), 'web-scan'], capture_output=True, text=True, timeout=90)
        assert result.returncode == 0 and json.loads(result.stdout) == {'web_scan': True}, result.stderr
        print('Web ports: own port not held for the network, so the connect scan runs and finds a local page passed')
        result = subprocess.run([str(binary), 'bind-scopes'], capture_output=True, text=True, timeout=60)
        assert result.returncode == 0 and json.loads(result.stdout) == {'bind_scopes': True}, result.stderr
        print('Port scopes: bind probing tells wildcard, loopback-only and LAN-only listeners apart; ' + result.stderr.strip())
        result = subprocess.run([str(binary), 'web-bind'], capture_output=True, text=True, timeout=30)
        assert result.returncode == 0 and json.loads(result.stdout) == {'web_bind': True}, result.stderr
        print('Web ports: bind probing lists ports held for the network, a loopback-only port in neither list ' + result.stderr.strip())
