"""Compare all locked variants using identical rows and equal weight for each series."""
import csv
from collections import defaultdict
from math import fsum
from statistics import fmean

LOSSES = ('point', 'interval')
PRIMARY = 'persistent'
CONTROLS = ('A','B')


def group(rows, key='key'):
    g = defaultdict(list)
    for r in rows:
        g[r[key]].append(r)
    return g


def scores(rows, names=None):
    g = group(rows)
    bands = group([r for r in rows if r['bands']])
    summary = dict(n=len(rows), series=len(g), periods=len(group(rows,'block')),
                   origins=len(group(rows,'origin')), intervals=sum(map(len,bands.values())),
                   intervalSeries=len(bands), scores={})
    if rows:
        for m in names or rows[0]['points']:
            summary['scores'][m] = {}
            for stat in ('point','interval','coverage','width'):
                units = g if stat == 'point' else bands
                summary['scores'][m][stat] = (fmean(fmean(r['errors'][m][stat] for r in u)
                                                    for u in units.values()) if units else None)
    return summary


def decide(full, recent, m=PRIMARY):
    def wins(table, against=CONTROLS, factor=1.):
        return all(table[m][stat] < min(table[c][stat] for c in against)*factor for stat in LOSSES)
    gains = {stat: 100*(1-full[m][stat]/min(full[c][stat] for c in CONTROLS)) for stat in LOSSES}
    cover = full[m]['coverage']
    gates = dict(lowerBoth=wins(full), coverage=cover>=.75 and cover>=full['A']['coverage']-.02,
                 latest=wins(recent))
    return dict(deltaPercentVsBetter=gains, gates=gates, promising=all(gates.values()),
                thresholdAdds=wins(full, ['raw']), twentyPercent=min(gains.values())>=20,
                lagBeatsControls=wins(full) and all(full['lagPersistent'][stat] <
                 min(full[c][stat] for c in CONTROLS) for stat in LOSSES))


def analyse(rows):
    views = {'all': rows, 'latest': [r for r in rows if r['recent']],
             'measured': [r for r in rows if r['observed']],
             'ready': [r for r in rows if r['ready']['main']],
             'active': [r for r in rows if r['active']],
             'changed': [r for r in rows if r['changed']]}
    out = {k:scores(v) for k,v in views.items()}
    out['decision'] = decide(out['all']['scores'],out['latest']['scores'])
    out['versusA'] = {}
    for measure in LOSSES:
        d = [r['errors'][PRIMARY][measure]-r['errors']['A'][measure]
             for r in rows if measure in r['errors'][PRIMARY]]
        out['versusA'][measure] = {'better':sum(v < -1e-12 for v in d),
                                  'worse':sum(v > 1e-12 for v in d),
                                  'tied':sum(abs(v)<=1e-12 for v in d)}
    return out


def write_series(panel, out):
    w = csv.writer(out, lineterminator='\n')
    w.writerow(['field','key','n','observed','ready','changed','intervals','changedWithInterval',
                'model','point','interval','coverage','width','latestPoint','latestInterval'])
    for f, rows in panel.items():
        for key, g in sorted(group(rows).items()):
            batch = scores(g)
            last = scores([r for r in g if r['recent']])
            for name, values in batch['scores'].items():
                w.writerow([f, key, len(g), sum(r['observed'] for r in g),
                            sum(r['ready']['main'] for r in g), sum(r['changed'] for r in g),
                            batch['intervals'], sum(r['changed'] and bool(r['bands']) for r in g),
                            name, *(format(v,'.12g') if v is not None else '' for v in
                            [values['point'], values['interval'], values['coverage'], values['width'],
                             last['scores'][name]['point'], last['scores'][name]['interval']])])
