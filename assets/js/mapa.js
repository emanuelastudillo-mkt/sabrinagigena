const library = new URL('./vendor/leaflet-1.9.4/', import.meta.url);

async function loadMapLibrary() {
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('leaflet.css', library);
  const ready = new Promise((resolve, reject) => {
    stylesheet.onload = resolve;
    stylesheet.onerror = reject;
  });
  document.head.insertBefore(stylesheet, document.querySelector('link[rel="stylesheet"][href*="/assets/css/site.css"]'));
  await Promise.all([ready, import(new URL('leaflet.js', library))]);
  return window.L;
}

function addBasemap(L, map, warning) {
  // En la zona del catálogo usamos la cartografía de la vista previa.
  // Al salir de la región o acercarse más, Leaflet solicita teselas de OpenStreetMap.
  const credit = '<a href="https://openfreemap.org/">OpenFreeMap</a> · ' +
    '<a href="https://openmaptiles.org/">© OpenMapTiles</a> · ' +
    '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>';
  const region = [
    ['detalle', 12.25, [[-34.544076, -59.350202], [-34.135426, -58.573798]]],
    ['zona', 10.75, [[-34.604257, -59.446858], [-34.074907, -58.477142]]],
    ['regional', 0, [[-34.919043, -59.776299], [-33.756931, -58.147701]]]
  ].map(([name, minZoom, bounds]) => {
    const url = new URL('../images/mapa/' + name + '.webp', import.meta.url);
    const layer = L.imageOverlay(url.href, bounds, {attribution: credit});
    return {minZoom, layer};
  });
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 16,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  });
  let activeLayer;
  function draw() {
    const zoom = map.getZoom();
    const view = map.getBounds();
    const local = zoom <= 13.75 && region.find(entry =>
      !entry.failed && zoom >= entry.minZoom && entry.layer.getBounds().contains(view)
    );
    const next = local?.layer || tiles;
    if (next === activeLayer) return;
    activeLayer?.remove();
    activeLayer = next;
    warning.hidden = true;
    next.addTo(map);
  }
  for (const entry of region) {
    entry.layer.once('error', () => {
      entry.failed = true;
      draw();
    });
  }
  tiles.on('tileerror', () => { if (activeLayer === tiles) warning.hidden = false; });
  tiles.on('tileload', () => { warning.hidden = true; });
  map.on('moveend resize', draw);
  map.whenReady(draw);
}

// Separar los íconos que coinciden en pantalla sin modificar las coordenadas de la planilla.
function markerPoint(origin, occupied, size) {
  const free = point => {
    if (point.x < 24 || point.x > size.x - 24 || point.y < 24 || point.y > size.y - 42) return false;
    if (point.y < 126 && (point.x < 74 || point.x > size.x - 74)) return false;
    return occupied.every(other => point.distanceTo(other) >= 43);
  };
  if (origin.x < 0 || origin.x > size.x || origin.y < 0 || origin.y > size.y) return origin;
  if (free(origin)) return origin;
  for (let ring = 1; ring <= 4; ring++) {
    const steps = 6 * ring;
    for (let step = 0; step < steps; step++) {
      const angle = 2 * Math.PI * step / steps;
      const candidate = origin.add([46 * ring * Math.cos(angle), 46 * ring * Math.sin(angle)]);
      if (free(candidate)) return candidate;
    }
  }
  return origin;
}

function mapMarkup() {
  return `
    <div class="map-title-row">
      <div><h2 id="map-heading">Mapa de propiedades</h2><p class="map-summary"></p></div>
      <a class="text-link" href="#filtros">Volver al listado ↑</a>
    </div>
    <div class="map-frame">
      <div class="map-area">
        <div class="map-canvas" role="region" aria-label="Ubicaciones aproximadas de las propiedades"></div>
        <div class="map-controls">
          <button class="map-expand" type="button" aria-label="Pantalla completa" title="Pantalla completa"><span></span></button>
          <button class="map-fit" type="button" aria-label="Centrar todas las propiedades" title="Centrar todas las propiedades"><span></span></button>
        </div>
        <div class="map-message" role="status" hidden>El mapa no se pudo cargar. Podés seguir recorriendo las fichas.</div>
      </div>
      <div class="map-details">
        <a class="map-property-link" aria-live="polite" aria-atomic="true">
          <div class="map-photo"><span class="map-availability"></span></div>
          <div class="map-info">
            <div class="map-place"></div><h3></h3>
            <div class="map-facts"></div><div class="map-price"></div>
            <span class="map-action">Ver propiedad <span aria-hidden="true">→</span></span>
          </div>
        </a>
        <div class="map-navigation">
          <button type="button" aria-label="Propiedad anterior" title="Anterior">←</button>
          <span class="map-position"></span>
          <button type="button" aria-label="Propiedad siguiente" title="Siguiente">→</button>
        </div>
      </div>
    </div>
    <dialog class="map-dialog" aria-label="Mapa de propiedades en pantalla completa"></dialog>`;
}

