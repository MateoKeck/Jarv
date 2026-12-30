"""Exercise the launcher's early decisions without opening an app or invoking Xcode."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]


class LauncherTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / "source copy"
        for name in ("bin", "src", "ui/assets", "scripts", "launchers"):
            (self.root / name).mkdir(parents=True)
        for name in ("Launch.command", "scripts/desktop-id.sh"):
            shutil.copyfile(ROOT / name, self.root / name)
        self.asset = self.root / "ui/assets/example"
        self.asset.write_text("original")
        self.env = dict(os.environ, TEST_ARCH="arm64")
        self.env["PATH"] = str(self.root / "bin") + os.pathsep + self.env["PATH"]
        self.tool("uname", 'if [ "$1" = -m ]; then echo "$TEST_ARCH"; else echo Darwin; fi')
        self.tool("sw_vers", "echo 14.0")
        # Reject compilation even on an actual Mac.
        self.tool("xcode-select", "exit 0")
        self.tool("xcrun", '[ "$1" = --find ]')
        self.tool("swiftc", "exit 1")

    def tool(self, name, command):
        path = self.root / "bin" / name
        path.write_text("#!/bin/sh\n" + command + "\n")
        path.chmod(0o700)

    def bash(self, *args):
        return subprocess.run(
            ["bash", *args], cwd=self.root, env=self.env,
            capture_output=True, text=True, timeout=15, check=False,
        )

    def label(self):
        result = self.bash("scripts/desktop-id.sh")
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout.strip()

    def test_label_tracks_sources_and_arch_but_ignores_timestamps(self):
        before = self.label()
        self.assertRegex(before, r"^arm64 [a-f0-9]{64}$")
        self.asset.touch()
        (self.root / "ui/.DS_Store").touch()
        self.assertEqual(before, self.label())
        self.env["TEST_ARCH"] = "x86_64"
        self.assertEqual(before.replace("arm64", "x86_64"), self.label())
        self.env["TEST_ARCH"] = "arm64"
        self.asset.write_text("modified")
        self.assertNotEqual(before, self.label())

    def test_stale_and_unlabelled_builds_stay_untouched(self):
        app = self.root / "Jarv.app/Contents"
        binary = app / "MacOS/Jarv"
        binary.parent.mkdir(parents=True)
        binary.write_text("old copy")
        binary.chmod(0o700)
        stamp = app / "Resources/Jarv-build.txt"
        stamp.parent.mkdir()
        for label in (None, self.label()):
            if label:
                stamp.write_text(label)
                self.asset.write_text("changed")
            result = self.bash("Launch.command")
            self.assertEqual(result.returncode, 1)
            self.assertIn("Jarv.app was left alone", result.stderr)
            self.assertEqual(binary.read_text(), "old copy")
        # A matching label alone must never open this unsigned fixture.
        stamp.write_text(self.label())
        result = self.bash("Launch.command")
        self.assertEqual(result.returncode, 1)
        self.assertIn("Jarv.app was left alone", result.stderr)
        self.assertEqual(binary.read_text(), "old copy")

    def test_label_refuses_linked_compiler_inputs(self):
        (self.root / "src/Shared.swift").symlink_to(self.asset)
        result = self.bash("scripts/desktop-id.sh")
        self.assertEqual(result.returncode, 1)
        self.assertIn("symbolic link", result.stderr)
        self.assertEqual(result.stdout, "")

    def test_verify_with_existing_app_propagates_failure(self):
        installed = self.root / "Jarv.app"
        installed.mkdir()
        (self.root / "scripts/check.sh").write_text("exit 43\n")
        self.assertEqual(self.bash("Launch.command", "--verify").returncode, 43)
        result = self.bash("Launch.command", "--verify-all")
        self.assertEqual(result.returncode, 1)
        self.assertIn("iPhone simulator SDK", result.stderr)
        self.assertEqual(list(installed.iterdir()), [])
