import Foundation
import EventKit
import UserNotifications

@MainActor
final class Planner {
    private var store: EKEventStore?
    private let prefs = UserDefaults.standard
    private let center = UNUserNotificationCenter.current()
    private var scheduleID = 0
    private var authorizationID = 0

    var calendarOn: Bool {
        prefs.bool(forKey: "showCalendars") && EKEventStore.authorizationStatus(for: .event) == .fullAccess
    }

    func disconnectCalendar() {
        prefs.set(false, forKey: "showCalendars")
        store = nil
    }

    func agenda(prompt: Bool) async throws -> [Payload] {
        guard prompt || calendarOn else { throw Problem("Connect Calendar in Jarvis first.") }
        let events = store ?? EKEventStore()
        if prompt && EKEventStore.authorizationStatus(for: .event) != .fullAccess {
            let granted = try await events.requestFullAccessToEvents()
            guard granted else { throw Problem("Check Jarv’s Calendar access in System Settings.") }
        }
        guard EKEventStore.authorizationStatus(for: .event) == .fullAccess else {
            throw Problem("Full Calendar access is required to read event titles and times.")
        }
        prefs.set(true, forKey: "showCalendars")
        store = events
        let start = Date()
        let end = Calendar.current.date(byAdding: .day, value: 7, to: start) ?? start
        let predicate = events.predicateForEvents(withStart: start, end: end, calendars: nil)
        return events.events(matching: predicate)
            .filter { $0.status != .canceled && $0.startDate != nil && $0.endDate != nil }
            .sorted { $0.startDate < $1.startDate }
            .prefix(300)
            .map { event -> Payload in
                ["title": String((event.title ?? "Event").prefix(200)), "allDay": event.isAllDay,
                 "start": event.startDate.timeIntervalSince1970 * 1000,
                 "end": event.endDate.timeIntervalSince1970 * 1000]
            }
    }

    func alertsOn() async -> Bool {
        guard prefs.bool(forKey: "notifications") else { return false }
        let settings = await center.notificationSettings()
        return settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional
    }

    func alerts(_ enabled: Bool) async throws -> Bool {
        authorizationID += 1
        let token = authorizationID
        var granted = false
        if enabled { granted = try await center.requestAuthorization(options: [.alert, .sound]) }
        guard token == authorizationID else { return prefs.bool(forKey: "notifications") }
        prefs.set(granted, forKey: "notifications")
        if !granted {
            scheduleID += 1
            let pending = await center.pendingNotificationRequests().map { $0.identifier }
            // Turned back on meanwhile. Those reminders are new.
            guard token == authorizationID else { return prefs.bool(forKey: "notifications") }
            center.removePendingNotificationRequests(withIdentifiers: pending.filter { !$0.hasPrefix("agent.") })
        }
        return granted
    }

    // Agent alerts carry a name and a fixed sentence, never terminal text.
    private static let kinds = ["claude": "Claude Code", "codex": "Codex", "coderabbit": "CodeRabbit",
                                "shell": "Shell", "aux": "Second shell"]
    private var agentAuthorizationID = 0

    func agentAlertsState() async -> Payload {
        let status = await center.notificationSettings().authorizationStatus
        let allowed = status == .authorized || status == .provisional
        return ["enabled": prefs.bool(forKey: "agentNotifications") && allowed,
                "sound": !prefs.bool(forKey: "agentSilent")]
    }

    func agentAlerts(_ enabled: Bool, sound: Bool) async throws -> Payload {
        agentAuthorizationID += 1
        let token = agentAuthorizationID
        var granted = false
        if enabled { granted = try await center.requestAuthorization(options: [.alert, .sound, .badge]) }
        guard token == agentAuthorizationID else { return await agentAlertsState() }
        prefs.set(granted, forKey: "agentNotifications")
        prefs.set(!sound, forKey: "agentSilent")
        if !granted { await removeAgentNotices() }
        return ["enabled": granted, "sound": sound]
    }

    private func agentID(_ m: Payload) throws -> (id: String, label: String) {
        let project = try m.id("project"), kind = try m.string("kind", limit: 12)
        guard let label = Self.kinds[kind] else { throw Problem("Unknown agent.") }
        return ("agent.\(project).\(kind)", label)
    }

