import test from 'node:test';
import assert from 'node:assert/strict';
import { solveGame, strategy } from '../scripts/ent-v2/strategy.mjs';

const row = { at: Date.UTC(2026, 0, 1), block: 0, close: 50, tau: 1, trend: 0, stress: 0 };

test('strict dominance holds for the entire specified incentive range', () => {
    for (const sign of [-1, 1]) {
        const result = strategy([{ ...row, stress: 3*sign, trend: -3*sign }], 1);
        assert.equal(result.regime, sign === 1 ? 'unwind' : 'wait');
        assert.equal(result.ambiguous, false);
        assert.equal(result.equilibria.length, 9);
        for (const game of result.equilibria) {
            assert.deepEqual(game.pure, [sign === 1 ? 'UU' : 'WW']);
            assert.equal(game.mixedUnwind, null);
            assert.equal(game.continuum, null);
        }
    }
});

test('coordination and crowded exits allow different equilibria at the same pressure', () => {
    const complements = solveGame(0.5, 0.53125, 0.125);
    assert.deepEqual(complements.bestResponses, { W: 'W', U: 'U' });
    assert.deepEqual(complements.pure, ['WW', 'UU']);
    assert.equal(complements.mixedUnwind, 0.25);
    const substitutes = solveGame(0.5, 0.40625, -0.125);
    assert.deepEqual(substitutes.bestResponses, { W: 'U', U: 'W' });
    assert.deepEqual(substitutes.pure, ['WU', 'UW']);
    assert.equal(substitutes.mixedUnwind, 0.75);
});

test('tie cases retain weak best responses and all continua', () => {
    const indifferent = solveGame(0.5, 0.5, 0);
    assert.deepEqual(indifferent.pure, ['WW', 'WU', 'UW', 'UU']);
    assert.equal(indifferent.continuum, 'any pair');
    assert.equal(solveGame(0.5, 0.5, -0.125).continuum, 'one waits, other arbitrary');
    assert.equal(solveGame(0.625, 0.5, -0.125).continuum, 'one unwinds, other arbitrary');
    for (const p of [0.375, 0.5]) {
        const edge = solveGame(p, 0.5, 0.125);
        assert.deepEqual(edge.pure, ['WW', 'UU']);
        assert.equal(edge.continuum, null);
        assert.equal(edge.mixedUnwind, null);
    }
});

test('all pure profiles pass the independent unilateral deviation check; interior solutions give zero gain', () => {
    for (let i = 0; i <= 64; i++) for (const cost of [0.25, 0.5, 0.75]) {
        for (const effect of [-0.125, 0, 0.125]) {
            const game = solveGame(i/64, cost, effect);
            const payoff = (me, other) => me === 'W' ? 0 : i/64 + (other === 'U' ? effect : 0) - cost;
            const optimal = (me, other) => payoff(me, other) >= payoff(me === 'W' ? 'U' : 'W', other);
            const profiles = ['WW', 'WU', 'UW', 'UU'].filter(([a,b]) => optimal(a,b) && optimal(b,a));
            assert.deepEqual(game.pure, profiles);
            const p = game.mixedUnwind;
            if (p !== null) {
                assert(p > 0 && p < 1);
                assert.equal((1-p)*payoff('U','W') + p*payoff('U','U'), 0);
            }
        }
    }
});

test('the ENT boundary is context only and does not duplicate the pressure input', () => {
    const result = strategy([row], 1);
    assert.equal(result.aboveOrAtThreshold, true);
    assert.equal(result.pressure, 0.5);
    assert.equal(result.regime, 'ambiguous');
    assert.equal(result.ambiguous, true);
    assert.deepEqual(strategy([row], 1.25), { ...result, aboveOrAtThreshold: false });
    assert.deepEqual(strategy([{ ...row, at: row.at - 86400000, trend: -3 }, row], 1), result);
});

test('invalid histories, scores and payoff parameters fail closed', () => {
    for (const history of [[], [null], [row, row], [row, { ...row, block: 1, at: row.at + 86400000 }],
        [{ ...row, at: row.at + 1 }], [{ ...row, stress: Infinity }], [{ ...row, trend: -3.1 }],
        [{ ...row, tau: NaN }], [{ ...row, close: 0 }]]) {
        assert.throws(() => strategy(history, 1), RangeError);
    }
    for (const value of [NaN, 0, -1, Infinity, '1']) assert.throws(() => strategy([row], value), RangeError);
    for (const params of [[-1,0,0],[0,1.1,0],[0,0,Infinity],[0,0,2]]) {
        assert.throws(() => solveGame(...params), RangeError);
    }
});
