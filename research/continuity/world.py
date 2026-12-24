"""Versioned public WDI panels. Python 3.12 and curl only. See WORLD.md."""
import argparse
import csv
import gzip
import hashlib
import io
import json
import math
import re
import subprocess
import tempfile
import zipfile
from datetime import date, datetime, timezone
from decimal import Decimal
from itertools import chain
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DIR = Path("research/continuity/raw/wdi")
CATALOG = "https://datacatalog.worldbank.org/search/dataset/0037712/world-development-indicators"
PUBLIC_ZIP = re.compile(
    r"https://datacatalogfiles\.worldbank\.org/ddh-published/0037712/DR\d+/WDI_CSV_(\d{4}_\d{2}_\d{2})\.zip"
)
LICENSE = "https://creativecommons.org/licenses/by/4.0/"
# Fixed geography scope, including WLD as an explicitly dependent aggregate.
GEOS = """WLD SAU ARE QAT KWT OMN BHR EGY JOR MAR TUR IRN IND PAK BGD CHN JPN KOR
IDN VNM MYS SGP AUS NZL USA CAN MEX BRA CHL ARG PAN GBR FRA DEU ESP ITA POL RUS
UKR NOR ZAF NGA ETH KEN COD""".split()
# A transparent purposive panel. Coverage is retained even where a whole series
# is missing. No selection by correlation, score or direction of change.
FIELDS = {
    "Agriculture": "AG.CON.FERT.ZS AG.LND.CREL.HA AG.PRD.CREL.MT AG.YLD.CREL.KG AG.PRD.CROP.XD AG.PRD.LVSK.XD",
    "Fisheries": "ER.FSH.AQUA.MT ER.FSH.CAPT.MT",
    "Food security": "AG.PRD.FOOD.XD SN.ITK.SVFI.ZS SN.ITK.DEFC.ZS SH.STA.STNT.ZS SH.STA.WAST.ZS",
    "Biodiversity": "ER.LND.PTLD.ZS ER.MRN.PTMR.ZS EN.BIR.THRD.NO EN.MAM.THRD.NO",
    "Land and forests": "AG.LND.ARBL.HA.PC AG.LND.FRST.ZS AG.LND.IRIG.AG.ZS AG.LND.AGRI.ZS",
    "Water": "ER.H2O.FWST.ZS ER.H2O.INTR.PC ER.H2O.FWAG.ZS ER.H2O.FWIN.ZS ER.H2O.FWTL.K3 SH.H2O.BASW.ZS SH.STA.BASS.ZS",
    "Climate and air quality": "EN.GHG.ALL.PC.CE.AR5 EN.GHG.CH4.AG.MT.CE.AR5 EN.GHG.CO2.TR.MT.CE.AR5 EN.ATM.PM25.MC.M3",
    "Energy": "EG.USE.PCAP.KG.OE EG.IMP.CONS.ZS EG.FEC.RNEW.ZS EG.CFT.ACCS.ZS EG.EGY.PRIM.PP.KD",
    "Electricity": "EG.ELC.ACCS.ZS EG.ELC.LOSS.ZS EG.ELC.HYRO.ZS EG.ELC.NGAS.ZS EG.ELC.NUCL.ZS EG.ELC.COAL.ZS EG.USE.ELEC.KH.PC",
    "Resource rents": "NY.GDP.PETR.RT.ZS NY.GDP.MINR.RT.ZS NY.GDP.NGAS.RT.ZS NY.GDP.COAL.RT.ZS",
    "Population": "SP.POP.TOTL SP.POP.GROW SP.POP.DPND SP.POP.65UP.TO.ZS SP.DYN.TFRT.IN SP.DYN.CBRT.IN",
    "Urban development": "EN.POP.DNST SP.URB.GROW SP.URB.TOTL.IN.ZS EN.POP.SLUM.UR.ZS",
    "Migration": "SM.POP.NETM SM.POP.RHCR.EA SM.POP.RHCR.EO SM.POP.TOTL.ZS BX.TRF.PWKR.DT.GD.ZS",
    "Health systems": "SH.XPD.CHEX.GD.ZS SH.XPD.OOPC.CH.ZS SH.MED.BEDS.ZS SH.MED.PHYS.ZS SH_UHC_SCI",
    "Population health": "SP.DYN.LE00.IN SH.DYN.MORT SH.DYN.NMRT SH.IMM.MEAS SH.TBS.INCD SH.STA.TRAF.P5",
    "Education": "SE.PRM.CMPT.ZS SE.PRM.ENRL.TC.ZS SE.SEC.ENRR SE.TER.ENRR SE.ADT.LITR.ZS SE.PRM.UNER.ZS",
    "Labor": "SL.AGR.EMPL.ZS SL.EMP.VULN.ZS SL.UEM.TOTL.ZS SL.UEM.1524.ZS SL.TLF.CACT.ZS SL.UEM.NEET.ZS",
    "Gender equity": "SG.GEN.PARL.ZS SL.TLF.CACT.FM.ZS SE.ENR.SECO.FM.ZS SG.TIM.UWRK.FE SG.TIM.UWRK.MA",
    "Distribution and poverty": "SI.DST.FRST.20 SI.POV.GINI SI.POV.DDAY SI.POV.NAHC SI.SPR.PC40.ZG",
    "Household economy": "NE.CON.PRVT.PC.KD NE.CON.PRVT.PC.KD.ZG NE.CON.PRVT.ZS PA.NUS.PRVT.PP",
    "Prices and currency": "FP.CPI.TOTL.ZG FP.CPI.TOTL NY.GDP.DEFL.KD.ZG PA.NUS.FCRF PX.REX.REER",
    "Credit and banking": "FR.INR.LEND FR.INR.RINR FR.INR.DPST FB.AST.NPER.ZS FS.AST.PRVT.GD.ZS FB.CBK.BRCH.P5 FM.LBL.BMNY.ZG",
    "Capital markets": "CM.MKT.LCAP.GD.ZS CM.MKT.TRNR CM.MKT.LDOM.NO BX.PEF.TOTL.CD.WD",
    "Macroeconomy": "NY.GDP.MKTP.KD.ZG NY.GDP.PCAP.KD.ZG NY.GDP.PCAP.PP.KD NE.GDI.FTOT.ZS NY.GDS.TOTL.ZS",
    "Industrial structure": "NV.IND.MANF.ZS NV.AGR.TOTL.ZS NV.SRV.TOTL.ZS NV.IND.MANF.KD.ZG NV.MNF.TECH.ZS.UN",
    "Public finance": "GC.TAX.TOTL.GD.ZS GC.XPN.TOTL.GD.ZS GC.DOD.TOTL.GD.ZS GC.XPN.INTP.RV.ZS GC.NLD.TOTL.GD.ZS",
    "External financing": "FI.RES.TOTL.MO DT.DOD.DECT.GN.ZS DT.TDS.DECT.EX.ZS BN.CAB.XOKA.GD.ZS BX.KLT.DINV.WD.GD.ZS",
    "Trade": "NE.TRD.GNFS.ZS TM.VAL.FUEL.ZS.UN TX.VAL.FUEL.ZS.UN TM.VAL.FOOD.ZS.UN TX.VAL.MANF.ZS.UN TT.PRI.MRCH.XD.WD TM.TAX.MRCH.WM.AR.ZS",
    "Transport": "IS.SHP.GOOD.TU IS.AIR.GOOD.MT.K1 IS.AIR.PSGR IS.RRS.GOOD.MT.K6 IS.SHP.GCNW.XQ",
    "Tourism": "ST.INT.ARVL ST.INT.RCPT.XP.ZS ST.INT.XPND.CD",
    "Communications": "IT.NET.USER.ZS IT.NET.BBND.P2 IT.CEL.SETS.P2 IT.NET.SECR.P6 BX.GSR.CCIS.ZS",
    "Science and innovation": "GB.XPD.RSDV.GD.ZS IP.JRN.ARTC.SC SP.POP.SCIE.RD.P6 IP.PAT.RESD TX.VAL.TECH.MF.ZS",
    "Governance": "GOV_WGI_CC_EST GOV_WGI_GE_EST GOV_WGI_RL_EST GOV_WGI_VA_EST GOV_WGI_RQ_EST IQ.SPI.OVRL",
    "Conflict and displacement": "VC.BTL.DETH VC.IDP.NWCV VC.IDP.NWDS VC.IHR.PSRC.P5 GOV_WGI_PV_EST",
}
SELECT = {code: field for field, codes in FIELDS.items() for code in codes.split()}


