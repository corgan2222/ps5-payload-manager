#!/usr/bin/env python3
"""Package installer (src/package.c, src/zip_reader.c) against ZIPs built here.

Covers central-directory parsing, the safety checks, stored and deflate
extraction with CRC checks, the install record file and whole app and payload
installs into temporary folders. No network: the driver's download copies a
fixture from a temporary folder.
"""
import hashlib
import json
import os
from pathlib import Path
import random
import shlex
import subprocess
import tempfile
import warnings
import zipfile

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault("ASAN_OPTIONS", "detect_leaks=1:halt_on_error=1")
os.environ.setdefault("UBSAN_OPTIONS", "halt_on_error=1:print_stacktrace=1")
checks = 0


def check(condition, message):
    global checks
    checks += 1
    assert condition, message


def make_zip(path, entries, comment=b""):
    """entries: (name, data, compress_type) tuples or (ZipInfo, data)."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # duplicate names are written on purpose
        with zipfile.ZipFile(path, "w") as z:
            for entry in entries:
                if isinstance(entry[0], zipfile.ZipInfo):
                    z.writestr(entry[0], entry[1])
                else:
                    name, data, method = entry
                    z.writestr(zipfile.ZipInfo(name) if name.endswith("/") else name, data, compress_type=method)
            z.comment = comment
    return path


def data_offset(path, name):
    with zipfile.ZipFile(path) as z:
        info = z.getinfo(name)
    raw = path.read_bytes()
    start = info.header_offset
    name_len, extra_len = int.from_bytes(raw[start + 26:start + 28], "little"), int.from_bytes(raw[start + 28:start + 30], "little")
    return start + 30 + name_len + extra_len, info.compress_size


def patched(source, target, offset, xor=0x55):
    raw = bytearray(source.read_bytes())
    raw[offset] ^= xor
    target.write_bytes(bytes(raw))
    return target


with tempfile.TemporaryDirectory(prefix="pldmgr-package-") as temp:
    build = Path(temp)
    data, homebrew, fixtures = build / "data", build / "homebrew", build / "fixtures"
    data.mkdir(); fixtures.mkdir()
    header = (ROOT / "include/pldmgr.h").read_text()
    (build / "pldmgr.h").write_text(header.replace("/data/pldmgr", str(data)))
    (build / "assets_cacert_pem.h").write_text("static const unsigned char assets_cacert_pem[] = {0};\nstatic const unsigned int assets_cacert_pem_len = 0;\n")
    flags = shlex.split(os.environ.get("HOST_CC", "clang")) + [
        "-std=c11", "-D_DEFAULT_SOURCE", "-g", "-O1", "-Wall", "-Wextra", "-fsanitize=address,undefined",
        "-fno-omit-frame-pointer", "-ffunction-sections", "-fdata-sections", "-pthread", "-I" + str(build), "-Iinclude",
        "-Ithird_party/miniz",
        '-DPACKAGE_HOMEBREW_DIR="' + str(homebrew) + '"', '-DPACKAGE_REGISTERED_DIR="' + str(build / "user_app") + '"']
    objects = []
    sources = ["slot", "sources", "repository", "json_helpers", "sha256", "utils", "config", "github_source",
               "package", "zip_reader", "../third_party/miniz/miniz_tinfl"]
    for name in sources:
        obj = build / (Path(name).name + ".o")
        extra = ["-Werror"] if name in ["package", "zip_reader"] else []
        if name == "repository":
            extra = ["-Ddownload_to_file_progress=package_unused_download_progress"]
        subprocess.run(flags + extra + ["-c", f"src/{name}.c", "-o", str(obj)], cwd=ROOT, check=True)
        objects.append(str(obj))
    binary = build / "package_tests"
    subprocess.run(flags + ["-Werror"] + objects + ["tests/package_driver.c", "-Wl,--gc-sections", "-lcurl", "-o", str(binary)], cwd=ROOT, check=True)
    env = {**os.environ, "PKG_TEST_FIXTURES": str(fixtures)}

    def run(*args):
        result = subprocess.run([str(binary), *args], capture_output=True, text=True, env=env)
        assert "ERROR: AddressSanitizer" not in result.stderr and "runtime error" not in result.stderr, result.stderr
        return result.returncode, result.stdout.strip()

    # ── Fixtures ──────────────────────────────────────────────
    rng = random.Random(5)
    noise = bytes(rng.getrandbits(8) for _ in range(200000))
    eboot = noise + b"PS5 homebrew " * 20000 + noise[:70000]
    big = (b"PS5" * 1000 + bytes(range(256))) * 1500
    param = b'{"titleId":"PPSA99575","contentVersion":"01.000.000"}'
    D, S = zipfile.ZIP_DEFLATED, zipfile.ZIP_STORED

    def app_entries(title="PPSA99575", boot=eboot):
        return [(title + "/", b"", S), (title + "/eboot.bin", boot, D),
                (title + "/sce_sys/param.json", param.replace(b"PPSA99575", title.encode()), S),
                (title + "/sce_sys/icon0.png", noise[:5000], S), (title + "/data/big.bin", big, D),
                (title + "/data/empty.txt", b"", D)]

    app = make_zip(fixtures / "app.zip", app_entries())
    app2 = make_zip(fixtures / "app2.zip", app_entries(boot=b"version two " * 5000))
    other = make_zip(fixtures / "other.zip", app_entries("PPSA22222"))
    commented = make_zip(fixtures / "commented.zip", app_entries(), comment=b"PK\x05\x06 looks like an end record")
    offset, _ = data_offset(app, "PPSA99575/sce_sys/param.json")
    crc_stored = patched(app, fixtures / "crc_stored.zip", offset + 5)
    offset, size = data_offset(app, "PPSA99575/data/big.bin")
    crc_deflate = patched(app, fixtures / "crc_deflate.zip", offset + size // 2)
    raw = bytearray(app.read_bytes())
    raw[raw.index(b"PK\x01\x02") + 8] |= 1
    (fixtures / "encrypted.zip").write_bytes(bytes(raw))
    (fixtures / "truncated.zip").write_bytes(app.read_bytes()[:len(app.read_bytes()) // 2])
    (fixtures / "random.zip").write_bytes(noise[:4096])
    link = zipfile.ZipInfo("PPSA99575/link")
    link.create_system = 3
    link.external_attr = 0o120777 << 16
    bad = {
        "traversal.zip": ([("PPSA99575/eboot.bin", b"x", D), ("PPSA99575/../evil.txt", b"x", D)], "Unsafe path"),
        "parent.zip": ([("../evil.txt", b"x", D)], "Unsafe path"),
        "absolute.zip": ([("/abs.txt", b"x", D)], "Unsafe path"),
        "backslash.zip": ([("PPSA99575\\eboot.bin", b"x", D)], "Unsafe path"),
        "dot.zip": ([("PPSA99575/./eboot.bin", b"x", D)], "Unsafe path"),
        "empty_part.zip": ([("PPSA99575//eboot.bin", b"x", D)], "Unsafe path"),
        "bzip2.zip": ([("PPSA99575/eboot.bin", b"x" * 100, zipfile.ZIP_BZIP2)], "Unsupported compression method"),
        "symlink.zip": ([(link, b"/etc/passwd")], "Symlinks and special files"),
        "duplicate.zip": ([("PPSA99575/eboot.bin", b"a", D), ("PPSA99575/eboot.bin", b"b", D)], "Duplicate file"),
    }
    for name, (entries, _) in bad.items():
        make_zip(fixtures / name, entries)
    bad.update({"encrypted.zip": (None, "Encrypted"), "truncated.zip": (None, "Not a ZIP"), "random.zip": (None, "Not a ZIP")})
    app_bad = {
        "two_apps.zip": (app_entries() + [("PPSA11111/eboot.bin", b"x", D)], "exactly one app folder"),
        "root_file.zip": (app_entries() + [("readme.txt", b"x", D)], "File outside the app folder"),
        "no_param.zip": ([e for e in app_entries() if "param.json" not in e[0]], "missing: PPSA99575/sce_sys/param.json"),
        "no_eboot.zip": ([e for e in app_entries() if "eboot" not in e[0]], "missing: PPSA99575/eboot.bin"),
        "eboot_dir.zip": ([e for e in app_entries() if "eboot" not in e[0]] + [("PPSA99575/eboot.bin/", b"", S)], "missing: PPSA99575/eboot.bin"),
        "wrong_folder.zip": (app_entries("PPSA11111"), "does not match the title ID"),
    }
    for name, (entries, _) in app_bad.items():
        make_zip(fixtures / name, entries)
    elf = b"\x7fELF" + noise[:60000]
    payloads = make_zip(fixtures / "payloads.zip", [("bin/", b"", S), ("bin/foo.elf", elf, D),
                                                     ("bin/bar.elf", b"\x7fELF bar", S), ("README.md", b"hello", D)])

    # ── Central directory ─────────────────────────────────────
    # Python's own reader trips over the fake end record in the comment;
    # the commented archive has the same entries as app.zip.
    for path, reference in [(app, app), (commented, app), (payloads, payloads)]:
        rc, out = run("index", str(path))
        with zipfile.ZipFile(reference) as z:
            expected = [f"{i.filename}\t{i.compress_type}\t{i.compress_size}\t{i.file_size}\t{i.CRC:08x}" for i in z.infolist()]
            expected.append(f"total\t{sum(i.file_size for i in z.infolist())}")
        check(rc == 0 and out.splitlines() == expected, (path.name, out))
    for name, (_, message) in bad.items():
        rc, out = run("index", str(fixtures / name))
        check(rc == 2 and message in out, (name, out))

    # ── App and payload validation ────────────────────────────
    check(run("check", str(app), "app", "PPSA99575") == (0, "ok"), "valid app rejected")
    for name, (_, message) in app_bad.items():
        rc, out = run("check", str(fixtures / name), "app", "PPSA99575")
        check(rc == 2 and message in out, (name, out))
    check(run("check", str(app), "app", "ppsa99575")[0] == 2, "lower-case title ID accepted")
    check(run("check", str(payloads), "payloads", "bin/foo.elf") == (0, "ok"), "ELF not found")
    check(run("check", str(payloads), "payloads", "bin/missing.elf")[0] == 2, "missing ELF found")
    check(run("check", str(payloads), "payloads", "bin/")[0] == 2, "directory accepted as ELF")

    # ── Extraction: stored and deflate, CRC checked ───────────
    dest = build / "extract"
    dest.mkdir()
    check(run("extract", str(app), str(dest), "PPSA99575/") == (0, "ok"), "extraction failed")
    with zipfile.ZipFile(app) as z:
        for info in z.infolist():
            target = dest / info.filename[len("PPSA99575/"):]
            if info.is_dir():
                check(target.is_dir(), info.filename)
            else:
                check(target.read_bytes() == z.read(info), info.filename)
    for name in ["crc_stored.zip", "crc_deflate.zip"]:
        dest = build / name
        dest.mkdir()
        rc, out = run("extract", str(fixtures / name), str(dest), "PPSA99575/")
        check(rc == 2 and "Damaged file in the ZIP" in out, (name, out))
    full = build / "full"
    full.mkdir()
    check(run("extract", str(payloads), str(full), "") == (0, "ok") and (full / "bin/foo.elf").read_bytes() == elf, "payload ZIP")

    # ── Requests ──────────────────────────────────────────────
    def request(**fields):
        base = {"id": "test-app", "kind": "app", "url": "https://github.com/owner/repo/releases/download/v1/app.zip",
                "sha256": hashlib.sha256(app.read_bytes()).hexdigest(), "version": "1.0", "name": "Test App",
                "title_id": "PPSA99575", "elf": None, "size": app.stat().st_size, "installed_size": 3000000,
                "description": "ignored", "elfs": []}
        base.update(fields)
        return json.dumps(base)

    for fields, expected in [
        ({}, "ok"), ({"sha256": None}, "ok"), ({"sha256": "AB" * 32}, "ok"),
        ({"url": "https://github.com/o/r/releases/download/tag%2Fx/My.App-1.0.ZIP"}, "ok"),
        ({"url": "http://github.com/owner/repo/releases/download/v1/app.zip"}, "url must be"),
        ({"url": "https://github.com.evil.example/owner/repo/releases/download/v1/app.zip"}, "url must be"),
        ({"url": "https://example.com/owner/repo/releases/download/v1/app.zip"}, "url must be"),
        ({"url": "https://github.com/owner/repo/archive/v1/app.zip"}, "url must be"),
        ({"url": "https://github.com/owner/repo/releases/download/app.zip"}, "url must be"),
        ({"url": "https://github.com/owner/repo/releases/download/v1/app.elf"}, "url must be"),
        ({"url": "https://github.com/owner/repo/releases/download/../v1/app.zip"}, "url must be"),
        ({"url": "https://github.com/owner/repo/releases/download/v1/app.zip?x=1.zip"}, "url must be"),
        ({"url": "https://github.com/owner/../releases/download/v1/app.zip"}, "url must be"),
        ({"url": "https://github.com/ow ner/repo/releases/download/v1/app.zip"}, "url must be"),
        ({"title_id": "PPSA9957"}, "title_id"), ({"title_id": "../PPSA99575"}, "title_id"), ({"title_id": None}, "title_id"),
        ({"kind": "game"}, "kind"), ({"id": ""}, "id"), ({"id": "pldmgr"}, "Payload Manager"),
        ({"sha256": "abc"}, "sha256"), ({"size": -1}, "Invalid value for size"), ({"size": "12"}, "Invalid value for size"),
        ({"size": 600 * 1024 * 1024}, "too large"), ({"replace": "yes"}, "Invalid value for replace"),
        ({"kind": "payloads", "title_id": None, "elf": "bin/foo.elf"}, "ok"),
        ({"kind": "payloads", "elf": None}, "elf must be"), ({"kind": "payloads", "elf": "/bin/foo.elf"}, "elf must be"),
        ({"kind": "payloads", "elf": "bin/../foo.elf"}, "elf must be"), ({"kind": "payloads", "elf": "bin/readme.txt"}, "elf must be"),
        ({"kind": "payloads", "elf": "bin/pldmgr.elf"}, "Payload Manager"),
    ]:
        rc, out = run("request", request(**fields))
        check((rc == 0) == (expected == "ok") and expected in out, (fields, out))
    check(run("request", "[1,2]")[1].startswith("error"), "array accepted")
    check(run("request", "{\"id\":")[1].startswith("error"), "broken JSON accepted")

    # ── Install records ───────────────────────────────────────
    check(run("records") == (0, "ok"), "record round trip")
    (data / "packages.json").unlink()

    # ── App installs ──────────────────────────────────────────
    def install(**fields):
        rc, out = run("install", request(**fields))
        return rc, json.loads(out)

    def records():
        return json.loads((data / "packages.json").read_text())

    def leftovers():
        return [p.name for p in list(homebrew.glob(".*")) + list((data / "packages").glob(".download-*"))
                + list((data / "payloads").glob(".download-*"))]

    (data / "packages").mkdir()
    (data / "packages" / ".download-stale1").write_bytes(b"old")
    rc, status = install()
    check(rc == 0 and status["state"] == "done" and status["id"] == "test-app", status)
    check(status["bytes"] == status["total"] == sum(len(e[1]) for e in app_entries()), status)
    check((homebrew / "PPSA99575/eboot.bin").read_bytes() == eboot and (homebrew / "PPSA99575/data/big.bin").read_bytes() == big, "app files")
    check((homebrew / "PPSA99575/data/empty.txt").read_bytes() == b"", "empty file")
    # Without the execute bits the PS5 refuses to start the app (0x80aa001a): every file is 0777, whatever the umask.
    modes = {p.name: p.stat().st_mode & 0o777 for p in (homebrew / "PPSA99575").rglob("*") if p.is_file()}
    check(modes and all(m == 0o777 for m in modes.values()), modes)
    check(records()["PPSA99575"]["id"] == "test-app" and records()["PPSA99575"]["version"] == "1.0", records())
    check(not leftovers(), leftovers())

    sha2 = hashlib.sha256(app2.read_bytes()).hexdigest()
    url2 = "https://github.com/owner/repo/releases/download/v2/app2.zip"
    rc, status = install(url=url2, sha256=sha2, size=app2.stat().st_size, version="2.0")
    check(rc == 0 and (homebrew / "PPSA99575/eboot.bin").read_bytes() == b"version two " * 5000, status)
    check(records()["PPSA99575"]["version"] == "2.0" and not leftovers(), records())

    for fields, message in [
        ({"sha256": "0" * 64}, "Checksum mismatch"),
        ({"size": 12}, "the catalog says 12"),
        ({"installed_size": 1 << 40}, "Not enough free space"),
        ({"url": "https://github.com/o/r/releases/download/v1/crc_deflate.zip", "sha256": None, "size": 0}, "Damaged file"),
        ({"url": "https://github.com/o/r/releases/download/v1/crc_stored.zip", "sha256": None, "size": 0}, "Damaged file"),
        ({"url": "https://github.com/o/r/releases/download/v1/two_apps.zip", "sha256": None, "size": 0}, "exactly one app folder"),
        ({"url": "https://github.com/o/r/releases/download/v1/traversal.zip", "sha256": None, "size": 0}, "Unsafe path"),
        ({"url": "https://github.com/o/r/releases/download/v1/missing.zip", "sha256": None, "size": 0}, "Download failed"),
    ]:
        rc, status = install(**fields)
        check(rc == 2 and status["state"] == "error" and message in status["message"], (fields, status))
        check((homebrew / "PPSA99575/eboot.bin").read_bytes() == b"version two " * 5000, ("installed app changed", fields))
        check(records()["PPSA99575"]["version"] == "2.0" and not leftovers(), (fields, leftovers()))

    # A swap interrupted between its renames is repaired by the next install.
    (homebrew / "PPSA99575").rename(homebrew / ".PPSA99575.old")
    rc, status = install()
    check(rc == 0 and (homebrew / "PPSA99575/eboot.bin").read_bytes() == eboot and not leftovers(), status)

    # A folder Payload Manager did not install is only replaced on request.
    (homebrew / "PPSA22222").mkdir()
    (homebrew / "PPSA22222/mine.txt").write_bytes(b"keep")
    other_request = {"url": "https://github.com/o/r/releases/download/v1/other.zip", "sha256": None,
                     "size": other.stat().st_size, "title_id": "PPSA22222", "id": "other-app"}
    rc, status = install(**other_request)
    check(rc == 2 and "not installed by Payload Manager" in status["message"], status)
    check((homebrew / "PPSA22222/mine.txt").read_bytes() == b"keep" and "PPSA22222" not in records(), "foreign folder")
    rc, status = install(**other_request, replace=True)
    check(rc == 0 and not (homebrew / "PPSA22222/mine.txt").exists() and records()["PPSA22222"]["id"] == "other-app", status)

    # ── Payload installs reuse the repository slot ────────────
    payload_request = {"kind": "payloads", "id": "test-payload", "title_id": None, "elf": "bin/foo.elf", "version": "1.2",
                       "name": "Foo", "url": "https://github.com/o/r/releases/download/v1/payloads.zip",
                       "sha256": hashlib.sha256(payloads.read_bytes()).hexdigest(), "size": payloads.stat().st_size,
                       "installed_size": 100}
    rc, status = install(**payload_request)
    slots = list((data / "payloads/repo").glob("test-payload@*"))
    check(rc == 0 and len(slots) == 1 and (slots[0] / "foo.elf").read_bytes() == elf, (status, slots))
    meta = json.loads((slots[0] / "meta.json").read_text())
    package_url = "https://corgan2222.github.io/PS5-Repository-List/json/package_all.json"
    check(meta["id"] == "test-payload" and meta["version"] == "1.2" and meta["source_url"] == package_url
          and meta["kind"] == "repo" and meta["filename"] == "foo.elf", meta)
    rc, status = install(**{**payload_request, "version": "1.3"})
    slots = list((data / "payloads/repo").glob("test-payload@*"))
    check(rc == 0 and len(slots) == 1 and json.loads((slots[0] / "meta.json").read_text())["version"] == "1.3", slots)
    rc, status = install(**{**payload_request, "elf": "bin/missing.elf"})
    check(rc == 2 and "is not in the ZIP" in status["message"] and not leftovers(), status)

    # ── Installed list and removal ────────────────────────────
    (homebrew / "PPSA33333").mkdir()
    (homebrew / "NOTANID").mkdir()
    (homebrew / "PPSA44444").write_bytes(b"a file, not an app")
    # Registered apps, also those mounted from an image elsewhere: their folder in /user/app.
    (build / "user_app" / "PPSA11453").mkdir(parents=True)
    (build / "user_app" / "CUSA09216").mkdir()
    (build / "user_app" / "notes.txt").write_bytes(b"x")
    rc, out = run("installed")
    listing = json.loads(out)
    check([a["title_id"] for a in listing["apps"]] == ["PPSA99575", "PPSA22222"], listing)
    check(listing["homebrew"] == ["PPSA22222", "PPSA33333", "PPSA99575"] and listing["free_bytes"] > 0, listing)
    check(listing["registered"] == ["CUSA09216", "PPSA11453"], listing)
    for body, expected_status, message in [
        ('{"title_id":"PPSA33333"}', 400, "not installed by Payload Manager"),
        ('{"title_id":"../PPSA9"}', 400, "title_id"), ('{}', 400, "title_id"), ('nope', 400, "title_id"),
        ('{"title_id":"PPSA99575"}', 200, None),
    ]:
        rc, out = run("remove", body)
        status_code, response = out.split(" ", 1)
        response = json.loads(response)
        check(int(status_code) == expected_status and (message is None or message in response["message"]), (body, out))
    check(not (homebrew / "PPSA99575").exists() and (homebrew / "PPSA33333").is_dir(), "removal touched the wrong folder")
    check("PPSA99575" not in records() and "PPSA22222" in records(), records())

print(f"Package installer: {checks} checks passed")
