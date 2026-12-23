/* The native map (ios/App/MapController.swift draws it) for app.js.
 *
 * create() returns the few functions of a Leaflet map that app.js uses, so the
 * code around it stays the same. Swift reports where the map ended up after
 * every move; that is what getCenter() and the others answer.
 * MapLibre counts zoom levels one lower than Leaflet: 14 here is 13 there.
 */
window.GCMap = function createMap(call) {
  'use strict';

  let isNative = false;         // false in tests of the web screens
  let view = { lat: 0, lon: 0, zoom: 14, n: 0, s: 0, e: 0, w: 0 };
  const listeners = {};
  const last = {};
  const marks = { place: null, way: null };

  const tell = (name, args) => { call(name, args).catch(() => {}); };
  // Sends a drawing only when it has changed: positions come every second.
  function draw(name, features) {
    const json = JSON.stringify({ type: 'FeatureCollection', features });
    if (last[name] === json) return;
    last[name] = json;
    tell(name, { json });
  }
  const point = (p, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } });

  function drawMarks() {
    const { place, way } = marks;
    draw('mapMarks', [
      ...(way && way.here ? [{ type: 'Feature', properties: { kind: 'way' }, geometry: { type: 'LineString', coordinates: [[way.here.lon, way.here.lat], [way.to.lon, way.to.lat]] } }] : []),
      ...(way ? [point(way.to, { kind: 'target' })] : []),
      ...(place ? [point(place, { kind: 'place', icon: 'pin|⌖|#d81b60|' })] : []),
    ]);
  }

  // The name says how the pin looks; Swift draws each kind once.
  function pinName(c) {
    const t = typeInfo(c.type);
    const faded = c.status && c.status !== 'enabled' ? 'faded' : '';
    if (c.found) return `pin|☺|#fbc02d|${faded}`;
    if (c.dnf) return `pin|☹|#1e88e5|${faded}`;
    return `pin|${t.glyph}|${t.color}|${faded}`;
  }

  const move = (args) => tell('mapMove', args);

  return {
    /** Asks the app whether it draws the map; before the map is created. */
    async open() { isNative = (await call('mapOpen')) === 'native'; Object.keys(last).forEach((k) => delete last[k]); },
    isOn: () => isNative,

    create(lat, lon, zoom) {
      view = { ...view, lat, lon, zoom };
      move({ lat, lon, zoom: zoom - 1, jump: true });
      return {
        getZoom: () => view.zoom,
        getCenter: () => L.latLng(view.lat, view.lon),
        getBounds: () => L.latLngBounds([view.s, view.w], [view.n, view.e]),
        setView: ([la, lo], z) => move({ lat: la, lon: lo, zoom: (z ?? view.zoom) - 1 }),
        panTo: ([la, lo]) => move({ lat: la, lon: lo }),
        fitBounds: (points, { maxZoom }) => move({ fit: points.map(([la, lo]) => ({ lat: la, lon: lo })), maxZoom: maxZoom - 1 }),
        on(event, listener) { (listeners[event] = listeners[event] || []).push(listener); },
        invalidateSize() {},
        closePopup() {},
      };
    },

    /** `mapset` as in the settings; the offline map only when it is on the phone. */
    style(mapset, key, hasOffline) {
      const raster = (tiles, credits) => ({ tiles, credits });
      const osm = { title: '© OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' };
      const mapy = [{ title: 'Mapy.com', url: 'https://mapy.com/' }, { title: '© Seznam.cz, a.s.', url: 'https://api.mapy.com/copyright' }];
      const shown = mapset === 'osm' && !hasOffline ? 'outdoor' : mapset;
      if (shown === 'osm') tell('mapStyle', { lang: LANG === 'cs' ? 'cs' : 'en', credits: [osm, { title: 'Protomaps', url: 'https://protomaps.com' }] });
      else if (key) tell('mapStyle', raster(`https://api.mapy.com/v1/maptiles/${shown}/256/{z}/{x}/{y}?apikey=${encodeURIComponent(key)}`, mapy));
      else tell('mapStyle', raster('https://tile.openstreetmap.org/{z}/{x}/{y}.png', [osm]));
    },

    pins(caches) { draw('mapPins', caches.map((c) => point(c, { wp: c.wp, icon: pinName(c) }))); },
    place(p) { marks.place = p; drawMarks(); },
    way(here, to) { marks.way = to ? { here, to } : null; drawMarks(); },
    showPosition() { tell('mapPosition', {}); },
    follow(on) { tell('mapFollow', { on }); },

    /* called by Swift */
    moved(v) {
      view = { ...v, zoom: v.zoom + 1 };
      (listeners.moveend || []).forEach((f) => f());
    },
    dragged() { (listeners.dragstart || []).forEach((f) => f()); window.GCNative.ui.changed(); },
    tapped(target) { window.GCNative.ui.mapTapped(target); },
  };
};
