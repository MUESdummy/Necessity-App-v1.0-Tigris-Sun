"""Generate weekday closures from exchange-calendars 4.13.3 (Apache-2.0).

Print the JSON to stdout. No dependency is needed by the running application.
Check calendar changes with the relevant exchange before extending the end date.
"""
import argparse
import json
import sys
from importlib.metadata import version

import exchange_calendars as xc
import pandas as pd


if version("exchange-calendars") != "4.13.3":
    sys.exit("Use exchange-calendars==4.13.3 to reproduce this calendar.")

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--historical-us", action="store_true",
                    help="Generate US closures preceding the daily market model's coverage.")
if parser.parse_args().historical_us:
    start, end = "2004-01-01", "2021-12-31"
    codes = ["XNYS"]
else:
    start, end = "2020-01-01", "2028-12-31"
    codes = ["XLON", "XTKS", "XHKG", "XTSE", "XASX"]
weekdays = pd.bdate_range(start, end)
closures = {
    code: sorted(d.strftime("%Y-%m-%d") for d in weekdays.difference(
        xc.get_calendar(code, start=start, end=end).sessions))
    for code in codes
}
print(json.dumps({"start": start, "end": end, "closures": closures}, indent=2))
