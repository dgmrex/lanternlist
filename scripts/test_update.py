#!/usr/bin/env python3
"""Tests for the Basecon filter. Run from the repo root: python3 scripts/test_update.py"""

import json
import tempfile
import unittest
from datetime import date
from pathlib import Path

import update

TODAY = date(2026, 12, 9)


def con(**kwargs):
    base = {
        "slug": "sample-con",
        "name": "Sample Con",
        "title": "Sample Con 2027",
        "starts": "2027-03-01",
        "ends": "2027-03-03",
        "status": "verified",
        "games_included": ["rpg"],
        "city": "Madison",
        "country": "US",
        "state": "WI",
    }
    base.update(kwargs)
    return base


class FilterTests(unittest.TestCase):
    def test_rpg_detection(self):
        self.assertTrue(update.is_rpg(con()))
        self.assertTrue(update.is_rpg(con(games=["rpg"], games_included=[])))
        self.assertFalse(update.is_rpg(con(games_included=["board"], games=["board"])))
        self.assertFalse(update.is_rpg(con(games_included=None, games=None)))

    def test_dated_window(self):
        self.assertFalse(update.is_upcoming(con(starts="2026-10-23", ends="2026-10-25"), TODAY))
        self.assertTrue(update.is_upcoming(con(starts="2026-12-09", ends="2026-12-09"), TODAY))
        self.assertFalse(update.is_upcoming(con(starts="2026-12-08", ends="2026-12-08"), TODAY))
        self.assertTrue(update.is_upcoming(con(starts="2026-12-18", ends="2026-12-18"), TODAY))
        self.assertTrue(update.is_upcoming(con(starts="2027-08-05", ends="2027-08-08"), TODAY))

    def test_expected_windows(self):
        self.assertTrue(update.expected_is_upcoming("November 2027", TODAY))
        self.assertFalse(update.expected_is_upcoming("November 2026", TODAY))
        self.assertTrue(update.expected_is_upcoming("December 2026", TODAY))
        self.assertTrue(update.expected_is_upcoming("Fall 2027", TODAY))
        self.assertFalse(update.expected_is_upcoming("Fall 2026", TODAY))
        self.assertTrue(update.expected_is_upcoming("2027", TODAY))
        self.assertTrue(update.expected_is_upcoming("2026", TODAY))
        self.assertFalse(update.expected_is_upcoming("2025", TODAY))
        dateless = con(starts=None, ends=None, status="expected", expected="June 2027")
        self.assertTrue(update.is_upcoming(dateless, TODAY))
        past = con(starts=None, ends=None, status="expected", expected="May 2026")
        self.assertFalse(update.is_upcoming(past, TODAY))

    def test_select_keeps_rpg_only_and_strips_private_fields(self):
        raw = [
            con(slug="keep", title="Keep"),
            con(slug="board", title="Board Only", games_included=["board"], games=["board"]),
            con(
                slug="past",
                title="Past",
                starts="2026-01-01",
                ends="2026-01-02",
                address="DROPME_LOCATION_TOKEN",
                venue="DROPME_VENUE_TOKEN",
                about="DROPME_BLURB_TOKEN",
            ),
            con(
                slug="rich",
                title="Rich",
                address="DROPME_LOCATION_TOKEN",
                venue="DROPME_VENUE_TOKEN",
                about="DROPME_BLURB_TOKEN",
                social=[{"name": "Site", "url": "https://example.com/listing"}],
                online=None,
            ),
        ]
        kept = update.select_cons(raw, TODAY)
        slugs = [item["slug"] for item in kept]
        self.assertEqual(slugs, ["keep", "rich"])
        blob = json.dumps(kept)
        self.assertNotIn("address", blob)
        self.assertNotIn("venue", blob)
        self.assertNotIn("DROPME_", blob)
        self.assertNotIn("example.com", blob)

    def test_write_skips_identical_cons(self):
        payload = update.build_payload({"generated": "2026-12-09T00:00:00Z", "cons": [con()], "statuses": {}}, TODAY)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "cons.json"
            self.assertTrue(update.write_if_changed(path, payload))
            first = path.read_text(encoding="utf-8")
            again = dict(payload)
            again["generated"] = "2026-12-10T00:00:00Z"
            again["as_of"] = "2026-12-10"
            self.assertFalse(update.write_if_changed(path, again))
            self.assertEqual(path.read_text(encoding="utf-8"), first)


if __name__ == "__main__":
    unittest.main()
