import { Brand } from '@/app/ui/brand';
import {getChatGPTUser,chatGPTSignInPath} from '@/app/chatgpt-auth';
import {WatchDesk} from './watch-desk';
import './watch.css';
export const dynamic='force-dynamic';
export default async function WatchesPage(){
    const signed=Boolean(await getChatGPTUser());
    return <main className="watch-shell"><header className="watch-top"><Brand/><a href="/">Explore markets</a></header>
      <div className="watch-title"><p className="eyebrow">WATCH RESEARCH</p><h1>What did comparable watches sell for?</h1>
      <p>Build a USD valuation from completed auction sales of the same watch. You supply the lot records; Necessity checks your sample and compares the economic conditions. This tool costs no copper.</p></div>
      {signed?<WatchDesk/>:<section className="watch-box"><h2>Start with five comparable sales</h2><p>Have the original sold-lot links, dates and prices ready. Use at least two auction houses and the same watch configuration, condition and accessories.</p><a className="watch-primary" target="_top" href={chatGPTSignInPath('/watches')}>Sign in to value a watch</a></section>}
      <details className="watch-method"><summary>How the valuation works</summary><p>The primary estimate is the median of your sample, and the middle 50% of observed sales describes dispersion. The range is neither a prediction interval nor a guarantee. Auction prices include the buyer’s premium; they are not expected seller proceeds.</p><p>With at least ten eligible sales, we can also compare the median in the half of sales closest to present market conditions. We compare lagged observations of exchange rates, US labor-market stress, EU consumer expectations and news-based geopolitical risk, group related signals, and weight each group equally. We show the subset only when each series is sufficiently fresh, and the subset covers two houses. Historical values may have been revised since the sale.</p><p>The app checks source domains, dates and duplicates. It does not authenticate your watch, fetch the lot pages, or independently verify the figures or your condition grading. Private deals, unseen lots and exceptional provenance can change a valuation. We have no licensed reference-level price feed or validated watch price forecast.</p></details>
      <footer className="watch-footer"><a href="/">Return to Necessity</a></footer></main>;
}
