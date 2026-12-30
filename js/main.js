// ── Info overlay ──────────────────────────────────────────────────────────────

function showInfoOverlay() {
    document.getElementById('info-overlay').classList.remove('hidden');
    const el = document.getElementById('visit-count');
    if (el && !el.dataset.loaded) {
        fetch('https://stikart.goatcounter.com/counter/TOTAL.json')
            .then(r => r.json())
            .then(data => {
                el.textContent = 'Antall besøk på stikart.no: ' + data.count;
                el.dataset.loaded = '1';
            })
            .catch(() => { el.textContent = ''; });
    }
}

function closeInfoOverlay() {
    document.getElementById('info-overlay').classList.add('hidden');
}

document.addEventListener('click', (e) => {
    const overlay = document.getElementById('info-overlay');
    if (e.target === overlay) closeInfoOverlay();
});

// ── GPX download ──────────────────────────────────────────────────────────────

function downloadGpx(url, fileName) {
    fetch(url)
        .then(response => response.blob())
        .then(blob => {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = fileName;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        })
        .catch(err => console.error('Download failed:', err));
}

// ── Structured data ─────────────────────────────────────────────────────────

function injectStructuredData() {
    const itemListElement = raceRoutes.map((race, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        item: {
            '@type': 'SportsEvent',
            name: race.name,
            startDate: race.date,
            endDate: race.endDate,
            url: race.url,
            description: race.description,
            location: { '@type': 'Place', name: race.name + ', Norge' },
        },
    }));

    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        itemListElement,
    });
    document.head.appendChild(script);
}

// ── Startup ───────────────────────────────────────────────────────────────────

regenerateColors();

const priorityRace = routeFromUrl();
if (!priorityRace) injectStructuredData(); // race pages have their own

if (priorityRace) {
    loadRace(priorityRace).then(() => {
        selectRace(priorityRace.name);
        loadRaces(priorityRace);
    });
} else {
    loadRaces();
}

map.on('click', () => {
    if (racePickerPopup) { map.closePopup(racePickerPopup); racePickerPopup = null; }
    // Clicking empty map unfocuses the race and closes its detail panel/sidebar.
    if (focusedRaceName) closeRaceDetail();
});

window.addEventListener('popstate', () => {
    const race = routeFromUrl();
    if (race) {
        if (race.name !== selectedRaceName) {
            const isLoaded = racePolylines[race.name] && racePolylines[race.name].length > 0;
            if (isLoaded) selectRace(race.name);
            else loadRace(race).then(() => selectRace(race.name));
        }
    } else if (selectedRaceName) {
        closeRaceDetail();
    }
});
