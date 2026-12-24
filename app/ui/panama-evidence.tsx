import alignment from '@/public/ent-bundle/market-application-v3.json';

export function PanamaEvidence(){
    const p=alignment.findings.panama;
    return <details className="research-detail">
        <summary>What did Panama’s booking limits change?</summary>
        <p>The live estimate uses recorded crossings. A separate historical study tested what booking schedules could add. Across {p.weeks} weeks, the four-week average missed by {p.fourWeekMae.toFixed(2)} crossings per week. Adjusting for slots reduced that to {p.slotMae.toFixed(2)}. Adding the persistence rule gave {p.persistenceMae.toFixed(2)}.</p>
        <p>Only {p.covered} weeks had full schedule data. The slot adjustment helped in {p.wins} weeks, hurt in {p.losses} and tied in {p.ties}. Leaving out the two strongest weeks reduced its relative gain from {p.relativeGainPct.toFixed(2)}% to {p.omitBestTwoPct.toFixed(2)}%. {p.limitation} <a href={alignment.sources.panama.url}>Panama study data</a></p>
    </details>;
}
