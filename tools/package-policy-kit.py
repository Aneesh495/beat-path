"""Deterministic offline original-level policy kit; no Git history is synthesized."""
import argparse
import gzip
import hashlib
import io
import json
from pathlib import Path
import tarfile

ROOT = Path(__file__).resolve().parents[1]
FILES = tuple(json.loads((ROOT / "tools/policy-kit-files.json").read_text()))
MANIFEST = "policy-kit-manifest.json"


def encode(value):
    return json.dumps(value, ensure_ascii=True, separators=(",", ":")).encode()


def build(destination):
    if list(FILES) != sorted(set(FILES)):
        raise ValueError("noncanonical kit file list")
    entries = []
    payload = {}
    for name in FILES:
        path = ROOT / name
        if path.resolve() != path or not path.is_file() or not path.is_relative_to(ROOT):
            raise ValueError(f"unsafe kit input: {name}")
        data = path.read_bytes()
        payload[name] = data
        entries.append([name, hashlib.sha256(data).hexdigest()])
    identity = hashlib.sha256(encode(entries)).hexdigest()
    manifest = {"format": 1, "identity": "sha256:" + identity, "entries": entries}
    payload[MANIFEST] = encode(manifest) + b"\n"
    with destination.open("xb") as raw:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as compressed:
            with tarfile.open(fileobj=compressed, mode="w", format=tarfile.USTAR_FORMAT) as archive:
                for name, data in sorted(payload.items()):
                    record = tarfile.TarInfo(name)
                    record.mode = 0o644
                    record.mtime = 0
                    record.size = len(data)
                    archive.addfile(record, io.BytesIO(data))
    print(manifest["identity"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    build(parser.parse_args().destination)
