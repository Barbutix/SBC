"""Collect public player profiles for today's and tomorrow's fixtures (stdlib only)."""
import concurrent.futures
import datetime as dt
import json
from pathlib import Path
import re
import unicodedata
from urllib.request import Request, urlopen
from urllib.parse import urlparse, quote
from zoneinfo import ZoneInfo

SOURCE = "https://dartsexplorer.com"
OUTPUT = Path(__file__).resolve().parents[1] / "site/player-profiles.json"
ID = re.compile(r"^(sp|sr):player:(\d{1,12})$")


def numeric(value, maximum=100000):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value <= maximum else None


def profile_url(player):
    match = ID.fullmatch(player.get("id", ""))
    if not match:
        raise ValueError("Invalid player identifier")
    slug = unicodedata.normalize("NFKD", player["name"]).encode("ascii", "ignore").decode().lower()
    slug = re.sub(r"[^a-z0-9]+", "-", slug).strip("-") or "player"
    return f"{SOURCE}/en/player/{slug}-{match[1]}{match[2]}"


def parse_profile(body, player, timestamp):
    person = body.get("player") or {}
    if body.get("mock") is not False or person.get("id") != player["id"] or not isinstance(body.get("matches"), list):
        raise ValueError("Player identity or source not confirmed")
    if not isinstance(person.get("name"), str) or not person["name"].strip():
        raise ValueError("Missing player name")
    identifier = player["id"]
    completed = [m for m in body["matches"] if isinstance(m, dict)
                 and (m.get("status") in {"closed", "ended", "finished"} or m.get("matchStatus") == "ended")
                 and any((m.get(side) or {}).get("id") == identifier for side in ("home", "away"))]
    completed.sort(key=lambda m: m.get("start") or "", reverse=True)
    completed = completed[:30]
    def side(m):
        return "home" if (m.get("home") or {}).get("id") == identifier else "away"
    def result(m):
        if m.get("winnerId") == identifier:
            return "W"
        opponent = "away" if side(m) == "home" else "home"
        return "L" if m.get("winnerId") and m[opponent].get("id") == m["winnerId"] else None
    recent = [(m, (m.get("stats") or {}).get(side(m)) or {}) for m in completed]
    recent = [(m, s) for m, s in recent if any(numeric(s.get(key)) is not None for key in
              ("average_3_darts", "scores_180s", "scores_100s_plus", "scores_140s_plus", "checkout_percentage", "highest_checkout"))][:10]
    stats, coverage = {}, {}
    definitions = [("average", "average_3_darts", "mean", 180), ("maximums", "scores_180s", "sum", 100000),
                   ("scores100plus", "scores_100s_plus", "sum", 100000), ("scores140plus", "scores_140s_plus", "sum", 100000),
                   ("checkoutPercent", "checkout_percentage", "mean", 100), ("highestCheckout", "highest_checkout", "max", 170)]
    for key, raw, operation, limit in definitions:
        values = [numeric(s.get(raw), limit) for _, s in recent]
        values = [v for v in values if v is not None]
        coverage[key] = len(values)
        stats[key] = round(sum(values) / len(values), 2) if values and operation == "mean" else (max(values) if operation == "max" else sum(values)) if values else None
    averages = [numeric(s.get("average_3_darts"), 180) for _, s in recent]
    stats["bestAverage"] = max((a for a in averages if a is not None), default=None)
    outcomes = [result(m) for m in completed if result(m)]
    stats.update(wins=outcomes.count("W") if outcomes else None, played=len(outcomes),
                 winRate=round(100 * outcomes.count("W") / len(outcomes), 2) if outcomes else None)
    legs = [m for m in completed if m.get("scoreUnit") == "leg"
            and all(numeric(m.get(key)) is not None for key in ("homeScore", "awayScore"))]
    stats["legsWon"] = sum(m[side(m) + "Score"] for m in legs) if legs else None
    stats["legsLost"] = sum(m[("away" if side(m) == "home" else "home") + "Score"] for m in legs) if legs else None
    trend = [{"average": average, "result": result(m)} for (m, _), average in zip(recent, averages) if average is not None][::-1]
    age = None
    try:
        birthday = dt.date.fromisoformat(person.get("dateOfBirth", ""))
        date = dt.date.fromisoformat(timestamp[:10])
        age = date.year - birthday.year - ((date.month, date.day) < (birthday.month, birthday.day))
        if not 0 <= age < 110:
            age = None
    except (ValueError, TypeError):
        pass
    rank = next((r.get("rank") for r in body.get("rankings", []) if r.get("name") == "PDC Order of Merit"), None)
    return {"id": identifier, "name": person["name"][:180], "aliases": list(dict.fromkeys([player["name"], person["name"]])),
            "url": profile_url(person), "country": str(person.get("country") or "")[:60],
            "age": age, "rank": rank if isinstance(rank, int) and rank > 0 else None,
            "updatedAt": timestamp, "sample": len(recent), "coverage": coverage, "legMatches": len(legs),
            "stats": stats, "trend": trend, "form": [result(m) for m in completed[:10] if result(m)], "stale": False}


