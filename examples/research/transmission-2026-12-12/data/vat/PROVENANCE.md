# Standard VAT rates in the fixed 23-country cohort

Research cutoff 12 December 2026. The search starts 1 January 2025. All rates are national headline percentages. Regional, reduced, exempt and sector-specific treatment falls outside this definition.

**One statutory change was confirmed.** Romania moved from 19% to 21% on 1 August 2025. Law 141/2025 appeared in Monitorul Oficial 699 on 25 July. Article II point 42 sets the rate and Article VII(1) sets commencement. ANAF confirmed both rates and the effective date on 7 August. The law also changed reduced rates. The standard-rate change alone cannot isolate the package’s effects. No other standard-rate change was found in the fixed cohort. Slovakia and Estonia changed in 2025 outside this cohort.

## Evidence and limits

- `rates.csv` retains every original key, one local government citation per country, and source-specific readings. The latest supported rate is a candidate level. The exact-date status is separate. Blank anchor cells indicate no coverage. `none_found` describes the search result. A short-lived change between snapshots could escape detection.
- `sources.csv` identifies the shared references. The two Tax Foundation January tables cover all 23. The OECD 1 January readings cover 18, excluding Bulgaria, Croatia, Cyprus, Malta and Romania. The Commission table covers the 22 EU members. Its date is the page review date. The interval search also checked [Duty27](https://duty27.com/vat-rates/history) and Eurofiscalis. These sources overlap. The late commercial tables provide corroboration and may change at their URLs.
- All later readings agree where available. The latest dated EU-wide check retrieved was a third-party TEDB mirror for 11 December. The VAT Sense page reviewed was generated 10 December. The 22 EU rates remain **unverified for 12 December exactly**. The UK budget schedules cover that date at 20%, consistent with GOV.UK. An issue date, page review date or crawl date cannot establish a complete statutory history.
- `changes.csv` contains only confirmed transitions in the historical file's schema. Merge by key and sort by effective date if building a retrospective series. `timing.csv` distinguishes publication, implementation, subsequent confirmation and collection. The seven-day difference is between calendar dates. Earliest public notice and time of publication are unknown.

## Prospective use

Freeze all 23 keys and the decision cutoff before the next observation. Log each source, local publication date, observed timestamp with time zone, amendment, withdrawal and effective date as it arrives. Admit an enacted change only if the record was captured by the cutoff. Apply it to realized days only from its effective date. Retain missing records as unknown. Archive each vintage separately. These retrospective records cannot supply historical live forecasts.

For a protocol using annual day-weighted rates, 2025 is the latest completed year. Preserve the 2024 comparison history including Finland's September transition. Do not fill the rest of 2026, infer a complete annual rate, or count successive comparisons affected by a single change as independent events. No outcome series were opened and no scores computed.

## Reproduction

Run `python3 verify.py` in this directory to check coverage, dates and agreement among the frozen readings. With the original sibling folder present it also checks the source hashes, keys and opening levels. This check does not re-fetch external sources.
