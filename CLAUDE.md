# Stikart

Interactive map for Norwegian trail running and ultra race routes. Deployed at stikart.no via GitHub Pages.

## Running locally

```bash
python3 server.py
# Open http://localhost:8000/index.html
```

The Python server is needed to avoid CORS errors when fetching local GPX files.

## Integration tests

Playwright end-to-end tests in `tests/` — the only npm usage in the repo (dev-only; the app itself needs no bundling).

```bash
npm install && npx playwright install chromium   # one-time setup
npm test            # run all tests (starts server.py automatically)
npm run test:ui     # interactive UI mode
npx playwright test --project=mobile             # mobile only
```

- Two projects: `desktop` (Desktop Chrome) and `mobile` (Pixel 7 emulation — touch events + coarse pointer, so `isTouchDevice`/`isMobile` code paths run)
- `tests/fixtures.js` blocks analytics and serves blank map tiles (offline-safe), and has helpers: `touchScrub` (real CDP touch events for chart finger-scrubbing), `expandPanel`, `openRaceDeepLink`
- Tests reference the races `nsm-ultra-2025` and `lommedalen-rundt` (`TEST_RACE`/`DESCRIBED_RACE` in fixtures) — update fixtures if those entries are ever removed
- Covered: race list/search, race selection + map highlight/dim, elevation chart mouse hover and touch scrub (cursor, km marker, freeze/lock), mobile welcome screen, minimized detail card, race pages and old deep links, lap races, map data vs. full GPX, the submission form and `worker.js` against a fake GitHub API

## Tech stack

