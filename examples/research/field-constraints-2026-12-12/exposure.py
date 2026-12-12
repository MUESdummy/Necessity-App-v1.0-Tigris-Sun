"""Check whether calendar or geographic coverage changes interpretation of the secondary lead."""
import json
import sys
from pathlib import Path
from evaluate import scores
from forecast import replay
from project import require
from study import rounded

r = [x for x in replay()['economy'] if x['observed']]
changed = [x for x in r if x['points']['lagRaw'] != x['A']]
latest = [x for x in r if x['recent']]
require(len(r)==230 and len(latest)==92, 'tax cohort')
results = {}
for title, sample in [('covered',r), ('coveredLatest',latest), ('changedByOlderTax',changed)]:
    z = scores(sample, ('A','B','raw','persistent','lagRaw','lagPersistent'))
    z['lagRawPointWinsVsA'] = sum(x['errors']['lagRaw']['point'] < x['errors']['A']['point'] for x in sample)
    results[title] = z
out = Path(sys.argv[1]) / 'exposure.json'
out.write_text(json.dumps(rounded(results),allow_nan=False,indent=2,sort_keys=True)+'\n')