def latest(page):
    choices = [(date.fromisoformat(m[1].replace("_", "-")), m[0])
               for m in PUBLIC_ZIP.finditer(page)]
    if not choices:
        raise ValueError("No dated WDI CSV resource found in the official catalog")
    return max(choices)[1]


def number(value):
    if not isinstance(value, str):
        raise ValueError("Expected original WDI CSV field text")
    if value == "":
        return None
    x = float(value)
    if not math.isfinite(x) or (x == 0 and Decimal(value) != 0):
        raise ValueError("Non-finite or underflowing WDI measurement")
    return x


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def rows(archive, name):
    member = name + ".csv"
    if archive.namelist().count(member) != 1 or archive.getinfo(member).file_size > 550_000_000:
        raise ValueError(f"Invalid WDI source member {member}")
    with archive.open(member) as raw, io.TextIOWrapper(raw, encoding="utf-8-sig", newline="") as file:
        table = csv.DictReader(file, strict=True)
        columns = table.fieldnames
        if not columns or len(set(columns)) != len(columns) or not all(columns):
            raise ValueError(f"Missing or duplicate WDI header in {member}")
        yield from table


def catalog(archive):
    selected = {}
    for r in rows(archive, "WDISeries"):
        code = r["Series Code"]
        if code not in SELECT:
            continue
        if (code in selected or r["License Type"] != "CC BY-4.0" or r["Periodicity"] != "Annual"
                or not r["Source"] or not r["Indicator Name"] or not r["Topic"]):
            raise ValueError(f"Review WDI source terms, identity or cadence for {code}")
        selected[code] = {**r, "field": SELECT[code]}
    if set(selected) != set(SELECT):
        raise ValueError(f"Missing series metadata: {sorted(set(SELECT) - set(selected))}")
    return selected


