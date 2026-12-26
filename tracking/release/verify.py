"""Reconstruct the public v54 Git commit from the reconciled checkout without writing to it."""
import argparse
import os
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def verify(root, destination=None, archive=None):
    raw = (HERE / 'necessity-54.json').read_bytes()
    require(sha(raw) == '8378af722644c48a2c74e933954849b58e0f3a5a51012077ac912217fd53a5a8', 'release record changed')
    manifest = json.loads(raw)
    if archive:
        require(sha(archive.read_bytes()) == manifest['portable_zip_sha256'], 'ZIP changed')
    entries = manifest['export']
    require(len(entries) == len(set(x[0] for x in entries)) == 550, 'path count changed')
    with tempfile.TemporaryDirectory() as d:
        out = Path(d) if destination is None else destination.resolve()
        require(not out.is_relative_to(root.resolve()), 'destination must lie outside the source')
        if destination is not None:
            out.mkdir(mode=0o700)
        def git(*args, raw=None):
            env = dict(PATH=os.environ['PATH'], HOME=d, GIT_CONFIG_NOSYSTEM='1',
                       GIT_CONFIG_GLOBAL=os.devnull, GIT_NO_REPLACE_OBJECTS='1')
            return subprocess.check_output(['git','-C',out,*args],input=raw,env=env).decode().strip()
        git('init','-q','--template=','--object-format=sha1','-b','main')
        for name,mode,digest in entries:
            path = Path(name)
            require(not path.is_absolute() and '..' not in path.parts and '.git' not in path.parts, name)
            require(mode in ('100644','100755'), name)
            src = root / manifest['versioned_path'].get(name,name)
            require(src.resolve().is_relative_to(root.resolve()) and src.is_file() and not src.is_symlink(), name)
            content = (manifest['overlays'][name].encode('utf8') if name in manifest['overlays']
                       else src.read_bytes())
            if name == 'scripts/package-source.py':
                # The v54 packager predates the public sitemap. Reverse only that insertion.
                addition = b'    "public/sitemap.xml",\n'
                require(content.count(addition) == 1, 'unexpected sitemap export line')
                content = content.replace(addition, b'', 1)
            if name in manifest['rewritten_imports']:
                require(content.count(b'shipping-publication-2026-12-19.json') == 1, name)
                content = content.replace(b'shipping-publication-2026-12-19.json',b'shipping-publication.json')
            require(sha(content) == digest, 'source mismatch at '+name)
            f = out / path
            f.parent.mkdir(exist_ok=True,parents=True)
            f.write_bytes(content)
            f.chmod(int(mode[-3:],8))
        git('-c','core.autocrlf=false','-c','core.filemode=true','add','-f','--','.')
        tree = git('write-tree')
        body = manifest['portable_commit_body']
        require(body.splitlines()[0] == 'tree '+tree, 'portable tree changed')
        commit = git('hash-object','-w','-t','commit','--stdin',raw=body.encode())
        require(commit == manifest['portable_commit'], 'portable commit changed')
        git('update-ref','refs/heads/main',commit,'0'*40)
        git('fsck','--full','--strict')
        print('Verified 550 portable paths, modes and Git root',commit)

if __name__ == '__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--restore',type=Path,help='new empty-path checkout to retain')
    p.add_argument('--zip',type=Path,help='also check exact deployed download')
    a=p.parse_args()
    verify(ROOT,a.restore,a.zip)
