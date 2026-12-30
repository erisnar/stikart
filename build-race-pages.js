#!/usr/bin/env node
// Build one static page per race (lop/<id>/), the race index (lop/) and sitemap.xml,
// so that search engines and link previews can see each race.
//
//   node build-race-pages.js            write pages, remove pages of deleted races
//   node build-race-pages.js --images   also render missing map images (needs Playwright + network)
//   node build-race-pages.js --check    exit 1 if anything is missing or outdated
//
// Run build-map-data.py first: the routes are read from map-data/.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SITE = 'https://stikart.no';
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');

// Run the app's own scripts so distance, climb and chart are the same as on the map
const app = vm.runInNewContext(
    ['js/config.js', 'js/races.js', 'js/utils.js', 'gpx-parser.js', 'js/elevation.js'].map(read).join('\n') +
    ';({ raceRoutes, escapeHtml, formatDate, fmtKm, formatLaps, routeQuery, getRouteType, repeatLaps, toGeoJSON, buildElevationProfile, renderElevationChart })',
    { window: {}, navigator: {}, raceChartMeta: {}, resolveCheckpoints: () => [] }
);
const esc = app.escapeHtml;
const date = iso => app.formatDate(iso).toLowerCase();

// Same sums as loadRaceOnce() in js/map.js (a test compares the two)
function raceData(race) {
    if (!/^[a-z0-9-]+$/.test(race.id)) throw new Error(`Invalid race id: ${race.id}`);
    const json = race.files.map(f => read(f.replace('race-calendar/', 'map-data/') + '.json'));
    const routes = json.map(j => app.toGeoJSON(JSON.parse(j)).features[0]);
    const lapKm = routes.reduce((sum, r) => sum + r.properties.distance, 0);
    const climb = routes.reduce((sum, r) => sum + r.properties.elevationGain, 0);
    const profile = [];
    for (const r of routes) profile.push(...app.buildElevationProfile(r.geometry.coordinates, profile.at(-1)?.km).points);
    const laps = race.laps || 1;
    // The hash ties the image to the route: a new GPX makes the old image unused
    const hash = crypto.createHash('sha256').update(json.join('')).digest('hex').slice(0, 8);
    const image = `lop/${race.id}/kart-${hash}.jpg`;
    return {
        race, image, lapKm,
        lines: routes.map(r => r.geometry.coordinates.map(([lon, lat]) => [lat, lon])),
        km: race.manualDistance ?? lapKm * laps,
        climb: race.manualElevation ?? Math.round(climb * laps),
        profile: app.repeatLaps(profile, laps, 'km'),
        official: app.getRouteType(race) === 'race',
        url: `${SITE}/lop/${race.id}/`,
    };
}

function layout({ title, description, url, image, head = '', body }) {
    return `<!DOCTYPE html>
<html lang="no">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
    <link rel="canonical" href="${url}">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(description)}">
    <meta property="og:type" content="website">
    <meta property="og:url" content="${url}">
    <meta property="og:locale" content="nb_NO">
    <meta property="og:image" content="${SITE}/${image}">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta name="twitter:card" content="summary_large_image">
    <link rel="stylesheet" href="/lop.css">
${head}</head>
<body>
    <header><a href="/"><img src="/favicon.svg" alt="" width="32" height="32">Stikart</a><a href="/lop/">Alle løp</a></header>
    <main>
${body}
    </main>
    <script data-goatcounter="https://stikart.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>
</body>
</html>
`;
}

