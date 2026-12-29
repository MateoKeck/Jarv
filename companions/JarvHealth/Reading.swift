import Foundation

// The only fields that can leave this app.
enum Metric: String, CaseIterable, Identifiable, Codable {
    case steps, energy, minutes, distance, sleep, rhr, hrv, workouts
    var id: String { rawValue }

    var info: (name: String, unit: String, symbol: String, max: Double) {
        switch self {
        case .steps: return ("Steps", "steps", "shoeprints.fill", 200000)
        case .energy: return ("Move", "kcal", "flame", 25000)
        case .minutes: return ("Exercise", "min", "bolt", 1500)
        case .distance: return ("Walk + run", "km", "figure.run", 500)
        case .sleep: return ("Sleep", "h", "moon.stars", 25)
        case .rhr: return ("Resting heart rate", "bpm", "heart", 300)
        case .hrv: return ("HRV · SDNN", "ms", "waveform", 1000)
        case .workouts: return ("Workouts", "sessions", "dumbbell", 100)
        }
    }

    func checked(_ n: Double) -> Double? {
        guard n.isFinite, n >= (self == .rhr ? 1 : 0), n <= info.max else { return nil }
        return self == .steps || self == .workouts ? n.rounded() : (n * 100).rounded() / 100
    }
}

struct Period {
    var calendar: Calendar
    let today: Date
    let begin: Date
    let end: Date
    let dates: [Date]

    init(now: Date = Date(), zone: TimeZone = .current) {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = zone
        calendar = cal
        let d = cal.startOfDay(for: now)
        today = d
        begin = cal.date(byAdding: .day, value: -29, to: d)!
        end = cal.date(byAdding: .day, value: 1, to: d)!
        dates = (-29...0).compactMap { cal.date(byAdding: .day, value: $0, to: d) }
    }

    func key(_ date: Date) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
}

struct Snapshot {
    let period: Period
    var rows = [String: [Metric: Double]]()
    var failed = [Metric]()

    mutating func set(_ day: Date, _ metric: Metric, _ value: Double) {
        guard day >= period.begin, day < period.end, let n = metric.checked(value) else { return }
        rows[period.key(day), default: [:]][metric] = n
    }

    func value(_ date: Date, _ metric: Metric) -> Double? {
        rows[period.key(date)]?[metric]
    }

    func json(including selected: Set<Metric>) throws -> Data {
        var days = [[String: Any]]()
        for d in rows.keys.sorted() {
            var row: [String: Any] = ["date": d]
            for (key, value) in rows[d] ?? [:] where selected.contains(key) {
                row[key.rawValue] = value
            }
            if row.count > 1 { days.append(row) }
        }
        return try JSONSerialization.data(withJSONObject: ["schema": "jarv.health.v1", "days": days],
                                          options: [.sortedKeys])
    }

    // Combine overlapping devices and stages. Gaps <=90 min keep one wake
    // date, but their duration is never included. Dates use the phone's zone.
    static func sleepHours(_ intervals: [DateInterval], calendar: Calendar) -> [Date: Double] {
        var result = [Date: Double]()
        var last: Date?
        var elapsed = 0.0
        for segment in intervals.sorted(by: { $0.start < $1.start })
            where segment.duration > 0 && segment.duration <= 25 * 3600 {
            if let prev = last, segment.start.timeIntervalSince(prev) <= 90 * 60 {
                if segment.end > prev {
                    elapsed += segment.end.timeIntervalSince(max(prev, segment.start))
                    last = segment.end
                }
            } else {
                if let prev = last { result[calendar.startOfDay(for: prev), default: 0] += elapsed / 3600 }
                elapsed = segment.duration
                last = segment.end
            }
        }
        if let prev = last { result[calendar.startOfDay(for: prev), default: 0] += elapsed / 3600 }
        return result
    }
}
