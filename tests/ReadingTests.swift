import Foundation

@main
struct ReadingTests {
    static func main() throws {
        let formatter = ISO8601DateFormatter()
        func t(_ stamp: String) -> Date { formatter.date(from: "2026-\(stamp):00Z")! }
        let period = Period(now: t("11-01T18:30"), zone: TimeZone(identifier: "America/Los_Angeles")!)
        precondition(period.key(period.begin) == "2026-10-03")
        precondition(period.key(period.today) == "2026-11-01")
        precondition(period.end.timeIntervalSince(period.today) == 25 * 3600)
        let sleep = [
            DateInterval(start: t("11-01T06:00"), end: t("11-01T11:00")),
            DateInterval(start: t("11-01T08:00"), end: t("11-01T10:00")),
            DateInterval(start: t("11-01T11:15"), end: t("11-01T13:15"))
        ]
        precondition(Snapshot.sleepHours(sleep, calendar: period.calendar) == [period.today: 7])
        var snapshot = Snapshot(period: period)
        snapshot.set(period.end, .hrv, 30)
        snapshot.set(period.begin, .rhr, .nan)
        snapshot.set(period.begin, .minutes, -1)
        snapshot.set(period.today, .steps, 0)
        snapshot.set(period.today, .sleep, 7.55555)
        precondition(snapshot.rows.count == 1)
        precondition(snapshot.value(period.today, .sleep) == 7.56)
        let data = try snapshot.json(including: [.steps])
        let obj = try JSONSerialization.jsonObject(with: data) as! [String: Any]
        let day = (obj["days"] as! [[String: Any]])[0]
        precondition(obj["schema"] as? String == "jarv.health.v1")
        precondition(day["steps"] as? Int == 0 && day["sleep"] == nil && day.count == 2)
        print("Companion date, sleep and export checks passed.")
    }
}