function racePage({ race, image, lapKm, km, climb, profile, official, url }) {
    const hasImage = fs.existsSync(path.join(__dirname, image));
    const mapUrl = '/' + app.routeQuery(race);
    const when = race.endDate ? `${date(race.date)} – ${date(race.endDate)}` : date(race.date);
    const facts = `${app.fmtKm(km)} km${climb ? ` og ${climb} høydemeter` : ''}`;
    const event = {
        '@context': 'https://schema.org', '@type': 'SportsEvent', name: race.name, sport: 'Trail running',
        startDate: race.date, endDate: race.endDate, url: race.url, image: `${SITE}/${hasImage ? image : 'og-image.jpg'}`,
        description: race.description, location: { '@type': 'Place', name: `${race.name}, Norge`, address: { '@type': 'PostalAddress', addressCountry: 'NO' } },
    };
    const links = (race.routeLinks || []).filter(l => /^https?:/.test(l.url))
        .map(l => `<a href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a>`).join(' ');
    return layout({
        title: `${race.name}: løype, høydeprofil og GPX`,
        description: `${race.name}${official ? `, ${when}` : ''}. ${facts}. Se løypa på kart med høydeprofil, og last ned GPX.`,
        url,
        image: hasImage ? image : 'og-image.jpg',
        // "<" is escaped so that text from the submission form cannot close the script element
        head: official ? `    <script type="application/ld+json">${JSON.stringify(event).replace(/</g, '\\u003c')}</script>\n` : '',
        body: [
            `<h1>${esc(race.name)}</h1>`,
            `<p class="actions">${/^https?:/.test(race.url || '') ? `<a class="button" href="${esc(race.url)}" rel="noopener">Arrangørens nettside →</a>` : ''}<a class="button secondary" href="${mapUrl}">Åpne i kartet</a></p>`,
            race.description && `<p>${esc(race.description)}</p>`,
            '<dl>',
            official && `<dt>Dato</dt><dd data-end="${race.endDate || race.date}">${when}</dd>`,
            `<dt>Distanse</dt><dd>${app.fmtKm(km)} km${race.laps ? `<br><small>${app.formatLaps(race.laps, lapKm)}</small>` : ''}</dd>`,
            climb ? `<dt>Høydemeter</dt><dd>${climb} m</dd>` : '',
            race.gpxYear && `<dt>Løypeår</dt><dd>${race.gpxYear}</dd>`,
            `<dt>GPX</dt><dd>${race.files.map((f, i) => `<a href="/${esc(encodeURI(f))}" download>Last ned${race.files.length > 1 ? ` del ${i + 1}` : ''}</a>`).join(' ')}</dd>`,
            '</dl>',
            hasImage && `<a href="${mapUrl}"><img class="map" src="/${image}" alt="Kart over løypa til ${esc(race.name)}" width="1200" height="630"></a>`,
            profile.length > 1 && `<h2>Høydeprofil</h2>\n${app.renderElevationChart(profile, '#116A7B')}`,
            (race.routeDescription || links) && `<h2>Om ruten</h2>\n<p>${esc(race.routeDescription || '')}</p>\n<p>${links}</p>`,
            official && '<p class="note">Stikart er ikke arrangør. Dato og løype kan endre seg, så sjekk alltid arrangørens nettside.</p>',
            // The page is static, so the browser decides whether the date has passed
            official && `<script>{const d=document.querySelector('[data-end]');if(d.dataset.end<new Date().toISOString().slice(0,10))d.prepend('Ny dato ikke klar, sist ')}</script>`,
        ].filter(Boolean).join('\n'),
    });
}

function indexPage(all) {
    const items = [...all].sort((a, b) => a.race.name.localeCompare(b.race.name, 'nb'))
        .map(d => `<li><a href="/lop/${d.race.id}/">${esc(d.race.name)}</a><span>${app.fmtKm(d.km)} km${d.climb ? `, ${d.climb} m` : ''}</span></li>`);
    return layout({
        title: 'Ultraløp og terrengløp i Norge fra A til Å | Stikart',
        description: `Liste over ${all.length} ultraløp og terrengløp i Norge med distanse, høydemeter, løype på kart, høydeprofil og GPX.`,
        url: `${SITE}/lop/`,
        image: 'og-image.jpg',
        body: `<h1>Ultraløp og terrengløp i Norge</h1>\n<p class="actions"><a class="button" href="/">Se alle på kartet</a></p>\n<ul class="races">\n${items.join('\n')}\n</ul>`,
    });
}

