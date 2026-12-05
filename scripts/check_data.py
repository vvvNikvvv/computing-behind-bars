#!/usr/bin/env python3
"""Check the CSV files in data/ against docs/data-dictionary.md: programs.csv,
sources.csv, and the two state-level map layers (state-prisoners.csv, approved-peps.csv).

Usage (from the repo root):
    python3 scripts/check_data.py           # normal check
    python3 scripts/check_data.py --final   # also fail on example rows and < 10 sources

ERRORs break the site or the data rules and must be fixed. WARNINGs are things
a person should look at but that may be fine. Exits with status 1 if there are
any errors. Uses only the Python standard library.
"""

import argparse
import csv
import datetime as dt
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROGRAMS = ROOT / "data" / "programs.csv"
SOURCES = ROOT / "data" / "sources.csv"
PRISONERS = ROOT / "data" / "state-prisoners.csv"
PEPS = ROOT / "data" / "approved-peps.csv"
STATES_GEOJSON = ROOT / "data" / "us-states.geojson"

PROGRAM_COLUMNS = [
    "id", "institution", "city", "state", "latitude", "longitude",
    "education_partner", "partner_type", "computing_offering", "program_type",
    "credential", "credential_field", "description", "start_year", "source_ids",
    "last_verified", "verification_status",
]
OPTIONAL_PROGRAM_COLUMNS = {"start_year"}  # may be left empty
PRISONER_COLUMNS = ["state", "state_name", "prisoners_2023", "notes"]
PEP_COLUMNS = ["opeid", "institution", "locations", "institution_state", "prison_state", "institution_type", "notes"]
SOURCE_COLUMNS = ["id", "author_org", "title", "date", "url", "category", "used_for", "notes"]
SOURCE_REQUIRED = ["id", "author_org", "title", "url", "category"]

# Allowed values. Keep in sync with docs/data-dictionary.md and js/map.js (TYPES, STATUS_LABEL).
PROGRAM_TYPES = ["Degree pathway", "Certificate", "Standalone course", "Other computing education"]
CREDENTIAL_FIELDS = ["Computing", "Non-computing", "None"]
STATUSES = ["verified", "pending", "historical", "example"]
# New partner types are allowed if the team agrees, so an unknown one is only a warning.
PARTNER_TYPES = ["Public university", "Private college", "Community college", "Nonprofit", "Corrections department"]

STATE_NAMES = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California",
    "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware", "DC": "District of Columbia",
    "FL": "Florida", "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois",
    "IN": "Indiana", "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana",
    "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota",
    "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada",
    "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York",
    "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon",
    "PA": "Pennsylvania", "PR": "Puerto Rico", "RI": "Rhode Island", "SC": "South Carolina",
    "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont",
    "VA": "Virginia", "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming",
}
MIN_SOURCES = 10


class Report:
    def __init__(self):
        self.items = []

    def error(self, where, msg):
        self.items.append(("ERROR", where, msg))

    def warn(self, where, msg):
        self.items.append(("WARNING", where, msg))

    def count(self, level):
        return sum(1 for lvl, _, _ in self.items if lvl == level)

    def print(self):
        color = sys.stdout.isatty()
        paint = {"ERROR": "\033[31m", "WARNING": "\033[33m"}
        for level, where, msg in self.items:
            tag = f"{paint[level]}{level}\033[0m" if color else level
            print(f"{where}  {tag}  {msg}")
        e, w = self.count("ERROR"), self.count("WARNING")
        if self.items:
            print()
        print(f"{e} error{'s' * (e != 1)}, {w} warning{'s' * (w != 1)}.")


def read_csv(path, report):
    """Return (header, [(line_number, row_dict), ...]) with values stripped,
    the same way js/csv.js reads them."""
    rel = path.relative_to(ROOT)
    if not path.exists():
        report.error(rel, "file not found")
        return [], []
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.reader(f)
        rows = []
        header = None
        for raw in reader:
            if not any(v.strip() for v in raw):
                continue
            if header is None:
                header = [h.strip() for h in raw]
                continue
            if len(raw) > len(header):
                report.error(f"{rel}:{reader.line_num}",
                             f"row has {len(raw)} fields but the header has {len(header)} "
                             "(an unquoted comma? Wrap text containing commas in double quotes). "
                             "Other checks skipped for this row")
                continue
            row = {k: (raw[i].strip() if i < len(raw) else "") for i, k in enumerate(header)}
            rows.append((reader.line_num, row))
    return header or [], rows


