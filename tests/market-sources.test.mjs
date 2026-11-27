import test from 'node:test';
import assert from 'node:assert/strict';
import { attentionPoints, marketLenses, transactionPoints } from '../lib/core/market-sources.ts';

test('ETH has two own-asset feeds and SOL explicitly identifies its broader activity proxy', () => {
    const ethereum = marketLenses('ETH');
    assert.equal(ethereum.find(l => l.activityAsset).activityAsset, 'eth');
    assert.equal(ethereum.find(l => l.attentionArticle).attentionArticle, 'Ethereum');
    const solana = marketLenses('SOL');
    assert.equal(solana.find(l => l.activityAsset).id, 'btc-market-transactions');
    assert.match(solana.find(l => l.activityAsset).interpretation, /broad crypto-market/);
    assert.equal(solana.find(l => l.attentionArticle).attentionArticle, 'Solana_(blockchain_platform)');
    const token = marketLenses('GRT');
    assert.equal(token.find(l => l.attentionArticle).id, 'btc-market-attention');
    assert.notEqual(token.find(l => l.activityAsset).id, marketLenses('BTC').find(l => l.activityAsset).id);
    for (const lenses of [ethereum,solana,token]) assert.equal(new Set(lenses.map(l => l.domain)).size, 17);
});

test('network and pageview responses must match the requested identity and daily bucket', () => {
    const at = Date.UTC(2026,10,22);
    const tx = {asset:'eth', time:'2026-11-22T00:00:00.000000000Z', TxCnt:'1646141'};
    assert.deepEqual(transactionPoints({data:[tx]},'eth'),[{at,value:1646141}]);
    assert.deepEqual(transactionPoints({data:[{...tx,TxCnt:null}]},'eth'),[]);
    for (const change of [{asset:'btc'},{time:'2026-11-22T12:00:00Z'},{TxCnt:''},{TxCnt:-1}])
        assert.throws(() => transactionPoints({data:[{...tx,...change}]},'eth'));
    const view = {article:'Ethereum',project:'en.wikipedia',granularity:'daily',agent:'user',access:'all-access',timestamp:'2026112200',views:575};
    assert.deepEqual(attentionPoints({items:[view]},'Ethereum'),[{at,value:575}]);
    for (const change of [{article:'Bitcoin'},{project:'de.wikipedia'},{agent:'all-agents'},{timestamp:'2026023000'},{views:null}])
        assert.throws(() => attentionPoints({items:[{...view,...change}]},'Ethereum'));
});
