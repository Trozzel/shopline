"""Publish only regular static files from a tested Shopline commit."""
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

REMOTE = "https://github.com/Trozzel/shopline.git"
BRANCH = "refs/heads/deploy/shopline-site"
HOST = "shopline.life-org.xyz"
STATIC = re.compile(r"(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.(?:html|css|js|svg|png|webp|mp4|vtt|txt|woff2)")


def git(repo, *args):
    return subprocess.check_output(["git", "-C", repo, *args])


def export(repo, sha, target):
    # Read blobs directly. No checkout, filters, hooks or scripts from the release.
    entries = git(repo, "ls-tree", "-rz", sha + ":marketing/public")
    for entry in entries.rstrip(b"\0").split(b"\0"):
        info, name = entry.decode().split("\t", 1)
        mode, kind, blob = info.split()
        if mode != "100644" or kind != "blob" or not STATIC.fullmatch(name):
            raise ValueError(f"Unexpected public file: {name!r}")
        path = target / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(git(repo, "cat-file", "blob", blob))
    for name in ("index.html", "site.js", "site.css"):
        if not (target / name).stat().st_size:
            raise ValueError(f"Empty {name}")


def probe(path):
    for url, file in (("/", "index.html"), ("/site.js", "site.js"), ("/site.css", "site.css")):
        body = subprocess.check_output([
            "curl", "-fsS", "--max-time", "10", "--resolve", f"{HOST}:443:127.0.0.1",
            f"https://{HOST}{url}",
        ])
        if body != (path / file).read_bytes():
            raise RuntimeError(f"Apache returned unexpected content for {url}")


def link(root, name, target):
    temp = root / ".next"
    temp.unlink(missing_ok=True)
    temp.symlink_to(target)
    temp.replace(root / name)


def publish(root, repo, sha, check=probe):
    old = os.readlink(root / "current")
    if old == sha:
        return
    release = root / sha
    if not release.exists():
        with tempfile.TemporaryDirectory(dir=root) as tmp:
            staged = Path(tmp) / "public"
            export(repo, sha, staged)
            staged.rename(release)
    link(root, "previous", old)
    link(root, "current", sha)
    try:
        check(release)
    except BaseException:
        link(root, "current", old)
        raise
    print(f"Published {sha}, previous release {old}")
    for path in root.iterdir():
        if re.fullmatch("[0-9a-f]{40}", path.name) and path.name not in (sha, old):
            shutil.rmtree(path)


def update(root):
    repo = root / "repo.git"
    if not repo.exists():
        git(root, "init", "--bare", "-q", str(repo))
    # Before the first approved release, leave the original site in place.
    ref = git(repo, "ls-remote", REMOTE, BRANCH)
    if not ref or ref.split()[0].decode() == os.readlink(root / "current"):
        return
    git(repo, "fetch", "-q", "--no-tags", REMOTE,
        "refs/heads/main:refs/heads/main", BRANCH + ":" + BRANCH)
    git(repo, "merge-base", "--is-ancestor", BRANCH, "refs/heads/main")
    sha = git(repo, "rev-parse", "--verify", BRANCH + "^{commit}").decode().strip()
    publish(root, repo, sha, probe)


if __name__ == "__main__":
    update(Path("/var/lib/shopline-site"))
