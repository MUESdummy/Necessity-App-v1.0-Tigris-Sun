"""Generate weekday closures from exchange-calendars 4.13.3 (Apache-2.0).

Print the JSON to stdout. No dependency is needed by the running application.
Check calendar changes with the relevant exchange before extending the end date.
"""
import json
import sys
from importlib.metadata import version

import exchange_calendars as xc
import pandas as pd


if version("exchange-calendars") != "4.13.3":
    sys.exit("Use exchange-calendars==4.13.3 to reproduce this calendar.")

start, end = "2020-01-01", "2028-12-31"
weekdays = pd.bdate_range(start, end)
closures = {
    code: sorted(d.strftime("%Y-%m-%d") for d in weekdays.difference(
        xc.get_calendar(code, start=start, end=end).sessions))
    for code in ["XLON", "XTKS", "XHKG", "XTSE", "XASX"]
}
print(json.dumps({"start": start, "end": end, "closures": closures}, indent=2))
