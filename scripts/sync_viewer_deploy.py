"""Assemble the viewer deployment repo: only what the private server runs (see viewer/deploy/README.md).

  uv run --project scripts scripts/sync_viewer_deploy.py                    # sync into deploy/viewer-site/, list changes
  uv run --project scripts scripts/sync_viewer_deploy.py --commit           # ... and commit in the deploy repo
  uv run --project scripts scripts/sync_viewer_deploy.py --commit --push    # ... and push (remote set up once by hand)

The deploy repo keeps this repo's relative layout (viewer/, scripts/, autosar/dm/), because vite.config.ts
(../autosar/dm), viewer/server/kb.ts (uv run --project scripts) and iso_kb/store.py (parents[2]) rely on it.
It is a separate git repo (deploy/ is ignored here); DEPLOY_SOURCE records the AP-DM commit it came from
and the release version. Each commit in the deploy repo is a release tagged vYYYY.MM.DD (.2, .3 … for
later releases on the same day); vite.config.ts reads the version from DEPLOY_SOURCE into the page footer.
Only figures the datasets reference are copied, from markdown/<stem>/images/ or else from images.tar.xz.
ISO PDFs are licensed copies: the deploy repo's only remote is the company Gitee repo (iso-viewer).
"""

from __future__ import annotations

import argparse
import datetime
import json
import re
import subprocess
import sys
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DEST = ROOT / "deploy/viewer-site"
DATA = ROOT / "viewer/public/data"
TEMPLATES = ROOT / "viewer/deploy"

# Sources taken from the working tree (tracked + untracked, minus .gitignore'd).
GIT_SOURCES = [
    "viewer/index.html",
    "viewer/package.json",
    "viewer/pnpm-lock.yaml",
    "viewer/tsconfig.json",
    "viewer/vite.config.ts",
    "viewer/src",
    "viewer/server",
    "viewer/public",
    "viewer/i18n/*/ISSUES.md",
    "scripts/pyproject.toml",
    "scripts/uv.lock",
    "scripts/iso_kb_serve.py",
    "scripts/iso_viewer_dataset.py",
    "scripts/iso_kb",
]
SKIP_PREFIXES = ("scripts/iso_kb/tests/",)
# template file -> path in the deploy repo
TEMPLATE_MAP = {
    "README.md": "README.md",
    "gitignore": ".gitignore",
    "gitattributes": ".gitattributes",
    "update.sh": "update.sh",
    "start.sh": "start.sh",
    "upgrade.sh": "upgrade.sh",
    "env.sh": "env.sh",
    "deploy.env.example": "deploy.env.example",
    "apdm-viewer.service": "apdm-viewer.service",
}
# Never touched in the deploy repo: git metadata, installs and build output, server runtime data and settings.
KEEP = (".git", "viewer/node_modules", "viewer/dist", "viewer/data", "scripts/.venv", "deploy.env")
IMAGE_RE = re.compile(r"images/([A-Za-z0-9_.-]+\.(?:jpe?g|png|gif|webp|svg))")
LFS_POINTER = b"version https://git-lfs"


def git(*args: str, cwd: Path = ROOT) -> str:
    return subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True, text=True, encoding="utf-8").stdout


def git_sources() -> dict[str, Path]:
    out = git("ls-files", "-z", "-c", "-o", "--exclude-standard", "--", *GIT_SOURCES)
    files: dict[str, Path] = {}
    for rel in filter(None, out.split("\0")):
        p = ROOT / rel
        if p.is_file() and not rel.startswith(SKIP_PREFIXES):
            files[rel] = p
    return files


def spec_sources() -> tuple[dict[str, Path], dict[str, bytes]]:
    """(PDFs and on-disk figures, figures read from images.tar.xz) for every spec in catalog.json."""
    files: dict[str, Path] = {}
    blobs: dict[str, bytes] = {}
    catalog = json.loads((DATA / "catalog.json").read_text(encoding="utf-8"))
    for entry in catalog["specs"]:
        sid = entry["id"]
        meta = json.loads((DATA / sid / "index.json").read_text(encoding="utf-8"))["meta"]
        pdf = ROOT / meta["pdf"]
        with pdf.open("rb") as fh:
            if fh.read(len(LFS_POINTER)) == LFS_POINTER:
                sys.exit(f"{meta['pdf']} 还是 LFS 指针，先 git lfs pull --include=\"*.pdf\"")
        files[meta["pdf"]] = pdf

        md_dir = Path(meta["markdown"]).parent.as_posix()
        names = {m for f in (DATA / sid).rglob("*.json") for m in IMAGE_RE.findall(f.read_text(encoding="utf-8"))}
        missing = set()
        for name in sorted(names):
            p = ROOT / md_dir / "images" / name
            if p.is_file():
                files[f"{md_dir}/images/{name}"] = p
            else:
                missing.add(name)
        if missing:
            blobs.update(read_from_bundle(ROOT / md_dir / "images.tar.xz", md_dir, missing))
        print(f"{sid}: PDF + {len(names)} 张插图（{len(missing)} 张取自 images.tar.xz）")
    return files, blobs


def read_from_bundle(tar_path: Path, md_dir: str, names: set[str]) -> dict[str, bytes]:
    try:
        tar = tarfile.open(tar_path, mode="r:xz")
    except (OSError, tarfile.TarError) as e:
        sys.exit(f"{len(names)} 张插图不在 images/，也读不了 {tar_path.relative_to(ROOT).as_posix()}（{e}）；"
                 "先 git lfs pull，或 uv run --project scripts scripts/unpack_markdown_images.py")
    found: dict[str, bytes] = {}
    with tar:
        for m in tar:
            name = m.name.replace("\\", "/").removeprefix("images/")
            if m.isfile() and name in names:
                found[f"{md_dir}/images/{name}"] = tar.extractfile(m).read()
    lost = names - {k.rsplit("/", 1)[1] for k in found}
    if lost:
        sys.exit(f"数据集引用的插图在 {md_dir} 下找不到：{', '.join(sorted(lost)[:5])} 等 {len(lost)} 张")
    return found


