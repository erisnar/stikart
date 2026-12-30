// Smoke tests that run on both the desktop and mobile projects.
const { test, expect, TEST_RACE, EXPLORING_ROUTE, openRaceDeepLink, chart } = require('./fixtures');
const fs = require('fs');
const path = require('path');

// The load order is the dependency DAG — each file may only reference globals
// from files that appear before it. This test will catch accidental reorderings.
const JS_LOAD_ORDER = [
    'js/config.js',       // WORKER_URL, isTouchDevice, darkColorPool, raceCategories
    'js/races.js',        // raceRoutes
    'js/utils.js',        // slugify, haversineKm, fmtTime, formatDate, …
    'js/map.js',          // map, raceLayers, loadRace, highlightRace, regenerateColors, …
    'js/filters.js',      // applyFilters, filterByMonth, filterByCategory, filterByRouteType, …
    'js/elevation.js',    // buildElevationProfile, renderElevationChart, updateElevCursor
    'js/cursor.js',       // enableDistanceDot, enableChartMouse/Touch, dotFrozen
    'js/pace-planner.js', // calcCheckpointSplits, renderPacePlanner, openPacePlanner, …
    'js/race-panel.js',   // selectRace, showRaceDetailOverlay, closeRaceDetail, …
    'js/submission.js',   // handleRaceSubmit, openEditRaceForm, …
    'js/main.js',         // showInfoOverlay, downloadGpx, startup sequence
];

test('js/ scripts in index.html are in the correct dependency order', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const found = [...html.matchAll(/<script src="(js\/[^"]+)"/g)].map(m => m[1]);
    expect(found).toEqual(JS_LOAD_ORDER);
});

test('each module exposes its key globals after page load', async ({ page }) => {
    await page.goto('/index.html');

    const checks = await page.evaluate(() => ({
        // config.js
        WORKER_URL:            typeof WORKER_URL === 'string',
        isTouchDevice:         typeof isTouchDevice === 'boolean',
        darkColorPool:         Array.isArray(darkColorPool) && darkColorPool.length > 0,
        raceCategories:        Array.isArray(raceCategories),
        routeTypes:            Array.isArray(routeTypes),
        // races.js
        raceRoutes:            Array.isArray(raceRoutes) && raceRoutes.length > 0,
        // utils.js
        slugify:               typeof slugify === 'function',
        escapeHtml:            typeof escapeHtml === 'function',
        racePath:              typeof racePath === 'function',
        routeFromSearchParams: typeof routeFromSearchParams === 'function',
        haversineKm:           typeof haversineKm === 'function',
        formatDate:            typeof formatDate === 'function',
        // map.js
        loadRace:              typeof loadRace === 'function',
        highlightRace:         typeof highlightRace === 'function',
        racePolylines:         typeof racePolylines === 'object' && racePolylines !== null,
        // filters.js
        applyFilters:          typeof applyFilters === 'function',
        filterByMonth:         typeof filterByMonth === 'function',
        filterByRouteType:     typeof filterByRouteType === 'function',
        // elevation.js
        buildElevationProfile: typeof buildElevationProfile === 'function',
        renderElevationChart:  typeof renderElevationChart === 'function',
        // cursor.js
        enableDistanceDot:     typeof enableDistanceDot === 'function',
        enableChartMouse:      typeof enableChartMouse === 'function',
        dotFrozen:             typeof dotFrozen === 'boolean',
        // pace-planner.js
        calcCheckpointSplits:  typeof calcCheckpointSplits === 'function',
        renderPacePlanner:     typeof renderPacePlanner === 'function',
        // race-panel.js
        selectRace:            typeof selectRace === 'function',
        renderRouteDescription: typeof renderRouteDescription === 'function',
        showRaceDetailOverlay: typeof showRaceDetailOverlay === 'function',
        closeRaceDetail:       typeof closeRaceDetail === 'function',
        // submission.js
        handleRaceSubmit:      typeof handleRaceSubmit === 'function',
        openEditRaceForm:      typeof openEditRaceForm === 'function',
        // main.js
        showInfoOverlay:       typeof showInfoOverlay === 'function',
        downloadGpx:           typeof downloadGpx === 'function',
    }));

    for (const [name, ok] of Object.entries(checks)) {
        expect(ok, `${name} should be defined by its module`).toBe(true);
    }
});