# Unit conventions made explicit where the WDI unit column is blank, too
# terse, or conflicts with the title. Preserve the original metadata verbatim.
UNITS = {
    "CM.MKT.LDOM.NO": "listed companies",
    "CM.MKT.LCAP.GD.ZS": "% of GDP",
    "TX.VAL.TECH.MF.ZS": "% of manufactured exports",
    "IS.AIR.GOOD.MT.K1": "million ton-km",
    "IS.RRS.GOOD.MT.K6": "million ton-km",
    "IS.SHP.GCNW.XQ": "index, see WDI base-period notes",
    "TT.PRI.MRCH.XD.WD": "index (2015 = 100)",
    "IT.NET.SECR.P6": "servers per million people",
    "SP.POP.TOTL": "persons",
    "SM.POP.NETM": "persons",
    "IP.PAT.RESD": "patent applications",
    "SE.ENR.SECO.FM.ZS": "gender parity index",
    "SE.SEC.ENRR": "% gross secondary enrollment",
    "SI.POV.GINI": "index (0-100)",
    "ST.INT.ARVL": "arrivals",
}
NOTE = ("WDI annual value, potentially modeled or revised. Year-end indexes the period, "
        "not first public availability. Consult the archived definition, sources and footnotes.")


def unit(r):
    code, title = r["Series Code"], r["Indicator Name"]
    if code in UNITS:
        return UNITS[code]
    measure = r["Unit of measure"]
    suffix = re.search(r"\(([^()]+)\)$", title)
    if suffix and measure in ("", "%", "Percentage") and "modeled" not in suffix[1]:
        return suffix[1]
    if not measure:
        raise ValueError(f"Missing unit: {code}")
    return measure


