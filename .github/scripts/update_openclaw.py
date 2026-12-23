"""Advance only the bundled stable OpenClaw image and HA package revision."""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "openclaw_home"
VERSION = r"[0-9]{4}\.[0-9]{1,2}\.[0-9]{1,2}"


def single(pattern, data):
    matches = list(re.finditer(pattern, data, re.MULTILINE))
    if len(matches) != 1:
        raise ValueError(f"Expected one match for {pattern}")
    return matches[0]


def update(tag):
    docker, config, log = [ROOT / name for name in ("Dockerfile", "config.yaml", "CHANGELOG.md")]
    image, manifest, history = [path.read_text() for path in (docker, config, log)]
    current = single(r"^FROM ghcr\.io/openclaw/openclaw:(" + VERSION + r")$", image)[1]
    revision = single(r'^version: "([0-9]+\.[0-9]+\.)([0-9]+)"$', manifest)
    single(r"^# Changelog$", history)
    if tag == "--check":
        return
    if not re.fullmatch("v" + VERSION, tag):
        raise ValueError("Expected a stable vYYYY.M.D release")
    version = tag[1:]
    if tuple(map(int, version.split("."))) <= tuple(map(int, current.split("."))):
        return
    addon = revision[1] + str(int(revision[2]) + 1)
    note = f"# Changelog\n\n## {addon}\n\n- Bundle OpenClaw {version}."
    docker.write_text(image.replace("openclaw:" + current, "openclaw:" + version, 1))
    config.write_text(manifest.replace(revision[0], f'version: "{addon}"', 1))
    log.write_text(history.replace("# Changelog", note, 1))
    print(f"version={version}")


if __name__ == "__main__":
    update(sys.argv[1])
