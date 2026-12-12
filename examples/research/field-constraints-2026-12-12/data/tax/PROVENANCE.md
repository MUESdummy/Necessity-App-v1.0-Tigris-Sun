# Standard VAT rates, 2000–2024

The 23 European country series in `vat.csv` start with the rate in force on 1 January 2000. That date initializes each series. The other 54 rows change the rate starting on the given local calendar date. Rates are percentages. For a dated lookup take the latest effective row on or before the requested date within 2000–2024.

The European Commission's [January 2020 compilation](https://taxation-customs.ec.europa.eu/document/download/82a38bdb-d724-472d-8e02-325b271e0d88_en?filename=vat_rates_en.pdf&prefLang=lv#page=17), section VIII, supplies the opening rates and 47 subsequent changes. Seven later transitions follow German federal guidance (DE20), Irish legislation (IE20), Luxembourg circular 812 (LU22) and Finnish legislation (FI24). The keys, URLs and document locators are in `sources.csv`. These are retrospective records. A dated tax rate does not establish a vintage of the CPI or the basket's taxable share, exemptions, regional exceptions, changes in base, or incidence on consumers. Constant full pass-through would be a hypothetical price scenario.

## Anchor audit

The [OECD 2024 annex](https://www.oecd.org/content/dam/oecd/en/publications/reports/2024/11/consumption-tax-trends-2024_57c7322a/dcd4dd36-en.pdf#page=80), Table 2.A.1, note 1, describes annual standard rates as of 1 January. The audit compares 18 covered jurisdictions in ten reported years (2005, 2008, 2011, 2014, 2017 and 2020–2024). [Tax Foundation's January 2024 table](https://taxfoundation.org/data/all/eu/value-added-tax-2024-vat-rates-europe/) adds 23 comparisons. Some sources overlap. These 203 comparisons are neither independent observations nor forecast trials. The reconstructed series matches 177/180 OECD headline values and 23/23 Tax Foundation values. Three OECD headline differences remain visible in `anchors.csv`.

| As of | OECD headline | Adopted | Reason |
|---|---:|---:|---|
| Portugal, 1 January 2005 | 21 | 19 | [Lei 39/2005](https://files.diariodarepublica.pt/1s/2005/06/120a00/39443944.pdf#page=1) put 21% into effect on 1 July. |
| UK, 1 January 2011 | 20 | 17.5 | [June 2010 Budget](https://assets.publishing.service.gov.uk/media/5a7b7f37ed915d1a79023a82/0061.pdf#page=56) and the Commission history put 20% into effect on 4 January. |
| Ireland, 1 January 2021 | 23 | 21 | [Act 8 of 2020, section 12](https://www.irishstatutebook.ie/eli/2020/act/8/enacted/en/pdf#page=52) replaced 23% with 21% from 1 September 2020 through 28 February 2021 inclusive. |

**Ireland's temporary-rate annotation.** A visual inspection of page 80 of the OECD PDF confirms that the Ireland row prints a parenthetical 21% for 2021 and 2022 and none for 2020. [Irish Revenue's historical VAT table](https://www.revenue.ie/en/vat/vat-rates/historical-vat-rates/index.aspx) records 21% on 1 September 2020 and 1 January 2021, then 23% on 1 March 2021 and 1 January 2022. Revenue agrees with the statute. The audit preserves the OECD annotations verbatim as numeric annotations in `anchors.csv` and uses the Irish statutory dates for the implemented series. The 2022 headline itself is 23%, so the extra annotation creates no fourth headline difference.

Run `python3 verify.py` to reproduce the chronology, rate lookup, cross-file, discrepancy and checksum checks. This rechecks the frozen transcriptions, without re-downloading the documents.

## Scope of the auxiliary notice file

The separate `notices.csv` has 25 effective dates in 11 countries linked to 20 earlier documents. The announced field gives a dated public document, which may follow the earliest announcement. Some records are proposals or budget statements. The list was reconstructed from implemented measures. It omits some notices, amendments and abandoned proposals, so it cannot establish a complete historical information set. Do not use it as a real-time forecast input.
