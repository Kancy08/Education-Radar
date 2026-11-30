#!/usr/bin/env python3
"""Builds countries.js for EduRadar.

Reads World Bank (UNESCO Institute for Statistics) enrolment series and merges
them with the country indicators in source/base_indicators.json.

    python tools/build_data.py            build from the files in tools/source
    python tools/build_data.py --live     download fresh series from the World Bank API first
"""
import argparse
import csv
import json
import sys
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "source"
OUTPUT = ROOT.parent / "countries.js"

START_YEAR = 2000
END_YEAR = 2024
LATEST_FROM = 2010

SERIES = {
    "primary": "SE.PRM.ENRR",
    "secondary": "SE.SEC.ENRR",
    "tertiary": "SE.TER.ENRR",
}
GRADUATES = "SE.TER.CUAT.BA.ZS"

MAX_PLAUSIBLE = {"primary": 200, "secondary": 200, "tertiary": 200}
MAX_GAP_TO_NET = 50
SPIKE_JUMP = 35
SPIKE_NEIGHBOUR_SPREAD = 15

EXTRA_COUNTRIES = {
    "AND": "Andorra",
    "LBY": "Libya",
    "MCO": "Monaco",
    "PRK": "North Korea",
    "XKX": "Kosovo",
}

WORLD_PIPELINE = {
    "year": 2024,
    "primary_completion": 88,
    "lower_secondary_completion": 78,
    "upper_secondary_completion": 61,
    "tertiary_enrolment": None,
    "sources": {
        "completion": "UNESCO Institute for Statistics, via the UN SDG Report 2026 (Goal 4)",
        "tertiary": "World Bank World Development Indicators (SE.TER.ENRR, world aggregate)",
    },
}


def read_bulk_csv(path):
    lines = Path(path).read_text(encoding="utf-8-sig").splitlines()
    header = next(i for i, line in enumerate(lines) if line.startswith('"Country Name"'))
    table = {}
    for row in csv.DictReader(lines[header:]):
        values = {}
        for year in range(START_YEAR, END_YEAR + 1):
            raw = (row.get(str(year)) or "").strip()
            if raw:
                values[year] = round(float(raw), 1)
        table[row["Country Code"]] = {"name": row["Country Name"], "values": values}
    return table


def parse_api_json(payload):
    table = {}
    for record in payload[1] or []:
        iso3 = record.get("countryiso3code")
        if not iso3 or record.get("value") is None:
            continue
        year = int(record["date"])
        if START_YEAR <= year <= END_YEAR:
            entry = table.setdefault(iso3, {"name": record["country"]["value"], "values": {}})
            entry["values"][year] = round(float(record["value"]), 1)
    return table


def fetch_live(indicator):
    url = (
        "https://api.worldbank.org/v2/country/all/indicator/%s"
        "?format=json&per_page=20000&date=%d:%d" % (indicator, START_YEAR, END_YEAR + 1)
    )
    with urllib.request.urlopen(url, timeout=60) as response:
        return parse_api_json(json.load(response))


def latest(values, floor=LATEST_FROM):
    years = [y for y in values if y >= floor]
    if not years:
        return None
    year = max(years)
    return {"v": values[year], "y": year}


def is_suspect(key, value, net_secondary):
    if value > MAX_PLAUSIBLE[key]:
        return True
    if key == "secondary" and net_secondary is not None and net_secondary < 60 and value - net_secondary > MAX_GAP_TO_NET:
        return True
    return False


def isolated_spikes(values):
    years = sorted(values)
    flagged = []
    for before, year, after in zip(years, years[1:], years[2:]):
        v, prev, nxt = values[year], values[before], values[after]
        if (abs(v - prev) > SPIKE_JUMP and abs(v - nxt) > SPIKE_JUMP
                and abs(prev - nxt) < SPIKE_NEIGHBOUR_SPREAD):
            flagged.append(year)
    return flagged


def build(live=False):
    base = json.loads((SOURCE / "base_indicators.json").read_text(encoding="utf-8"))
    loader = fetch_live if live else (lambda code: read_bulk_csv(SOURCE / (code + ".csv")))

    tables = {key: loader(code) for key, code in SERIES.items()}
    graduates = loader(GRADUATES)

    countries = {c["iso3"]: c for c in base["countries"]}
    for iso3, name in EXTRA_COUNTRIES.items():
        countries.setdefault(iso3, {"iso3": iso3, "name": name, "group": None, "group_basis": None})

    years = list(range(START_YEAR, END_YEAR + 1))
    removed = []
    for iso3, country in countries.items():
        series = {}
        latest_values = {}
        for key, table in tables.items():
            values = dict(table.get(iso3, {}).get("values", {}))
            for year in [y for y, v in values.items() if is_suspect(key, v, country.get("secondary_net_enrolment"))]:
                removed.append((country["name"], key, year, values.pop(year)))
            for year in isolated_spikes(values):
                removed.append((country["name"], key, year, values.pop(year)))
            series[key] = [values.get(y) for y in years]
            latest_values[key] = latest(values)
        grads = latest(graduates.get(iso3, {}).get("values", {}))

        country["series"] = series if any(v is not None for s in series.values() for v in s) else None
        country["latest"] = latest_values
        country["graduates"] = grads

    world = dict(WORLD_PIPELINE)
    world_tertiary = tables["tertiary"].get("WLD", {}).get("values", {})
    if world_tertiary:
        world["tertiary_enrolment"] = world_tertiary[max(world_tertiary)]
        world["tertiary_year"] = max(world_tertiary)

    ordered = sorted(countries.values(), key=lambda c: c["name"])
    with_data = sum(1 for c in ordered if c["series"])

    meta = dict(base["meta"])
    meta.update({
        "generated": date.today().isoformat(),
        "sources": "World Bank World Development Indicators (UNESCO Institute for Statistics)",
        "countries_total": len(ordered),
        "countries_with_enrolment_series": with_data,
        "series_years": [START_YEAR, END_YEAR],
    })

    for name, key, year, value in removed:
        print("Excluded implausible value: %s, %s, %d = %s" % (name, key, year, value))

    return {
        "meta": meta,
        "world": world,
        "groups": base["groups"],
        "countries": ordered,
    }


def main():
    parser = argparse.ArgumentParser(description="Build EduRadar countries.js")
    parser.add_argument("--live", action="store_true", help="download series from the World Bank API")
    args = parser.parse_args()

    data = build(live=args.live)
    body = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    OUTPUT.write_text("window.EDU=" + body + ";\n", encoding="utf-8")
    print("Wrote %s: %d countries, %d with enrolment series" % (
        OUTPUT.name, data["meta"]["countries_total"], data["meta"]["countries_with_enrolment_series"]))


if __name__ == "__main__":
    sys.exit(main())
