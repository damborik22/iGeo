import SwiftUI

struct MapAttributionView: View {
    var body: some View {
        Link(destination: URL(string: "https://mapy.com")!) {
            HStack(spacing: 6) {
                Image(systemName: "map.fill")
                    .font(.caption2)
                Text("© Seznam.cz a.s. · Mapy.com")
                    .font(.caption2)
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(.ultraThinMaterial, in: Capsule())
            .foregroundStyle(.primary)
        }
    }
}