def encode(obj):
    return (json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"),
                       allow_nan=False) + "\n").encode()


def write_part(directory, name, obj):
    path = directory / name
    raw = encode(obj)
    with path.open("xb") as out, gzip.GzipFile(filename="", mode="wb", fileobj=out, mtime=0) as gz:
        gz.write(raw)
    return {"sha256": digest(path), "canonicalSHA256": hashlib.sha256(raw).hexdigest()}


def make_parts(zpath, directory, vintage):
    """Keep decimal source text and empty cells. Analysis converts to finite binary64."""
    with zipfile.ZipFile(zpath) as archive:
        meta = catalog(archive)
        entries = [r for r in rows(archive, "WDICountry") if r["Country Code"] in GEOS]
        countries = {r["Country Code"]: r for r in entries}
        if len(countries) != len(entries) or set(countries) != set(GEOS):
            raise ValueError("Country metadata incomplete")
        records = {code: {} for code in SELECT}
        data = rows(archive, "WDICSV")
        first = next(data)
        years = [k for k in first if k.isdigit() and int(k) < vintage.year]
        if not years or years != [str(y) for y in range(1960, int(years[-1]) + 1)]:
            raise ValueError("WDI annual header missing, reordered or discontinuous")
        for r in chain([first], data):
            c, code = r["Country Code"], r["Indicator Code"]
            if c not in countries or code not in meta:
                continue
            # Metadata and data tables have slightly different names even
            # within the same release. Preserve both names by indicator code.
            label = meta[code].setdefault("tableTitle", r["Indicator Name"])
            if (c in records[code] or not label or r["Indicator Name"] != label
                    or None in r):
                raise ValueError(f"Duplicate, unexpected column or name conflict: {c}/{code}")
            records[code][c] = [r[y] for y in years]
        footnotes = {}
        for fn in ("WDIfootnote", "WDIcountry-series", "WDIseries-time"):
            for r in rows(archive, fn):
                code = r["SeriesCode"]
                if code not in meta:
                    continue
                if "CountryCode" in r and r["CountryCode"] not in countries:
                    continue
                if "Year" in r and r["Year"].removeprefix("YR") not in years:
                    continue
                footnotes.setdefault(code, {}).setdefault(fn, []).append(r)
        # Preserve a discovery index for other CC BY series without implying
        # collection of their observations. Non-CC series never enter this archive.
        inventory = [{k: r[k] for k in ("Series Code", "Indicator Name", "Topic",
                                         "Periodicity", "Unit of measure", "License Type", "Source")}
                     for r in rows(archive, "WDISeries") if r["License Type"] == "CC BY-4.0"]
    files = {"directory.json.gz": write_part(directory, "directory.json.gz",
                                            {"countries": countries, "inventory": inventory})}
    count = missing = filled = 0
    codes = sorted(meta)
    for start in range(0, len(codes), 12):
        part = {}
        for code in codes[start:start+12]:
            if set(records[code]) != set(GEOS):
                raise ValueError(f"Incomplete country matrix for {code}")
            actual = sum(number(v) is not None for row in records[code].values() for v in row)
            filled += sum(any(row) for row in records[code].values())
            count += actual
            empty = len(GEOS) * len(years) - actual
            missing += empty
            part[code] = {"metadata": meta[code], "values": records[code],
                          "footnotes": footnotes.get(code, {}), "unit": unit(meta[code]),
                          "observed": actual, "missing": empty}
        name = f"panel-{start//12+1:02d}.json.gz"
        files[name] = write_part(directory, name, part)
    return dict(files=files, years=years, economies=GEOS, indicators=codes, observed=count,
                nonemptySeries=filled, missing=missing, catalogEntries=len(inventory))


def read_part(path, item):
    if digest(path) != item["sha256"]:
        raise ValueError(f"Archive checksum failure: {path.name}")
    with gzip.open(path) as stream:
        raw = stream.read(32_000_001)
    if len(raw) > 32_000_000 or hashlib.sha256(raw).hexdigest() != item["canonicalSHA256"]:
        raise ValueError(f"Invalid WDI payload: {path.name}")
    return json.loads(raw)