async function renderImages(all) {
    const missing = all.filter(d => !fs.existsSync(path.join(__dirname, d.image)));
    if (!missing.length) return;
    const { chromium } = require('@playwright/test');
    const logo = `data:image/svg+xml;base64,${Buffer.from(read('favicon.svg')).toString('base64')}`;
    const browser = await chromium.launch();
    try {
        await Promise.all(Array.from({ length: 4 }, async () => {
            const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
            for (let d; (d = missing.pop());) {
                await page.setContent(`<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
                    <style>body{margin:0;font:600 30px Arial,sans-serif;color:#116A7B}#map{height:630px}
                    div.tag{position:fixed;z-index:999;background:#fff;border-radius:12px;display:flex;align-items:center;gap:10px;padding:8px 16px;left:20px;top:20px}
                    div.by{left:auto;top:auto;right:10px;bottom:10px;font:16px Arial;color:#333;padding:3px 8px;border-radius:4px}</style>
                    <div id="map"></div><div class="tag"><img src="${logo}" width="40">Stikart</div><div class="tag by">© Kartverket</div>
                    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>`);
                await page.evaluate(lines => new Promise((resolve, reject) => {
                    const map = L.map('map', { zoomControl: false, attributionControl: false, fadeAnimation: false, zoomAnimation: false });
                    map.fitBounds(L.latLngBounds(lines.flat()), { padding: [60, 60], maxZoom: 14 });
                    for (const line of lines) L.polyline(line, { color: '#fff', weight: 10, opacity: 0.8 }).addTo(map);
                    for (const line of lines) L.polyline(line, { color: '#d62839', weight: 6, opacity: 1 }).addTo(map);
                    L.tileLayer('https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png')
                        .on('load', resolve).on('tileerror', () => reject(new Error('Map tile failed to load'))).addTo(map);
                }), d.lines);
                const file = path.join(__dirname, d.image);
                fs.mkdirSync(path.dirname(file), { recursive: true });
                await page.screenshot({ path: file, type: 'jpeg', quality: 70 });
            }
        }));
    } finally {
        await browser.close();
    }
}

async function main() {
    const check = process.argv.includes('--check');
    const all = app.raceRoutes.map(raceData);
    const keepImages = new Set(all.map(d => d.image));
    if (process.argv.includes('--images')) await renderImages(all);

    const files = new Map(all.map(d => [`lop/${d.race.id}/index.html`, racePage(d)]));
    files.set('lop/index.html', indexPage(all));
    files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[`${SITE}/`, `${SITE}/lop/`, ...all.map(d => d.url).sort()].map(u => `  <url><loc>${u}</loc></url>`).join('\n')}
</urlset>
`);

    const stale = [...files].filter(([f, html]) => !fs.existsSync(path.join(__dirname, f)) || read(f) !== html);
    const unused = fs.existsSync(path.join(__dirname, 'lop'))
        ? fs.readdirSync(path.join(__dirname, 'lop'), { recursive: true }).map(f => path.posix.join('lop', f.split(path.sep).join('/')))
            .filter(f => /(index\.html|kart-\w+\.jpg)$/.test(f) && !files.has(f) && !keepImages.has(f))
        : [];
    if (!check) {
        for (const [f, html] of stale) {
            fs.mkdirSync(path.dirname(path.join(__dirname, f)), { recursive: true });
            fs.writeFileSync(path.join(__dirname, f), html);
        }
        for (const f of unused) fs.unlinkSync(path.join(__dirname, f));
    }
    console.log(`${all.length} races, ${stale.length} files ${check ? 'outdated' : 'written'}, ${unused.length} unused${check ? '' : ' removed'}`);
    if (check && stale.length + unused.length) process.exitCode = 1;
}

main().catch(err => { console.error(err); process.exitCode = 1; });
