"""Keep HA's wrapper generation and the immutable stable container pin in sync."""
import argparse
import re
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "openclaw_home"
IMAGE = "ghcr.io/openclaw/openclaw"
VERSION = r"[0-9]{4}\.[0-9]{1,2}\.[0-9]{1,2}"
DIGEST = r"sha256:[a-f0-9]{64}"


def one(pattern, data):
    matches = list(re.finditer(pattern, data, re.MULTILINE))
    if len(matches) != 1:
        raise ValueError(f"Expected exactly one match for {pattern}")
    return matches[0]


def release(version):
    if not re.fullmatch(VERSION, version):
        raise ValueError("Expected a stable YYYY.M.D image")
    return date(*map(int, version.split(".")))


def update(root, version=None, digest=None):
    docker, config, log = [root / name for name in ("Dockerfile", "config.yaml", "CHANGELOG.md")]
    image, manifest, history = [p.read_text() for p in (docker, config, log)]
    pin = one(rf"^FROM {re.escape(IMAGE)}:({VERSION})@({DIGEST})$", image)
    current, old_digest = pin.groups()
    row = one(rf'^version: "([1-9][0-9]*)\.({VERSION})(?:\.([1-9][0-9]*))?"$', manifest)
    generation, bundled, build = row.groups()
    if current != bundled:
        raise ValueError("Manifest must match the pinned container version")
    old = release(current)
    one(r"^# Changelog$", history)
    if version is None:
        return
    new = release(version)
    if not re.fullmatch(DIGEST, digest):
        raise ValueError("Invalid image index digest")
    if new < old or (new != old and digest == old_digest):
        raise ValueError("Refusing a downgrade or inconsistent container")
    if digest == old_digest:
        return
    addon = f"{generation}.{version}"
    if new == old:
        addon += f".{int(build or 1) + 1}"
    note = f"# Changelog\n\n## {addon}\n\n- Bundle OpenClaw {version} ({digest[:19]})."
    docker.write_text(image.replace(pin[0], f"FROM {IMAGE}:{version}@{digest}", 1))
    config.write_text(manifest.replace(row[0], f'version: "{addon}"', 1))
    log.write_text(history.replace("# Changelog", note, 1))
    return addon


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--image", nargs=2, metavar=("VERSION", "DIGEST"))
    args = cli.parse_args()
    result = update(ROOT, *(args.image or []))
    if result:
        print(f"addon={result}")