def read_vintage(folder, source_dir):
    m = json.loads((folder / "manifest.json").read_bytes())
    vintage = m["retrieved"]
    collected = datetime.fromisoformat(m["retrievedUTC"])
    release = PUBLIC_ZIP.fullmatch(m["url"])
    if (m["schema"] != 1 or vintage != folder.name or not release or m["license"] != LICENSE
            or m["release"] != release[1].replace("_", "-")
            or m["catalog"] != CATALOG or collected.tzinfo != timezone.utc
            or collected.date().isoformat() != vintage
            or not 0 <= (collected.date() - date.fromisoformat(m["release"])).days <= 180
            or not re.fullmatch("[a-f0-9]{64}", m["zipSHA256"])):
        raise ValueError("Invalid release receipt")
    years, countries, codes = m["years"], m["economies"], m["indicators"]
    if (not years or years != [str(y) for y in range(1960, int(years[-1])+1)]
            or int(years[-1]) >= date.fromisoformat(vintage).year or len(set(countries)) != len(countries)
            or not countries or not codes or codes != sorted(set(codes))
            or not all(re.fullmatch("[A-Z]{3}", code) for code in countries)):
        raise ValueError("Invalid panel coordinates")
    files = m["files"]
    if (set(files) != {p.name for p in folder.glob("*.json.gz")} or "directory.json.gz" not in files
            or any(not re.fullmatch(r"(directory|panel-\d+)\.json\.gz", f) for f in files)):
        raise ValueError("Missing or unexpected WDI part")
    index = read_part(folder / "directory.json.gz", files["directory.json.gz"])
    keys = {r["Series Code"]: r for r in index["inventory"]}
    if (set(index["countries"]) != set(countries) or len(keys) != m["catalogEntries"] or
            len(keys) != len(index["inventory"]) or any(r["License Type"] != "CC BY-4.0"
                                                         for r in keys.values())):
        raise ValueError("Invalid country or series directory")
    seen = set()
    actual = missing = nonempty = 0
    for filename in sorted(set(files) - {"directory.json.gz"}):
        for code, block in read_part(folder / filename, files[filename]).items():
            meta = block["metadata"]
            if (code in seen or code not in keys or any(meta[k] != v for k, v in keys[code].items())
                    or not meta["field"] or not meta["tableTitle"]
                    or meta["Periodicity"] != "Annual" or not block["unit"] or not meta["Source"]
                    or set(block["values"]) != set(countries)):
                raise ValueError(f"Bad indicator identity, terms or geography: {code}")
            seen.add(code)
            n = 0
            for geo in countries:
                vals = block["values"][geo]
                pairs = [[year + "-12-31", number(v)] for year, v in zip(years, vals, strict=True)
                         if v != ""]
                if not pairs:
                    continue
                n += len(pairs)
                nonempty += 1
                yield dict(id=f"wdi.{code}.{geo}", path=[meta["field"], *meta["Topic"].split(": "),
                                                         meta["Indicator Name"]],
                           geo=geo, unit=block["unit"], cadence="annual",
                           source=(source_dir / filename).as_posix(), vintage=vintage,
                           points=pairs, note=NOTE)
            empty = len(countries) * len(years) - n
            if n != block["observed"] or empty != block["missing"]:
                raise ValueError(f"Missingness mismatch: {code}")
            actual += n
            missing += empty
    if (seen != set(codes) or actual != m["observed"] or missing != m["missing"]
            or nonempty != m["nonemptySeries"]):
        raise ValueError("Incomplete WDI receipt")


def series(root):
    folders = sorted(p for p in (root / DIR).iterdir() if p.is_dir() and not p.name.startswith("."))
    if not folders:
        raise ValueError("Missing WDI archive")
    for folder in folders:
        yield from read_vintage(folder, DIR / folder.name)


