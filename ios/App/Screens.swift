import SwiftUI

/// The whole app: the map, and over it the native tabs and lists.
struct RootView: View {
    @StateObject private var hub = ScreenHub()

    var body: some View { RootLayout(hub: hub, map: hub.map) }
}

private struct RootLayout: View {
    @ObservedObject var hub: ScreenHub
    @ObservedObject var map: MapController

    var body: some View {
        ZStack(alignment: .bottom) {
            WebScreen(hub: hub).ignoresSafeArea()       // runs the app; seen only until the map is there
                .accessibilityHidden(showsList || map.isOn)
            if map.isOn {
                MapView(map: map).ignoresSafeArea().accessibilityHidden(true)       // the list says the same
                MapOverlay(map: map).id(map.loads).opacity(showsList ? 0 : 1).accessibilityHidden(showsList)
            }
            if showsList {
                NavigationStack { ScreenView(hub: hub, name: hub.tab) }
                    .id(hub.tab)        // a new tab starts at the top
                    .safeAreaInset(edge: .bottom, spacing: 0) { Color.clear.frame(height: TabStrip.height) }
            }
            if !hub.tabs.isEmpty { TabStrip(hub: hub) }
        }
        .modifier(Message(text: showsList || map.isOn ? hub.message : nil, bottom: TabStrip.height + 12))
        .tint(.brand)
        .ignoresSafeArea(.keyboard)
        .sheet(item: $hub.presented, onDismiss: hub.dismissed) { shown in
            NavigationStack {
                ScreenView(hub: hub, name: shown.id)
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .confirmationAction) { Button(hub.texts["done"] ?? "OK") { hub.presented = nil } }
                    }
            }
            .presentationDetents([.medium, .large])
            .modifier(Message(text: hub.message, bottom: 24))
            .tint(.brand)
            .modifier(CacheSheet(hub: hub, isOverList: true))
        }
        .modifier(CacheSheet(hub: hub, isOverList: false))
    }

    private var showsList: Bool { hub.tab != ScreenHub.map && !hub.tabs.isEmpty }
}

/// The page of a cache. Opened from the list over the map it goes over that list,
/// which stays where it was; iOS needs it attached there for that.
private struct CacheSheet: ViewModifier {
    @ObservedObject var hub: ScreenHub
    let isOverList: Bool

    func body(content: Content) -> some View {
        content.sheet(isPresented: Binding(
            get: { hub.isCacheOpen && (hub.presented != nil) == isOverList },
            set: { if !$0 { hub.isCacheOpen = false } }
        ), onDismiss: hub.cacheClosed) {
            NavigationStack(path: $hub.path) {
                ScreenView(hub: hub, name: "cache")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button(hub.texts["close"] ?? "OK") { hub.isCacheOpen = false } }
                    }
                    .navigationDestination(for: String.self) { name in
                        ScreenView(hub: hub, name: name).navigationBarTitleDisplayMode(.inline)
                    }
            }
            .onChange(of: hub.path) { hub.pathChanged() }
            .modifier(Message(text: hub.message, bottom: 24))
            .tint(.brand)
        }
    }
}

/// A short message at the bottom, over everything.
private struct Message: ViewModifier {
    let text: String?
    let bottom: CGFloat

    func body(content: Content) -> some View {
        content
            .overlay(alignment: .bottom) {
                if let text {
                    Text(text).font(.subheadline.weight(.medium)).multilineTextAlignment(.center)
                        .padding(.horizontal, 16).padding(.vertical, 12)
                        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14))
                        .shadow(radius: 6, y: 2)
                        .padding(.horizontal, 20).padding(.bottom, bottom)
                        .transition(.opacity)
                        .allowsHitTesting(false)
                }
            }
            .animation(.easeInOut(duration: 0.2), value: text)
    }
}

