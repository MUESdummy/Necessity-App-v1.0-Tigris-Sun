import { gmtPepsiSales } from './watch-sales.ts';

// Curated references are completed primary-source sales, not live guide prices.
export const archiveRevision = '2026-11-27.2';
export const categories = {coins:'Dated coins', cards:'Trading cards', games:'Vintage games', watches:'Ultra-luxury watches'} as const;
export type Category = keyof typeof categories;
export type Sale = {date:string; usd:number; source:string; lot:string; origin:'archive'|'user'; sourceNote?:string;resultSource?:string;priceBasis?:'winning-bid'};
export type Collectible = {id:string; category:Category; title:string; specification:string; maker?:string; priceBasis?:'winning-bid'; sales:Sale[]};
const archive = (date:string,usd:number,lot:string,source:string):Sale => ({date,usd,lot,source,origin:'archive'});
const morganTable = (date:string,usd:number,lot:string):Sale => ({
    ...archive(date,usd,lot,morgan),sourceNote:'Heritage’s Previous Prices from Heritage Auctions table, identified by auction and lot. PCGS MS65, no CAC recorded. Holder, toning and special provenance are unconfirmed.',
});
const ebayGame = (date:string,usd:number,id:string,note:string):Sale=>({
    ...archive(date,usd,'ebay-'+id,'https://www.ebay.com/itm/'+id),sourceNote:note,
});
const morgan = 'https://coins.ha.com/itm/morgan-dollars/1881-s-1-ms65-pcgs-cdn-160-whsle-bid-for-ngc-pcgs-ms65-mintage-12-760-000/a/63358-92198.s';
const card = 'https://comics.ha.com/itm/memorabilia/trading-cards/pokemon-charizard-4-unlimited-base-set-psa-trading-card-game-nm-mt-8-wizards-of-the-coast-1999-rare-holo/a/';
const game = 'https://comics.ha.com/itm/video-games/nintendo/super-mario-bros-3-wata-94-a-sealed-oval-soq-r-bros-right-later-production-nes-nintendo-1990-usa/a/';
const item = (id:string,category:Category,title:string,specification:string,sales:Sale[]=[]):Collectible => ({id,category,title,specification,sales});
const watch = (id:string,maker:string,title:string,specification:string,sales:Sale[]=[]):Collectible =>
    ({...item(id,'watches',title,specification,sales),maker});
export const catalog:Collectible[] = [
    item('morgan-1881s','coins','1881-S Morgan silver dollar','United States · San Francisco · PCGS MS65, no CAC designation recorded. Toning, eye appeal and holder differences can affect individual lots.',[
        archive('2026-06-29',149,'63358-92198',morgan),morganTable('2026-09-30',183,'132639-29237'),
        morganTable('2026-10-07',176.9,'132640-21326'),morganTable('2026-10-07',183,'132640-21325'),
        morganTable('2026-10-14',189.1,'132641-23359'),morganTable('2026-10-14',195.2,'132641-23361'),
    ]),
    item('peace-1921','coins','1921 Peace silver dollar','United States · Philadelphia high relief · PCGS MS64, ordinary non-CAC holder, untoned.'),
    item('sovereign-1911','coins','1911 George V sovereign','Great Britain · London mint · PCGS MS63, regular strike, unmounted.'),
    item('charizard-8','cards','Charizard · Pokémon Base Set #4/102','1999 English Unlimited holographic · PSA 8. Exclude shadowless, first edition and other languages.',[
        archive('2026-01-14',937.50,'332602-57081',card+'332602-57081.s'),archive('2026-01-21',937.50,'332603-58049',card+'332603-58049.s'),
        archive('2026-01-28',843.75,'332604-59051',card+'332604-59051.s'),archive('2026-02-04',3500,'332605-56080',card+'332605-56080.s'),
        archive('2026-03-04',2750,'332609-56040',card+'332609-56040.s'),archive('2026-09-30',1625,'332639-60029',card+'332639-60029.s'),
    ]),
    item('jordan-fleer','cards','Michael Jordan · 1986 Fleer #57','1986–87 Fleer basketball · English original, PSA 8, no qualifiers or autograph.'),
    item('blue-eyes','cards','Blue-Eyes White Dragon · LOB-001','Yu-Gi-Oh! · North American English 1st Edition 2002 · PSA 9, original Legend of Blue Eyes White Dragon printing.'),
    item('mario-3','games','Super Mario Bros. 3 · NES','1990 USA · sealed Wata 9.4 A+ · later production, oval R seal, “Bros.” right.',[
        archive('2025-01-09',4250,'44278-79036',game+'44278-79036.s'),archive('2025-01-14',3750,'312502-67011',game+'312502-67011.s'),
        archive('2026-01-22',2625,'44343-79035',game+'44343-79035.s'),
    ]),
    item('zelda-oot','games','The Legend of Zelda: Ocarina of Time · N64','1998 USA collector’s edition · gold cartridge with matching original gold box and manual, clean working condition.'),
    item('pokemon-red','games','Pokémon Red Version · Game Boy','North American Game Boy cartridge only, seller-rated Good on eBay. Excludes reproductions, bundles, hidden offers and broken items. Battery service varies; authenticity is seller-reported.',[
        ebayGame('2026-09-18',49.99,'318298526250','Seller-rated Good; cartridge only, tested working.'),
        ebayGame('2026-09-19',84.99,'206565547100','Seller-rated Good; replacement save battery.'),
        ebayGame('2026-09-25',55,'168718066252','Seller-rated Good; DMG-APAE-USA.'),
        ebayGame('2026-10-10',69,'327364239192','Seller-rated Good; tested gameplay and save function.'),
    ]),
    watch('daytona-126500','Rolex','Cosmograph Daytona 126500LN','White dial, steel Oyster bracelet, unworn, original box and guarantee.',[
        archive('2024-12-08',40640,'NY080424-106','https://www.phillips.com/detail/rolex/210140'),
    ]),
    {...watch('gmt-126710','Rolex','GMT-Master II 126710BLRO-0001','Pepsi bezel, steel Jubilee bracelet, minor case and bracelet wear, original box and guarantee.',gmtPepsiSales),priceBasis:'winning-bid'},
    watch('nautilus-5711','Patek Philippe','Nautilus 5711/1A-010','Blue dial, steel, cal. 26-330 SC, very good, original box and papers.'),
    watch('aquanaut-5167','Patek Philippe','Aquanaut 5167A-001','Black dial, steel, black composite strap, very good, original box and papers.'),
    watch('royal-oak-15202','Audemars Piguet','Royal Oak Jumbo 15202ST.OO.1240ST.01','Blue dial, steel, post-2012 configuration, very good, original box and papers.'),
    watch('royal-oak-15500','Audemars Piguet','Royal Oak 15500ST.OO.1220ST.01','Blue dial, steel, 41 mm, very good, original box and papers.'),
    watch('overseas-4500','Vacheron Constantin','Overseas 4500V/110A-B128','Blue dial, steel bracelet and both original straps, very good, original box and papers.'),
    watch('historical-82035','Vacheron Constantin','Historiques American 1921 82035/000R-9359','Pink gold, silvered dial, 40 mm, very good, original box and papers.'),
    watch('lange-101032','A. Lange & Söhne','Lange 1 101.032','Pink gold, silver dial, original buckle, very good, original box and papers.'),
    watch('lange-1815','A. Lange & Söhne','1815 235.026','White gold, silver dial, original buckle, very good, original box and papers.'),
];
