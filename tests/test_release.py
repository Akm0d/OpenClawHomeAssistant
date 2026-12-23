import importlib.util
import shutil
import tempfile
import unittest
from pathlib import Path

from awesomeversion import AwesomeVersion

repo = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("release", repo / ".github/scripts/update_openclaw.py")
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        for path in ("Dockerfile", "config.yaml", "CHANGELOG.md"):
            shutil.copy(repo / "openclaw_home" / path, self.root)
        self.docker = self.root / "Dockerfile"
        self.config = self.root / "config.yaml"
        self.docker.write_text(f"FROM {release.IMAGE}:2026.9.9@sha256:{'a'*64}\n")
        self.config.write_text('version: "3007.2026.9.9"\n')

    def test_release_and_rebuild(self):
        def advance(tag, char):
            return release.update(self.root, tag, "sha256:" + char * 64)
        self.assertIsNone(advance("2026.9.9", "a"))
        self.assertEqual(advance("2026.9.9", "b"), "3007.2026.9.9.2")
        self.assertEqual(advance("2026.9.9", "c"), "3007.2026.9.9.3")
        self.assertEqual(advance("2026.10.1", "d"), "3007.2026.10.1")
        self.assertIsNone(advance("2026.10.1", "d"))
        self.assertEqual((self.root / "CHANGELOG.md").read_text().count("## 3007.2026.10.1\n"), 1)
        release.update(self.root)

    def test_reject_bad_input(self):
        for version in ("2026.9.8", "2026.9.11-beta", "2026.13.1", "latest"):
            with self.assertRaises(ValueError):
                release.update(self.root, version, "sha256:" + "b"*64)
        with self.assertRaises(ValueError):
            release.update(self.root, "2026.9.12", "invalid")
        self.config.write_text('version: "3007.2026.9.8"\n')
        with self.assertRaises(ValueError):
            release.update(self.root)

    def test_supervisor_ordering(self):
        versions = ["1.0.0", "3000.2026.9.9", "3000.2026.9.9.2",
                    "3000.2026.10.1", "3000.2027.1.1", "3001.2027.1.1"]
        for a, b in zip(versions, versions[1:]):
            self.assertLess(AwesomeVersion(a), AwesomeVersion(b))
