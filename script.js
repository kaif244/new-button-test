let map;
let userCoords = [17.6599, 75.9064]; // Default position (Solapur)
let markers = [];
let locationCircle = null;
let centerMarker = null; // NEW: Holds the reference to our custom map-drop pin
let debounceTimeout = null;

const categoryConfig = {
    restaurant: { color: '#f59e0b', icon: 'fa-utensils' },
    pharmacy:   { color: '#10b981', icon: 'fa-pills' },
    hospital:   { color: '#ef4444', icon: 'fa-hospital' },
    police:     { color: '#3b82f6', icon: 'fa-shield-halved' },
    cafe:       { color: '#8b5cf6', icon: 'fa-mug-hot' },
    bank:       { color: '#64748b', icon: 'fa-building-columns' }
};

function initMap() {
    map = L.map('map', { zoomControl: false }).setView(userCoords, 13);

    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}{r}.png', {
        attribution: '©OpenStreetMap'
    }).addTo(map);

    L.control.zoom({ position: 'topright' }).addTo(map);

    // FEATURE ADDITION: Listen for manual user clicks directly on the map surface
    map.on('click', function(e) {
        handleMapManualClick(e.latlng.lat, e.latlng.lng);
    });

    setTimeout(() => {
        map.invalidateSize();
    }, 200);

    requestLiveLocation();
}

// NEW: Core Logic handler for handling custom user pin placements
function handleMapManualClick(lat, lng) {
    userCoords = [lat, lng]; // Re-anchor query origin point globally
    clearPrevious();
    
    const radiusMeters = document.getElementById('radiusInput').value * 1000;
    const panel = document.getElementById('results-panel');

    // 1. Move or draw the circular radius guide
    if (locationCircle) {
        locationCircle.setLatLng(userCoords);
        locationCircle.setRadius(radiusMeters);
    } else {
        locationCircle = L.circle(userCoords, { color: '#4f46e5', fillColor: '#4f46e5', fillOpacity: 0.1, radius: radiusMeters }).addTo(map);
    }

    // 2. Drop a distinct indicator pin to show where the user clicked
    if (centerMarker) map.removeLayer(centerMarker);
    
    const customCenterIcon = L.divIcon({
        html: `<div class="custom-map-marker" style="background:#1e1b4b; width:34px; height:34px; border-color:#4f46e5;"><i class="fa-solid fa-crosshairs" style="font-size:14px;"></i></div>`,
        className: 'center-marker-container',
        iconSize: [34, 34],
        iconAnchor: [17, 17]
    });
    
    centerMarker = L.marker(userCoords, { icon: customCenterIcon }).addTo(map).bindPopup("<b>Custom Target Point Locked</b>").openPopup();
    
    // 3. Update the sidebar message info display box
    panel.innerHTML = `
        <div class="empty-state">
            <i class="fa-solid fa-bullseye" style="color: #4f46e5; opacity: 1;"></i>
            <p>Target custom pin set successfully!<br>Now pick a directory category below to find assets near this area.</p>
        </div>`;
        
    // Reset dropdown selector so user chooses intentionally
    document.getElementById('categorySelect').selectedIndex = 0;
}

function updateRadiusDisplay(val) {
    document.getElementById('radiusVal').innerText = `${val} km`;
    clearTimeout(debounceTimeout);
    const currentCategory = document.getElementById('categorySelect').value;
    if (currentCategory) {
        debounceTimeout = setTimeout(() => {
            findPlaces(currentCategory);
        }, 400);
    }
}

function requestLiveLocation() {
    const btn = document.getElementById('locateBtn');
    const panel = document.getElementById('results-panel');
    
    if (!navigator.geolocation) {
        panel.innerHTML = '<div class="empty-state"><p>Geolocation unsupported.</p></div>';
        return;
    }

    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Locating...`;

    navigator.geolocation.getCurrentPosition(
        (position) => {
            userCoords = [position.coords.latitude, position.coords.longitude];
            map.invalidateSize();
            map.flyTo(userCoords, 15, { duration: 1.8 });

            if (centerMarker) { map.removeLayer(centerMarker); centerMarker = null; }
            if (locationCircle) map.removeLayer(locationCircle);

            locationCircle = L.circle(userCoords, {
                color: '#4f46e5',
                fillColor: '#4f46e5',
                fillOpacity: 0.1,
                radius: document.getElementById('radiusInput').value * 1000
            }).addTo(map);

            btn.disabled = false;
            btn.innerHTML = `<i class="fa-solid fa-location-arrow"></i> Use My Current Location`;
            panel.innerHTML = '<div class="empty-state"><i class="fa-solid fa-street-view"></i><p>Position locked! Choose a discovery category or tap elsewhere on the map.</p></div>';
            
            document.getElementById('categorySelect').selectedIndex = 0;
            clearPrevious();
        },
        (error) => {
            btn.disabled = false;
            btn.innerHTML = `<i class="fa-solid fa-location-arrow"></i> Use My Current Location`;
            panel.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation" style="color:#ef4444"></i><p>Location access denied. Type a city manually or click directly on the map.</p></div>`;
        },
        { enableHighAccuracy: true, timeout: 8000 }
    );
}

