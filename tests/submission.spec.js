const { test, expect, TEST_RACE, openRaceDeepLink } = require('./fixtures');
const fs = require('fs');
const path = require('path');

// Cross-origin fetch triggers a CORS preflight (OPTIONS) before the POST.
// We must handle both so the browser doesn't block the actual request.
const WORKER_PATTERN = /stikart-submit\.stikart\.workers\.dev/;
const CORS_HEADERS = {
    'Access-Control-Allow-Origin': 'http://localhost:8000',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
};
const FAKE_PR = { prNumber: 99, prUrl: 'https://github.com/erisnar/stikart/pull/99' };

async function routeWorker(page, { status = 200, body }, onPost) {
    await page.route(WORKER_PATTERN, async route => {
        if (route.request().method() === 'OPTIONS') {
            return route.fulfill({ status: 204, headers: CORS_HEADERS });
        }
        if (onPost) onPost(route.request());
        return route.fulfill({
            status,
            headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
    });
}

async function openEditForm(page) {
    await openRaceDeepLink(page);
    await page.locator('.race-edit-btn').click();
    await expect(page.locator('#info-submit-panel')).toBeVisible();
}

test('edit form pre-fills race name and shows edit hint', async ({ page }) => {
    await openEditForm(page);

    await expect(page.locator('#submit-form-title')).toContainText('Foreslå endring');
    await expect(page.locator('#race-name-input')).toHaveValue(TEST_RACE.name);
    await expect(page.locator('#gpx-edit-hint')).toBeVisible();
    await expect(page.locator('#submit-race-btn')).toContainText('Send inn endring');
});

test('edit without GPX submits successfully and shows PR link', async ({ page }) => {
    await routeWorker(page, { body: FAKE_PR });

    await openEditForm(page);
    await page.locator('#submit-race-btn').click();

    await expect(page.locator('#submit-race-success')).toBeVisible();
    await expect(page.locator('#submit-race-success')).toContainText('PR #99');
    await expect(page.locator('#submit-race-error')).not.toBeVisible();
});

test('edit without GPX sends original category to worker', async ({ page }) => {
    let payload;
    await routeWorker(page, { body: FAKE_PR }, req => {
        payload = JSON.parse(req.postData());
    });

    await openEditForm(page);

    const expectedCategory = await page.evaluate(
        name => (raceRoutes.find(r => r.name === name) || {}).category,
        TEST_RACE.name
    );

    await page.locator('#submit-race-btn').click();
    await expect(page.locator('#submit-race-success')).toBeVisible();

    expect(payload.category).toBe(expectedCategory);
    expect(payload.originalId).toBeTruthy();
    expect(payload.gpxContent).toBeUndefined();
});

test('worker error is shown to user', async ({ page }) => {
    await routeWorker(page, { status: 500, body: { error: 'GitHub API 422' } });

    await openEditForm(page);
    await page.locator('#submit-race-btn').click();

    await expect(page.locator('#submit-race-error')).toBeVisible();
    await expect(page.locator('#submit-race-error')).toContainText('GitHub API 422');
    await expect(page.locator('#submit-race-success')).not.toBeVisible();
});

// Runs the real worker.js against a fake GitHub API and returns the js/races.js it commits.
async function runWorker(payload) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'worker.js'), 'utf8');
    const races = fs.readFileSync(path.join(__dirname, '..', 'js/races.js'), 'utf8');
    let committed;
    const fakeFetch = async (url, options = {}) => {
        let body = {};
        if (url.includes('/git/ref/')) body = { object: { sha: 'x' } };
        else if (url.endsWith('/pulls')) body = { number: 1, html_url: 'u' };
        else if (url.includes('/contents/js/races.js')) {
            if (options.method === 'PUT') committed = Buffer.from(JSON.parse(options.body).content, 'base64').toString('utf8');
            else body = { sha: 'x', content: Buffer.from(races).toString('base64') };
        }
        return new Response(JSON.stringify(body));
    };
    const worker = new Function('fetch', src.replace('export default', 'return'))(fakeFetch);
    const res = await worker.fetch(new Request('https://worker/', {
        method: 'POST', headers: { Origin: 'https://stikart.no' }, body: JSON.stringify(payload),
    }), { GITHUB_TOKEN: 't' });
    expect(await res.json()).toEqual({ prNumber: 1, prUrl: 'u' });
    const parse = text => new Function(text + ';return raceRoutes')();
    return { before: parse(races), after: parse(committed) };
}

const editPayload = (race, changes) => ({
    name: race.name, url: race.url || '', date: race.date, description: race.description || '', category: race.category,
    originalId: race.id, originalName: race.name, originalFiles: race.files, originalColor: race.color, ...changes,
});

test('worker keeps every field of an edited race that the form does not touch', async () => {
    const { before } = await runWorker(editPayload(loadRacesFile().find(r => r.id === 'obt-oslo-bergen-trail'), {}));
    for (const race of before) {
        const { after } = await runWorker(editPayload(race, { description: 'Ny tekst' }));
        expect(after.length).toBe(before.length);
        expect(after[0]).toEqual({ ...race, description: 'Ny tekst' });
    }
});

test('worker drops route facts when a new GPX is uploaded, and writes laps for lap races', async () => {
    const race = loadRacesFile().find(r => r.id === 'hodelyktlopet');
    const edited = await runWorker(editPayload(race, { gpxContent: '<gpx/>', gpxFilename: 'ny.gpx' }));
    expect(edited.after[0].gpxYear).toBeUndefined();
    expect(edited.after[0].files).toEqual(['race-calendar/hodelyktloepet/ny.gpx']);

    const added = await runWorker({
        name: 'Test', date: '2027-01-01', gpxContent: '<gpx/>', gpxFilename: 'r.gpx', loopDistances: [{ km: 50, laps: 6.25 }],
    });
    expect(added.after[0]).toMatchObject({ id: 'test', laps: 6.25, category: '50k' });
    expect(added.after[0].manualDistance).toBeUndefined();
});

function loadRacesFile() {
    return new Function(fs.readFileSync(path.join(__dirname, '..', 'js/races.js'), 'utf8') + ';return raceRoutes')();
}

test('worker rejects values that could inject HTML', async () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'worker.js'), 'utf8');
    const worker = new Function('fetch', src.replace('export default', 'return'))(() => { throw new Error('must not reach GitHub'); });
    const ok = { name: 'Test', gpxContent: '<gpx/>', gpxFilename: 'a.gpx', category: '50k', date: '2027-01-01' };
    for (const bad of [{ name: '<img src=x onerror=alert(1)>' }, { url: 'javascript:alert(1)' }, { originalColor: '"><script>' }]) {
        const res = await worker.fetch(new Request('https://worker/', {
            method: 'POST', headers: { Origin: 'https://stikart.no' }, body: JSON.stringify({ ...ok, ...bad }),
        }), { GITHUB_TOKEN: 't' });
        expect(res.status).toBe(400);
    }
});
