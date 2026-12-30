# Stikart - Trail Running Map

Interactive map for discovering trail running and ultra race routes in Norway. Live at [stikart.no](https://stikart.no).

## Features

- ~80 Norwegian trail and ultra races with GPX routes on an interactive Leaflet map
- Elevation profiles with interactive cursor and pace planner with checkpoint splits
- Filter by month, distance category, or search by name
- GPX download for every race
- Submit new races or propose edits via a built-in form (Cloudflare Worker → GitHub PR → auto-merge)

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

The preferred way is through the submission form on the site ("Mangler det et løp?"). This opens a GitHub PR that is auto-validated and merged.

To add directly:

1. Create a folder under `race-calendar/` and add the GPX file
2. Add an entry to `raceRoutes` in `js/races.js` — see the race entry format in [CLAUDE.md](CLAUDE.md)
3. Run `npm run build` to build the small map file, the race page and its map image
4. Run the `gpxUpdated` stamping script from CLAUDE.md if adding multiple files at once

## Integration tests

Playwright end-to-end tests in `tests/`:

```bash
npm install && npx playwright install chromium   # one-time setup
npm test
```

## Tech stack

- Vanilla JS, HTML, CSS — no build step, no framework
- [Leaflet.js](https://leafletjs.com/) 1.9.4
- [Kartverket](https://www.kartverket.no/) and OpenStreetMap base layers
- Cloudflare Worker for race submissions (writes to GitHub via API)
- GitHub Actions for GPX validation and auto-merge
- GitHub Pages for hosting, GoatCounter for privacy-friendly analytics

See [CLAUDE.md](CLAUDE.md) for full technical documentation.
