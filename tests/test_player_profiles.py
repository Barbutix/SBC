import datetime as dt
import json
from pathlib import Path
import tempfile
import unittest
from scripts.refresh_player_profiles import parse_profile, profile_url, refresh

PLAYER = {"id": "sp:player:409104", "name": "Niko Springer"}
STAMP = "2026-12-16T21:00:00Z"


def page(identifier=PLAYER["id"], name=PLAYER["name"]):
    kpis = [("3-dart average", "95.16", "Best: 105.23"), ("180s", "34", "3.4 per match"),
            ("100+", "127", "12.7 per match"), ("140+", "72", "7.2 per match"),
            ("Checkout %", "40.7%", ""), ("Highest checkout", "112", "2 × 100+"),
            ("Win rate", "43.3%", "13 / 30"), ("Legs", "145:143", "won : lost")]
    return f'''<section class="player-head"><h1 class="player-name">{name}</h1>
      <button data-fav-id="{identifier}">Favourite</button><div class="facts">
      <span class="flag" aria-label="Germany">🇩🇪</span><span>Age: <b>26</b></span>
      <span>PDC Order of Merit: <b>#30</b></span></div></section>
      <section class="panel"><span class="panel-note">from the last 10 matches</span>
      <div class="kpis">''' + "".join(f'<div class="kpi"><span class="lbl">{label}</span><span class="val">{value}</span><span class="sub">{sub}</span></div>' for label, value, sub in kpis) + '''</div>
      <a class="avg-bar l"><span class="avg-val">92.6</span></a>
      <a class="avg-bar w"><span class="avg-val">105.2</span></a></section>
      <div class="form"><a class="l">L</a><a class="w">W</a></div>'''


class ProfileTests(unittest.TestCase):
    def test_scopes_and_chronological_orders_are_kept(self):
        p = parse_profile(page(), PLAYER, STAMP)
        self.assertEqual(p["sample"], 10)
        self.assertEqual(p["stats"]["played"], 30)
        self.assertEqual(p["stats"]["wins"], 13)
        self.assertEqual(p["stats"]["average"], 95.16)
        self.assertEqual(p["stats"]["bestAverage"], 105.23)
        self.assertEqual(p["stats"]["checkoutPercent"], 40.7)
        self.assertEqual((p["stats"]["legsWon"], p["stats"]["legsLost"]), (145, 143))
        self.assertEqual(p["trend"], [{"average": 92.6, "result": "L"}, {"average": 105.2, "result": "W"}])
        self.assertEqual(p["form"], ["L", "W"])
        self.assertEqual((p["country"], p["age"], p["rank"]), ("Germany", 26, 30))

    def test_missing_values_are_not_zero_and_real_zero_is_kept(self):
        html = page().replace('>95.16<', '>—<').replace('>34<', '>0<').replace('>40.7%<', '>999%<')
        p = parse_profile(html, PLAYER, STAMP)
        self.assertIsNone(p["stats"]["average"])
        self.assertEqual(p["stats"]["maximums"], 0)
        self.assertIsNone(p["stats"]["checkoutPercent"])

    def test_unconfirmed_identity_is_rejected(self):
        with self.assertRaises(ValueError):
            parse_profile(page(identifier="sp:player:999"), PLAYER, STAMP)
        with self.assertRaises(ValueError):
            parse_profile('<h1>Access denied</h1>', PLAYER, STAMP)
        with self.assertRaises(ValueError):
            profile_url({"id": "https://elsewhere.test/", "name": "Test"})

    def test_collects_verified_players_only_and_preserves_partial_failure(self):
        other = {"id": "sp:player:1077236", "name": "Tom Bissell"}
        now = dt.datetime(2026, 12, 16, 23, 30, tzinfo=dt.timezone.utc)  # 17th in Paris
        calls = []
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "profiles.json"
            old = {**parse_profile(page(identifier=other["id"], name=other["name"]), other, STAMP)}
            output.write_text(json.dumps({"players": [old]}))
            def fetch(url):
                calls.append(url)
                if '/api/' in url:
                    return json.dumps({"mock": False, "matches": [{"home": PLAYER, "away": other}]})
                if 'tom-bissell' in url:
                    raise TimeoutError()
                return page()
            payload = refresh(fetch, now, output)
            self.assertEqual(len(payload["players"]), 2)
            kept = next(p for p in payload["players"] if p["id"] == other["id"])
            self.assertTrue(kept["stale"])
            self.assertEqual(kept["updatedAt"], STAMP)
            self.assertEqual(sum('niko-springer' in url for url in calls), 1)
            self.assertTrue(any('/api/day/2026-12-17' in url for url in calls))
            self.assertTrue(any('/api/day/2026-12-18' in url for url in calls))

    def test_demo_or_broken_source_does_not_replace_published_data(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "profiles.json"
            output.write_text('{"players":[]}')
            with self.assertRaises(RuntimeError):
                refresh(lambda _: '{"mock":true,"matches":[]}', output=output)
            self.assertEqual(output.read_text(), '{"players":[]}')

    def test_no_profile_success_does_not_publish_empty_statistics(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "profiles.json"
            def fetch(url):
                return json.dumps({"mock": False, "matches": [{"home": PLAYER}]}) if '/api/' in url else '<h1>Unavailable</h1>'
            with self.assertRaises(RuntimeError):
                refresh(fetch, output=output)
            self.assertFalse(output.exists())


if __name__ == "__main__":
    unittest.main()
