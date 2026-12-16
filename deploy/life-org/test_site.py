from pathlib import Path
import shutil
import tempfile
from unittest.mock import patch
import unittest

import update


class Website(unittest.TestCase):
    def test_release(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "current").symlink_to("original")
            repo = root / "source"
            public = Path(__file__).resolve().parents[2] / "marketing/public"
            shutil.copytree(public, repo / "marketing/public", symlinks=True)
            update.git(repo, "init", "-q", "-b", "main")
            update.git(repo, "add", "-f", "marketing/public")
            update.git(repo, "-c", "user.name=CI", "-c", "user.email=test@example.com",
                       "commit", "-qm", "test release")
            with patch.object(update, "REMOTE", str(repo)):
                update.update(root)
                self.assertEqual((root / "current").readlink(), Path("original"))
            update.git(repo, "branch", "deploy/shopline-site")
            sha = update.git(repo, "rev-parse", "HEAD").decode().strip()

            def fail(path):
                self.assertEqual((root / "current").resolve(), path.resolve())
                raise RuntimeError("unhealthy")

            with self.assertRaisesRegex(RuntimeError, "unhealthy"):
                update.publish(root, repo, sha, fail)
            self.assertEqual((root / "current").readlink(), Path("original"))
            with patch.object(update, "REMOTE", str(repo)), patch.object(update, "probe") as probe:
                update.update(root)
                probe.assert_called_once_with(root / sha)
                update.update(root)
                probe.assert_called_once()
            self.assertEqual((root / "previous").readlink(), Path("original"))
            self.assertEqual((root / "current").readlink(), Path(sha))
            update.publish(root, repo, sha, fail)  # already deployed
            for file in (root / "current").rglob("*"):
                if file.is_file():
                    source = repo / "marketing/public" / file.relative_to(root / "current")
                    self.assertEqual(file.read_bytes(), source.read_bytes())

    def test_excluded_names(self):
        for name in (".env", "../index.html", "app.php", "script.php.css", ".htaccess"):
            self.assertIsNone(update.STATIC.fullmatch(name))


if __name__ == "__main__":
    unittest.main()
