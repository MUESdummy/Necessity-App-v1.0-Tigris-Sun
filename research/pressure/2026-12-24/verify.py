"""Read-only replay of this edition. No web requests and no future observations needed."""
import argparse, hashlib, subprocess, sys, tempfile
from pathlib import Path
from zipfile import ZipFile

HERE=Path(__file__).resolve().parent
def run(*args):
    print('>',*args,flush=True)
    subprocess.run(list(map(str,args)),check=True,cwd=HERE)

def py(script,*args):
    run(sys.executable,'-B',script,*args)

def validate(filename):
    for line in (HERE/filename).read_text().splitlines():
        digest,rel=line.split('  ',1)
        if hashlib.sha256((HERE/rel).read_bytes()).hexdigest()!=digest:
            raise ValueError('file changed '+rel)
    print('OK',filename,flush=True)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('data',type=Path,help='pinned J08 input and ledger folder')
    parser.add_argument('--root',type=Path,default=HERE.parents[2],help='source checkout')
    parser.add_argument('--annual',type=Path,help='detached annual and daily edition')
    parser.add_argument('--december',type=Path,help='detached original December 12 study')
    parser.add_argument('--prior',action='store_true',help='also replay the original December audit offline')
    args=parser.parse_args()
    data=args.data.resolve(); root=args.root.resolve()
    edition=(args.annual or root/'research/continuity/editions/2026-12-24').resolve()
    dec=(args.december or root/'examples/research/ent-v2-2026-12-12').resolve()
    validate('FREEZE.sha256')
    validate('ANALYSIS.sha256')
    py('prospective/crypto/crypto.py','--inputs',dec)
    py('prospective/crypto/test_crypto.py')
    py('prospective/electricity/freeze.py','--inputs',edition)
    py('prospective/electricity/test_electricity.py')
    py('prospective/january/freeze.py',data)
    run('node','prospective/january/verify.mjs',data,root)
    py('challenge/january_score/test_j08.py')
    for script in ['compare','stress','uk','vintages']:
        py('challenge/lineage/'+script+'.py',edition,'prospective/crypto' if script=='vintages' else 'prospective/electricity','--check')
    py('challenge/rolling/replay.py','--inputs',edition)
    py('challenge/source_stress/rebuild.py',data)
    run('node','challenge/source_stress/verify_history.mjs',data,root)
    py('challenge/source_stress/score.py')
    py('challenge/source_stress/offsets.py',data)
    py('challenge/blocks.py')
    if args.prior:
        with tempfile.TemporaryDirectory() as tmp:
            with ZipFile(HERE/'prior/Necessity_Adversarial_Audit_2026-12-24.zip') as archive:
                if archive.testzip() is not None:raise ValueError('ZIP integrity')
                archive.extractall(tmp)
            subprocess.run([sys.executable,'-B','run.py'],cwd=Path(tmp)/'Necessity_Audit',check=True)
    print('Recorded files and historical calculations verified. Future outcomes remain separate.')

if __name__=='__main__':main()