extension Color {
    /// The greens of app.css, the lighter one on black.
    static let brand = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark ? UIColor(red: 0.24, green: 0.60, blue: 0.28, alpha: 1) : UIColor(red: 0.18, green: 0.49, blue: 0.20, alpha: 1)
    })
}

/// Not a TabView: that would take the web view off screen, and iOS then pauses the map and the radar.
struct TabStrip: View {
    static let height: CGFloat = 49
    private static let symbols = ["tab-map": "map.fill", "tab-logs": "square.and.pencil", "tab-saved": "square.and.arrow.down.fill", "tab-settings": "gearshape.fill"]
    @ObservedObject var hub: ScreenHub

    var body: some View {
        HStack(spacing: 0) {
            ForEach(hub.tabs) { tab in
                let isSelected = tab.id == hub.tab
                Button { hub.select(tab.id) } label: {
                    VStack(spacing: 3) {
                        Image(systemName: Self.symbols[tab.id] ?? "circle").font(.system(size: 20)).frame(height: 24)
                        Text(tab.title).font(.system(size: 10, weight: .medium))
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .contentShape(Rectangle())
                }
                .foregroundStyle(isSelected ? Color.brand : Color.secondary)
                .accessibilityAddTraits(isSelected ? .isSelected : [])
                .accessibilityShowsLargeContentViewer()
            }
        }
        .buttonStyle(.plain)
        .frame(height: Self.height)
        .background(alignment: .top) { Divider() }
        .background(.bar, ignoresSafeAreaEdges: .bottom)
        .sensoryFeedback(.selection, trigger: hub.tab)
    }
}

struct ScreenView: View {
    @ObservedObject var hub: ScreenHub
    let name: String

    var body: some View {
        let screen = hub.screens[name]
        Group {
            if let html = screen?.html { HTMLView(html: html).ignoresSafeArea(edges: .bottom) } else { list(screen) }
        }
        .navigationTitle(screen?.title ?? "")
        .toolbar {
            if let menu = screen?.menu, !menu.isEmpty {
                ToolbarItem(placement: .primaryAction) {
                    Menu {
                        ForEach(menu) { row in
                            Button(row.title, role: row.isDanger == true ? .destructive : nil) { hub.act(name, row.id, "tap") }
                        }
                    } label: { Image(systemName: "ellipsis.circle").accessibilityLabel("Menu") }
                }
            }
        }
    }

