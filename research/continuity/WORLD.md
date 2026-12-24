# World Development Indicators · historical evidence and resumption

The [24 December 2026 receipt](raw/wdi/2026-12-24/manifest.json) identifies the
[World Bank WDI CSV edition dated 16 December 2026](https://datacatalogfiles.worldbank.org/ddh-published/0037712/DR0095335/WDI_CSV_2026_12_16.zip).
The date in the ZIP name is a release label. Retrieval was at 01:27:59 UTC on
24 December. Neither date establishes when a particular cell first became public.

The extract spans 1960–2025, 172 annual indicators, 44 countries and the
World aggregate. Of 510,840 country–indicator–year cells, **278,938 contain
numeric values and 231,902 are blank**. Each of 7,316 series has at least one
value. The remaining 424 country–indicator combinations stay in the archive as
blank vectors. Saudi Arabia has 5,728 values across 157 series. These totals
measure coverage. WDI includes modeled values, revisions, imputations, changes
of definitions and irregular surveys. An annual label does not guarantee annual
measurement or independent evidence.

## Use the archive without the network

From the repository root, use Python 3.12. No package installation is needed.

```sh
python3 research/continuity/world.py verify
python3 -m unittest discover -s research/continuity -p 'test_world.py' -v
```

For one concrete lookup in Python, print all available annual Saudi cereal
yields, their units and their source. The iterator exposes every edition. In a
forecast reconstruction also filter by the **retrieval** timestamp in each
manifest before selecting an edition. For a same-day analysis with only a
calendar date, defer use until the following day.

```python
from research.continuity import world

for s in world.series(world.ROOT):
    if s["id"] == "wdi.AG.YLD.CREL.KG.SAU":
        print(s["vintage"], s["unit"], s["source"], s["points"])
```

- The directory file is a gzip-compressed JSON object with the country metadata and a searchable inventory of **1,491 CC BY series** (including series with other periodicities). Only the 172 listed in the manifest have archived observation vectors. The other entries support discovery and give source attribution.
- Each panel is a gzip-compressed JSON object keyed by WDI indicator code. `values` maps each geography to the original CSV strings in the manifest's year order. An empty string stays missing. The adapter skips missing years, converts numbers to finite binary64 and uses 31 December solely as the period label. Keep the original strings when exact decimal comparisons matter.
- Each `metadata` object includes source organization, definitions, aggregation method, methodological limitations, World Bank topic, license, and data table and catalog titles. `footnotes` preserves applicable year, country–series and cell notes (15,647 notes in this edition). Each panel also records missing and observed cell counts. A zero remains different from a blank.
- The stable series key is `wdi.<indicator code>.<three-letter geography>`. A complete observation key includes the edition and period. WLD includes many of its component economies. Do not count it as independent confirmation. Where the app’s older WDI extracts overlap, match indicator, geography and year before comparing the editions. Record the two values and any definition change. Do not average conflicting releases into a synthetic point.

## What was selected

The panel deliberately combines major markets, Gulf economies, agricultural
and mineral producers, transit corridors and other regions. This is a research
sample with uneven coverage. The indicator and country lists in
[world.py](world.py) are explicit. Fields are local analytical groupings.
Each path continues through the original WDI topic hierarchy and indicator
title. No historical hit rate was used to choose the indicators.

| Field | Indicators | Populated series | Values |
|---|---:|---:|---:|
| Agriculture | 6 | 264 | 16,317 |
| Biodiversity | 4 | 179 | 1,335 |
| Capital markets | 4 | 173 | 6,401 |
| Climate and air quality | 4 | 180 | 8,955 |
| Communications | 5 | 223 | 6,981 |
| Conflict and displacement | 5 | 178 | 3,310 |
| Credit and banking | 7 | 276 | 9,827 |
| Distribution and poverty | 5 | 177 | 2,764 |
| Education | 6 | 258 | 7,956 |
| Electricity | 7 | 315 | 10,915 |
| Energy | 5 | 225 | 6,697 |
| External financing | 5 | 176 | 8,406 |
| Fisheries | 2 | 90 | 5,692 |
| Food security | 5 | 195 | 4,761 |
| Gender equity | 5 | 147 | 4,508 |
| Governance | 6 | 264 | 6,335 |
| Health systems | 5 | 225 | 6,168 |
| Household economy | 4 | 174 | 8,123 |
| Industrial structure | 5 | 222 | 10,108 |
| Labor | 6 | 266 | 8,662 |
| Land and forests | 4 | 172 | 7,596 |
| Macroeconomy | 5 | 222 | 11,914 |
| Migration | 5 | 222 | 9,247 |
| Population | 6 | 270 | 17,684 |
| Population health | 6 | 270 | 12,169 |
| Prices and currency | 5 | 205 | 11,758 |
| Public finance | 5 | 188 | 6,187 |
| Resource rents | 4 | 180 | 8,900 |
| Science and innovation | 5 | 223 | 5,233 |
| Tourism | 3 | 134 | 2,974 |
| Trade | 7 | 314 | 13,952 |
| Transport | 5 | 215 | 6,768 |
| Urban development | 4 | 180 | 9,103 |
| Water | 7 | 314 | 11,232 |

### Interpretation checks before use

Nine codes have small or substantive differences between the indicator title
in the values table and the metadata title. For example,
`NE.CON.PRVT.PC.KD.ZG` explicitly mentions NPISHs (nonprofit institutions
serving households) in the values table, while the metadata title says
households. Keep both sources of evidence and check section definitions
before comparisons.

`unit` gives a reading convention for analysis. The original `Unit of measure`
remains intact. For `CM.MKT.LDOM.NO`, the metadata unit column describes
market capitalization, while the title and definition count listed companies.
For `TX.VAL.TECH.MF.ZS` the unit column says percent of GDP, while the title
specifies manufactured exports. For air and rail freight the title gives
millions of ton-km and the unit alone omits that multiplier. The adapter uses
the title and retains every original number. It does not rescale these series.
Verify denominators and factors at the originating source before using a
disputed unit in a threshold or cross-source calculation. For shipping
connectivity, check index rebasing in the definition and methodology before
treating a level change as a real event.

For a candidate sequence such as water stress, crop yields, food imports and
consumer prices, preserve acquisition order, start with independent endpoint
definitions and check common causes such as weather and exchange-rate changes.
CPI growth, trade shares, national accounts and their components can move
together by construction. Calendar proximity and a common threshold crossing
alone cannot establish cause. Never fill an annual measure across hundreds of
daily rows and then count those rows as independent confirmations.

## Refresh, replay and recovery

```sh
python3 research/continuity/world.py refresh
python3 research/continuity/world.py verify
```

Use curl with HTTPS access to the World Bank. A refresh downloads the bulk
CSV ZIP (about 284 MB in the first edition) and reads the members without
extracting them to disk. Check on resumption and then monthly or when WDI
announces a release. The command itself does not schedule runs. It looks for
a dated CSV link in the [official catalog](https://datacatalog.worldbank.org/search/dataset/0037712/world-development-indicators),
checks the previous archives, license, IDs, cells and annual calendar, then
renames a completed staging directory into a new dated folder. Identical
source bytes keep the existing vintage. A changed same-day edition, a
regression, an unknown format, a release more than 180 days old or a
network failure needs review. The 180 days are an intake safeguard for the
bulk publication, independent of the often much longer observation lag of a
particular measure.

A maintainer should review the new release against the previous one for
deleted values, new gaps, changes of definition and source, scope, geography,
licensing or units. Quarantine breaks before pooling. For changes in scope,
freeze a new selection in version control and retain the earlier code with
the earlier edition. Verify and save the new dated folder alongside the
derived outputs. Do not replace earlier vintages. Intermediate editions missed
during downtime require separately dated, authentic archives. A new release
cannot reconstruct what was known during a gap.

To compare with the original provider archive use the checkout for that
selection, download the exact pinned resource and run the source verification.
The archive is large, so keep the ZIP outside tracked files.

```sh
mkdir -p work
curl -fsS https://datacatalogfiles.worldbank.org/ddh-published/0037712/DR0095335/WDI_CSV_2026_12_16.zip -o work/WDI_CSV_2026_12_16.zip
python3 research/continuity/world.py verify --source-zip work/WDI_CSV_2026_12_16.zip
```

This checks source size and SHA-256, re-extracts the panel, and compares all
canonical UTF-8 JSON hashes independently of gzip encoding. The initial import
also compared every selected decimal string and blank with the original CSV
using positional columns, and checked the 2025 WLD population against the
[same publisher's API](https://api.worldbank.org/v2/country/WLD/indicator/SP.POP.TOTL?source=2&date=2025&format=json).
These checks establish transport and reconstruction agreement. They cannot
validate the underlying estimates.

**Attribution.** World Bank, World Development Indicators, and the original
providers credited in each indicator's `Source`, under
[Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).
This extraction selects countries, columns and indicators, reorganizes the
records as compressed JSON, groups topics and annotates units. Redistribution
of these data retains the source terms independently of the software license.
No World Bank endorsement is implied.