def download(url):
    if urlparse(url).netloc != "dartsexplorer.com":
        raise ValueError("Unexpected source")
    req = Request(url, headers={"User-Agent": "SBC-Player-Profiles/1.0 (+https://barbutix.github.io/SBC/)", "Accept": "text/html,application/json"})
    with urlopen(req, timeout=15) as response:
        if urlparse(response.geturl()).netloc != "dartsexplorer.com":
            raise ValueError("Unexpected redirect")
        content = response.read(2_000_001)
        if len(content) > 2_000_000:
            raise ValueError("Response too large")
        return content.decode("utf-8")


def refresh(fetch=download, now=None, output=OUTPUT):
    now = now or dt.datetime.now(dt.timezone.utc)
    timestamp = now.isoformat().replace("+00:00", "Z")
    today = now.astimezone(ZoneInfo("Europe/Paris")).date()
    paths = ["/api/live", f"/api/day/{today}", f"/api/day/{today + dt.timedelta(days=1)}"]
    players = {}
    verified = 0
    for path in paths:
        try:
            body = json.loads(fetch(SOURCE + path))
            if body.get("mock") is not False or not isinstance(body.get("matches"), list):
                raise ValueError("Unverified fixture source")
            verified += 1
            for match in body["matches"]:
                for side in ("home", "away"):
                    p = match.get(side) or {}
                    if ID.fullmatch(p.get("id", "")) and isinstance(p.get("name"), str) and p["name"].strip():
                        players.setdefault(p["id"], p)
        except Exception as error:
            print(f"::warning::{path}: {type(error).__name__}: {error}")
    if not verified:
        raise RuntimeError("No verified fixtures; preserving existing profiles")
    previous = {}
    if output.exists():
        previous = {p["id"]: p for p in json.loads(output.read_text()).get("players", [])}

    def collect(player):
        try:
            return parse_profile(json.loads(fetch(SOURCE + "/api/player/" + quote(player["id"], safe=""))), player, timestamp)
        except Exception as error:
            print(f"::warning::Profile {player['id']}: {type(error).__name__}: {error}")
            if player["id"] in previous:
                return {**previous[player["id"]], "stale": True}
            return {"id": player["id"], "name": player["name"], "aliases": [player["name"]], "url": profile_url(player), "updatedAt": None, "stats": {}, "trend": [], "form": [], "stale": True}

    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(collect, list(players.values())[:200]))
    # If all profile requests fail, keep the last successful publication and flag the run.
    if results and all(p["stale"] for p in results):
        raise RuntimeError("All player profiles failed; preserving existing publication")
    payload = {"schema": 1, "generatedAt": timestamp, "source": SOURCE + "/en/", "players": sorted(results, key=lambda p: p["id"])}
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    print(f"Published {len(results)} profiles ({sum(not p['stale'] for p in results)} fresh)")
    return payload


if __name__ == "__main__":
    refresh()
