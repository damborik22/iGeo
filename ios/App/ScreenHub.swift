import Combine
import WebKit

/// Connects the native tabs and lists with ios/web/ui.js, which decides what they show.
@MainActor
final class ScreenHub: ObservableObject {
    struct Tab: Identifiable, Equatable { let id, title: String }
    struct Presented: Identifiable { let id: String }

    static let map = "tab-map"
    @Published private(set) var tabs: [Tab] = []        // empty until the web side is ready
    @Published private(set) var tab = map
    @Published private(set) var isSheetOpen = false     // a cache or log form of the web view is in front
    @Published private(set) var screens: [String: Screen] = [:]
    @Published private(set) var message: String?
    @Published var presented: Presented?
    private var lastPresented = ""
    private(set) var texts: [String: String] = [:]
    weak var webView: WKWebView?

    /// nil: not a call for this.
    func answer(_ name: String, _ args: [String: Any]) throws -> Any? {
        switch name {
        case "uiReady":
            tabs = (args["tabs"] as? [[String: String]] ?? []).map { Tab(id: $0["id"] ?? "", title: $0["title"] ?? "") }
            for key in ["done", "close", "remove"] { texts[key] = args[key] as? String }
            isSheetOpen = false
            presented = nil
            screens = [:]
            return ["tab": tab]
        case "uiTab": tab = args["id"] as? String ?? Self.map
        case "uiSheet":
            isSheetOpen = args["open"] as? Bool ?? false
            if isSheetOpen { presented = nil }
        case "uiScreen": screens[args["name"] as? String ?? ""] = try Screen(json: args["json"] as? String ?? "")
        case "uiPresent":
            lastPresented = args["name"] as? String ?? ""
            presented = Presented(id: lastPresented)
        case "uiSay": say(args["text"] as? String ?? "", for: args["seconds"] as? Double ?? 4)
        default: return nil
        }
        return true
    }

    func select(_ id: String) {
        guard id != tab else { return }
        tab = id
        js("document.querySelector(`[data-tab=\"${id}\"]`).click()", ["id": id])
    }

    func act(_ screen: String, _ row: String, _ event: String, _ value: String = "") {
        if event == "change" { screens[screen]?.set(row, value) }
        js("GCNative.ui.act(screen, row, event, value).catch(() => {})", ["screen": screen, "row": row, "event": event, "value": value])
    }

    func dismissed() { js("GCNative.ui.dismissed(name)", ["name": lastPresented]) }

    private func js(_ code: String, _ arguments: [String: Any]) {
        webView?.callAsyncJavaScript(code, arguments: arguments, in: nil, in: .page) { _ in }
    }

    private func say(_ text: String, for seconds: Double) {
        message = text
        Task {
            try? await Task.sleep(for: .seconds(seconds))
            if message == text { message = nil }
        }
    }
}
