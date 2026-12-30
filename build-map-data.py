#!/usr/bin/env python3
"""Build the small files the map draws from (map-data/) out of the organisers' GPX files.

    python3 build-map-data.py           # write new/changed files, remove unused ones
    python3 build-map-data.py --check   # exit 1 if anything is missing or outdated

Keeps the same points gpx-parser.js would keep (at most 3000), so distance, climb
and the elevation profile are unchanged. The GPX download still uses the original.
"""
import json
import math
import re
import sys
import unicodedata
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parent
MAX_POINTS = 3000  # same as gpx-parser.js


def convert(gpx_path):
    root = ET.parse(gpx_path).getroot()
    points = root.findall('.//{*}trkpt') or root.findall('.//{*}rtept')
    stride = math.ceil(len(points) / MAX_POINTS) or 1
    coords = []
    for p in points[::stride]:
        ele = p.findtext('{*}ele')
        coords.append([round(float(p.get('lon')), 6), round(float(p.get('lat')), 6),
                       round(float(ele), 1) if ele and ele.strip() else None])
    waypoints = [{'name': (w.findtext('{*}name') or '').strip() or 'Sjekkpunkt',
                  'lat': float(w.get('lat')), 'lng': float(w.get('lon'))}
                 for w in root.findall('.//{*}wpt')]
    return json.dumps({'coordinates': coords, 'waypoints': waypoints},
                      ensure_ascii=False, separators=(',', ':')) + '\n'


def main():
    check = '--check' in sys.argv
    races = (ROOT / 'js/races.js').read_text(encoding='utf-8')
    gpx_files = sorted(set(re.findall(r'''["'](race-calendar/[^"']+\.gpx)["']''', races)))
    # macOS ignores upper/lower case in file names, GitHub does not
    on_disk = {unicodedata.normalize('NFC', p.relative_to(ROOT).as_posix())
               for p in (ROOT / 'race-calendar').rglob('*.gpx')}
    missing = [g for g in gpx_files if unicodedata.normalize('NFC', g) not in on_disk]
    if missing:
        sys.exit('Not found (check upper/lower case): ' + ', '.join(missing))
    stale = []
    wanted = set()
    for gpx in gpx_files:
        out = ROOT / 'map-data' / (gpx.removeprefix('race-calendar/') + '.json')
        wanted.add(out)
        data = convert(ROOT / gpx)
        if out.exists() and out.read_text(encoding='utf-8') == data:
            continue
        stale.append(gpx)
        if not check:
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(data, encoding='utf-8')
    if not check:
        for old in (ROOT / 'map-data').rglob('*.json'):
            if not any(old.samefile(w) for w in wanted):
                old.unlink()
    print(f'{len(gpx_files)} GPX files, {len(stale)} ' + ('outdated' if check else 'written'))
    for gpx in stale:
        print(' ', gpx)
    return 1 if check and stale else 0


if __name__ == '__main__':
    sys.exit(main())
