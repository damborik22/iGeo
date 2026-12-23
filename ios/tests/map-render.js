/* Draws a style from MapStyle.swift with the engine the app uses, to look at it without an iPhone.
 * npm install @maplibre/maplibre-gl-native pngjs, then
 * STYLE_OUT=/tmp/st STYLE_MAP=/path/cz.pmtiles swift test   (writes /tmp/st/cs.json, en.json, tiles.json)
 * xvfb-run node ios/tests/map-render.js /tmp/st/cs.json out.png 49.99 14.15 14
 */
const fs = require('fs'); const { PNG } = require('pngjs');
const engine = require('@maplibre/maplibre-gl-native');
const [,, file, out, lat, lon, zoom] = process.argv;
const at = [Number(lat), Number(lon)];
const style = JSON.parse(fs.readFileSync(file, 'utf8'));
const point = (dLat, dLon, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [at[1] + dLon, at[0] + dLat] } });
const unit = 0.005 * 2 ** (14 - zoom);
style.sources.pins.data = { type: 'FeatureCollection', features: [
  point(unit, unit, { wp: 'A', icon: 'pin|T|#3d9948|' }), point(-unit, unit, { wp: 'B', icon: 'pin|?|#26418f|faded' }),
  ...[0, 1, 2, 3].map((i) => point(-unit, -unit - i * unit / 40, { wp: `C${i}`, icon: 'pin|M|#f9a825|' }))] };
style.sources.marks.data = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { kind: 'way' }, geometry: { type: 'LineString', coordinates: [[at[1], at[0]], [at[1] + unit, at[0] + unit]] } },
  point(unit, unit, { kind: 'target' }), point(1.5 * unit, -unit, { kind: 'place', icon: 'pin|⌖|#d81b60|' })] };
style.layers.find((l) => l.id === 'selected').filter[2] = 'B';

const problems = [];
engine.on('message', (m) => { if (m.severity !== 'INFO') problems.push(`${m.severity} ${m.class} ${m.text}`); });
const map = new engine.Map({ ratio: 2 });
map.load(style);
// Plain blocks in the colour of the pin: the real pictures are drawn by PinPicture.swift.
const names = ['A', 'B', 'C0'].map((wp) => style.sources.pins.data.features.find((f) => f.properties.wp === wp).properties.icon);
for (const name of [...names, 'pin|⌖|#d81b60|', 'cluster|4']) {
  const [r, g, b] = name.startsWith('pin') ? [1, 3, 5].map((i) => parseInt(name.split('|')[2].slice(i, i + 2), 16)) : [46, 125, 50];
  map.addImage(name, Buffer.from(Array.from({ length: 56 * 76 }, () => [r, g, b, 255]).flat()), { width: 56, height: 76, pixelRatio: 2 });
}
map.render({ zoom: Number(zoom), center: [at[1], at[0]], width: 393, height: 600 }, (error, pixels) => {
  problems.forEach((p) => console.log(p));
  if (error) { console.log(error); process.exit(1); }
  const png = new PNG({ width: 786, height: 1200 });
  png.data = Buffer.from(pixels);
  fs.writeFileSync(out, PNG.sync.write(png));
  process.exit(problems.length ? 1 : 0);
});
