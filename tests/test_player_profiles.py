import datetime as dt
import json
from pathlib import Path
import tempfile
import unittest
from scripts.refresh_player_profiles import parse_profile, profile_url, refresh

PLAYER = {"id": "sp:player:409104", "name": "Niko Springer"}
STAMP = "2026-12-16T21:00:00Z"


def data(identifier=PLAYER["id"], name=PLAYER["name"]):
    # The ten public match averages in the reference profile, latest first.
    averages = [90.93, 97.72, 88.59, 105.23, 100.99, 98.05, 87.71, 95.76, 94.04, 92.59]
    maximums = [1, 16, 5, 3, 1, 3, 1, 0, 4, 0]
    checkout = [57, 35, 48, 63, 55, None, 33, 50, 25, 0]
    matches = []
    for i in range(30):
        side = 'home' if i % 2 else 'away'
        stats = {"average_3_darts": averages[i], "scores_180s": maximums[i], "checkout_percentage": checkout[i], "highest_checkout": 112} if i < 10 else None
        match = {"id": str(i), "start": f"2026-11-{30-i:02d}T12:00:00Z", "status": "closed", "scoreUnit": "leg",
                 "home": {"id": identifier if side == 'home' else 'sp:player:1'},
                 "away": {"id": identifier if side == 'away' else 'sp:player:1'},
                 "homeScore": 6, "awayScore": 4, "winnerId": identifier if i < 13 else 'sp:player:1',
                 "stats": {side: stats}}
        matches.append(match)
    matches.append({**matches[0], "status": "live", "winnerId": None})
    return {"mock": False, "player": {"id": identifier, "name": name, "country": "Germany", "dateOfBirth": "2000-07-11"},
            "rankings": [{"name": "PDC Order of Merit", "rank": 30}], "matches": matches[::-1]}


class ProfileTests(unittest.TestCase):
    def test_scopes_and_chronological_orders_match_the_reference(self):
        p = parse_profile(data(), PLAYER, STAMP)
        self.assertEqual(p['sample'], 10)
        self.assertEqual(p['stats']['played'], 30)
        self.assertEqual(p['stats']['wins'], 13)
        self.assertEqual(p['stats']['average'], 95.16)
        self.assertEqual(p['stats']['bestAverage'], 105.23)
        self.assertEqual(p['stats']['maximums'], 34)
        self.assertEqual(p['stats']['checkoutPercent'], 40.67)
        self.assertEqual(p['coverage']['checkoutPercent'], 9)
        self.assertEqual(p['trend'][0]['average'], 92.59)
        self.assertEqual(p['trend'][-1]['average'], 90.93)
        self.assertEqual(p['form'][0], 'W')
        self.assertEqual((p['country'], p['age'], p['rank']), ('Germany', 26, 30))

    def test_missing_values_are_not_zero_and_real_zero_is_kept(self):
        raw = data()
        for m in raw['matches']:
            for s in m['stats'].values():
                if s:
                    s['average_3_darts'] = None
                    s['scores_180s'] = 0
                    s['checkout_percentage'] = 999
        p = parse_profile(raw, PLAYER, STAMP)
        self.assertIsNone(p['stats']['average'])
        self.assertEqual(p['stats']['maximums'], 0)
        self.assertIsNone(p['stats']['checkoutPercent'])

    def test_sets_are_never_counted_as_legs(self):
        raw = data()
        raw['matches'] = [{**raw['matches'][-1], 'status':'closed', 'scoreUnit':'set', 'winnerId':PLAYER['id']}]
        p = parse_profile(raw, PLAYER, STAMP)
        self.assertIsNone(p['stats']['legsWon'])
        self.assertIsNone(p['stats']['legsLost'])
        self.assertEqual(p['legMatches'], 0)

    def test_unconfirmed_identity_and_demo_data_are_rejected(self):
        for raw in [data(identifier='sp:player:999'), {**data(), 'mock':True}]:
            with self.assertRaises(ValueError):
                parse_profile(raw, PLAYER, STAMP)
        with self.assertRaises(ValueError):
            profile_url({'id':'https://elsewhere.test/', 'name':'Test'})

    def test_collects_verified_players_only_and_preserves_partial_failure(self):
        other = {'id':'sp:player:1077236', 'name':'Tom Bissell'}
        now = dt.datetime(2026,12,16,23,30,tzinfo=dt.timezone.utc)  # 17th in Paris
        calls = []
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / 'profiles.json'
            old = parse_profile(data(**{'identifier':other['id'], 'name':other['name']}),other,STAMP)
            output.write_text(json.dumps({'players':[old]}))
            def fetch(url):
                calls.append(url)
                if '/api/player/' in url:
                    if '1077236' in url:
                        raise TimeoutError()
                    return json.dumps(data())
                return json.dumps({'mock':False,'matches':[{'home':PLAYER,'away':other}]})
            payload = refresh(fetch,now,output)
            self.assertEqual(len(payload['players']),2)
            kept = next(p for p in payload['players'] if p['id']==other['id'])
            self.assertTrue(kept['stale'])
            self.assertEqual(kept['updatedAt'],STAMP)
            self.assertEqual(sum('/api/player/sp%3Aplayer%3A409104' in url for url in calls),1)
            self.assertTrue(any('/api/day/2026-12-17' in url for url in calls))
            self.assertTrue(any('/api/day/2026-12-18' in url for url in calls))

    def test_broken_source_does_not_replace_published_data(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / 'profiles.json'
            output.write_text('{"players":[]}')
            with self.assertRaises(RuntimeError):
                refresh(lambda _: '{"mock":true,"matches":[]}',output=output)
            self.assertEqual(output.read_text(),'{"players":[]}')

    def test_no_profile_success_does_not_publish_empty_statistics(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / 'profiles.json'
            def fetch(url):
                return '{"mock":true}' if '/api/player/' in url else json.dumps({'mock':False,'matches':[{'home':PLAYER}]})
            with self.assertRaises(RuntimeError):
                refresh(fetch,output=output)
            self.assertFalse(output.exists())


if __name__ == '__main__':
    unittest.main()
