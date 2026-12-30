# Contributing to Stikart

Stikart is built by the Norwegian trail running community, for the Norwegian trail running community. Contributions of all kinds are welcome.

## Add or correct a race

You can do this yourself on [stikart.no](https://stikart.no), without a GitHub account:

- **Add a race:** press ℹ️, then "Legg til løp". You need a GPX file, and the race must be at least 10 km.
- **Correct a race:** open the race and press the pencil. Upload a new GPX file only if the route has changed.

The submission is checked automatically, and the race is on the map a few minutes later.

Do you know of a race but don't have the GPX file? [Open an issue](https://github.com/erisnar/stikart/issues/new) with the name, date and website.

## GPX files

- Use track files (`<trk>`), not waypoint or route files
- If the organizer publishes an official GPX, prefer that over Strava exports
- Include elevation data (`<ele>`) if available: it powers the elevation profile and the pace planner
- Aid stations saved as waypoints (`<wpt>`) become checkpoints in the pace planner

## Add a race with a pull request

Use this for what the form can't do, such as races with several GPX files or races that last several days.

1. Fork the repository
2. Add the GPX file(s) in a new folder under `race-calendar/`
3. Add an entry to the `raceRoutes` array in `js/races.js`:

```javascript
{
    id: 'race-name',      // lowercase letters, numbers and hyphens; becomes stikart.no/lop/race-name/
    name: 'Race Name',
    files: ['race-calendar/RaceName/route.gpx'],   // upper/lower case must match the file name
    gpxUpdated: '2027-01-15',
    color: '#e63946',
    url: 'https://race-website.no/',
    useCalculatedStats: true,
    category: '50k',
    date: '2027-08-15'
},
```

4. Run `npm run build` and commit the files it generates
5. Open a pull request. The tests run automatically

All fields and categories are described in [CLAUDE.md](CLAUDE.md), including lap races and races over several days.

## Change the code

See [README.md](README.md) for how to run the site and the tests. Run `npm run build` after changing `index.html`, since the race pages are built from it.

To report a bug on the site, [open an issue](https://github.com/erisnar/stikart/issues/new). Tell us which browser you use and which race you had open.
