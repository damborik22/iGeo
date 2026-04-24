import Foundation

enum GCEndpoints {
    static let base = URL(string: "https://www.geocaching.com")!

    static let signIn = base.appendingPathComponent("account/signin")
    static let signOut = base.appendingPathComponent("account/logout")
    static let defaultLanding = base.appendingPathComponent("play")

    static func cacheURL(code: String) -> URL {
        base.appendingPathComponent("geocache/\(code)")
    }

    static let mapSearch = URL(string: "https://www.geocaching.com/api/proxy/web/search/v2")!

    static func postLogURL(code: String) -> URL {
        URL(string: "https://www.geocaching.com/api/proxy/web/v1/geocache/\(code)/GeocacheLog")!
    }

    static let userAgent = "cgeo-ios/0.1 (+personal)"
}