def check_header(header, expected, rel, report, renamed=None):
    renamed = renamed or {}
    for col in expected:
        if col not in header:
            report.error(rel, f'missing column "{col}"')
    for col in header:
        if col in renamed:
            report.error(rel, f'column "{col}" is no longer used: {renamed[col]}')
        elif col not in expected:
            report.warn(rel, f'unknown column "{col}" (the site ignores it; check the spelling)')
    if len(header) != len(set(header)):
        report.error(rel, "the header repeats a column name")


def check_enum(value, allowed, field, where, report, strict=True):
    if value in allowed:
        return
    close = [a for a in allowed if a.lower() == value.lower()]
    hint = f' Did you mean "{close[0]}"?' if close else f" Allowed: {', '.join(allowed)}."
    msg = f'{field} "{value}" is not an allowed value.{hint}'
    if strict or close:
        report.error(where, msg + (" The map's filters match exactly, so this row would be hidden." if strict else ""))
    else:
        report.warn(where, msg + " New values are fine if the team agreed; update the data dictionary.")


# ---------- Geometry (is the point inside its state?) ----------

def load_states():
    try:
        data = json.loads(STATES_GEOJSON.read_text())
    except (OSError, ValueError):
        return {}
    polys = {}
    for f in data["features"]:
        g = f["geometry"]
        polys[f["properties"]["name"]] = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
    return polys


def in_ring(lon, lat, ring):
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][:2]
        xj, yj = ring[j][:2]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def state_at(lon, lat, polys):
    for name, multipoly in polys.items():
        for poly in multipoly:
            if in_ring(lon, lat, poly[0]) and not any(in_ring(lon, lat, hole) for hole in poly[1:]):
                return name
    return None


# ---------- Checks ----------

def check_sources(report, final):
    rel = SOURCES.relative_to(ROOT)
    header, rows = read_csv(SOURCES, report)
    check_header(header, SOURCE_COLUMNS, rel, report)
    sources = {}
    for line, s in rows:
        where = f"{rel}:{line}"
        for col in SOURCE_REQUIRED:
            if col in header and not s.get(col):
                report.error(where, f"{col} is empty")
        sid = s.get("id", "")
        if sid:
            if sid in sources:
                report.error(where, f'id "{sid}" is used more than once')
            elif not re.fullmatch(r"S\d{2,}", sid):
                report.warn(where, f'id "{sid}" should look like S01, S02, …')
            sources[sid] = (line, s)
        url = s.get("url", "")
        if url and not re.match(r"https?://", url):
            report.error(where, f'url "{url}" must start with http:// or https://')
        if "date" in header and not s.get("date"):
            report.warn(where, 'date is empty (use "n.d." if the source has none)')
        if is_example_source(s):
            (report.error if final else report.warn)(where, f'"{sid}" is an example row; delete it before submitting')
    return sources


def is_example_source(s):
    return s.get("id") == "S00" or any("EXAMPLE" in v for v in s.values())