test('loads without page errors and renders the race list', async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));

    await page.goto('/index.html');
    await expect.poll(() => page.locator('.race-item').count()).toBeGreaterThan(5);
    expect(errors).toEqual([]);
});

test('deep link ?race=<slug> opens the race detail with an elevation chart', async ({ page }) => {
    await openRaceDeepLink(page, TEST_RACE.slug);

    await expect(page.locator('#race-detail-content h3')).toContainText(TEST_RACE.name);
    await expect(chart(page)).toBeVisible();
    // The selected route is highlighted on the map
    await expect.poll(() =>
        page.evaluate(name => racePolylines[name][0].options.weight, TEST_RACE.name)
    ).toBe(5);
});

test('deep link ?exploring=<slug> opens an exploring route', async ({ page }) => {
    await page.goto(`/index.html?exploring=${EXPLORING_ROUTE.slug}`);

    await expect(page.locator('#race-detail-overlay')).toBeVisible();
    await expect(page.locator('#race-detail-content h3')).toContainText(EXPLORING_ROUTE.name);
    await expect(chart(page)).toBeVisible({ timeout: 15000 });
    await expect(page.locator('.route-description')).toContainText('Godlia T-banestasjon');

    // Core content first, the collapsed advanced section last
    const advancedIsLast = await page.evaluate(() => {
        const advanced = document.querySelector('.advanced-section');
        const routeDescription = document.querySelector('.route-description');
        return Boolean(
            advanced &&
            routeDescription &&
            (routeDescription.compareDocumentPosition(advanced) & Node.DOCUMENT_POSITION_FOLLOWING)
        );
    });
    expect(advancedIsLast).toBe(true);
});

test('Kartverket is the default base map', async ({ page }) => {
    await page.goto('/index.html');
    expect(await page.evaluate(() => map.hasLayer(kartverketLayer) && !map.hasLayer(osmLayer))).toBe(true);
    await expect(page.locator('input[name="base-layer"][value="kartverket"]')).toBeChecked();
});

test('race dates: multi-day range, past dates flagged and sorted last', async ({ page }) => {
    await page.goto('/index.html');
    const r = await page.evaluate(() => {
        const past = getVisibleRaces().map(isPastRace);
        return {
            range: formatRaceDate({ date: '2090-07-01', endDate: '2090-07-10' }),
            single: formatRaceDate({ date: '2090-07-01' }),
            past: formatRaceDate({ date: '2020-07-01' }),
            pastSortedLast: past.lastIndexOf(false) < past.indexOf(true) || !past.includes(true),
        };
    });
    expect(r).toEqual({
        range: '1. Juli 2090 – 10. Juli 2090',
        single: '1. Juli 2090',
        past: 'Ny dato ikke klar (sist 1. Juli 2020)',
        pastSortedLast: true,
    });
});

test('small map files give the same distance, climb and checkpoints as the full GPX', async ({ page }) => {
    await page.goto('/index.html');
    const diffs = await page.evaluate(async () => {
        // One dense recording, one with waypoints, one <rtept> route file
        const files = ['mmc-70k', 'krsultra-60', 'ecotrail-bergen-65k']
            .map(id => raceRoutes.find(r => r.id === id).files[0]);
        return Promise.all(files.map(async f => {
            const small = await fetchRoute(f);
            const full = parseGPXToGeoJSON(await (await fetch(f)).text());
            const [a, b] = [small, full].map(g => g.features[0].properties);
            return {
                km: Math.abs(a.distance - b.distance) < 0.1,
                climb: Math.abs(a.elevationGain - b.elevationGain) <= b.elevationGain * 0.01,
                waypoints: JSON.stringify(small.waypoints) === JSON.stringify(full.waypoints),
            };
        }));
    });
    expect(diffs).toEqual(Array(3).fill({ km: true, climb: true, waypoints: true }));
});

