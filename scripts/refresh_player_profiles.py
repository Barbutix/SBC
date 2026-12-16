"""Collect public player profiles for today's and tomorrow's fixtures (stdlib only)."""
import concurrent.futures
import datetime as dt
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import unicodedata
from urllib.request import Request, urlopen
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

SOURCE = "https://dartsexplorer.com"
OUTPUT = Path(__file__).resolve().parents[1] / "site/player-profiles.json"
ID = re.compile(r"^(sp|sr):player:(\d{1,12})$")


class Node:
    def __init__(self, tag="", attrs=()):
        self.tag, self.attrs, self.children = tag, dict(attrs), []

    @property
    def text(self):
        return " ".join("".join(c if isinstance(c, str) else c.text for c in self.children).split())

    def find(self, cls=None, tag=None):
        result = []
        for child in self.children:
            if isinstance(child, Node):
                if (cls is None or cls in child.attrs.get("class", "").split()) and (tag is None or tag == child.tag):
                    result.append(child)
                result.extend(child.find(cls, tag))
        return result


class Page(HTMLParser):
    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.root = Node()
        self.stack = [self.root]
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        node = Node(tag, attrs)
        self.stack[-1].children.append(node)
        if tag not in {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}:
            self.stack.append(node)

    def handle_endtag(self, tag):
        for pos in range(len(self.stack) - 1, 0, -1):
            if self.stack[pos].tag == tag:
                self.stack = self.stack[:pos]
                break

    def handle_data(self, data):
        self.stack[-1].children.append(data)


def number(value, maximum=100000):
    match = re.search(r"\d+(?:\.\d+)?", value or "")
    result = float(match[0]) if match else None
    return result if result is not None and 0 <= result <= maximum else None


def profile_url(player):
    match = ID.fullmatch(player.get("id", ""))
    if not match:
        raise ValueError("Invalid player identifier")
    slug = unicodedata.normalize("NFKD", player["name"]).encode("ascii", "ignore").decode().lower()
    slug = re.sub(r"[^a-z0-9]+", "-", slug).strip("-") or "player"
    return f"{SOURCE}/en/player/{slug}-{match[1]}{match[2]}"


def parse_profile(html, player, timestamp):
    root = Page(html).root
    head = next(iter(root.find("player-head")), None)
    # Confirm the identifier: a redirected/mismatched profile must never be shown.
    if not head or not any(n.attrs.get("data-fav-id") == player["id"] for n in head.find(tag="button")):
        raise ValueError("Player identity not confirmed")
    name = next(iter(head.find("player-name")), None)
    if not name or not name.text:
        raise ValueError("Missing player name")
    facts = next(iter(head.find("facts")), Node())
    flag = next(iter(facts.find("flag")), Node())
    stats, trend, form = {}, [], []
    for kpi in root.find("kpi"):
        field = lambda cls: next(iter(kpi.find(cls)), Node()).text
        label, value, sub = field("lbl").lower(), field("val"), field("sub")
        mapping = {"3-dart average": "average", "180s": "maximums", "100+": "scores100plus", "140+": "scores140plus", "checkout %": "checkoutPercent", "highest checkout": "highestCheckout", "win rate": "winRate"}
        if label in mapping:
            stats[mapping[label]] = number(value, 100 if label in {"checkout %", "win rate"} else 180 if label == "highest checkout" else 100000)
        if label == "3-dart average":
            stats["bestAverage"] = number(sub, 180)
        if label == "win rate":
            match = re.fullmatch(r"(\d+)\s*/\s*(\d+)", sub)
            if match:
                stats.update(wins=int(match[1]), played=int(match[2]))
        if label == "legs":
            match = re.fullmatch(r"(\d+)\s*:\s*(\d+)", value)
            if match:
                stats.update(legsWon=int(match[1]), legsLost=int(match[2]))
    for bar in root.find("avg-bar")[:10]:
        val = next(iter(bar.find("avg-val")), Node()).text
        average = number(val, 180)
        if average is not None:
            trend.append({"average": average, "result": "W" if "w" in bar.attrs.get("class", "").split() else "L"})
    form_node = next(iter(root.find("form")), Node())
    form = [n.text for n in form_node.find(tag="a") if n.text in {"W", "L", "D"}][:10]
    note = next((p.find("panel-note")[0].text for p in root.find("panel") if p.find("kpis") and p.find("panel-note")), "")
    sample_match = re.fullmatch(r"from the last (\d+) matches", note, re.I)
    age = re.search(r"Age:\s*(\d+)", facts.text)
    rank = re.search(r"PDC Order of Merit:\s*#(\d+)", facts.text)
    return {"id": player["id"], "name": name.text[:180], "aliases": [player["name"]],
            "url": profile_url(player), "country": flag.attrs.get("aria-label", "")[:60],
            "age": int(age[1]) if age else None, "rank": int(rank[1]) if rank else None,
            "updatedAt": timestamp, "sample": int(sample_match[1]) if sample_match else None,
            "stats": stats, "trend": trend, "form": form, "stale": False}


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
            print(f"::warning::{path}: {type(error).__name__}")
    if not verified:
        raise RuntimeError("No verified fixtures; preserving existing profiles")
    previous = {}
    if output.exists():
        previous = {p["id"]: p for p in json.loads(output.read_text()).get("players", [])}

    def collect(player):
        try:
            return parse_profile(fetch(profile_url(player)), player, timestamp)
        except Exception as error:
            print(f"::warning::Profile {player['id']}: {type(error).__name__}")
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
