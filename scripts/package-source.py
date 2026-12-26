"""Create the redistributable application source from the current build inputs."""
from __future__ import annotations

import gzip
import hashlib
import os
import re
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public/source/necessity-source.zip"
BUNDLE = OUTPUT.with_suffix(".bundle")
DIRECTORIES = {"app", "build", "components", "db", "docs", "drizzle", "hooks", "lib", "public", "scripts", "tests", "vendor"}
ROOT_FILES = {
    "public/sitemap.xml",
    ".github/workflows/checks.yml", ".github/workflows/copper-email.yml", ".github/workflows/weather-data.yml", ".env.example", ".gitignore", ".npmrc", "LICENSE", "README.md", "cloudflare-env.d.ts", "components.json",
    "drizzle.config.ts", "eslint.config.mjs", "next.config.ts", "package.json", "pnpm-lock.yaml",
    "pnpm-workspace.yaml", "postcss.config.mjs", "tsconfig.json", "vite.config.ts",
}
TEXT_EXTENSIONS = {".cjs", ".css", ".js", ".json", ".md", ".mjs", ".py", ".sh", ".sql", ".svg", ".ts", ".tsx", ".txt", ".LICENSE"}
MARKET_AUDIT_ARCHIVE = re.compile(r"public/validation/market-(?:origins|horizon-pairs)-\d{4}-\d{2}-\d{2}\.csv\.gz")
FONT = "public/fonts/DejaVuSans.ttf"
FORBIDDEN_CONTENT = re.compile(
    rb"appg(?:prj|ver|dep)_[0-9a-f]{24,}|-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|"
    rb"(?:github_pat_|gh[pousr]_)[a-zA-Z0-9_]{25,}|(?:sk-proj-|sk-live-|sk_live_|re_)[a-zA-Z0-9_]{28,}|"
    rb"https?://[^/\s:]+:[^/\s@]+@[^/\s]+", re.I,
)
BINDINGS = b'{\n  "d1": "DB",\n  "r2": null\n}\n'
NOTES = """# Public application source

The ZIP and Git bundle contain the same portable source, including the forecast engine, API routes, wallet and settlement logic, data adapters, migrations, tests, and dependency lockfile. A build normalizes archive and commit dates for reproducibility. For setup, test commands, and runtime requirements see docs/DEMO_OPERATIONS.md.

The bundle contains a single root commit on main. To create a checkout, download necessity-source.bundle and run:

    git clone --branch main necessity-source.bundle necessity
    git -C necessity fsck --full

The release builder excludes hosted accounts, customer forecasts, environment secrets, caches, and deployment-specific configuration. Portable binding names live in config/bindings.json. See LICENSE and the adjacent notices for third-party assets.
""".encode()


