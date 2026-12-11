#!/usr/bin/env python3
"""Actual repository parsing, source save/load, and slot metadata round trips."""
import argparse
import json
import os
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-sanitize", action="store_true")
    args = parser.parse_args()
    os.environ.setdefault("ASAN_OPTIONS", "detect_leaks=1:halt_on_error=1")
    os.environ.setdefault("UBSAN_OPTIONS", "halt_on_error=1:print_stacktrace=1")
    compiler = shlex.split(os.environ.get("HOST_CC", "clang"))
    with tempfile.TemporaryDirectory(prefix="pldmgr-json-backend-") as temp:
        build = Path(temp)
        storage = build / "data"
        storage.mkdir()
        (build / "pldmgr.h").write_text((ROOT / "include/pldmgr.h").read_text().replace("/data/pldmgr", str(storage)))
        (build / "assets_cacert_pem.h").write_text("static const unsigned char assets_cacert_pem[] = {0};\n"
                                                  "static const unsigned int assets_cacert_pem_len = 0;\n")
        binary = build / "json_backend_tests"
        command = compiler + ["-std=c11", "-D_DEFAULT_SOURCE", "-g", "-O1", "-Wall", "-Wextra",
                              "-ffunction-sections", "-fdata-sections",
                              "-Wl,-dead_strip" if sys.platform == "darwin" else "-Wl,--gc-sections",
                              "-I" + str(build), "-Iinclude", "-pthread"]
        if not args.no_sanitize:
            command += ["-fsanitize=address,undefined", "-fno-omit-frame-pointer"]
        subprocess.run(command + ["src/json_helpers.c", "src/utils.c", "src/repository.c",
                                  "src/sources.c", "src/slot.c", "src/github_source.c", "tests/json_backend_driver.c",
                                  "-o", str(binary)], cwd=ROOT, check=True)
        checks = 0

        def run(mode, document):
            nonlocal checks
            checks += 1
            slot = build / f"slot-{checks}"
            result = subprocess.run([str(binary), mode, str(slot)], input=json.dumps(document).encode(),
                                    capture_output=True)
            if result.returncode:
                raise AssertionError(result.stderr.decode() or f"Backend driver failed: {result.returncode}")
            return json.loads(result.stdout)

        value = 'Zażółć Україна 日本語 😀 } { "quote" \\path\nnext\tline\x01'
        item = {"id": "test", "name": value, "filename": "safe.elf",
                "url": "https://example.invalid/safe.elf", "description": value,
                "release_notes": value, "checksum": "a" * 64}
        for manifest in [[item], {"payloads": [item]}, item]:
            actual = run("R", manifest)
            assert actual["status"] == 0 and actual["count"] == 1, actual
            for field in ["name", "filename", "url", "description", "release_notes", "checksum"]:
                assert actual["items"][0][field] == item[field], (field, actual)
        exact = dict(item, release_notes="a" * 2047)
        assert run("R", [exact])["items"][0]["release_notes"] == exact["release_notes"]
        for notes in ["a" * 3000, "日" * 1000, "a" * 2043 + "😀" * 50]:
            actual = run("R", [dict(item, release_notes=notes)])["items"][0]["release_notes"]
            assert actual.endswith("...") and len(actual.encode()) <= 2047, actual
            assert notes.startswith(actual[:-3]), actual
        actual = run("R", [dict(item, description="😀" * 1000)])["items"][0]["description"]
        assert actual == "😀" * 255
        # Strict fields must not become valid-looking shortened identifiers/hashes.
        for field, content in [("name", "a" * 128), ("filename", "a" * 256),
                               ("url", "a" * 1024), ("checksum", "a" * 65), ("checksum", None)]:
            assert run("R", [dict(item, **{field: content})])["count"] == 0
        assert run("R", [dict(item, checksum="")])["count"] == 1
        # Dependencies: valid items kept in a canonical form, malformed ones
        # dropped without losing the entry, required items counted first.
        def deps(entry):
            result = run("R", [entry])
            assert result["count"] == 1, result
            text = result["items"][0]["deps"]
            return json.loads("{" + text[1:] + "}") if text else {}
        good = {"id": "ps5-mvfg-custom", "min_version": "0.10", "order": "before",
                "note": 'for the "menu" \\ 日本', "unknown": [1, {"x": 2}]}
        actual = deps(dict(item, recommends=[good], requires=[{"repo": "Owner_1/name.x", "file": "auto-*.elf"}]))
        assert actual == {"requires": [{"order": "before", "repo": "Owner_1/name.x", "file": "auto-*.elf"}],
                          "recommends": [{"order": "before", "id": "ps5-mvfg-custom", "min_version": "0.10",
                                          "note": good["note"]}]}, actual
        # The entry's own id comes from its own member even when a dependency id comes first.
        first = {"requires": [{"id": "other"}], **item}
        assert run("R", [first])["items"][0]["id"] == "test"
        bad = [{"note": "no target"}, {"id": "Upper"}, {"id": "a b"}, {"id": "x" * 128},
               {"repo": "noslash"}, {"repo": "a/b/c"}, {"repo": "o" * 40 + "/n"}, {"file": "*.elf"},
               {"repo": "o/n", "file": "dir/x.elf"}, {"id": "x", "min_version": "1 0"},
               {"id": "x", "order": "later"}, {"id": "x", "note": "line\nbreak"}, {"id": 5},
               {"id": "test"}, "string", 7, None]
        assert deps(dict(item, requires=bad)) == {}
        assert deps(dict(item, requires={"id": "x"}, recommends="x")) == {}
        many = [{"id": f"dep-{i}"} for i in range(6)]
        actual = deps(dict(item, recommends=many, requires=many[:5]))
        assert len(actual["requires"]) == 5 and len(actual["recommends"]) == 3, actual
        long_note = deps(dict(item, requires=[{"id": "x", "note": "日" * 300}]))["requires"][0]["note"]
        assert long_note == "日" * 160, len(long_note)
        assert deps(dict(item, requires=[{"id": "x", "order": "after"}]))["requires"] == [{"order": "after", "id": "x"}]
        # Conflicts: no order and no minimum version; process names: kernel names only, at most 8.
        actual = deps(dict(item, conflicts=[{"id": "ps5-mvfg-auto-mvfg120", "note": "Only one [may] run.", "order": "after",
                                             "min_version": "1"}, {"repo": "o/n", "file": "a*.elf"}, {"id": "test"}],
                           process_names=["auto-ps5-mvfg.elf", "ps5-mvfg.elf", "bad name", 5, "x" * 32] + [f"p{i}" for i in range(9)]))
        assert actual == {"conflicts": [{"id": "ps5-mvfg-auto-mvfg120", "note": "Only one [may] run."}, {"repo": "o/n", "file": "a*.elf"}],
                          "process_names": ["auto-ps5-mvfg.elf", "ps5-mvfg.elf"] + [f"p{i}" for i in range(6)]}, actual
        # Further ports: valid ones kept with a JSON-safe name; the main port, doubles, bad numbers
        # and names dropped one by one; at most 8.
        ports = [{"port": 9162, "name": "screenshots and videos"}, {"port": 9162, "name": "twice"},
                 {"port": 9161, "name": "the main port"}, {"port": 0, "name": "zero"}, {"port": 70000, "name": "high"},
                 {"port": "9163", "name": "a string"}, {"port": 9164, "name": ""}, {"port": 9165, "name": "x" * 61}, {"port": 9169, "name": "日" * 60},
                 {"port": 9166, "name": "line\nbreak"}, {"port": 9167}, {"port": 9168, "name": 'say "hi" \\ 日本'},
                 "text", 7, None]
        actual = deps(dict(item, port=9161, ports=ports))
        assert actual == {"ports": [{"port": 9162, "name": "screenshots and videos"},
                                    {"port": 9169, "name": "日" * 60},
                                    {"port": 9168, "name": 'say "hi" \\ 日本'}]}, actual
        many = [{"port": 100 + i, "name": f"p{i}"} for i in range(10)]
        assert len(deps(dict(item, ports=many))["ports"]) == 8
        assert deps(dict(item, ports={"port": 1, "name": "n"})) == {}
        # Protocols: passed on when not http (absent = http); a bad one is left out.
        actual = deps(dict(item, port=9120, port_protocol="tcp", ports=[{"port": 9115, "name": "package installer", "protocol": "tcp"},
                                                                         {"port": 9116, "name": "page", "protocol": "http"},
                                                                         {"port": 9117, "name": "odd", "protocol": "TCP"}]))
        assert actual == {"ports": [{"port": 9115, "name": "package installer", "protocol": "tcp"}, {"port": 9116, "name": "page"},
                                    {"port": 9117, "name": "odd"}], "port_protocol": "tcp"}, actual
        assert deps(dict(item, port=9180, port_protocol="http")) == {}
        assert deps(dict(item, port_protocol="tcp")) == {}, "no main port, no protocol"
        assert deps(dict(item, port=1, port_protocol="toolongprotocol")) == {}
        both = deps(dict(item, requires=[{"id": "a"}], conflicts=[{"id": "b"}]))
        assert list(both) == ["requires", "conflicts"], both
        nested = {"nested": item, "filename": "safe.elf", "url": item["url"]}
        assert run("R", [nested])["count"] == 0
        source = {"id": "custom", "name": value, "url": "https://example.invalid/source.json", "removable": True}
        actual = run("S", {"sources": [source]})
        assert actual["sources"][1] == source, actual
        meta = {"schema": 2, "kind": "repo", "filename": "safe.elf", "installed_at": "2026-10-12",
                "id": "test", "source_url": source["url"], "source_name": value,
                "name": value, "version": "1.0", "checksum": "a" * 64,
                "url": item["url"], "description": value, "author": value}
        actual = run("M", meta)
        for field, content in meta.items():
            assert actual[field] == content, (field, actual)
        local = {"schema": 2, "kind": "local", "filename": "safe.elf", "origin": "web_upload",
                 "origin_detail": value, "installed_at": "2026-10-12"}
        actual = run("M", local)
        for field, content in local.items():
            assert actual[field] == content, (field, actual)
        maximum_sources = [{"id": f"custom-{i}", "name": "\x01" * 250,
                            "url": "\x01" * 1000, "removable": True} for i in range(49)]
        actual = run("S", {"sources": maximum_sources})
        assert actual["sources"][1:] == maximum_sources
        maximum_meta = dict(meta)
        capacities = {"filename": 256, "installed_at": 64, "id": 128, "source_url": 1024,
                      "source_name": 256, "name": 256, "version": 64, "checksum": 65,
                      "last_update": 64, "url": 1024, "source": 1024, "source_direct": 1024,
                      "category": 128, "description": 1024, "author": 128, "details_url": 1024}
        maximum_meta.update({field: "\x01" * (size - 1) for field, size in capacities.items()})
        actual = run("M", maximum_meta)
        for field, content in maximum_meta.items():
            assert actual[field] == content, (field, actual)
        quoted_kind = dict(local, kind='lo"cal')
        assert run("M", quoted_kind)["kind"] == quoted_kind["kind"]
        print(f"JSON backend: {checks} real repository/source/metadata scenarios passed")


if __name__ == "__main__":
    main()
