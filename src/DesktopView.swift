import Foundation

// Navigation only. Reject even a valid destination carrying a command or extra path.
enum DesktopView: String, CaseIterable {
    case station, jarvis, health, markets, creator

    var name: String {
        switch self {
        case .station: return "Coding Station"
        case .jarvis: return "Jarvis"
        case .health: return "Jarv Health"
        case .markets: return "Market Desk"
        case .creator: return "Creator Studio"
        }
    }

    var address: String { "jarv-desktop://\(rawValue)" }

    init?(url: URL) {
        guard let view = Self.allCases.first(where: {
            url.absoluteString == $0.address || url.absoluteString == $0.address + "/"
        }) else { return nil }
        self = view
    }
}