test('page load never fetches full GPX files', async ({ page }) => {
    const gpx = [];
    page.on('request', r => { if (r.url().endsWith('.gpx')) gpx.push(r.url()); });
    await page.goto('/index.html');
    await expect.poll(() => page.evaluate(() => Object.keys(racePolylines).length === raceRoutes.length), { timeout: 20000 }).toBe(true);
    expect(gpx).toEqual([]);
});

test('lap races add up distance, climb and profile over all laps', async ({ page }) => {
    await page.goto('/index.html');
    const r = await page.evaluate(async () => {
        const race = raceRoutes.find(r => r.id === 'lommedalen-rundt');
        await loadRace(race);
        const lap = (await fetchRoute(race.files[0])).features[0].properties;
        const profile = raceElevationData[race.name];
        const route = buildRoutePoints(race.name);
        return {
            distance: race.distance, climbRatio: race.elevation / lap.elevationGain,
            profileKm: profile.at(-1).km, routeKm: route.at(-1).cumDist,
        };
    });
    expect(r.distance).toBeCloseTo(160.9, 0);
    expect(r.climbRatio).toBeCloseTo(8.44, 1);
    expect(Math.abs(r.profileKm - r.distance)).toBeLessThan(0.5);
    expect(Math.abs(r.routeKm - r.distance)).toBeLessThan(0.5);
});

test('loading the same race twice draws it once', async ({ page }) => {
    await page.goto('/index.html');
    const tracks = await page.evaluate(async () => {
        const race = raceRoutes.at(-1);
        await Promise.all([loadRace(race), loadRace(race)]);
        await loadRace(race);
        return racePolylines[race.name].length;
    });
    expect(tracks).toBe(1);
});

test('every race page shows the same distance and climb as the map', async ({ page }) => {
    await page.goto('/index.html');
    const wrong = await page.evaluate(async () => {
        await Promise.all(raceRoutes.map(loadRace));
        const results = await Promise.all(raceRoutes.map(async race => {
            const html = await (await fetch(`/lop/${race.id}/`)).text();
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const facts = doc.querySelector('#race-detail-content').textContent;
            const ok = facts.includes(`${fmtKm(race.distance)} km`)
                && (!race.elevation || facts.includes(`${race.elevation} m`))
                && (!race.url || doc.querySelector('.race-link').getAttribute('href') === race.url)
                && doc.title === raceTitle(race)
                && doc.querySelector('[rel=canonical]').href === `https://stikart.no${racePath(race)}`;
            return ok ? null : race.id;
        }));
        return results.filter(Boolean);
    });
    expect(wrong).toEqual([]);
});

test('lap races say how many laps', async ({ page }) => {
    await page.goto('/index.html?race=lommedalen-rundt');
    await expect(page.locator('.race-laps')).toHaveText('8,44 runder à 19,1 km', { timeout: 15000 });
});

test('a race page opens the map on that race, and closing it returns to the front page', async ({ page }) => {
    const siteTitle = await page.goto('/').then(() => page.title());
    await page.goto('/lop/lommedalen-rundt/');
    await expect(page.locator('#race-detail-content .elevation-chart')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('#race-detail-content h3')).toHaveText('Lommedalen Rundt');
    await page.locator('#close-detail').click();
    expect(new URL(page.url()).pathname).toBe('/');
    expect(await page.title()).toBe(siteTitle);
});

test('selecting a race and old ?race= links both use the race page address', async ({ page }) => {
    await page.goto('/?race=lommedalen-rundt');
    await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search, { timeout: 15000 }).toBe('/lop/lommedalen-rundt/');
    await page.evaluate(() => { closeRaceDetail(); return selectRace('NSM Ultra 2025'); });
    expect(new URL(page.url()).pathname).toBe('/lop/nsm-ultra-2025/');
    await page.goBack();
    await expect(page.locator('#race-detail-overlay')).toBeHidden();
});