export function setupCatalogMap(grid) {
  const filters = document.querySelector('.quick-filter');
  const row = filters?.querySelector('.filter-row');
  if (!row) return;
  const listings = Array.from(grid.querySelectorAll('.property-card[data-lat][data-lng]'), card => ({
    card,
    id: card.dataset.propertyId,
    point: [Number(card.dataset.lat), Number(card.dataset.lng)],
    title: card.querySelector('h3').textContent,
    type: card.querySelector('.tag').textContent
  }));
  const section = document.createElement('section');
  section.className = 'catalog-map';
  section.id = 'mapa';
  section.setAttribute('aria-labelledby', 'map-heading');
  section.tabIndex = -1;
  section.innerHTML = mapMarkup();
  grid.after(section);
  const shortcut = document.createElement('a');
  shortcut.href = '#mapa';
  shortcut.className = 'map-shortcut';
  shortcut.textContent = 'Ver mapa';
  filters.id = 'filtros';
  const tools = document.createElement('div');
  tools.className = 'container map-tools';
  row.before(tools);
  row.classList.remove('container');
  tools.append(row, shortcut);

  const get = selector => section.querySelector(selector);
  const frame = get('.map-frame');
  const canvas = get('.map-canvas');
  const expand = get('.map-expand');
  const dialog = get('.map-dialog');
  const details = get('.map-property-link');
  const photo = get('.map-photo');
  const nav = get('.map-navigation');
  const position = get('.map-position');
  const warning = get('.map-message');
  let current;
  let visible = [];
  let L, map, connectorLayer;
  let markers = [];
  if (location.hash === '#mapa') {
    try {
      const lastProperty = sessionStorage.getItem('sgMapProperty');
      current = listings.find(item => item.id === lastProperty);
    } catch {}
  }

  function showListing(listing, pan = false) {
    current = listing;
    const {card, id, title} = current;
    const text = selector => card.querySelector(selector)?.textContent.trim() || '';
    details.href = card.querySelector('a').href;
    details.dataset.propertyId = id;
    get('.map-place').textContent = text('.location');
    get('.map-info h3').textContent = title;
    get('.map-facts').textContent = [text('.fact'), id].filter(Boolean).join(' · ');
    get('.map-price').textContent = text('.price');
    const status = get('.map-availability');
    status.textContent = text('.status');
    status.classList.toggle('highlight', !card.querySelector('.status-disponible'));
    const cover = card.querySelector('.card-media img');
    photo.querySelector('img')?.remove();
    if (cover) {
      const image = document.createElement('img');
      image.alt = '';
      image.src = cover.src;
      photo.prepend(image);
    }
    nav.hidden = visible.length < 2;
    position.textContent = (visible.indexOf(current) + 1) + ' de ' + visible.length;
    for (const {item, button, marker} of markers) {
      const selected = item === current;
      button.setAttribute('aria-pressed', String(selected));
      marker.setZIndexOffset(selected ? 1000 : 0);
      if (selected && pan) map.panInside(marker.getLatLng(), {padding: [65, 65]});
    }
  }

  function positionMarkers() {
    const placed = [];
    connectorLayer.clearLayers();
    for (const {item, marker} of markers) {
      const origin = map.latLngToContainerPoint(item.point);
      const point = markerPoint(origin, placed, map.getSize());
      placed.push(point);
      const location = map.containerPointToLatLng(point);
      marker.setLatLng(location);
      if (point !== origin) {
        L.circleMarker(item.point, {
          radius: 3, weight: 1, color: '#fff', fillColor: '#183c4b', fillOpacity: 1, interactive: false
        }).addTo(connectorLayer);
        L.polyline([item.point, location], {
          color: '#183c4b', weight: 2, opacity: 0.8, interactive: false
        }).addTo(connectorLayer);
      }
    }
  }

  function fitListings() {
    if (!map || !visible.length || section.hidden) return;
    map.invalidateSize({pan: false});
    const bounds = L.latLngBounds(visible.map(item => item.point));
    map.fitBounds(bounds, {padding: [42, 64], maxZoom: 13, animate: false});
    positionMarkers();
  }

  function updateMarkers() {
    for (const {marker} of markers) marker.remove();
    markers = visible.map(item => {
      const button = document.createElement('button');
      button.type = 'button';
      const isLot = /terreno|lote/i.test(item.type);
      button.className = 'map-pin ' + (isLot ? 'map-lot' : 'map-home');
      button.title = item.title + ' · ' + item.id;
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-pressed', String(item === current));
      button.addEventListener('click', () => showListing(item));
      const icon = L.divIcon({className: 'map-marker', html: button, iconSize: [38, 38]});
      const marker = L.marker(item.point, {
        icon, keyboard: false, zIndexOffset: item === current ? 1000 : 0
      }).addTo(map);
      return {item, button, marker};
    });
    fitListings();
  }

  function refresh() {
    visible = listings.filter(item => !item.card.hidden);
    section.hidden = shortcut.hidden = !visible.length;
    if (!visible.length) return;
    const label = visible.length === 1 ? 'propiedad' : 'propiedades';
    get('.map-summary').textContent = visible.length + ' ' + label + ' · Ubicaciones aproximadas';
    showListing(visible.includes(current) ? current : visible[0]);
    if (map) updateMarkers();
  }

  async function start() {
    try {
      L = await loadMapLibrary();
      map = L.map(canvas, {
        scrollWheelZoom: false, dragging: !L.Browser.mobile, zoomSnap: 0.25,
        minZoom: 6, maxZoom: 15, zoomControl: false, zoomAnimation: false
      });
      map.attributionControl.setPrefix(false);
      L.control.zoom({zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar'}).addTo(map);
      connectorLayer = L.layerGroup().addTo(map);
      addBasemap(L, map, warning);
      map.on('moveend', positionMarkers);
      updateMarkers();
      new ResizeObserver(fitListings).observe(canvas);
    } catch (error) {
      warning.hidden = false;
      get('.map-controls').hidden = true;
      console.error('Error al cargar la cartografía.', error);
    }
  }

  function changeView(fullscreen) {
    if (fullscreen) {
      dialog.append(frame);
      dialog.showModal();
    } else {
      dialog.before(frame);
      expand.focus({preventScroll: true});
    }
    const label = fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa';
    expand.title = label;
    expand.setAttribute('aria-label', label);
    if (!map) return;
    if (fullscreen) {
      map.dragging.enable();
      map.scrollWheelZoom.enable();
    } else {
      if (L.Browser.mobile) map.dragging.disable();
      map.scrollWheelZoom.disable();
    }
    fitListings();
  }
  expand.addEventListener('click', () => dialog.open ? dialog.close() : changeView(true));
  dialog.addEventListener('close', () => changeView(false));
  get('.map-fit').addEventListener('click', fitListings);
  const step = delta => {
    const index = (visible.indexOf(current) + delta + visible.length) % visible.length;
    showListing(visible[index], true);
  };
  nav.firstElementChild.addEventListener('click', () => step(-1));
  nav.lastElementChild.addEventListener('click', () => step(1));
  details.addEventListener('click', () => {
    try { sessionStorage.setItem('sgMapProperty', current.id); } catch {}
  });
  grid.addEventListener('catalog-filter', refresh);
  refresh();
  if (location.hash === '#mapa') section.scrollIntoView({behavior: 'instant'});
  if ('IntersectionObserver' in window) {
    const floatingButtons = new IntersectionObserver(([entry]) => {
      document.body.classList.toggle('viewing-map', entry.isIntersecting);
    });
    floatingButtons.observe(frame);
    const observer = new IntersectionObserver(entries => {
      if (!entries[0].isIntersecting) return;
      observer.disconnect();
      start();
    }, {rootMargin: '280px'});
    observer.observe(section);
  } else {
    start();
  }
}
