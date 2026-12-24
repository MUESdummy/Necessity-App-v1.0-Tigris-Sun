# Electricity and crypto source audit · 24 December 2026

**Independence remains unverified.** This is a historical data quality study. It cannot score a 2027 electricity forecast or a December 27 crypto close. The [registration](https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/commit/4c1715a6a6ac2a353e0c8677897e55752ec46a40) fixes the forecasts and benchmarks. Public source discovery and historical table transcription began during registration preparation. The cross-source numerical comparisons followed the commit. The historical sample and adversity checks are exploratory. No dates, levels, venues or forecast rules were changed by these comparisons.

See the [crypto audit](CRYPTO.md) for venue definitions, repeated-price conflicts and independent collection checks. Comparing two archived extracts turned up 78 different prices in 270 same-book, same-day Coinbase matches. Counting 5,092 reused bars as independent evidence would mask the problem.

## Electricity coverage

[Country routes](electricity_routes.csv) lists a source, URL and measurement risk for each of 44 countries. Several routes can only check a denominator, an interconnected grid or a fiscal year. The routes are discovery leads. The [input ledger](historical_inputs.csv) records 62 historical attempts across 15 countries selected for available tables and relevance to the issued forecasts. [Comparison rows](historical_comparison.csv) give 57 paired levels, four unresolved scopes and one missing WDI observation. The country route list is geographically broader than the actual comparisons. This sample cannot establish global representativeness.

Eight of the 12 issued electricity cases have an approximate alternate 2025 level. The four unresolved cases are Canadian, Chilean and Spanish losses and Norwegian coal. The [frozen roster](../../prospective/electricity/forecasts.csv) has only two calls different from the most recent annual direction. The UK losses and Korean nuclear cases both forecast an increase against a decrease.

| 2025 anchor | WDI share | Other share | Other minus WDI, percentage points |
|---|---:|---:|---:|
| Australia coal | 43.812% | 42.700% | −1.112 |
| Australia gas | 16.980% | 16.200% | −0.780 |
| France coal | 0.361% | 0.128% | −0.233 |
| Germany grid losses | 5.314% | 5.619% | +0.305 |
| UK grid losses | 9.606% | 9.707% | +0.101 |
| Korea nuclear | 28.717% | 32.427% | +3.710 |
| New Zealand gas | 8.372% | 8.049% | −0.323 |
| US hydro | 5.801% | 5.577% | −0.224 |

These are sensitivity checks on labels. Different generation boundaries, plant coverage, storage, territorial definitions, reporting precision and revisions can produce gaps. For every alternate share use 100 × (part + extra part) / (total − subtract). A percentage already reported by a provider uses total 100. Poland combines hard coal with lignite. Vietnam removes imports from generation plus purchases. Share comparisons never fill missing WDI observations.

## Challenge high agreement

[All overlapping windows](stress.csv) compare the sign of change using each provider's own baseline. The last two columns intentionally break that rule to expose how a data substitution could alter apparent outcomes. Each count below is a disagreement with the WDI direction.

| Window length | Pairs | Countries | Singapore pairs | Consistent bases | WDI start to other end | Other start to WDI end |
|---|---:|---:|---:|---:|---:|---:|
| One year | 41 | 7 | 21 | 1 | 8 | 8 |
| Two years | 30 | 5 | 20 | 1 | 4 | 4 |
| Three years | 23 | 3 | 19 | 2 | 3 | 1 |

A two-year change matches the forecast's measurement interval. It gives 29 same-sign comparisons out of 30, but 20 come from one country. Leaving out Singapore removes every observed disagreement at every horizon. Repeated years overlap and fuels share a denominator. Neither the pairs nor the publications are independent trials. The table measures consistency of records and provides no estimate of model accuracy.

