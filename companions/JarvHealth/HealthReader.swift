import Foundation
import HealthKit

private extension Metric {
    var query: (HKQuantityTypeIdentifier, HKUnit, HKStatisticsOptions)? {
        switch self {
        case .steps: return (.stepCount, .count(), .cumulativeSum)
        case .minutes: return (.appleExerciseTime, .minute(), .cumulativeSum)
        case .energy: return (.activeEnergyBurned, .kilocalorie(), .cumulativeSum)
        case .distance: return (.distanceWalkingRunning, .meterUnit(with: .kilo), .cumulativeSum)
        case .rhr: return (.restingHeartRate, HKUnit.count().unitDivided(by: .minute()), .discreteAverage)
        case .hrv: return (.heartRateVariabilitySDNN, .secondUnit(with: .milli), .discreteAverage)
        case .sleep, .workouts: return nil
        }
    }
    var sampleType: HKSampleType {
        if let q = query { return HKObjectType.quantityType(forIdentifier: q.0)! }
        if self == .sleep { return HKObjectType.categoryType(forIdentifier: .sleepAnalysis)! }
        return HKObjectType.workoutType()
    }
}

struct HealthIssue: LocalizedError {
    let reason: String
    var errorDescription: String? { reason }
}

final class HealthReader {
    private let store = HKHealthStore()

    func authorize(_ selection: Set<Metric>) async throws {
        guard HKHealthStore.isHealthDataAvailable() else {
            throw HealthIssue(reason: "Apple Health is unavailable on this device.")
        }
        guard !selection.isEmpty else { throw HealthIssue(reason: "Choose at least one measurement.") }
        let types = Set<HKObjectType>(selection.map { $0.sampleType as HKObjectType })
        try await store.requestAuthorization(toShare: [], read: types)
    }

    func read(_ fields: Set<Metric>) async throws -> Snapshot {
        let period = Period()
        var values = Snapshot(period: period)
        for field in Metric.allCases where fields.contains(field) {
            try Task.checkCancellation()
            do {
                let totals: [Date: Double]
                switch field {
                case .sleep:
                    let extra = period.calendar.date(byAdding: .day, value: -1, to: period.begin)!
                    let samples = try await samplesFor(.sleep, from: extra, to: period.end)
                    let asleep: Set<Int> = [HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue,
                                            HKCategoryValueSleepAnalysis.asleepCore.rawValue,
                                            HKCategoryValueSleepAnalysis.asleepDeep.rawValue,
                                            HKCategoryValueSleepAnalysis.asleepREM.rawValue]
                    let segments = samples.compactMap { sample -> DateInterval? in
                        guard let s = sample as? HKCategorySample, asleep.contains(s.value),
                              s.endDate > s.startDate else { return nil }
                        return DateInterval(start: s.startDate, end: s.endDate)
                    }
                    totals = Snapshot.sleepHours(segments, calendar: period.calendar)
                case .workouts:
                    let samples = try await samplesFor(.workouts, from: period.begin, to: period.end)
                    var counts = [Date: Double]()
                    var seen = Set<DateInterval>()
                    for s in samples where s.endDate >= s.startDate {
                        if seen.insert(DateInterval(start: s.startDate, end: s.endDate)).inserted {
                            counts[period.calendar.startOfDay(for: s.startDate), default: 0] += 1
                        }
                    }
                    totals = counts
                default: totals = try await quantities(field, period: period)
                }
                for (day, n) in totals { values.set(day, field, n) }
            } catch {
                // Lack of Health read access can look identical to missing data.
                values.failed.append(field)
            }
        }
        try Task.checkCancellation()
        return values
    }

    private func quantities(_ metric: Metric, period: Period) async throws -> [Date: Double] {
        guard let (type, unit, options) = metric.query,
              let sampleType = HKObjectType.quantityType(forIdentifier: type) else { return [:] }
        let range = HKQuery.predicateForSamples(withStart: period.begin, end: period.end, options: .strictStartDate)
        return try await withCheckedThrowingContinuation { c in
            let q = HKStatisticsCollectionQuery(quantityType: sampleType, quantitySamplePredicate: range,
                                                 options: options, anchorDate: period.today,
                                                 intervalComponents: DateComponents(day: 1))
            q.initialResultsHandler = { _, collection, error in
                if let error { c.resume(throwing: error); return }
                var numbers = [Date: Double]()
                for stat in collection?.statistics() ?? [] {
                    let quantity = options == .discreteAverage ? stat.averageQuantity() : stat.sumQuantity()
                    if let quantity { numbers[stat.startDate] = quantity.doubleValue(for: unit) }
                }
                c.resume(returning: numbers)
            }
            store.execute(q)
        }
    }

    private func samplesFor(_ metric: Metric, from: Date, to: Date) async throws -> [HKSample] {
        // Sleep is attributed to wake date and can straddle the start of the window.
        let options: HKQueryOptions = metric == .sleep ? [] : .strictStartDate
        let range = HKQuery.predicateForSamples(withStart: from, end: to, options: options)
        return try await withCheckedThrowingContinuation { c in
            let q = HKSampleQuery(sampleType: metric.sampleType, predicate: range,
                                  limit: 100001, sortDescriptors: nil) { _, samples, error in
                if let error { c.resume(throwing: error); return }
                if (samples?.count ?? 0) > 100000 {
                    c.resume(throwing: HealthIssue(reason: "Too many records for one reading."))
                    return
                }
                c.resume(returning: samples ?? [])
            }
            store.execute(q)
        }
    }
}
