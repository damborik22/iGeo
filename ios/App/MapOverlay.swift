import SwiftUI

/// Search, buttons and the card of the tapped cache, over the map.
struct MapOverlay: View {
    @ObservedObject var map: MapController
    @State private var query = ""
    @FocusState private var isSearching: Bool

    var body: some View {
        if let screen = map.screen {
            VStack(spacing: 10) {
                top(screen)
                if let busy = screen.busy { pill(busy) }
                Spacer(minLength: 0)
                HStack(alignment: .bottom) {
                    credits
                    Spacer()
                    if !isSearching { buttons(screen) }
                }
                if let target = screen.target { chip(target, screen.texts) }
                if let card = screen.card { CacheCard(row: card, close: screen.texts.close) { map.act($0) } }
            }
            .padding(.horizontal, 12).padding(.top, 8).padding(.bottom, TabStrip.height + 10)
            .animation(.snappy(duration: 0.25), value: screen.card?.id)
            .animation(.snappy(duration: 0.25), value: screen.target != nil)
            .overlay(alignment: .top) {
                if !screen.places.isEmpty {
                    ViewThatFits(in: .vertical) {
                        places(screen.places)
                        ScrollView { places(screen.places) }
                    }
                    .padding(.horizontal, 12).padding(.top, 60).padding(.bottom, TabStrip.height + 10)
                }
            }
            .overlay(alignment: .top) { if let alert = screen.alert { found(alert) } }
            .sensoryFeedback(.selection, trigger: screen.card?.id) { _, new in new != nil }
        }
    }

    private func top(_ screen: MapScreen) -> some View {
        HStack(spacing: 8) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(.secondary).accessibilityHidden(true)
                TextField(screen.texts.search, text: $query)
                    .focused($isSearching)
                    .submitLabel(.search).autocorrectionDisabled().textInputAutocapitalization(.never)
                    .onChange(of: query) { map.act("search", "change", query) }
                    .onSubmit { map.act("search", "submit", query) }
                if !query.isEmpty {
                    Button { query = ""; isSearching = false; map.act("clear") } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary) }
                        .accessibilityLabel(screen.texts.clear)
                }
            }
            .padding(.horizontal, 12).frame(height: 44)
            .background(.regularMaterial, in: Capsule())
            Group {
                Button { map.act("filter") } label: {
                    Image(systemName: "line.3.horizontal.decrease").frame(width: 44, height: 44)
                        .overlay(alignment: .topTrailing) {
                            if screen.filterCount > 0 {
                                Text("\(screen.filterCount)").font(.caption2.bold()).foregroundStyle(.white)
                                    .frame(width: 18, height: 18).background(Color.brand, in: Circle())
                            }
                        }
                }
                .accessibilityLabel(screen.texts.filters)
                .accessibilityValue(screen.filterCount > 0 ? "\(screen.filterCount)" : "")
                Button { map.act("list") } label: { Image(systemName: "list.bullet").frame(width: 44, height: 44) }
                    .accessibilityLabel(screen.texts.list)
            }
            .background(.regularMaterial, in: Circle())
        }
        .shadow(color: .black.opacity(0.15), radius: 4, y: 1)
    }

    @ViewBuilder private func places(_ places: [MapScreen.Place]) -> some View {
        if !places.isEmpty {
            VStack(spacing: 0) {
                ForEach(places) { place in
                    Button { isSearching = false; map.act("place", "tap", place.id) } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(place.title)
                            if let subtitle = place.subtitle { Text(subtitle).font(.caption).foregroundStyle(.secondary) }
                        }
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).padding(.horizontal, 14).padding(.vertical, 4)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    if place.id != places.last?.id { Divider().padding(.leading, 14) }
                }
            }
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
            .shadow(color: .black.opacity(0.15), radius: 4, y: 1)
        }
    }

    private func pill(_ text: String) -> some View {
        Button { map.act("busy") } label: {
            HStack(spacing: 8) { ProgressView().controlSize(.small); Text(text).font(.footnote.weight(.medium)) }
                .padding(.horizontal, 14).padding(.vertical, 8)
                .background(.regularMaterial, in: Capsule())
        }
        .buttonStyle(.plain)
    }

    private func buttons(_ screen: MapScreen) -> some View {
        VStack(spacing: 10) {
            // always in sight: switching this off saves requests to geocaching.com
            Button { map.act("live") } label: { round("antenna.radiowaves.left.and.right" + (screen.isLive ? "" : ".slash"), isOn: screen.isLive) }
                .accessibilityLabel(screen.texts.live).accessibilityAddTraits(screen.isLive ? .isSelected : [])
            Button { map.act("save") } label: { round("square.and.arrow.down") }.accessibilityLabel(screen.texts.save)
            Button { map.act("radar") } label: { round("sensor.tag.radiowaves.forward", isOn: screen.isRadarOn) }
                .accessibilityLabel(screen.texts.radar).accessibilityAddTraits(screen.isRadarOn ? .isSelected : [])
            Button { map.act("nearest") } label: { round("flag.fill") }.accessibilityLabel(screen.texts.nearest)
            Button { map.act("locate") } label: { round(screen.isFollowing ? "location.fill" : "location", isOn: screen.isFollowing) }
                .accessibilityLabel(screen.texts.locate).accessibilityAddTraits(screen.isFollowing ? .isSelected : [])
        }
        .shadow(color: .black.opacity(0.2), radius: 4, y: 1)
    }

    private func round(_ symbol: String, isOn: Bool = false) -> some View {
        Image(systemName: symbol).font(.system(size: 19, weight: .medium))
            .foregroundStyle(isOn ? Color.white : Color.brand)
            .frame(width: 48, height: 48)
            .background { if isOn { Circle().fill(Color.brand) } else { Circle().fill(.regularMaterial) } }
            .contentShape(Circle())
    }

    private var credits: some View {
        HStack(spacing: 6) {
            ForEach(map.credits, id: \.title) { Link($0.title, destination: $0.url) }
        }
        .font(.system(size: 10)).tint(.black)
        .padding(.horizontal, 6).padding(.vertical, 3)
        .background(.white.opacity(0.75), in: Capsule())
    }

    /// One tap back to the compass.
    private func chip(_ target: MapScreen.Target, _ texts: MapScreen.Texts) -> some View {
        HStack(spacing: 0) {
            Button { map.act("target") } label: {
                HStack(spacing: 8) {
                    Image(systemName: "safari").foregroundStyle(Color.brand)
                    Text(target.name).lineLimit(1)
                    Spacer(minLength: 4)
                    Text(target.distance).bold().monospacedDigit()
                }
                .padding(.leading, 14).frame(height: 44).contentShape(Rectangle())
            }
            Button { map.act("untarget") } label: { Image(systemName: "xmark").font(.footnote.bold()).foregroundStyle(.secondary).frame(width: 44, height: 44) }
                .accessibilityLabel(texts.close)
        }
        .buttonStyle(.plain)
        .background(.regularMaterial, in: Capsule())
        .shadow(color: .black.opacity(0.15), radius: 4, y: 1)
    }

    /// The radar found this one.
    private func found(_ text: String) -> some View {
        Button { map.act("alert") } label: {
            Label(text, systemImage: "bell.fill").font(.headline).multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading).padding(16)
                .foregroundStyle(.white).background(Color.brand, in: RoundedRectangle(cornerRadius: 18))
        }
        .buttonStyle(.plain).padding(.horizontal, 12).padding(.top, 60).shadow(radius: 8, y: 2)
        .transition(.move(edge: .top).combined(with: .opacity))
    }
}