- [Singapore EMA](https://www.ema.gov.sg/content/dam/corporate/resources/statistics/files/pdf/Fuel-Mix-for-Electricity-Generation-Yearly.pdf.coredownload.pdf#page=1) changed solar coverage in 2016 and import and storage coverage in 2022–23. From 2015 to 2016 the gas share rose 0.01084 percentage point in WDI and fell 0.08 point in EMA. The coverage change coincides with the conflict. Causation is unknown. In 2016–18 WDI fell 0.073 point and EMA rose 0.19 point.
- [Poland PSE, table 6.1](https://www.pse.pl/dane-systemowe/funkcjonowanie-kse/raporty-roczne-z-funkcjonowania-kse-za-rok/raporty-za-rok-2025) and WDI both show falling coal shares from 2023 through 2025. Yet PSE utility hard coal plus lignite divided by total production yields 61.295% for 2025 against WDI 51.765%. This 9.530-point gap is the largest of 57 paired levels.
- [Vietnam EVN](https://en.evn.com.vn/userfile/files/2026/4/AnnualRepot2025_V23-20260408155435105.pdf#page=7) reports 5,144 GWh of 2024 imports in the production table and 5,136 GWh in its imports table. The calculation uses the former to stay within the production balance. Retain the 8 GWh discrepancy.
- [Korea Power Exchange annual operations](https://www.kpx.or.kr/boardDownload.es?bid=0159&list_no=78527&seq=1#page=5) gives 185,065 GWh of nuclear generation out of 570,705 GWh in 2025. The [December cumulative report](https://www.kpx.or.kr/boardDownload.es?bid=0159&list_no=76931&seq=1#page=7) has the same numerator and 570,785 GWh total. Both KPX ratios exceed 32%. This 80 GWh denominator change cannot explain the 3.710-point gap relative to WDI. Both KPX annual and WDI nuclear shares fell from 2024 to 2025. Check coverage of non-market generators and gross versus net output.

## UK losses in detail

[Annual checks](uk.csv) and [all transcribed inputs](uk.py) use generation and the electricity flow chart from each succeeding year's Digest of UK Energy Statistics. In 2025 the chart reports 28.5 TWh of transmission and distribution losses, separately from 255.2 TWh conversion losses. Generation of 293.6 TWh gives 9.7071%. Even allowing ±0.05 TWh rounding of each figure, the resulting 9.6884% to 9.7258% range excludes the frozen WDI value of 9.6056%. Different vintages or balance definitions remain possible.

Earlier diagrams combine conversion, transmission and distribution. One residual subtracts all domestic fuel inputs from the combined loss and adds generation, following the chart's accounting note. The second subtracts final uses, energy-sector use and exports from generation plus imports. Divide each residual by generation. In 2024–25 the first declines from 9.8596% to 9.7071% and the second rises from 9.6491% to 9.8093%. The 2025 direct chart value is preferable to reconstructing this small residual. These calculations combine rounded flow components across annual editions. Retain them separately from the 57 direct level comparisons. A consistent-vintage, unrounded balance with identical coverage is needed before treating a directional difference as meaningful.

| UK data year | Generation | Flow chart |
|---|---|---|
| 2022 | [DUKES 2023](https://assets.publishing.service.gov.uk/media/64f1fcba9ee0f2000db7bdd8/DUKES_2023_Chapters_1-7.pdf#page=28) | [2022 flows](https://assets.publishing.service.gov.uk/media/64f1fcba9ee0f2000db7bdd8/DUKES_2023_Chapters_1-7.pdf#page=37) |
| 2023 | [DUKES 2024](https://assets.publishing.service.gov.uk/media/66a7e14da3c2a28abb50d922/DUKES_2024_Chapters_1-7.pdf#page=27) | [2023 flows](https://assets.publishing.service.gov.uk/media/66a7e14da3c2a28abb50d922/DUKES_2024_Chapters_1-7.pdf#page=36) |
| 2024 | [DUKES 2025](https://assets.publishing.service.gov.uk/media/68dbe477ef1c2f72bc1e4c4d/DUKES_2025_Chapters_1-7.pdf#page=28) | [2024 flows](https://assets.publishing.service.gov.uk/media/68dbe477ef1c2f72bc1e4c4d/DUKES_2025_Chapters_1-7.pdf#page=37) |
| 2025 | [DUKES 2026](https://assets.publishing.service.gov.uk/media/6aba9601a9c3d267bccceff7/DUKES_2026_Chapters_1-7.pdf#page=31) | [2025 flows](https://assets.publishing.service.gov.uk/media/6aba9601a9c3d267bccceff7/DUKES_2026_Chapters_1-7.pdf#page=37) |

## Trace the original measurements

The WDI definitions identify one IEA stream for [coal](https://databank.worldbank.org/metadataglossary/world-development-indicators/series/EG.ELC.COAL.ZS), [gas](https://databank.worldbank.org/metadataglossary/world-development-indicators/series/EG.ELC.NGAS.ZS), [hydro](https://databank.worldbank.org/metadataglossary/world-development-indicators/series/EG.ELC.HYRO.ZS), [nuclear](https://databank.worldbank.org/metadataglossary/world-development-indicators/series/EG.ELC.NUCL.ZS), [losses](https://databank.worldbank.org/metadataglossary/world-development-indicators/series/EG.ELC.LOSS.ZS) and [consumption per capita](https://databank.worldbank.org/metadataglossary/world-development-indicators/series/EG.USE.ELEC.KH.PC). All 12 issued cases disappear if this source is removed. [Population access](https://databank.worldbank.org/metadataglossary/world-development-indicators/series/EG.ELC.ACCS.ZS) uses the separate SDG 7.1.1 series. The loss definition includes pilferage. Metered technical losses alone may undercount. Electricity consumption requires own use, losses, cross-border flows and population data. Installed MW, connections and local demand each answer a different question.

[Eurostat](https://ec.europa.eu/eurostat/statistics-explained/index.php?title=Electricity_and_heat_statistics) describes joint Eurostat, OECD/IEA and UNECE reporting. Review the [IEA forms](https://www.iea.org/about/data-and-statistics/questionnaires) before claiming independent corroboration. [UNSD](https://unstats.un.org/unsd/energystats/data/) and [Ember](https://ember-energy.org/data/yearly-electricity-data/) are further compilation routes. Trace the specific country, year and indicator through surveys, utility filings, dispatch meters, imputations, rebasing and revisions. Shared ministries or system operators can supply multiple international series. Agreement alone proves neither coordination nor independence.

For an independent field check, obtain parallel plant-level output or feeder energy balances from separately maintained meters. Describe missing plants and out-of-market generation. Match calendar, scope, gross or net output, imports, storage and the treatment of distributed generation. Treat unknown upstream dependencies as one source for clearance. Retain competing levels and each source's own direction, all withdrawals, revisions and failed requests. Quarantine unresolved mismatches and preserve the registered resolution source and original references.

## Reproduce from a full checkout

From this directory, use Python 3.12 with the standard library. Each script verifies relevant input digests. The public table extracts are manual transcriptions with source URLs. The checks reproduce their arithmetic and joins offline. They cannot verify a publisher's original measurements or guarantee that linked pages remain unchanged.

```sh
edition=../../../../continuity/editions/2026-12-24
electricity=../../prospective/electricity
python3 -B compare.py "$edition" "$electricity" --check
python3 -B stress.py "$edition" "$electricity" --check
python3 -B uk.py "$edition" "$electricity" --check
python3 -B vintages.py "$edition" ../../prospective/crypto --check
```
