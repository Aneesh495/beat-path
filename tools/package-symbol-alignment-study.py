"""Create deterministic isolated source archive for finite symbol mathematics."""

import argparse
import gzip
import io
from pathlib import Path
import tarfile

FILES = (
    "docs/symbol-alignment-study.md",
    "src/symbol-alignment.mjs",
    "study/symbol-alignment-cli.mjs",
    "test/symbol-alignment.test.mjs",
    "test/symbol-alignment-cli.test.mjs",
    "tools/package-symbol-alignment-study.py",
)


def package(destination: Path) -> None:
    root = Path(__file__).resolve().parents[1]
    with destination.open("wb") as raw:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as compressed:
            with tarfile.open(fileobj=compressed, mode="w", format=tarfile.USTAR_FORMAT) as archive:
                for name in FILES:
                    data = (root / name).read_bytes()
                    record = tarfile.TarInfo(name)
                    record.mode = 0o644
                    record.mtime = 0
                    record.size = len(data)
                    archive.addfile(record, io.BytesIO(data))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("destination", type=Path)
    package(parser.parse_args().destination)