def public_files() -> dict[str, tuple[bytes, int]]:
    entries = {}
    files = [ROOT / path for path in ROOT_FILES]
    for folder in DIRECTORIES:
        base = ROOT / folder
        if not base.is_dir() or base.is_symlink():
            raise ValueError(f"Missing or symlinked source directory: {folder}")
        for directory, children, names in os.walk(base, followlinks=False):
            current = Path(directory)
            children[:] = [child for child in children if child not in {"node_modules", "source", "__pycache__", "dist", "coverage"} and not child.startswith(".") and not (current / child).is_symlink()]
            for name in names:
                p = current / name
                rel = p.relative_to(ROOT).as_posix()
                if not name.startswith(".") and (p.suffix in TEXT_EXTENSIONS or rel == FONT or MARKET_AUDIT_ARCHIVE.fullmatch(rel)):
                    files.append(p)
    for path in files:
        rel = path.relative_to(ROOT).as_posix()
        if not path.is_file() or path.is_symlink():
            raise ValueError(f"Missing or symlinked source file: {rel}")
        data = path.read_bytes()
        if rel == "vite.config.ts":
            data = data.replace(b'"./.openai/hosting.json"', b'"./config/bindings.json"')
            if b'"./config/bindings.json"' not in data or b".openai/hosting.json" in data:
                raise ValueError("Unknown Vite bindings import")
        if rel == "build/sites-vite-plugin.ts":
            # The build copies the same binding manifest into the Worker output.
            data = data.replace(b'resolve(root, ".openai", "hosting.json")', b'resolve(root, "config", "bindings.json")')
            if b'resolve(root, "config", "bindings.json")' not in data:
                raise ValueError("Unknown build plugin bindings path")
        if rel == ".gitignore" and b"/.openai/" not in data:
            data += b"\n# Keep linked deployment identity and generated files private.\n/.openai/\n*.tsbuildinfo\n"
        if rel == ".env.example":
            for line in data.decode().splitlines():
                if line.strip() and not line.lstrip().startswith("#") and not re.fullmatch(r"[A-Z][A-Z0-9_]*=", line.strip()):
                    raise ValueError("Only blank variable examples may be distributed")
        if rel != FONT:
            plaintext = gzip.decompress(data) if MARKET_AUDIT_ARCHIVE.fullmatch(rel) else data
            plaintext.decode("utf-8")
            if FORBIDDEN_CONTENT.search(plaintext):
                raise ValueError(f"Potential private data in public release: {rel}")
        entries[rel] = (data, 0o755 if path.stat().st_mode & 0o111 else 0o644)
    entries["config/bindings.json"] = (BINDINGS, 0o644)
    entries["PUBLIC_SOURCE.md"] = (NOTES, 0o644)
    return entries


def write_bundle(entries: dict[str, tuple[bytes, int]]) -> None:
    # Build a new one-commit repository from the exact archive entries. Copying the
    # deployment repository would carry its historical configuration and identity.
    with tempfile.TemporaryDirectory(dir=BUNDLE.parent) as staging:
        source = Path(staging) / "source"
        source.mkdir()
        for path, (data, mode) in entries.items():
            target = source / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            target.chmod(mode)

        env = {
            "PATH": os.environ["PATH"],
            "HOME": staging, "GIT_CONFIG_NOSYSTEM": "1", "GIT_TERMINAL_PROMPT": "0",
            "GIT_AUTHOR_NAME": "Necessity release builder", "GIT_COMMITTER_NAME": "Necessity release builder",
            "GIT_AUTHOR_EMAIL": "release@localhost.invalid", "GIT_COMMITTER_EMAIL": "release@localhost.invalid",
            "GIT_AUTHOR_DATE": "1980-01-01T00:00:00Z", "GIT_COMMITTER_DATE": "1980-01-01T00:00:00Z",
        }
        def git(*args: str) -> None:
            subprocess.run(["git", *args], cwd=source, env=env, check=True, stdout=subprocess.DEVNULL)

        git("init", "-q", "-b", "main")
        git("add", "--force", "--", ".")
        git("commit", "-q", "-m", "Portable Necessity application source")
        staged = Path(staging) / BUNDLE.name
        git("bundle", "create", str(staged), "refs/heads/main", "HEAD")
        staged.chmod(0o644)
        staged.replace(BUNDLE)


def package() -> None:
    entries = public_files()
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=OUTPUT.parent, prefix=".release-", delete=False) as staged:
        name = Path(staged.name)
    try:
        with ZipFile(name, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
            for path, (data, mode) in sorted(entries.items()):
                info = ZipInfo(f"necessity/{path}", date_time=(1980, 1, 1, 0, 0, 0))
                info.compress_type = ZIP_DEFLATED
                info.create_system = 3
                info.external_attr = (0o100000 | mode) << 16
                archive.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
        name.chmod(0o644)
        name.replace(OUTPUT)
    finally:
        name.unlink(missing_ok=True)
    write_bundle(entries)
    print(f"Public source: {len(entries)} files, SHA-256 {hashlib.sha256(OUTPUT.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    package()