def source_stamp(sources: list[str]) -> tuple[str, bool]:
    commit = git("rev-parse", "HEAD").strip()
    dirty = bool(git("status", "--porcelain", "--", *sources).strip())
    return commit, dirty


def deploy_stamp(commit: str, dirty: bool, version: str | None) -> bytes:
    lines = [
        "# AP-DM commit this deployment was assembled from (scripts/sync_viewer_deploy.py)",
        f"commit={commit}",
        f"dirty={'yes' if dirty else 'no'}",
    ]
    if version:
        lines.append(f"version={version}")
    return ("\n".join(lines) + "\n").encode()


def current_version(dest: Path) -> str | None:
    stamp = dest / "DEPLOY_SOURCE"
    m = re.search(r"^version=(\S+)$", stamp.read_text(encoding="utf-8"), re.M) if stamp.is_file() else None
    return m[1] if m else None


def next_version(dest: Path) -> str:
    base = f"v{datetime.date.today():%Y.%m.%d}"
    taken = set(git("tag", "-l", f"{base}*", cwd=dest).split())
    n = 1
    while (tag := base if n == 1 else f"{base}.{n}") in taken:
        n += 1
    return tag


def write_if_changed(path: Path, data: bytes) -> bool:
    if path.is_file() and path.stat().st_size == len(data) and path.read_bytes() == data:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return True


def kept(rel: str) -> bool:
    return any(rel == k or rel.startswith(k + "/") for k in KEEP) or "__pycache__" in rel.split("/")


def sync(dest: Path) -> tuple[list[str], list[str], str, bool]:
    files = git_sources()
    spec_files, blobs = spec_sources()
    files.update(spec_files)
    files.update({dst: TEMPLATES / src for src, dst in TEMPLATE_MAP.items()})
    commit, dirty = source_stamp([*GIT_SOURCES, "viewer/deploy", *spec_files])

    wanted: dict[str, bytes] = {rel: p.read_bytes() for rel, p in files.items()}
    wanted.update(blobs)
    wanted["DEPLOY_SOURCE"] = deploy_stamp(commit, dirty, current_version(dest))

    changed = [rel for rel in sorted(wanted) if write_if_changed(dest / rel, wanted[rel])]
    removed = []
    for p in sorted(dest.rglob("*"), reverse=True):
        rel = p.relative_to(dest).as_posix()
        if kept(rel):
            continue
        if p.is_file() and rel not in wanted:
            p.unlink()
            removed.append(rel)
        elif p.is_dir() and not any(p.iterdir()):
            p.rmdir()
    total = sum(len(b) for b in wanted.values())
    print(f"部署文件 {len(wanted)} 个，共 {total / 2**20:.1f} MB")
    return changed, removed, commit, dirty


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--dest", type=Path, default=DEFAULT_DEST, help="deploy repo working tree (default deploy/viewer-site)")
    p.add_argument("--commit", action="store_true", help="commit the changes in the deploy repo")
    p.add_argument("--push", action="store_true", help="push after committing (implies --commit)")
    a = p.parse_args()
    dest = a.dest.resolve()
    if dest == ROOT or ROOT.is_relative_to(dest):
        sys.exit(f"--dest 不能是仓库本身或其上级：{dest}")
    dest.mkdir(parents=True, exist_ok=True)
    if not (dest / ".git").exists():
        git("init", "-b", "main", cwd=dest)
        print(f"已初始化部署仓 {dest}（还没有远端：git -C {dest} remote add origin <仓库地址>）")
    # The repo stores LF and is checked out on Linux; don't let a Windows autocrlf=true convert or warn.
    git("config", "core.autocrlf", "false", cwd=dest)
    git("config", "core.eol", "lf", cwd=dest)

    changed, removed, commit, dirty = sync(dest)
    for rel in changed:
        print(f"  M {rel}")
    for rel in removed:
        print(f"  D {rel}")
    print(f"更新 {len(changed)} 个、删除 {len(removed)} 个；来源 AP-DM {commit[:7]}{'（含未提交改动）' if dirty else ''}")
    if dirty:
        print("提示：同步的文件里有未提交改动，DEPLOY_SOURCE 记为 dirty=yes；正式部署前最好先在主仓提交。")

    if not (a.commit or a.push):
        return
    git("add", "-A", cwd=dest)
    # a Windows checkout has no exec bit to copy
    git("update-index", "--chmod=+x", "update.sh", "start.sh", "upgrade.sh", cwd=dest)
    if subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=dest).returncode == 0:
        print("部署仓没有变化，不提交。")
    else:
        version = next_version(dest)
        (dest / "DEPLOY_SOURCE").write_bytes(deploy_stamp(commit, dirty, version))
        git("add", "DEPLOY_SOURCE", cwd=dest)
        source = f"AP-DM {commit[:7]}{' (dirty)' if dirty else ''}"
        git("commit", "-q", "-m", f"Sync viewer from {source}", cwd=dest)
        git("tag", "-a", version, "-m", f"Viewer {version} from {source}", cwd=dest)
        print(f"已提交：{git('log', '-1', '--format=%h %s', cwd=dest).strip()}；版本 {version}")
    if a.push:
        r = subprocess.run(["git", "push", "--follow-tags"], cwd=dest)
        if r.returncode:
            sys.exit("push 失败；首次需要：git -C deploy/viewer-site remote add origin <地址> && git -C deploy/viewer-site push -u origin main")


if __name__ == "__main__":
    main()
