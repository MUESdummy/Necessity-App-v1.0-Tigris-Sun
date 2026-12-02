import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarBoundary, calendarWindow, monthlyTarget, nextWeek, priceMaturity, projectedPriceMaturity, priceWindow, selectedPriceWindow} from '../lib/core/forecast-window.ts';
const at=Date.parse;
const now=at('2026-11-29T19:00:00Z');

test('the seven full days start tomorrow and end at the next midnight, including at year-end',()=>{
    assert.deepEqual(nextWeek(at('2026-12-27T23:58Z')), {start:'2026-12-28',end:'2027-01-03'});
    assert.equal(calendarBoundary('2027-01-03','UTC'),at('2027-01-04T00:00Z'));
    assert.match(calendarWindow('2027-01-03','UTC').time,/Monday, 4 January 2027.*00:00.*UTC/);
});

test('weather windows follow the place at issue and the actual UTC offset at the end',()=>{
    assert.equal(nextWeek(at('2026-11-29T19:00Z'),'Australia/Sydney').end,'2026-12-07');
    assert.equal(calendarBoundary('2026-03-08','America/Chicago'),at('2026-03-09T05:00Z'));
    assert.equal(calendarBoundary('2026-11-01','America/Chicago'),at('2026-11-02T06:00Z'));
    assert.equal(calendarBoundary('2026-04-23','Africa/Cairo'),at('2026-04-23T22:00Z'));
    assert.match(calendarWindow('2026-04-23','Africa/Cairo').time,/Friday, 24 April 2026.*01:00.*Africa\/Cairo/);
});

test('the next complete month handles rollover and leap day',()=>{
    assert.equal(monthlyTarget(at('2027-12-31T23:59Z')).end,'2028-01-31');
    assert.equal(monthlyTarget(at('2028-01-01T00:00Z')).end,'2028-02-29');
});

test('listing and 24-hour asset calendars agree with fixed quote maturity across weekends and closures',()=>{
    // The reference US session is Friday 27 November. The fifteenth subsequent session is Friday 18 December.
    const cutoff=at('2026-12-19T00:00Z');
    assert.equal(projectedPriceMaturity('SPY',now),cutoff);
    assert.equal(priceMaturity('SPY',at('2026-11-28T00:00Z')),cutoff);
    assert.equal(priceMaturity('SPY',at('2026-11-28T00:00Z'),12),at('2026-12-16T00:00Z'));
    assert.match(priceWindow('SPY',cutoff).detail,/Friday, 18 December 2026/);
    assert.match(priceWindow('SPY',cutoff).time,/Saturday, 19 December 2026.*03:00.*Mecca/);
    assert.equal(projectedPriceMaturity('BTC',now),at('2026-12-14T00:00Z'));
    // Fifteen Hong Kong sessions from Dec 22 exclude the local Christmas and New Year closures.
    assert.equal(projectedPriceMaturity('2800.HK',at('2026-12-23T12:00Z')),at('2027-01-15T00:00Z'));
    assert.throws(()=>projectedPriceMaturity('SPY',at('2034-11-10T00:00Z')),/calendar/);
});

test('the published ephemeris gives the same fourth phase used for issuance, even offline',async()=>{
    const {runSky}=await import('../lib/server/sky-data.ts');
    const {publishedPhases}=await import('../lib/core/lunar-calendar.ts');
    const phases=publishedPhases(new Date(now));
    assert.equal(phases[3].at,'2026-12-24T01:28:00.000Z');
    assert.equal(publishedPhases(new Date(phases[0].at))[3].at,'2026-12-30T18:59:00.000Z');
    const calendar=await import('../lib/core/lunar-calendar-2026-2030.json',{with:{type:'json'}});
    assert.equal(calendar.default.source,'https://eclipse.gsfc.nasa.gov/phase/phases2001.html');
    assert.equal(new Set(calendar.default.times).size,calendar.default.times.length);
    assert.equal(publishedPhases(new Date('2031-11-01T00:00:00Z')),null);
    await assert.rejects(runSky('moon',new Date('2031-11-01T00:00:00Z'),async()=>new Response('',{status:503})),/Observatory unavailable/);
});

test('the selected market follows the locked quote until expiry and then projects the next day',()=>{
    const expiresAt=at('2026-11-30T00:00Z');
    const quote={expiresAt,maturesAt:at('2026-12-11T00:00Z')};
    assert.match(selectedPriceWindow('BTC',expiresAt-1000).label,/^Expected/);
    assert.match(selectedPriceWindow('BTC',expiresAt-1,quote).label,/^Quoted/);
    assert.equal(selectedPriceWindow('BTC',expiresAt-1,quote).at,quote.maturesAt);
    const current=selectedPriceWindow('BTC',expiresAt,quote);
    assert.match(current.label,/^Expected/);
    assert.equal(current.at,at('2026-12-15T00:00Z'));
    assert.equal(priceWindow('BTC',quote.maturesAt).at,quote.maturesAt);
});
