import SwiftUI

/// The compass, over the whole screen. Opened by the web side, which also
/// brings the texts, so that they follow the language chosen in Settings.
struct CompassScreen: View {
    @StateObject private var model: CompassModel
    private let texts: [String: String]
    private let isAwake: Bool           // the screen stays on anyway
    /// "close" or "map"; and whether a draft was saved.
    private let done: (String, Bool) -> Void

    @State private var isLocked = false
    @State private var isHolding = false
    @State private var draft = Draft.none
    @State private var note: String?
    private enum Draft { case none, saved, failed }

    /// The greens of app.css, the lighter one on black.
    private static let green = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark ? UIColor(red: 0.24, green: 0.60, blue: 0.28, alpha: 1) : UIColor(red: 0.18, green: 0.49, blue: 0.20, alpha: 1)
    })

    init(model: CompassModel, texts: [String: String], isAwake: Bool, done: @escaping (String, Bool) -> Void) {
        _model = StateObject(wrappedValue: model)
        self.texts = texts
        self.isAwake = isAwake
        self.done = done
    }

    var body: some View {
        // Redrawn every second for the age of the position.
        TimelineView(.periodic(from: .now, by: 1)) { time in
            VStack(spacing: 12) {
                if !isLocked { topBar }
                Text(model.target.name).font(.headline).multilineTextAlignment(.center).lineLimit(2)
                if !isLocked { coordinates }
                Spacer(minLength: 0)
                rose
                Text(model.distance.map(Geo.text(distance:)) ?? "— m")
                    .font(.system(size: 54, weight: .bold, design: .rounded)).monospacedDigit().minimumScaleFactor(0.5).lineLimit(1)
                status(at: time.date)
                Spacer(minLength: 0)
                if isLocked { unlockButton } else { actions }
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background(Color(.systemGroupedBackground).ignoresSafeArea())
        .sensoryFeedback(.selection, trigger: isOnTarget) { _, now in now }
        .persistentSystemOverlays(isLocked ? .hidden : .automatic)
        .defersSystemGestures(on: isLocked ? .all : [])
        .onAppear { model.start() }
        .onDisappear { model.stop() }
    }

    private func text(_ key: String, _ value: String = "") -> String {
        (texts[key] ?? "").replacingOccurrences(of: "{0}", with: value)
    }

    /// The phone points at the cache, give or take 5 degrees.
    private var isOnTarget: Bool {
        guard model.here != nil, model.heading != nil else { return false }
        return abs(model.arrow.remainder(dividingBy: 360)) < 5
    }

    // MARK: Parts

    private var topBar: some View {
        HStack(spacing: 12) {
            round("map", "map") { done("map", draft == .saved) }
            Spacer()
            round("lock.fill", "lock") {
                isLocked = true
                UIApplication.shared.isIdleTimerDisabled = true
            }
            round("xmark", "close") { done("close", draft == .saved) }
        }
    }

    private func round(_ symbol: String, _ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).font(.system(size: 18, weight: .semibold)).frame(width: 46, height: 46)
                .background(Color.gray.opacity(0.18), in: Circle())
        }
        .foregroundStyle(.primary)
        .accessibilityLabel(text(label))
    }

    private var coordinates: some View {
        let shown = Geo.text(model.target.point)
        return Button {
            UIPasteboard.general.string = shown
            say("\(text("coords_copied")) \(shown)")
        } label: {
            Label(shown, systemImage: "doc.on.doc").font(.subheadline.monospacedDigit()).lineLimit(1).minimumScaleFactor(0.7)
        }
        .tint(Self.green)
    }

    private var rose: some View {
        ZStack {
            ZStack {
                Circle().strokeBorder(Color.gray.opacity(0.35), lineWidth: 3)
                ForEach(0..<72) { i in
                    Capsule().fill(i == 0 ? Color.red : Color.gray.opacity(i % 18 == 0 ? 0.9 : 0.45))
                        .frame(width: i % 18 == 0 ? 4 : 2, height: i % 6 == 0 ? 14 : 8)
                        .frame(maxHeight: .infinity, alignment: .top)
                        .padding(.top, 8)
                        .rotationEffect(.degrees(Double(i) * 5))
                }
                ForEach(Array(["dir_n", "dir_e", "dir_s", "dir_w"].enumerated()), id: \.offset) { i, key in
                    Text(text(key)).font(.title3.bold()).foregroundStyle(i == 0 ? Color.red : Color.primary)
                        .rotationEffect(.degrees(-Double(i) * 90 + (model.heading ?? 0)))
                        .frame(maxHeight: .infinity, alignment: .top)
                        .padding(.top, 28)
                        .rotationEffect(.degrees(Double(i) * 90))
                }
            }
            .rotationEffect(.degrees(-(model.heading ?? 0)))
            .animation(.linear(duration: 0.12), value: model.heading)
            Image(systemName: "location.north.fill")
                .resizable().scaledToFit().padding(82)
                .foregroundStyle(isOnTarget ? Self.green : Color.red)
                .opacity(model.here == nil ? 0.2 : 1)
                .rotationEffect(.degrees(model.arrow))
                .animation(.linear(duration: 0.12), value: model.arrow)
        }
        .aspectRatio(1, contentMode: .fit)
        .frame(maxWidth: 320)
        .accessibilityElement()
        .accessibilityLabel(text("bearing", model.bearing.map { String(Int($0.rounded())) } ?? "—"))
    }

    @ViewBuilder
    private func status(at now: Date) -> some View {
        VStack(spacing: 4) {
            if model.isDenied {
                Text(text("location_denied")).foregroundStyle(.red)
            } else if let here = model.here, let bearing = model.bearing {
                let age = Int(now.timeIntervalSince(here.timestamp))
                Text("\(text("bearing", String(Int(bearing.rounded())))) · GPS ±\(Int(here.horizontalAccuracy.rounded())) m").foregroundStyle(.secondary)
                if age > 15 { Text(text("gps_stale", Self.duration(age))).foregroundStyle(.orange) }
                if model.heading == nil {
                    Text(text("no_heading")).foregroundStyle(.secondary)
                } else if model.headingIsPoor {
                    Text(text("compass_calibrate")).foregroundStyle(.orange)
                }
            } else {
                Text(text("gps_waiting")).foregroundStyle(.secondary)
            }
            if let note { Text(note).foregroundStyle(Self.green) }
        }
        .font(.subheadline)
        .multilineTextAlignment(.center)
    }

    private static func duration(_ seconds: Int) -> String {
        seconds < 120 ? "\(seconds) s" : seconds < 7200 ? "\(seconds / 60) min" : "\(seconds / 3600) h"
    }

    private var actions: some View {
        VStack(spacing: 10) {
            if model.target.wp != nil {
                Button { saveDraft() } label: {
                    Text(text(draft == .saved ? "quicklog_saved" : draft == .failed ? "log_not_saved" : "quicklog_btn")).frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .disabled(draft == .saved)
            }
            Button { openMapy(route: true) } label: { Text(text("mapy_nav")).frame(maxWidth: .infinity) }.buttonStyle(.bordered)
            Button { openMapy(route: false) } label: { Text(text("mapy_show")).frame(maxWidth: .infinity) }.buttonStyle(.bordered)
        }
        .controlSize(.large)
        .tint(Self.green)
    }

    /// Everything else is gone while locked, so a pocket or a wet finger can do nothing.
    private var unlockButton: some View {
        Label(text("hold_unlock"), systemImage: "lock.fill")
            .font(.headline)
            .padding(.vertical, 18)
            .frame(maxWidth: .infinity)
            .background(alignment: .leading) {
                GeometryReader { size in
                    Self.green.frame(width: isHolding ? size.size.width : 0)
                        .animation(isHolding ? .linear(duration: 2) : .linear(duration: 0.2), value: isHolding)
                }
            }
            .background(Color.gray.opacity(0.3))
            .clipShape(Capsule())
            .contentShape(Capsule())
            .onLongPressGesture(minimumDuration: 2, maximumDistance: 60) { unlock() } onPressingChanged: { isHolding = $0 }
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { unlock() }
    }

    // MARK: Actions

    private func unlock() {
        isLocked = false
        isHolding = false
        UIApplication.shared.isIdleTimerDisabled = isAwake
    }

    private func say(_ message: String) {
        note = message
        Task {
            try? await Task.sleep(for: .seconds(4))
            if note == message { note = nil }
        }
    }

    private func saveDraft() {
        guard let wp = model.target.wp else { return }
        let format = DateFormatter()
        format.locale = Locale(identifier: "en_US_POSIX")
        format.dateFormat = "yyyy-MM-dd HH:mm"
        let now = format.string(from: Date())
        Task {
            do {
                try await LogQueue.shared.add(LogQueue.Entry(wp: wp, type: "found_it", text: "Found \(now). ", date: String(now.prefix(10)), draft: true))
                draft = .saved
            } catch { draft = .failed }
        }
    }

    private func openMapy(route: Bool) {
        let end = "\(model.target.point.lon),\(model.target.point.lat)"
        var url = route ? "https://mapy.com/fnc/v1/route?end=\(end)&routeType=foot_fast&navigate=true&mapset=outdoor"
            : "https://mapy.com/fnc/v1/showmap?mapset=outdoor&center=\(end)&zoom=17&marker=true"
        if route, let here = model.here?.coordinate { url += "&start=\(here.longitude),\(here.latitude)" }
        UIPasteboard.general.string = Geo.text(model.target.point)
        say(text("coords_copied_mapy"))
        if let url = URL(string: url) { UIApplication.shared.open(url) }
    }
}