def check_programs(report, final, sources):
    rel = PROGRAMS.relative_to(ROOT)
    header, rows = read_csv(PROGRAMS, report)
    check_header(header, PROGRAM_COLUMNS, rel, report, renamed={
        "source_title": "replaced by source_ids (titles now come from sources.csv)",
        "source_url": "replaced by source_ids (URLs now come from sources.csv)",
    })
    polys = load_states()
    today = dt.date.today()
    ids = {}
    cited = defaultdict(list)
    facilities = defaultdict(list)  # (state, normalized name) -> [(line, row)]
    seen_programs = {}

    for line, p in rows:
        where = f"{rel}:{line}"
        for col in PROGRAM_COLUMNS:
            if col in header and col not in OPTIONAL_PROGRAM_COLUMNS and not p.get(col):
                report.error(where, f"{col} is empty")

        pid = p.get("id", "")
        if pid:
            if pid in ids:
                report.error(where, f'id "{pid}" is also used on line {ids[pid]}')
            else:
                ids[pid] = line
            if not re.fullmatch(r"[A-Z]{2}-\d{3,}", pid):
                report.warn(where, f'id "{pid}" should look like CA-001')

        st = p.get("state", "")
        if st and st not in STATE_NAMES:
            upper = st.upper()
            hint = f' Did you mean "{upper}"?' if upper in STATE_NAMES else ""
            report.error(where, f'state "{st}" is not a two-letter U.S. state code.{hint}')

        for field, allowed, strict in [
            ("program_type", PROGRAM_TYPES, True),
            ("credential_field", CREDENTIAL_FIELDS, True),
            ("verification_status", STATUSES, True),
            ("partner_type", PARTNER_TYPES, False),
        ]:
            if p.get(field):
                check_enum(p[field], allowed, field, where, report, strict)

        cred, cfield = p.get("credential", ""), p.get("credential_field", "")
        if cred and cfield:
            if (cred == "None") != (cfield == "None"):
                report.warn(where, f'credential is "{cred}" but credential_field is "{cfield}"; '
                                   'both should be "None" or neither')

        # Coordinates
        lat = lon = None
        try:
            lat, lon = float(p.get("latitude", "")), float(p.get("longitude", ""))
        except ValueError:
            if p.get("latitude") and p.get("longitude"):
                report.error(where, "latitude/longitude must be decimal numbers, e.g. 32.5834, -116.9274")
        if lat is not None:
            if lon > 0:
                report.error(where, f"longitude {lon} is positive; U.S. longitudes are negative")
            elif abs(lat) > 90 or not (17 <= lat <= 72 and -180 <= lon <= -64):
                report.error(where, f"({lat}, {lon}) is not in the United States. Are latitude and longitude swapped?")
            elif polys and st in STATE_NAMES:
                found = state_at(lon, lat, polys)
                if found is None:
                    # The outlines are simplified, so a facility on a shoreline can fall just
                    # outside. Accept it if a point about 2 km away is in the right state.
                    d = 0.02
                    near = {state_at(lon + dx, lat + dy, polys) for dx in (-d, 0, d) for dy in (-d, 0, d)}
                    if STATE_NAMES[st] in near:
                        found = STATE_NAMES[st]
                if found is None:
                    report.warn(where, f"({lat}, {lon}) is not inside any state outline (in the water?). Check the coordinates")
                elif found != STATE_NAMES[st]:
                    report.warn(where, f"({lat}, {lon}) is in {found}, but state is {st}")

        # Dates
        lv = p.get("last_verified", "")
        if lv:
            try:
                d = dt.date.fromisoformat(lv)
                if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", lv):
                    raise ValueError
                if d > today:
                    report.error(where, f"last_verified {lv} is in the future")
                elif (today - d).days > 365:
                    report.warn(where, f"last_verified {lv} is over a year ago; re-check the source")
            except ValueError:
                report.error(where, f'last_verified "{lv}" must be a date written YYYY-MM-DD '
                                    "(spreadsheets sometimes reformat dates)")

        sy = p.get("start_year", "")
        if sy and not (re.fullmatch(r"\d{4}", sy) and 1950 <= int(sy) <= today.year):
            report.error(where, f'start_year "{sy}" must be a four-digit year no later than {today.year} (or empty if unknown)')

        # Sources
        for sid in [s.strip() for s in p.get("source_ids", "").split(";") if s.strip()]:
            cited[sid].append(pid)
            if sid not in sources:
                report.error(where, f'source "{sid}" is not in data/sources.csv')

        if p.get("verification_status") == "example":
            (report.error if final else report.warn)(where, f'"{pid}" is an example row; delete it before submitting')

        # Facility consistency
        name = p.get("institution", "")
        if name and st:
            facilities[(st, re.sub(r"[^a-z0-9]", "", name.lower()))].append((line, p))

        key = (name, st, p.get("education_partner"), p.get("computing_offering"))
        if all(key):
            if key in seen_programs:
                report.warn(where, f"looks like a duplicate of line {seen_programs[key]} "
                                   "(same facility, partner, and offering)")
            else:
                seen_programs[key] = line

    check_facilities(facilities, rel, report)
    return cited


