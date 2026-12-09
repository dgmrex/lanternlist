#!/usr/bin/env python3
"""Refresh Lanternlist's convention list from Basecon.

Downloads https://basecon.io/api/cons.json (or reads --input), keeps upcoming
conventions whose listing includes role-playing games, and writes data/cons.json.
Street addresses and listing blurbs are left out of the file the site ships.

Basecon's list is free to use with a credit and a link to https://basecon.io.
Fetch it a few times a day at most. The GitHub Action runs this once a day.

This script does not write deadline dates. Those live in data/deadlines.json
and are added by hand only when a public page states the date.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.error
import urllib.request
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASECON_URL = "https://basecon.io/api/cons.json"
USER_AGENT = "Lanternlist/1.0 (+https://basecon.io; daily public-data refresh)"

MONTHS = {
    "January": 1,
    "February": 2,
    "March": 3,
    "April": 4,
    "May": 5,
    "June": 6,
    "July": 7,
    "August": 8,
    "September": 9,
    "October": 10,
    "November": 11,
    "December": 12,
}
SEASON_END_MONTH = {
    "spring": 5,
    "summer": 8,
    "fall": 11,
    "autumn": 11,
    "winter": 12,
}
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
FIELDS = (
    "slug",
    "url",
    "name",
    "edition",
    "title",
    "starts",
    "ends",
    "status",
    "expected",
    "online",
    "city",
    "country",
    "state",
    "region",
    "games",
    "games_included",
    "official_site",
    "tickets_url",
    "schedule_url",
    "hotel_url",
    "run_a_game_url",
    "source",
    "last_checked",
)


def as_list(value):
    return value if isinstance(value, list) else []


def is_date(value):
    return isinstance(value, str) and DATE_RE.fullmatch(value) is not None


def is_rpg(con):
    return "rpg" in as_list(con.get("games_included")) or "rpg" in as_list(con.get("games"))


def expected_is_upcoming(text, today):
    """True when a dateless 'usually runs then' note is still in the future."""
    if text is None:
        return True
    text = str(text).strip()
    if not text:
        return True

    year_only = re.fullmatch(r"(\d{4})", text)
    if year_only:
        return int(year_only.group(1)) >= today.year

    season = re.fullmatch(r"(Spring|Summer|Fall|Autumn|Winter)\s+(\d{4})", text, re.I)
    if season:
        year = int(season.group(2))
        end_month = SEASON_END_MONTH[season.group(1).lower()]
        if year != today.year:
            return year > today.year
        return today.month <= end_month

    named = re.fullmatch(r"([A-Za-z]+)\s+(\d{4})", text)
    if named and named.group(1).title() in MONTHS:
        year = int(named.group(2))
        month = MONTHS[named.group(1).title()]
        if year != today.year:
            return year > today.year
        return month >= today.month

    years = [int(year) for year in re.findall(r"\d{4}", text)]
    if years:
        return max(years) >= today.year
    return True


def is_upcoming(con, today):
    today_s = today.isoformat()
    ends = con.get("ends")
    starts = con.get("starts")
    if is_date(ends):
        return ends >= today_s
    if is_date(starts):
        return starts >= today_s
    return expected_is_upcoming(con.get("expected"), today)


def slim(con):
    """Keep planner fields. Drop street addresses, venues, and listing blurbs."""
    out = {}
    for key in FIELDS:
        if key not in con:
            continue
        value = con[key]
        if value is None or value == "" or value == []:
            continue
        out[key] = value
    return out


def select_cons(raw_cons, today):
    kept = []
    for con in raw_cons:
        if not isinstance(con, dict) or not is_rpg(con) or not is_upcoming(con, today):
            continue
        item = slim(con)
        if not item.get("slug"):
            continue
        kept.append(item)
    kept.sort(key=lambda con: (con.get("starts") or "9999-99-99", con.get("title") or "", con["slug"]))
    return kept


def build_payload(data, today):
    cons = select_cons(data.get("cons") or [], today)
    return {
        "attribution": "Free to use with a credit and a link to https://basecon.io. Please fetch a few times a day at most.",
        "source": BASECON_URL,
        "source_generated": data.get("generated"),
        "filtered": "Upcoming conventions whose Basecon listing includes role-playing games (rpg). Past conventions are omitted. Deadline dates are not in this file.",
        "as_of": today.isoformat(),
        "generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "count": len(cons),
        "statuses": data.get("statuses"),
        "cons": cons,
    }


def dump(payload):
    return json.dumps(payload, indent=2, ensure_ascii=False) + "\n"


def write_if_changed(path, payload):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        try:
            old = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            old = None
        if isinstance(old, dict) and old.get("cons") == payload["cons"]:
            return False
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(dump(payload), encoding="utf-8")
    temporary.replace(path)
    return True


def fetch_basecon(url):
    request = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        charset = response.headers.get_content_charset() or "utf-8"
        return json.loads(response.read().decode(charset))


def parse_today(value):
    if not value:
        return datetime.now(timezone.utc).date()
    if not DATE_RE.fullmatch(value):
        raise argparse.ArgumentTypeError("use YYYY-MM-DD")
    year, month, day = (int(part) for part in value.split("-"))
    return date(year, month, day)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Refresh data/cons.json from Basecon.")
    parser.add_argument("--input", type=Path, help="Read a local Basecon JSON file instead of downloading")
    parser.add_argument("--output", type=Path, default=ROOT / "data" / "cons.json")
    parser.add_argument("--today", type=parse_today, default=None, help="Override the UTC date as YYYY-MM-DD")
    parser.add_argument("--url", default=BASECON_URL)
    args = parser.parse_args(argv)
    today = args.today or datetime.now(timezone.utc).date()

    try:
        if args.input:
            data = json.loads(args.input.read_text(encoding="utf-8"))
        else:
            data = fetch_basecon(args.url)
    except (OSError, json.JSONDecodeError, urllib.error.URLError) as error:
        print(f"Could not read Basecon data: {error}", file=sys.stderr)
        return 1

    if not isinstance(data, dict) or not isinstance(data.get("cons"), list):
        print("Basecon data did not include a cons list.", file=sys.stderr)
        return 1

    payload = build_payload(data, today)
    changed = write_if_changed(args.output, payload)
    action = "Wrote" if changed else "No changes to"
    print(f"{action} {payload['count']} upcoming RPG conventions in {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