/// Name, distance and ratings of the tapped cache; a tap opens its page.
struct CacheCard: View {
    let row: Screen.Row
    let close: String
    let act: (String) -> Void

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            Button { act("card") } label: {
                HStack(alignment: .top, spacing: 12) {
                    if let badge = row.badge { BadgeView(badge: badge, size: 40) }
                    VStack(alignment: .leading, spacing: 6) {
                        Text(row.title).font(.headline).lineLimit(2).multilineTextAlignment(.leading)
                        if let note = row.note, !note.isEmpty { Text(note).font(.caption).foregroundStyle(.orange) }
                        HStack(spacing: 14) {
                            ForEach(row.options ?? [], id: \.label) { option in
                                VStack(alignment: .leading, spacing: 1) {
                                    Text(option.label).font(.caption2).foregroundStyle(.secondary)
                                    Text(option.value).font(.subheadline.weight(.semibold))
                                }
                            }
                        }
                        .lineLimit(1).minimumScaleFactor(0.7)
                    }
                    Spacer(minLength: 0)
                }
                .padding([.leading, .vertical], 14).contentShape(Rectangle())
            }
            .accessibilityElement(children: .combine)
            Button { act("uncard") } label: { Image(systemName: "xmark").font(.footnote.bold()).foregroundStyle(.secondary).frame(width: 44, height: 44) }
                .accessibilityLabel(close)
        }
        .buttonStyle(.plain)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 20))
        .shadow(color: .black.opacity(0.2), radius: 6, y: 2)
        .transition(.move(edge: .bottom).combined(with: .opacity))
    }
}
