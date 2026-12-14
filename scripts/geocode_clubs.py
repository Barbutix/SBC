#!/usr/bin/env python3
"""Localise les communes des lieux publics, sans donnée de visiteur."""
import json
import math
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
import re
import unicodedata
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
SOURCE = 'https://geo.api.gouv.fr/communes?fields=nom,code,codeDepartement,codesPostaux,centre&format=json&geometry=centre'


def normalize(value):
    value = unicodedata.normalize('NFD', str(value or '')).lower()
    return re.sub('[^a-z0-9]', '', ''.join(c for c in value if not unicodedata.combining(c)))


def location_key(club):
    return f"{club.get('department', '')}|{normalize(club.get('city'))}"


def build(clubs, communes):
    by_name = defaultdict(list)
    for commune in communes:
        by_name[(commune.get('codeDepartement'), normalize(commune.get('nom')))].append(commune)
    locations = {}
    for club in clubs:
        candidates = by_name.get((club.get('department'), normalize(club.get('city'))), [])
        # Match the named city in its department; never guess from a department or an ambiguous postcode.
        if len(candidates) != 1:
            continue
        commune = candidates[0]
        coordinates = commune.get('centre', {}).get('coordinates', [])
        if len(coordinates) != 2 or any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) for v in coordinates):
            continue
        longitude, latitude = coordinates
        if abs(latitude) > 90 or abs(longitude) > 180:
            continue
        locations[location_key(club)] = dict(latitude=latitude, longitude=longitude, communeCode=commune['code'])
    return locations


def main():
    clubs = json.loads((ROOT / 'site/clubs.json').read_text())
    request = Request(SOURCE, headers={'User-Agent':'SBC-Club-Locations/1.0 (+https://barbutix.github.io/SBC/)'})
    with urlopen(request, timeout=45) as response:
        communes = json.load(response)
    if not isinstance(communes, list) or len(communes) < 30000:
        raise ValueError('Référentiel des communes incomplet')
    locations = build(clubs, communes)
    matched = sum(location_key(club) in locations for club in clubs)
    if matched < len(clubs) * .6:
        raise ValueError('Trop peu de communes reconnues : ancien relevé à conserver')
    payload = dict(schemaVersion=1, source=SOURCE, precision='commune-centre',
                   checkedAt=datetime.now(timezone.utc).isoformat(timespec='seconds'),
                   matchedClubs=matched, totalClubs=len(clubs), locations=locations)
    (ROOT / 'site/club-locations.json').write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n')
    print(f'{matched}/{len(clubs)} lieux localisés dans {len(locations)} communes')


if __name__ == '__main__':
    main()
