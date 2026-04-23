import Foundation

enum Secrets {
    static let mapyAPIKey: String = {
        guard let value = Bundle.main.object(forInfoDictionaryKey: "MAPY_API_KEY") as? String,
              !value.isEmpty, value != "REPLACE_ME" else {
            return ""
        }
        return value
    }()

    static var hasMapyKey: Bool { !mapyAPIKey.isEmpty }
}