    func notifyAgents(_ m: Payload) async throws {
        guard prefs.bool(forKey: "agentNotifications") else { return }
        guard let items = m["items"] as? [Payload], (1...16).contains(items.count) else {
            throw Problem("Invalid agent alert.")
        }
        let content = UNMutableNotificationContent()
        var id = "agent.many"
        if items.count == 1 {
            let agent = try agentID(items[0])
            let name = try items[0].string("name", limit: 60)
                .components(separatedBy: .controlCharacters).joined(separator: " ")
            id = agent.id
            content.title = "\(agent.label) in \(name)"
            switch try items[0].string("reason", limit: 10) {
            case "quiet": content.body = "Output stopped. Open it to check."
            case "unsent": content.body = "Pasted text is waiting. Return was not pressed."
            case "silent": content.body = "No output for a minute."
            case "done": content.body = "The review ended."
            case "failed": content.body = "Ended with exit code \(items[0]["code"] as? Int ?? 1)."
            default: throw Problem("Unknown agent alert.")
            }
        } else {
            for item in items { _ = try agentID(item) }
            content.title = "\(items.count) agents to check"
            content.body = "Open the agent floor."
        }
        content.threadIdentifier = "agents"
        if !prefs.bool(forKey: "agentSilent") { content.sound = .default }
        try await center.add(UNNotificationRequest(identifier: id, content: content, trigger: nil))
    }

    func clearAgents(_ m: Payload) throws {
        guard let items = m["items"] as? [Payload], items.count <= 16 else { throw Problem("Invalid agent alert.") }
        var ids = try items.map { try agentID($0).id }
        // The grouped alert stays while another agent still needs a look.
        if m["all"] as? Bool == true { ids.append("agent.many") }
        center.removeDeliveredNotifications(withIdentifiers: ids)
    }

    func removeAgentNotices() async {
        let ids = await center.deliveredNotifications().map { $0.request.identifier }.filter { $0.hasPrefix("agent.") }
        center.removeDeliveredNotifications(withIdentifiers: ids)
    }

    private func request(_ id: String, components: DateComponents, brief: Bool = false) -> UNNotificationRequest {
        let content = UNMutableNotificationContent()
        content.title = brief ? "Your daily brief" : "Jarv reminder"
        content.body = brief ? "Open Jarvis to check your day." : "A task in your planner is due."
        if id.hasPrefix("post.") {
            let name = id.hasPrefix("post.ig.") ? "Instagram" : "TikTok"
            content.body = "Open Creator Studio to review a planned \(name) post."
        }
        content.sound = .default
        let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: brief)
        return UNNotificationRequest(identifier: id, content: content, trigger: trigger)
    }

    func schedule(_ m: Payload) async throws {
        guard prefs.bool(forKey: "notifications") else { return }
        guard let items = m["items"] as? [Payload], items.count <= 50 else { throw Problem("Invalid reminders.") }
        var requests = [UNNotificationRequest]()
        for item in items {
            let id = try item.id()
            guard let ms = item["when"] as? Double, ms.isFinite, ms < 253402300800000 else {
                throw Problem("Invalid reminder time.")
            }
            let when = Date(timeIntervalSince1970: ms / 1000)
            if when <= Date() { continue }
            if let platform = item["platform"] as? String {
                guard ["ig", "tt"].contains(platform) else { throw Problem("Unknown posting platform.") }
                var clock = Calendar(identifier: .gregorian)
                clock.timeZone = TimeZone(secondsFromGMT: 0)!
                let scheduled = Date(timeIntervalSince1970: (ms / 1000).rounded(.up))
                var fields = clock.dateComponents([.year, .month, .day, .hour, .minute, .second], from: scheduled)
                fields.calendar = clock
                fields.timeZone = clock.timeZone
                requests.append(request("post.\(platform).\(id)", components: fields))
            } else {
                let fields = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: when)
                requests.append(request(id, components: fields))
            }
        }
        let brief = try m.string("brief", limit: 5)
        if !brief.isEmpty {
            guard brief.count == 5, brief.range(of: "^([01][0-9]|2[0-3]):[0-5][0-9]$", options: .regularExpression) != nil,
                  let h = Int(brief.prefix(2)), let min = Int(brief.suffix(2)) else {
                throw Problem("Invalid daily briefing time.")
            }
            requests.append(request("brief", components: DateComponents(hour: h, minute: min), brief: true))
        }
        scheduleID += 1
        let token = scheduleID
        let current = await center.pendingNotificationRequests()
        guard token == scheduleID else { return }
        let keep = Set(requests.map { $0.identifier })
        let stale = current.map { $0.identifier }.filter { !keep.contains($0) && !$0.hasPrefix("agent.") }
        center.removePendingNotificationRequests(withIdentifiers: stale)
        for item in requests {
            guard token == scheduleID else { return }
            try await center.add(item)
        }
    }
}
