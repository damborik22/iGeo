import SwiftUI

/// The whole app: the web view with the map, and over it the native tabs and lists.
struct RootView: View {
    @StateObject private var hub = ScreenHub()

    var body: some View {
        ZStack(alignment: .bottom) {
            WebScreen(hub: hub).ignoresSafeArea()
                .accessibilityHidden(showsList)
            if hub.tab != ScreenHub.map, !hub.tabs.isEmpty {
                NavigationStack { ScreenView(hub: hub, name: hub.tab) }
                    .id(hub.tab)        // a new tab starts at the top
                    // Only hidden behind an open cache, to keep its place.
                    .opacity(showsList ? 1 : 0).allowsHitTesting(showsList).accessibilityHidden(!showsList)
                    .safeAreaInset(edge: .bottom, spacing: 0) { Color.clear.frame(height: TabStrip.height) }
            }
            if !hub.isSheetOpen, !hub.tabs.isEmpty { TabStrip(hub: hub) }
            if showsList, let message = hub.message {
                Text(message).font(.subheadline.weight(.medium)).multilineTextAlignment(.center)
                    .padding(.horizontal, 16).padding(.vertical, 12)
                    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14))
                    .shadow(radius: 6, y: 2)
                    .padding(.horizontal, 20).padding(.bottom, TabStrip.height + 12)
                    .transition(.opacity)
            }
        }
        .animation(.easeInOut(duration: 0.2), value: hub.message)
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
            .tint(.brand)
        }
    }

    private var showsList: Bool { hub.tab != ScreenHub.map && !hub.isSheetOpen && !hub.tabs.isEmpty }
}

extension Color {
    /// The greens of app.css, the lighter one on black.
    static let brand = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark ? UIColor(red: 0.24, green: 0.60, blue: 0.28, alpha: 1) : UIColor(red: 0.18, green: 0.49, blue: 0.20, alpha: 1)
    })
}

/// Not a TabView: that would take the web view off screen, and iOS then pauses the map and the radar.
private struct TabStrip: View {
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
}

private struct RowView: View {
    let row: Screen.Row
    let act: (_ event: String, _ value: String) -> Void
    @State private var typed: String?       // a field being edited
    @FocusState private var isEditing: Bool

    var body: some View {
        switch row.kind {
        case .item: Button { act("tap", "") } label: { item }.foregroundStyle(.primary)
        case .button: Button(row.title, role: row.isDanger == true ? .destructive : nil) { act("tap", "") }
        case .text: Text(row.title)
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

private struct BadgeView: View {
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
