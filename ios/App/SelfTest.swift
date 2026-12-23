#if DEBUG
import ActivityKit
import UserNotifications
import WebKit

/// CI runs the app in a simulator with SELFTEST=1 and reads the printed lines.
enum SelfTest {
    static let isOn = ProcessInfo.processInfo.environment["SELFTEST"] == "1"

    @MainActor
    static func run(_ webView: WKWebView) async {
        try? await Task.sleep(for: .seconds(6))
        await report("OFFLINEMAP", webView, offlineMap)
        await report("SELFTEST", webView, """
        const out = { lang: navigator.language, map: !!state.map, native: document.documentElement.classList.contains('native-ui'), tabs: document.querySelectorAll('#tabbar button').length };
        await DB.saveCache({ wp: 'GCTEST', name: 'x' }); out.db = !!(await DB.getCache('GCTEST')); await DB.deleteCache('GCTEST');
        await DB.queueLog({ wp: 'GCTEST', type: 'note', text: 'x', date: '2026-01-02', draft: true });
        const logs = await DB.pendingLogs(); out.db = out.db && logs.length === 1 && logs[0].draft === true;
        await DB.deletePending(logs[0].id); out.db = out.db && !(await DB.pendingLogs()).length;
        try { out.tile = (await fetch('https://tile.openstreetmap.org/5/17/10.png')).status; } catch (e) { out.tile = String(e); }
        try { out.status = await GCNative.api('/api/status'); } catch (e) { out.status = `${e.code}: ${e.message}`; }
        try { eval('1'); out.csp = 'OFF'; } catch { out.csp = 'on'; }
        await navigator.clipboard.writeText('50.1, 14.4'); out.copy = true;
        return JSON.stringify(out);
        """)
        // CI now sends the app to the background and moves the phone to this cache.
        await report("RADAR-ON", webView, """
        ingestCaches([{ wp: 'GCRADAR', name: 'Radar test', type: 'traditional', status: 'enabled', found: false, lat: 50.1, lon: 14.4 }], false);
        await toggleRadar();
        const chime = await GCNative.radar.chime().catch((e) => `failed: ${e.message}`);
        return JSON.stringify({ chime, on: state.radar.on, banner: document.getElementById('map-banner')?.textContent });
        """)
    }

    /// Downloads the made-up map from ios/tests/map_fixture.py with the real
    /// button (unless an earlier run stored it) and looks for its water colour.
    private static let offlineMap = """
        const out = { before: !!offmapMeta() };
        const wait = async (ok) => { for (let i = 0; i < 80 && !ok(); i++) await new Promise((r) => setTimeout(r, 500)); return ok(); };
        try {
          document.querySelector('[data-tab="tab-settings"]').click();
          if (!out.before) $('btn-osm-dl').click();
          out.stored = await wait(() => !!offmapMeta());
          out.status = $('osm-status').innerText;
          const r = await fetch(GCNative.offlineMap.url(), { headers: { Range: 'bytes=0-6' } });
          out.range = `${r.status} ${r.headers.get('Content-Range')} ${await r.text()}`;
          document.querySelector('[data-tab="tab-map"]').click();
          $('mapset').value = 'osm'; $('mapset').onchange({ target: $('mapset') });
          const water = () => [...document.querySelectorAll('#map canvas')].some((c) => {
            const [red, green, blue] = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data;
            return red === 128 && green === 222 && blue === 234;
          });
          out.drawn = await wait(water);
          out.credit = /OpenStreetMap/.test(document.querySelector('.leaflet-control-attribution').innerText);
        } catch (e) { out.error = String(e); }
        return JSON.stringify(out);
        """

    static func chimed(_ result: Result<Bool, Error>) {
        guard isOn else { return }
        print("RADAR-CHIME", result)
        fflush(stdout)
    }

    static func notificationAdded(_ error: Error?) {
        guard isOn else { return }
        Task {
            try? await Task.sleep(for: .seconds(1))
            let shown = await UNUserNotificationCenter.current().deliveredNotifications()
            print("RADAR-ALERT", shown.map { "\($0.request.content.title): \($0.request.content.body)" }, error as Any)
            fflush(stdout)
        }
    }

    /// Back on screen after the alert: the web code must know about it, and radar must switch off.
    @MainActor
    static func returned(_ webView: WKWebView?, background: @escaping @MainActor () -> Bool) {
        guard isOn, Radar.shared.isOn, let webView else { return }
        Task {
            try? await Task.sleep(for: .seconds(2))
            let before = background()
            let card = Activity<RadarActivity>.activities.first?.content.state      // as on the lock screen
            await report("RADAR-OFF", webView, """
            const known = state.radar.alerted.has('GCRADAR');
            await toggleRadar();
            return JSON.stringify({ known, on: state.radar.on });
            """)
            print("RADAR-BACKGROUND before:\(before) after:\(background())")
            try? await Task.sleep(for: .seconds(1))
            print("RADAR-CARD", card.map { "\($0.name) \($0.distance) \($0.direction) near:\($0.isNear)" } ?? "none", "left:\(Activity<RadarActivity>.activities.count)")
            fflush(stdout)
        }
    }

    @MainActor
    private static func report(_ name: String, _ webView: WKWebView, _ js: String) async {
        do { print(name, try await webView.callAsyncJavaScript(js, contentWorld: .page) as? String ?? "no result") } catch { print(name, "failed:", error) }
        fflush(stdout)
    }
}
#endif
