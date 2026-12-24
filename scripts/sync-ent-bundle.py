"""Fetch the app's pinned ENT references as inert files, or verify a previous import."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
INVENTORIES = {
    '2026-12-02': ('manifest.json', '79a140ee1be37d561b124ac2eb4a8c431907c45b74d8713d593479ed346129f8'),
    '2026-12-12': ('manifest-2026-12-12.json', '96b6cccba030973e8696d6e18f51e1088dc6b29d644cdaf2c8dd7b50509d39f1'),
    '2026-12-19': ('manifest-2026-12-19.json', 'b72a70d8b6ca8af8290009639e03062902c24e97df76c556c14a40dc5e88d783'),
}


def manifest(edition):
    filename, fingerprint = INVENTORIES[edition]
    data = (ROOT / 'public' / 'ent-bundle' / filename).read_bytes()
    if hashlib.sha256(data).hexdigest() != fingerprint:
        raise ValueError('The bundle inventory differs from the audited version.')
    return json.loads(data)


def verify(data, item):
    if len(data) != item['size'] or hashlib.sha256(data).hexdigest() != item['sha256']:
        raise ValueError(f"Size or SHA-256 mismatch: {item['path']}")
    if 'gitBlob' in item:
        blob = f'blob {len(data)}\0'.encode() + data
        if hashlib.sha1(blob).hexdigest() != item['gitBlob']:
            raise ValueError(f"Git object mismatch: {item['path']}")


def git(directory, *args):
    return subprocess.check_output(['git', '-C', str(directory), *args], timeout=180)


def export_repository(source, destination, temp):
    # A bare fetch and cat-file use neither checkout filters nor upstream code.
    temp.mkdir()
    git(temp, 'init', '--quiet', '--bare')
    git(temp, 'fetch', '--quiet', '--depth=1', '--no-tags', source['remote'], source['revision'])
    ref = git(temp, 'rev-parse', 'FETCH_HEAD').decode().strip()
    tree = git(temp, 'rev-parse', 'FETCH_HEAD^{tree}').decode().strip()
    if ref != source['revision'] or tree != source['tree']:
        raise ValueError('The fetched Git revision or root tree differs from the inventory.')
    nodes = {}
    for record in git(temp, 'ls-tree', '-r', '-z', ref).split(b'\0'):
        if record:
            header, path = record.split(b'\t', 1)
            nodes[path.decode()] = header.decode().split()
    files = source['files']
    if set(nodes) != {item['path'] for item in files}:
        raise ValueError('The file inventory differs from the pinned Git tree.')
    for item in files:
        if nodes[item['path']] != [item['mode'], 'blob', item['gitBlob']]:
            raise ValueError(f"Git file metadata differs: {item['path']}")
        data = git(temp, 'cat-file', 'blob', item['gitBlob'])
        verify(data, item)
        path = destination / item['path']
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_bytes(data)


def export_assets(release, destination):
    destination.mkdir()
    for item in release['assets']:
        # The asset-ID endpoint also works on hosts that substitute an HTML landing page.
        for url in (item['url'], item['apiUrl']):
            try:
                request = Request(url, headers={'Accept': 'application/octet-stream',
                                                'User-Agent': 'Necessity-ENT-Source-Audit'})
                with urlopen(request, timeout=35) as response:
                    data = response.read(item['size'] + 1)
                verify(data, item)
                break
            except (OSError, ValueError):
                if url == item['apiUrl']:
                    raise
        (destination / item['path']).write_bytes(data)


def repositories(inventory):
    return ('main', 'wiki', 'seri') if 'seri' in inventory else ('main', 'wiki')


def check_website(inventory):
    site = inventory['website']
    items = {item['path']: item for item in inventory['main']['files']}
    for path in site['mirrorsInMain']:
        item = items[path]
        with urlopen(site['origin'] + '/' + path, timeout=35) as response:
            verify(response.read(item['size'] + 1), item)
    print(f"Verified {len(site['mirrorsInMain'])} live website mirrors against ENT.")


def check(directory, inventory):
    for group in (*repositories(inventory), 'release'):
        items = inventory[group]['assets' if group == 'release' else 'files']
        folder = directory / group
        names = {p.relative_to(folder).as_posix() for p in folder.rglob('*') if p.is_file()}
        if names != {item['path'] for item in items}:
            raise ValueError(f'Unexpected or missing files under {group}.')
        for item in items:
            verify((folder / item['path']).read_bytes(), item)


def fetch(directory, inventory):
    if directory.exists():
        raise ValueError('Choose a new output directory. Existing files have been preserved.')
    with tempfile.TemporaryDirectory(prefix='.ent-import-', dir=directory.parent) as staging:
        temp = Path(staging)
        assembled = temp / 'verified'
        assembled.mkdir()
        for group in repositories(inventory):
            export_repository(inventory[group], assembled / group, temp / group)
        export_assets(inventory['release'], assembled / 'release')
        check(assembled, inventory)
        assembled.rename(directory)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--output', type=Path, help='new directory in an existing parent')
    mode.add_argument('--check', type=Path, help='verify saved files offline')
    parser.add_argument('--edition', choices=INVENTORIES, default='2026-12-02',
                        help='source edition to fetch or check (defaults to the sealed v6 inventory)')
    parser.add_argument('--website', action='store_true', help='also check live mirrors for the 19 December review')
    args = parser.parse_args()
    inventory = manifest(args.edition)
    if args.website and 'website' not in inventory:
        parser.error('This historical inventory does not include website checks.')
    if args.output:
        fetch(args.output.resolve(), inventory)
    else:
        check(args.check, inventory)
    if args.website:
        check_website(inventory)
    print('Verified ' + ', '.join(f"{len(inventory[k]['files'])} {k} files" for k in repositories(inventory))
          + f" and {len(inventory['release']['assets'])} release assets.")