- Vanilla JS, HTML, CSS — no framework, no bundler, no runtime npm packages
- Generated files (`map-data/`, `lop/`, `sitemap.xml`) are committed. Rebuild them with `npm run build`; CI fails if they are outdated
- [Leaflet.js](https://leafletjs.com/) 1.9.4 for the map
- Kartverket (Norgeskart, default) and OpenStreetMap as base layers
- GoatCounter for privacy-friendly analytics

## File structure

| File | Purpose |
|------|---------|
| `js/config.js` | Constants: `WORKER_URL`, `isTouchDevice`, `darkColorPool`, `raceCategories` |
| `js/races.js` | `raceRoutes` data array — one entry per race |
| `js/utils.js` | Utility functions: `slugify`, `formatDate`, `haversineKm`, `fmtTime`, `fmtPace`, `repeatLaps`, `formatLaps`, and race addresses (`racePath`, `raceTitle`, `routeFromUrl`) |
| `js/map.js` | Leaflet map init, tile layers, icons, layer state, `loadRace`/`loadRaces`, `highlightRace`, `resetRaceStyles`, `regenerateColors`, race picker popup, custom layer control |
| `js/filters.js` | Filter state and functions: `applyFilters`, `filterByMonth`, `filterByCategory`, `filterBySearch`, `clearSearch` |
| `js/elevation.js` | `buildElevationProfile`, `renderElevationChart`, `updateElevCursor` |
| `js/cursor.js` | Shared cursor state (`dotFrozen`, `chartTouchMarker`), `enableDistanceDot`/`disableDistanceDot`, `enableChartMouse`/`enableChartTouch`, `minimizeDetail`/`expandDetail` |
| `js/pace-planner.js` | Pace math (`gradeFactor`, `fatiguedArrival`, `calcCheckpointSplits`), `renderPacePlanner`, `openPacePlanner`/`closePacePlanner`/`updatePacePlanner`, `zoomToCheckpoint` |
| `js/race-panel.js` | Race list panel, race detail overlay, `selectRace`, `showRaceDetailOverlay`, `closeRaceDetail`, `shareRace`, `changeRaceColor`; extends `applyFilters` and `regenerateColors` |
| `js/submission.js` | Race submit/edit form: `showSubmitRaceForm`, `openEditRaceForm`, `handleRaceSubmit`, `parseGPXForStats` |
| `js/main.js` | Entry point: `showInfoOverlay`, `downloadGpx`, startup sequence (`regenerateColors`, `routeFromUrl`, initial `loadRace`/`loadRaces`) |
| `gpx-parser.js` | Parses GPX XML → GeoJSON; Haversine distance + elevation gain; extracts `<wpt>` waypoints |
| `index.html` | Shell: map div, filter bar, panels, overlays. Also the template for the race pages |
| `og-image.jpg`, `welcome-race.webp` | Link preview for the front page, and the screenshot on the mobile welcome screen (retake it if the race card changes) |
| `style.css` | All styles |
| `server.py` | Local dev server |
| `worker.js` | Cloudflare Worker — handles race submission/edit PRs server-side (holds GitHub PAT) |
| `wrangler.toml` | Cloudflare Worker config |
| `race-calendar/` | GPX files, one folder per race. Full organiser versions, used for the download link |
| `map-data/` | Generated: small JSON version of each GPX, used to draw the map. Do not edit |
| `build-map-data.py` | Builds `map-data/`. Run after adding or replacing a GPX file |
| `lop/`, `sitemap.xml` | Generated: one page per race at `/lop/<id>/`, plus an A–Å index. A race page is a copy of `index.html` with its own title, link preview and race facts, and opens the map on that race. Do not edit |
| `build-race-pages.js` | Builds `lop/` and `sitemap.xml` from `index.html` and the app's own scripts. `--images` renders missing link preview images. `lop.css` styles the A–Å index |
| `.github/workflows/tests.yml` | CI: checks that `map-data/` and `lop/` are up to date and runs the Playwright tests |
| `.github/workflows/validate-race.yml` | CI: validates GPX and auto-merges valid race PRs |

Scripts load in order: `config → races → utils → map → filters → elevation → cursor → pace-planner → race-panel → submission → main`. Each file can reference globals from earlier files; forward references (e.g. `selectRace` called from `loadRace`) work because they're only resolved at call time, not definition time.

## Race entry format

Each entry in the `raceRoutes` array in `js/races.js`:

```javascript
{
    id: 'race-slug',            // slugified name — used by worker to find/replace entry on edit
    name: 'Race Name',
    files: ['race-calendar/RaceName/route.gpx'],
    color: '#e63946',
    url: 'https://race-website.no/',
    useCalculatedStats: true,   // must be true to build elevation profile and auto-splits
    gpxUpdated: '2026-05-18',   // date GPX was last committed — update when file changes
    category: '50k',
    date: '2026-08-15'          // day this distance starts, YYYY-MM-DD (not the first day of the festival)
}
```

Optional fields:

```javascript
endDate: '2027-07-10',  // exception: only for races that themselves run over several days (e.g. Oslo-Bergen Trail)
laps: 5,                // lap races: the GPX holds one lap, distance and climb are multiplied (may be a fraction, e.g. 8.44)
manualDistance: 100,    // km — overrides GPX-calculated distance
gpxYear: 2025,          // shown as a warning label if GPX is from a prior year
description: 'Text',    // shown in the race detail popup; set via submission form
routeType: 'exploring', // 'race' or 'exploring' — defaults to 'race' when omitted
routeDescription: 'Text', // optional route note shown above the Avansert section
routeLinks: [             // optional links for credits, blog posts, Strava, etc.
  { label: 'Blogginnlegg', url: 'https://example.com/route' }
],
```

**Checkpoints are not stored in js/races.js entries.** They are loaded at runtime in `loadRace`:
1. From `<wpt>` waypoint elements in the GPX file — preferred, set by the race organizer
2. Auto-generated at 25/50/75% of race distance if no waypoints found

Races using auto-splits show a small italic note above the pace planner (`race.autoCheckpoints === true`).

Checkpoints power: elevation profile marker lines, pace planner split table, and map dot markers when a race is active. Auto-generated splits only appear in the pace planner, since they are not real aid stations.

Races whose date has passed are listed last with "Ny dato ikke klar".

## Distance categories

| Category value | Distance |
|---|---|
| `short-trail` | < 42K |
| `marathon-trail` | 42–50 km |
| `50k` | 50–65 km |
| `50-miles` | 65–130 km |
| `100k` | 130–160 km |
| `100-miles` | 160–165 km |
| `100-miles-plus` | > 165 km |

## GPX conventions

- Use track files (`<trk>`), not route or waypoint files — the CI validator requires `<trkpt>` elements
- Include `<ele>` elevation data — powers the elevation profile and pace planner
- Add `<wpt>` elements for aid stations — they become pace planner checkpoint splits automatically
- Multi-segment races: list GPX files in order under `files`
- Prefer official organizer GPX over Strava exports (Strava recordings can have 40K+ points)
- File names in `js/races.js` must match upper/lower case exactly: macOS ignores the difference, GitHub does not (`build-map-data.py` checks this)
- After any change to `js/races.js`, `index.html` or a GPX file, run `npm run build` (rebuilds `map-data/` and `lop/`). For a new GPX, also set `gpxUpdated` in the race entry to today's date

**Parser behavior (`gpx-parser.js`):** supports both `<trkpt>` (track) and `<rtept>` (route) formats — falls back to `<rtept>` if no track points found. Dense recordings are automatically downsampled to ≤ 3000 points for rendering performance; `build-map-data.py` applies the same rule, so the browser only downloads the small `map-data/` file (about 1.5 MB gzipped for all races, versus 105 MB of GPX). If that file is missing, `loadRace` falls back to the full GPX.

## Loop races

For races where the GPX contains only one loop, set `laps`. The detail card then shows "8,44 runder à 19,1 km". Distance, climb, elevation profile and pace planner then cover all laps. Multiple distances of the same loop (e.g. 50K and 100K) each need a separate entry pointing to the same GPX file. The submission form handles this automatically with a multi-distance list when GPX distance < 10 km, pre-filled with the parsed GPX distance on the assumption of a single loop.

## Mobile UI notes

- Race detail overlay starts **minimized** on mobile (shows title + elevation chart only)
- `.race-description` and `.race-popup-details` are both hidden in the minimized state — keep this in mind when adding new content to the race detail: add a corresponding `minimized` hide rule in CSS if needed
- Elevation chart touch interaction (`enableChartTouch`) requires `useCalculatedStats: true` and elevation data — it attaches `touch-action: none` to the SVG so touch doesn't scroll the card
- Pace planner on mobile opens a full-screen overlay (`pace-overlay`); on desktop it is an inline `<details>` section. Both sit inside the collapsed "Avansert" section at the bottom of the race detail

## Key features (for context when editing)

- **Elevation profile** — drawn from GPX `<ele>` data; interactive cursor synced to map; `raceChartMeta[raceName]` holds viewport metadata used by the touch/mouse handlers
- **Pace planner** — checkpoint splits based on estimated finish time + fatigue model (`gradeFactor`, `fatiguedArrival` in `js/pace-planner.js`); inside the collapsed "Avansert" section (`.advanced-section`)
- **Distance dot** — hover/click on map to show nearest km along active route (desktop only)
- **Race panel** — slide-up list on mobile; sidebar on desktop; search + filter by month/category
- **Color regeneration** — Fisher-Yates shuffle over `darkColorPool`; unique colors per race
- **Deep linking** — `/lop/<id>/` is the address of a race (`racePath`); older `?race=<slug>` links still work. `index.html` has `<base href="/">`, so relative URLs resolve from the root
- **UI wording** — one filled button per section, plain links for the rest, `→` only on links that leave Stikart. Use the same words everywhere: Løpskalender, Arrangørens nettside, Last ned GPX, Del løp, Legg til løp, Endre løp
- **GPX date** — `gpxUpdated` shown inline next to the GPX download link in italic

## Race submission form

Users add races themselves via "Mangler det et løp?" in the info overlay, and fix them with the pencil on the race card. Both are automatic, so the texts should tell people to do it themselves, not to send anything to us.

**New race flow:**
1. User uploads GPX → client parses distance/elevation/waypoints client-side
2. If GPX < 10 km: loop course detected → multi-distance list appears (each distance creates a separate entry), pre-filled with the parsed distance
3. Client POSTs to the Cloudflare Worker
4. Worker: creates branch → uploads GPX → inserts entry/entries into `raceRoutes` → opens PR
5. GitHub Actions validates and auto-merges

**Edit flow:** pencil button ("Endre løp") in every race detail popup. Pre-fills the form. Worker locates the entry by `id` field (falls back to name search for legacy entries without `id`), removes it, keeps the fields the form does not know about, and inserts the updated entry at the top of `raceRoutes` in `js/races.js`.

**Validation:** submissions are merged without review and end up in the page's HTML, so `worker.js` rejects names, links, dates and colors that could contain HTML or script.

**Honeypot:** hidden `#race-hp` input — if non-empty on submit, request is silently dropped.

## Cloudflare Worker

- **URL config**: `WORKER_URL` constant in `js/config.js`
- **Deploy**: `npx wrangler deploy` from the repo root. Not deployed by a push: do it by hand after changing `worker.js`, and push the site first
- **Secret**: `npx wrangler secret put GITHUB_TOKEN` — fine-grained PAT: `Contents: write` + `Pull requests: write` on this repo
- **CORS**: origin-checked against `ALLOWED_ORIGINS` env var (default: `https://stikart.no,http://localhost:8000`)

## GitHub Actions

**`tests.yml`** — runs on pushes to `main` and on pull requests (except race submissions): checks that generated files are up to date, then runs the Playwright tests.

**`validate-race.yml`** — triggers on `add-race/*` and `edit-race/*` PR branches:
- Validates GPX has `<trkpt>` track points and total distance ≥ 10 km
- Loop race exception: if GPX < 10 km, checks `laps` (or `manualDistance`) in the `js/races.js` diff instead
- Comments result on the PR
- Builds `map-data/`, the race page (`lop/`) and its preview image, and commits them to the PR branch
- Squash-merges and deletes branch on pass

## Updating `gpxUpdated` for all races

After bulk GPX changes, re-stamp all entries from git history (run from repo root):

```bash
node << 'EOF'
const fs = require('fs'), { execSync } = require('child_process');
let src = fs.readFileSync('js/races.js', 'utf8'), count = 0;
src = src.replace(/(        files: \[[\s\S]*?\],)(\n        (?!gpxUpdated))/g, (m, filesBlock, nextLine) => {
    const paths = [...filesBlock.matchAll(/['"]([^'"]+\.gpx)['"]/g)].map(m => m[1]);
    const dates = paths.map(p => { try { return execSync(`git log -1 --format="%aI" -- "${p}"`).toString().trim().substring(0,10); } catch { return null; } }).filter(Boolean).sort();
    const latest = dates.pop();
    if (!latest) return m;
    count++;
    return filesBlock + `\n        gpxUpdated: '${latest}',` + nextLine;
});
fs.writeFileSync('js/races.js', src);
console.log(`Stamped ${count} entries`);
EOF
```

## Deployment

GitHub Pages from `main` branch. Custom domain via `CNAME` (stikart.no). Push to main → live after about a minute.

Google Search Console is verified by `google303c323507d189c4.html` (do not delete it) and reads `sitemap.xml`.