def download(url, target, limit):
    subprocess.run(["curl", "--disable", "--proto", "=https", "--fail", "--silent",
                    "--show-error", "--connect-timeout", "20", "--max-time", "300",
                    "--retry", "2", "--max-filesize", str(limit), "-o", str(target), url],
                   check=True, timeout=980)


def refresh(root):
    store = root / DIR
    store.mkdir(parents=True, exist_ok=True)
    # Keep interrupted downloads outside the tracked archive. This repository
    # ignores /work/. Stage on the same filesystem for an atomic final rename.
    scratch = root / "work"
    scratch.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=scratch, prefix="wdi-") as tmp:
        work = Path(tmp)
        page, zpath = work / "catalog", work / "wdi.zip"
        download(CATALOG, page, 10_000_000)
        url = latest(page.read_text(encoding="utf-8"))
        release = PUBLIC_ZIP.fullmatch(url)[1].replace("_", "-")
        download(url, zpath, 500_000_000)
        now = datetime.now(timezone.utc)
        day = now.date()
        if not 0 <= (day - date.fromisoformat(release)).days <= 180:
            raise ValueError("Source date outside 180-day intake window")
        sha = digest(zpath)
        editions = sorted(store.glob("[0-9]*/manifest.json"))
        if editions:
            verify(root)
            current = json.loads(editions[-1].read_bytes())
            if current["release"] > release or current["retrieved"] > day.isoformat():
                raise ValueError("World Bank catalog or local retrieval clock regressed")
            if current["zipSHA256"] == sha:
                print("No source byte change; retained existing vintage.")
                return
        target = store / day.isoformat()
        if target.exists():
            raise FileExistsError("Changed release on an archived UTC day; preserve existing and review")
        stage = work / target.name
        stage.mkdir()
        receipt = dict(schema=1, publisher="World Bank, World Development Indicators",
                       license=LICENSE, url=url, catalog=CATALOG, zipSHA256=sha,
                       zipBytes=zpath.stat().st_size, retrieved=day.isoformat(),
                       retrievedUTC=now.isoformat(timespec="seconds"), release=release,
                       **make_parts(zpath, stage, day))
        if editions and receipt["years"][:len(current["years"])] != current["years"]:
            raise ValueError("World Bank release unexpectedly shortened the annual history")
        (stage / "manifest.json").write_text(json.dumps(receipt, sort_keys=True, indent=2) + "\n")
        for _ in read_vintage(stage, DIR / target.name):
            pass
        stage.rename(target)
        print(f"{target.name}: {receipt['nonemptySeries']} series, {receipt['observed']} values, "
              f"{receipt['missing']} missing cells")


def verify(root, source=None):
    n = sum(1 for _ in series(root))
    if source:
        sha = digest(source)
        receipts = [json.loads(m.read_bytes()) for m in (root / DIR).glob("[0-9]*/manifest.json")]
        candidates = [m for m in receipts if m["zipSHA256"] == sha]
        if len(candidates) != 1 or candidates[0]["zipBytes"] != source.stat().st_size:
            raise ValueError("ZIP size or digest does not identify a unique archived vintage")
        matching = candidates[0]
        with tempfile.TemporaryDirectory() as tmp:
            regenerated = make_parts(source, Path(tmp), date.fromisoformat(matching["retrieved"]))
            for section, value in regenerated.items():
                if section == "files":
                    if (value.keys() != matching["files"].keys() or
                            any(info["canonicalSHA256"] != matching["files"][name]["canonicalSHA256"]
                                for name, info in value.items())):
                        raise ValueError("WDI regeneration mismatch")
                elif value != matching[section]:
                    raise ValueError(f"WDI replay mismatch in {section}")
    print(f"Verified {n} nonempty series-vintages")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("refresh", help="Collect the current catalog release without overwrites")
    commands.add_parser("verify", help="Verify all archives offline").add_argument(
        "--source-zip", type=Path, help="Also rebuild and compare the matching release")
    args = parser.parse_args()
    if args.command == "refresh":
        refresh(ROOT)
    else:
        verify(ROOT, args.source_zip)


if __name__ == "__main__":
    main()