    private func list(_ screen: Screen?) -> some View {
        List {
            ForEach(Array((screen?.sections ?? []).enumerated()), id: \.offset) { _, section in
                if !section.rows.isEmpty {
                    Section {
                        ForEach(section.rows) { row in
                            RowView(row: row) { event, value in hub.act(name, row.id, event, value) }
                                .swipeActions(allowsFullSwipe: false) {
                                    if row.canDelete == true {
                                        // Not the destructive role: the row must stay until the web side has deleted it.
                                        Button(hub.texts["remove"] ?? "", systemImage: "trash") { hub.act(name, row.id, "delete") }.tint(.red)
                                    }
                                }
                        }
                    } header: {
                        if let title = section.title { Text(title) }
                    } footer: {
                        if let footer = section.footer, !footer.isEmpty { Text(footer) }
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .scrollDismissesKeyboard(.interactively)
        .overlay {
            if let screen, screen.isEmpty, let empty = screen.empty {
                Text(empty).multilineTextAlignment(.center).foregroundStyle(.secondary).padding(40)
            }
        }
    }
}

private struct RowView: View {
    let row: Screen.Row
    let act: (_ event: String, _ value: String) -> Void
    @State private var typed: String?       // a field being edited
    @State private var isRevealed = false
    @FocusState private var isEditing: Bool

    var body: some View {
        switch row.kind {
        case .item: Button { act("tap", "") } label: { item }.foregroundStyle(.primary)
        case .button:
            if row.isProminent == true {
                Button { finishTyping(); act("tap", "") } label: { Text(row.title).font(.headline).frame(maxWidth: .infinity) }
                    .buttonStyle(.borderedProminent).controlSize(.large).disabled(row.isDisabled == true)
                    .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
            } else {
                Button(row.title, role: row.isDanger == true ? .destructive : nil) { act("tap", "") }.disabled(row.isDisabled == true)
            }
        case .text: Text(row.title).foregroundStyle(row.isDanger == true ? Color.red : Color.primary)
        case .header: header
        case .log: log
        case .link:
            Button { act("tap", "") } label: {
                HStack {
                    Text(row.title)
                    Spacer()
                    if let trailing = row.trailing { Text(trailing).foregroundStyle(.secondary) }
                    Image(systemName: "chevron.forward").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary).accessibilityHidden(true)
                }
                .contentShape(Rectangle())
            }
            .foregroundStyle(.primary)
        case .reveal:
            Button { withAnimation { isRevealed.toggle() } } label: {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text(row.title)
                        Spacer()
                        Image(systemName: isRevealed ? "eye.slash" : "eye").foregroundStyle(.secondary)
                    }
                    if isRevealed { Text(row.text ?? "").multilineTextAlignment(.leading) }
                }
                .contentShape(Rectangle())
            }
            .foregroundStyle(.primary)
        case .actions:
            HStack(spacing: 10) {
                ForEach(row.options ?? [], id: \.value) { option in
                    Button { act("tap", option.value) } label: {
                        VStack(spacing: 4) {
                            Image(systemName: Self.symbols[option.value] ?? "circle").font(.title3).frame(height: 24)
                            Text(option.label).font(.caption).lineLimit(1).minimumScaleFactor(0.8)
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
            }
            .buttonStyle(.bordered)
            .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
        case .segments:
            Picker(row.title, selection: Binding(get: { row.value ?? "" }, set: { act("change", $0) })) {
                ForEach(row.options ?? [], id: \.value) { Text($0.label).tag($0.value) }
            }
            .pickerStyle(.segmented)
        case .date:
            DatePicker(row.title, selection: Binding(
                get: { Self.day.date(from: row.value ?? "") ?? Date() },
                set: { act("change", Self.day.string(from: $0)) }
            ), in: ...Date(), displayedComponents: .date)
        case .editor:
            TextField(row.title, text: Binding(get: { typed ?? row.value ?? "" }, set: { typed = $0; act("change", $0) }), axis: .vertical)
                .lineLimit(6...16)
                .focused($isEditing)
                // While typing, what is on screen counts, not what comes back a moment later.
                .onChange(of: row.value) { if !isEditing { typed = nil } }
        case .toggle:
            Toggle(isOn: Binding(get: { row.value == "1" }, set: { act("change", $0 ? "1" : "0") })) {
                HStack(spacing: 12) {
                    if let badge = row.badge { BadgeView(badge: badge, size: 28) }
                    Text(row.title)
                }
            }
        case .picker:
            Picker(row.title, selection: Binding(get: { row.value ?? "" }, set: { act("change", $0) })) {
                ForEach(row.options ?? [], id: \.value) { Text($0.label).tag($0.value) }
            }
        case .slider:
            VStack(alignment: .leading, spacing: 4) {
                LabeledContent(row.title, value: number.formatted())
                Slider(value: Binding(get: { number }, set: { if $0 != number { act("change", String($0)) } }),
                       in: (row.min ?? 0)...(row.max ?? 1), step: row.step ?? 1) { Text(row.title) }
            }
        case .field:
            VStack(alignment: .leading, spacing: 4) {
                Text(row.title).font(.caption).foregroundStyle(.secondary)
                TextField(row.title, text: Binding(get: { typed ?? row.value ?? "" }, set: { typed = $0 }))
                    .textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.done)
                    .focused($isEditing)
                    .onChange(of: isEditing) { _, now in        // Done, scrolling away or another tab
                        if !now, let typed, typed != row.value { act("change", typed) }
                    }
            }
        }
    }

    private static let symbols = ["compass": "location.north.circle", "mapy": "figure.walk", "mapy-show": "map"]
    private static let day: DateFormatter = {
        let format = DateFormatter()
        format.locale = Locale(identifier: "en_US_POSIX")
        format.dateFormat = "yyyy-MM-dd"
        return format
    }()

    /// Closes the keyboard, which also accepts a pending autocorrection.
    private func finishTyping() {
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 12) {
                if let badge = row.badge { BadgeView(badge: badge, size: 44) }
                VStack(alignment: .leading, spacing: 3) {
                    Text(row.title).font(.title3.bold()).textSelection(.enabled)
                    if let subtitle = row.subtitle { Text(subtitle).font(.footnote).foregroundStyle(.secondary) }
                    if let note = row.note, !note.isEmpty { Text(note).font(.footnote).foregroundStyle(.orange) }
                }
            }
            HStack(alignment: .top, spacing: 0) {
                ForEach(row.options ?? [], id: \.label) { fact in
                    VStack(spacing: 2) {
                        Text(fact.value).font(.headline)
                        Text(fact.label).font(.caption).foregroundStyle(.secondary)
                    }
                    .lineLimit(1).minimumScaleFactor(0.6)
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: .combine)
                }
            }
        }
        .padding(.vertical, 4)
    }