def check_facilities(facilities, rel, report):
    coords = []
    for (st, _), entries in facilities.items():
        first_line, first = entries[0]
        spellings = sorted({p["institution"] for _, p in entries})
        if len(spellings) > 1:
            report.error(f"{rel}:{first_line}",
                         f"facility is spelled {len(spellings)} ways ({' / '.join(spellings)}); "
                         "the map would show separate markers. Use one spelling")
        for line, p in entries[1:]:
            for col in ("city", "latitude", "longitude"):
                if p.get(col) != first.get(col):
                    report.warn(f"{rel}:{line}",
                                f'{col} "{p.get(col)}" differs from line {first_line} ("{first.get(col)}") '
                                "for the same facility; the map uses the first row's location")
        try:
            coords.append((first_line, st, first["institution"], float(first["latitude"]), float(first["longitude"])))
        except (KeyError, ValueError):
            pass

    # Different names at (nearly) the same spot often means one facility spelled two ways.
    for i, a in enumerate(coords):
        for b in coords[i + 1:]:
            if a[1] == b[1] and abs(a[3] - b[3]) < 0.005 and abs(a[4] - b[4]) < 0.005:
                report.warn(f"{rel}:{b[0]}",
                            f'"{b[2]}" is at almost the same location as "{a[2]}" (line {a[0]}). '
                            "Same facility? If so, use one name")


def check_state_layers(report):
    """The two state-level datasets drawn as map shading (see the data dictionary)."""
    rel = PRISONERS.relative_to(ROOT)
    header, rows = read_csv(PRISONERS, report)
    check_header(header, PRISONER_COLUMNS, rel, report)
    seen = set()
    for line, r in rows:
        where, st = f"{rel}:{line}", r.get("state", "")
        if st not in STATE_NAMES:
            report.error(where, f'state "{st}" is not a two-letter U.S. state code')
        elif r.get("state_name") != STATE_NAMES[st]:
            report.error(where, f'state_name "{r.get("state_name")}" should be "{STATE_NAMES[st]}" (the map matches on it)')
        if st in seen:
            report.error(where, f'state "{st}" appears more than once')
        seen.add(st)
        n = r.get("prisoners_2023", "")
        if n and not re.fullmatch(r"\d+", n):
            report.error(where, f'prisoners_2023 "{n}" must be a whole number with no commas')
        if not n and not r.get("notes"):
            report.warn(where, "prisoners_2023 is empty; say why in notes")

    rel = PEPS.relative_to(ROOT)
    header, rows = read_csv(PEPS, report)
    check_header(header, PEP_COLUMNS, rel, report)
    for line, r in rows:
        where = f"{rel}:{line}"
        for col in ("opeid", "institution", "institution_state", "prison_state"):
            if col in header and not r.get(col):
                report.error(where, f"{col} is empty")
        if r.get("opeid") and not re.fullmatch(r"\d{8}", r["opeid"]):
            report.error(where, f'opeid "{r["opeid"]}" should be 8 digits (keep leading zeros: format the column as text)')
        for col in ("institution_state", "prison_state"):
            if r.get(col) and r[col] not in STATE_NAMES:
                report.error(where, f'{col} "{r[col]}" is not a two-letter U.S. state code')
        if r.get("prison_state") != r.get("institution_state") and not r.get("notes"):
            report.warn(where, "prison_state differs from institution_state; explain why in notes")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--final", action="store_true",
                        help="submission check: example rows are errors and at least 10 sources are required")
    args = parser.parse_args()

    report = Report()
    sources = check_sources(report, args.final)
    cited = check_programs(report, args.final, sources)
    check_state_layers(report)

    srel = SOURCES.relative_to(ROOT)
    for sid, (line, s) in sources.items():
        if sid not in cited and not s.get("used_for") and not is_example_source(s):
            report.warn(f"{srel}:{line}", f'"{sid}" is not cited by any program and used_for is empty')

    real = [s for _, s in sources.values() if not is_example_source(s)]
    if len(real) < MIN_SOURCES:
        msg = f"{len(real)} sources so far; the final resource list needs at least {MIN_SOURCES}"
        (report.error if args.final else report.warn)(str(srel), msg)

    report.print()
    return 1 if report.count("ERROR") else 0


if __name__ == "__main__":
    sys.exit(main())
