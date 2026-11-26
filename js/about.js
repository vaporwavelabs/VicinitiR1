/* ACKNOWLEDGEMENTS (Settings › ACKNOWLEDGEMENTS), 2026-11-26.
   Every outside source of data, software and voice the app uses, with the credit and licence each asks for. Some of
   these are required by their licences (OpenStreetMap ODbL, Open-Meteo CC BY 4.0, Esri imagery terms), not courtesy. */
(function () {
  const SRC = [
    { h: 'Maps & roads', items: [
      ['OpenStreetMap contributors', 'Map data: roads, places, speed limits, highway numbers. © OpenStreetMap contributors, available under the Open Database License (ODbL).', 'https://www.openstreetmap.org/copyright'],
      ['OpenFreeMap & OpenMapTiles', 'Map tiles and style. © OpenMapTiles, © OpenStreetMap contributors.', 'https://openfreemap.org'],
      ['Esri World Imagery', 'Satellite view. Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community.', 'https://www.esri.com'],
      ['Terrain tiles (AWS Open Data)', '3D terrain and elevation. Mapzen terrain tiles from USGS 3DEP, NASA SRTM, and other public elevation data.', 'https://registry.opendata.aws/terrain-tiles/'],
      ['MapLibre GL JS', 'The map engine. BSD 3-Clause licence.', 'https://maplibre.org'],
      ['Protomaps PMTiles', 'Offline map files. BSD licence.', 'https://protomaps.com']
    ] },
    { h: 'Search & directions', items: [
      ['Photon by Komoot', 'Place search, from OpenStreetMap data.', 'https://photon.komoot.io'],
      ['Nominatim', 'Addresses for places, from OpenStreetMap data.', 'https://nominatim.org'],
      ['OSRM (Project OSRM)', 'Road routing for directions and ride routes, from OpenStreetMap data.', 'https://project-osrm.org'],
      ['Overpass API', 'Roads, fuel and points of interest near the route, from OpenStreetMap data.', 'https://overpass-api.de'],
      ['U.S. Census Bureau Geocoder', 'US street addresses. Public domain.', 'https://geocoding.geo.census.gov']
    ] },
    { h: 'Weather & air', items: [
      ['Open-Meteo', 'Route forecast, temperature for COLD AIR, and air quality. Licensed under CC BY 4.0.', 'https://open-meteo.com'],
      ['NOAA High-Resolution Rapid Refresh (HRRR)', 'Short-range US forecast, through Open-Meteo. U.S. public domain.', 'https://rapidrefresh.noaa.gov/hrrr/'],
      ['Copernicus Atmosphere Monitoring Service (CAMS)', 'Air quality and smoke forecast, through Open-Meteo. Contains modified Copernicus Atmosphere Monitoring Service information.', 'https://atmosphere.copernicus.eu'],
      ['National Weather Service (NOAA)', 'Weather watches, warnings and advisories. U.S. public domain.', 'https://www.weather.gov']
    ] },
    { h: 'Roads, traffic & fire', items: [
      ['Caltrans', 'Lane and road closures, and chain controls (CWWP2 data feeds).', 'https://cwwp2.dot.ca.gov'],
      ['California Highway Patrol', 'Live traffic incidents (CHP CAD feed).', 'https://cad.chp.ca.gov'],
      ['National Interagency Fire Center (NIFC)', 'Wildfire perimeters and new fire locations (WFIGS). U.S. public domain.', 'https://data-nifc.opendata.arcgis.com'],
      ['Esri Living Atlas: USA Wildfires', 'Backup wildfire perimeters.', 'https://livingatlas.arcgis.com']
    ] },
    { h: 'Voices & sound', items: [
      ['Piper text-to-speech (Rhasspy / Open Home Foundation)', 'The spoken voices. MIT licence; each voice model is trained on its own dataset under that dataset\'s licence.', 'https://github.com/rhasspy/piper']
    ] },
    { h: 'Software & services', items: [
      ['Supabase', 'Accounts, rides and live sharing.', 'https://supabase.com'],
      ['Vercel', 'Hosting.', 'https://vercel.com'],
      ['QR Code Generator by Kazuhiko Arase', 'Invite QR codes. MIT licence. "QR Code" is a registered trademark of DENSO WAVE INCORPORATED.', 'https://github.com/kazuhikoarase/qrcode-generator'],
      ['Google Fonts', 'Exo 2, Orbitron, Doto, Montserrat, JetBrains Mono and Share Tech Mono, under the SIL Open Font License.', 'https://fonts.google.com']
    ] }
  ];
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let box = null;
  function open() {
    if (!box) {
      box = document.createElement('div'); box.id = 'ack'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Acknowledgements');
      box.innerHTML = `<div class='ack-top'><b>ACKNOWLEDGEMENTS</b><button type='button' class='ack-x' aria-label='Close'></button></div>
        <div class='ack-body'><p class='ack-lead'>RIDANZA is built on open data and open software. Thank you to everyone below. Data is shown as provided and may be incomplete or out of date: always ride to the conditions you see.</p>
        ${SRC.map((g) => `<h3>${esc(g.h)}</h3>` + g.items.map(([n, d, u]) => `<div class='ack-row'><a href='${esc(u)}' target='_blank' rel='noopener'>${esc(n)}</a><small>${esc(d)}</small></div>`).join('')).join('')}
        <p class='ack-rev'>Rev. 11/26/2026</p></div>`;
      (document.getElementById('device') || document.body).appendChild(box);
      box.querySelector('.ack-x').onclick = close;
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box && !box.hidden) close(); });
    }
    box.hidden = false; box.querySelector('.ack-body').scrollTop = 0; box.querySelector('.ack-x').focus();
  }
  function close() { if (box) box.hidden = true; const b = document.getElementById('st-ack'); if (b) b.focus(); }
  window.About = { open, close, SRC };
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#st-ack')) open(); });
})();
