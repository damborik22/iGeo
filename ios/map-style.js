/* Writes ios/App/map/style-cs.json and style-en.json: how the offline map looks.
 * Only needed to change the look: npm install @protomaps/basemaps@5.7.2 && node ios/map-style.js
 * Fonts and icons beside them come from github.com/protomaps/basemaps-assets.
 */
const fs = require('fs'); const path = require('path');
const { layers, namedFlavor } = require('@protomaps/basemaps');

for (const lang of ['cs', 'en']) {
  // One font for every script: only its Latin and Cyrillic parts are in the app.
  const drawn = JSON.parse(JSON.stringify(layers('map', namedFlavor('light'), { lang })).replaceAll('Noto Sans Devanagari Regular v1', 'Noto Sans Regular'));
  // Footpaths are what a geocacher looks for, so they stand out from streets.
  const at = drawn.findIndex((l) => l.id === 'roads_other');
  drawn.splice(at + 1, 0, {
    id: 'paths', type: 'line', source: 'map', 'source-layer': 'roads', minzoom: 12,
    filter: ['==', ['get', 'kind'], 'path'], layout: { 'line-join': 'round' },
    paint: { 'line-color': '#9c6b3f', 'line-dasharray': [3, 1.5], 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.6, 15, 1.4, 18, 3] },
  });
  fs.writeFileSync(path.join(__dirname, `App/map/style-${lang}.json`), JSON.stringify(drawn));
}