    private var log: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                if let badge = row.badge { BadgeView(badge: badge, size: 28) }
                VStack(alignment: .leading, spacing: 0) {
                    Text(row.title).font(.subheadline.bold())
                    if let subtitle = row.subtitle { Text(subtitle).font(.caption).foregroundStyle(.secondary) }
                }
                Spacer()
                if let edit = row.trailing { Button(edit) { act("tap", "") }.buttonStyle(.bordered).controlSize(.small) }
            }
            if let text = row.text, !text.isEmpty { Text(text).textSelection(.enabled) }
            if let images = row.images {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack {
                        ForEach(images.compactMap(URL.init(string:)), id: \.self) { url in
                            Link(destination: url) {
                                AsyncImage(url: url) { $0.resizable().scaledToFill() } placeholder: { Color.gray.opacity(0.2) }
                                    .frame(width: 96, height: 96).clipShape(RoundedRectangle(cornerRadius: 10))
                            }
                            .buttonStyle(.borderless)       // or a tap anywhere on the log opens the photos
                        }
                    }
                }
            }
        }
        .padding(.vertical, 2)
    }

    private var number: Double { Double(row.value ?? "") ?? row.min ?? 0 }

    private var item: some View {
        HStack(spacing: 12) {
            if let badge = row.badge { BadgeView(badge: badge, size: 36) }
            VStack(alignment: .leading, spacing: 2) {
                Text(row.title).font(.body.weight(.medium)).lineLimit(2)
                if let subtitle = row.subtitle { Text(subtitle).font(.footnote).foregroundStyle(.secondary).lineLimit(2) }
                if let note = row.note { Text(note).font(.footnote).foregroundStyle(.red) }
            }
            Spacer(minLength: 4)
            VStack(alignment: .trailing, spacing: 2) {
                if let trailing = row.trailing { Text(trailing).font(.subheadline.weight(.semibold)).foregroundStyle(Color.brand).monospacedDigit() }
                if let detail = row.detail { Text(detail).font(.caption).foregroundStyle(.secondary) }
            }
            .fixedSize()
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

struct BadgeView: View {
    let badge: Screen.Row.Badge
    let size: CGFloat

    var body: some View {
        let (red, green, blue) = rgb(badge.color)
        Text(badge.text).font(.system(size: size * 0.45, weight: .heavy)).foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(Color(red: red, green: green, blue: blue), in: RoundedRectangle(cornerRadius: size * 0.28))
            .accessibilityHidden(true)
    }
}