async function searchManualLocation() {
    const query = document.getElementById('locationInput').value;
    if (!query) return;

    const panel = document.getElementById('results-panel');
    panel.innerHTML = '<div class="empty-state"><p>Locating coordinates...</p></div>';

    try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}`);
        const data = await res.json();
        if (data[0]) {
            userCoords = [parseFloat(data[0].lat), parseFloat(data[0].lon)];
            map.invalidateSize();
            map.flyTo(userCoords, 14, { duration: 1.8 });
            clearPrevious();
            
            if (centerMarker) { map.removeLayer(centerMarker); centerMarker = null; }
            if (locationCircle) map.removeLayer(locationCircle);
            
            panel.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-building-circle-check"></i>
                    <p>Moved area to <b>${data[0].display_name.split(',')[0]}</b>.<br>Select a category or tap the map to fine-tune.</p>
                </div>`;
            document.getElementById('categorySelect').selectedIndex = 0;
        } else {
            panel.innerHTML = '<div class="empty-state"><p>Location name not found.</p></div>';
        }
    } catch (e) { 
        panel.innerHTML = '<div class="empty-state"><p>Connection failed.</p></div>'; 
    }
}

async function fetchWithRetry(url, retries = 3, delay = 1000) {
    for (let i = 0; i < retries; i++) {
        try {
            const response = await fetch(url);
            if (response.ok) return await response.json();
            if (response.status === 429 || response.status >= 500) {
                await new Promise(res => setTimeout(res, delay));
                continue;
            }
        } catch (err) {
            if (i === retries - 1) throw err;
            await new Promise(res => setTimeout(res, delay));
        }
    }
    throw new Error("Server maxed out.");
}

async function findPlaces(type) {
    const panel = document.getElementById('results-panel');
    panel.innerHTML = '<div class="empty-state"><i class="fa-solid fa-satellite fa-spin"></i><p>Scanning radius...</p></div>';
    clearPrevious();

    const chosenRadiusKm = document.getElementById('radiusInput').value;
    const radiusMeters = chosenRadiusKm * 1000;

    if (locationCircle) {
        locationCircle.setLatLng(userCoords);
        locationCircle.setRadius(radiusMeters);
    } else {
        locationCircle = L.circle(userCoords, { color: '#4f46e5', fillColor: '#4f46e5', fillOpacity: 0.1, radius: radiusMeters }).addTo(map);
    }

    const query = `[out:json][timeout:25];node["amenity"="${type}"](around:${radiusMeters}, ${userCoords[0]}, ${userCoords[1]});out;`;
    const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;

    try {
        const data = await fetchWithRetry(url, 3, 1500);
        panel.innerHTML = "";

        if (!data.elements || data.elements.length === 0) {
            panel.innerHTML = `<div class="empty-state"><i class="fa-solid fa-folder-open"></i><p>Zero matches inside ${chosenRadiusKm} km.</p></div>`;
            return;
        }

        const config = categoryConfig[type] || { color: '#6366f1', icon: 'fa-location-dot' };

        data.elements.forEach(item => {
            const name = item.tags.name || `Unnamed ${type}`;
            const distanceMeters = map.distance(userCoords, [item.lat, item.lon]);
            const distanceKm = (distanceMeters / 1000).toFixed(1);
            const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${item.lat},${item.lon}`;

            const customIcon = L.divIcon({
                html: `<div class="custom-map-marker" style="background:${config.color}; width:32px; height:32px;"><i class="fa-solid ${config.icon}" style="font-size:12px;"></i></div>`,
                className: 'marker-container-override',
                iconSize: [32, 32],
                iconAnchor: [16, 16]
            });

            const marker = L.marker([item.lat, item.lon], { icon: customIcon }).addTo(map).bindPopup(`<b>${name}</b><br>${distanceKm} km away`);
            markers.push(marker);

            const card = document.createElement('div');
            card.className = 'location-card';
            card.innerHTML = `
                <div class="icon-circle" style="background:${config.color}15; color:${config.color}">
                    <i class="fa-solid ${config.icon}"></i>
                </div>
                <div class="card-info">
                    <h4>${name}</h4>
                    <p>${distanceKm} km away</p>
                </div>
                <a href="${directionsUrl}" target="_blank" class="nav-link" title="Open in Google Maps" onclick="event.stopPropagation();">
                    <i class="fa-solid fa-diamond-turn-right"></i>
                </a>`;
            
            card.onclick = () => {
                map.flyTo([item.lat, item.lon], 16);
                marker.openPopup();
            };
            panel.appendChild(card);
        });
    } catch (e) { 
        panel.innerHTML = '<div class="empty-state"><i class="fa-solid fa-circle-exclamation" style="color: #f59e0b"></i><p>Network slow. Try smaller radius bounds.</p></div>'; 
    }
}

function clearPrevious() {
    markers.forEach(m => map.removeLayer(m));
    markers = [];
}

function handleSearch(e) { if (e.key === 'Enter') searchManualLocation(); }
window.onload = initMap;