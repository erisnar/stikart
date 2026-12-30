# Stikart - Trail Running Map

Interactive map for discovering trail running and ultra race routes in Norway. Live at [stikart.no](https://stikart.no).

## Features

- ~80 Norwegian trail and ultra races with GPX routes on an interactive Leaflet map
- Elevation profiles with interactive cursor and pace planner with checkpoint splits
- Filter by month, distance category, or search by name
- GPX download for every race
- Every race has its own address (`stikart.no/lop/<race>/`) that opens the map on that race, with its own link preview
- Anyone can add or correct a race with the built-in form (Cloudflare Worker → GitHub PR → auto-merge)

## Running locally

```bash
python3 server.py
# Open http://localhost:8000/index.html
```

The Python server is needed to avoid CORS errors when fetching local GPX files.

## Stopping the server and cleaning up

If the server runs in your terminal, stop it with `Ctrl+C`. A server started in the background (or from another terminal/tool) keeps running until you stop it explicitly:

```bash
# Is anything serving on port 8000? Shows PID and command, no output = nothing running
lsof -nP -iTCP:8000 -sTCP:LISTEN

# Stop it
kill $(lsof -t -iTCP:8000 -sTCP:LISTEN)
```

`npm test` reuses a server already running on port 8000 and otherwise starts and stops its own, so tests never leave one behind.

To remove local leftovers:

```bash
rm -rf test-results playwright-report   # Playwright output (gitignored)
git status --short                      # untracked or modified files
git clean -nd                           # preview untracked files that would be deleted
git clean -fd                           # delete them (keeps gitignored files like node_modules/)
```

## Adding races

The easiest way is the form on [stikart.no](https://stikart.no): press ℹ️, then "Legg til løp". To correct a race, open it and press the pencil. The form opens a GitHub PR that is checked and merged automatically, and the race is on the map a few minutes later.

To add directly:

1. Create a folder under `race-calendar/` and add the GPX file
2. Add an entry to `raceRoutes` in `js/races.js` — see the race entry format in [CLAUDE.md](CLAUDE.md)
3. Run the `gpxUpdated` stamping script from CLAUDE.md if adding multiple files at once
4. Run `npm run build` (see below) and commit everything it generates

## Generated files

`npm run build` creates the files below. They are committed, so run it after changing `js/races.js`, `index.html` or a GPX file. CI fails if they are outdated.

- `map-data/`: small versions of the GPX files, so the map loads about 1.5 MB instead of 105 MB
- `lop/` and `sitemap.xml`: one page per race for search engines and link previews

It needs Python 3 and Node, and the one-time setup below to render preview images for new routes.

## Integration tests

Playwright end-to-end tests in `tests/`:

```bash
npm install && npx playwright install chromium   # one-time setup
npm test
```

## Tech stack

- Vanilla JS, HTML, CSS — no framework, no bundler
- [Leaflet.js](https://leafletjs.com/) 1.9.4
- [Kartverket](https://www.kartverket.no/) and OpenStreetMap base layers
- Cloudflare Worker for race submissions (writes to GitHub via API)
- GitHub Actions for GPX validation and auto-merge
- GitHub Pages for hosting (a push to `main` goes live after about a minute), GoatCounter for privacy-friendly analytics

See [CLAUDE.md](CLAUDE.md) for full technical documentation.
