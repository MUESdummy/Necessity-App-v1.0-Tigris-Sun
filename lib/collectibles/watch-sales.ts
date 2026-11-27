// Bezel's original lot pages identify each completed auction, reference, bracelet and condition.
// Each lists box and papers, an excellent dial and minor case/bracelet wear. Each auction's
// photographs show the Rolex guarantee. The linked price archive identifies the lot, date and USD
// winning bid. This series compares bids before tax, shipping, protection or payment fees.
import type { Sale } from './catalog.ts';

export const gmtPepsiSales = [
    {
        date:'2026-04-25', usd:26370, lot:'Bezel 278277', origin:'archive',
        source:'https://shop.getbezel.com/listings/278277',
        resultSource:'https://thewatchinfo.com/lot.php?id=236882', priceBasis:'winning-bid',
    },
    {
        date:'2026-05-01', usd:29000, lot:'Bezel 281432', origin:'archive',
        source:'https://shop.getbezel.com/listings/281432',
        resultSource:'https://thewatchinfo.com/lot.php?id=235981', priceBasis:'winning-bid',
    },
    {
        date:'2026-11-03', usd:23000, lot:'Bezel 372120', origin:'archive',
        source:'https://shop.getbezel.com/listings/372120',
        resultSource:'https://thewatchinfo.com/lot.php?id=213565', priceBasis:'winning-bid',
    },
    {
        date:'2026-11-21', usd:23250, lot:'Bezel 381971', origin:'archive',
        source:'https://shop.getbezel.com/listings/381971',
        resultSource:'https://thewatchinfo.com/lot.php?id=258923', priceBasis:'winning-bid',
    },
] satisfies Array<Sale & {resultSource:string; priceBasis:'winning-bid'}>;
