import CoreTransferable
import SwiftUI
import UniformTypeIdentifiers

private let lime = Color(red: 0.77, green: 0.96, blue: 0.56)

private extension Metric {
    var color: Color {
        switch self {
        case .steps: return lime
        case .energy: return Color(red: 1.0, green: 0.57, blue: 0.42)
        case .minutes: return .mint
        case .distance: return Color(red: 0.5, green: 0.8, blue: 1)
        case .sleep: return Color(red: 0.7, green: 0.64, blue: 1)
        case .rhr: return .pink
        case .hrv: return .cyan
        case .workouts: return .orange
        }
    }

    func format(_ value: Double?) -> String {
        guard let n = value else { return "—" }
        if self == .sleep {
            let m = Int((n * 60).rounded())
            return "\(m / 60)h \(m % 60)m"
        }
        if self == .steps || self == .workouts { return n.formatted() }
        return n.formatted(.number.precision(.fractionLength(0...1))) + " " + info.unit
    }
}

private struct ShareFile: Transferable {
    let data: Data
    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .json) { (item: ShareFile) in item.data }
            .suggestedFileName { _ in "Jarv-Health.json" }
    }
}

@main
struct JarvHealth: App {
    var body: some Scene {
        WindowGroup {
            Dashboard().preferredColorScheme(.dark).tint(lime)
        }
    }
}

@MainActor
private struct Dashboard: View {
    @Environment(\.scenePhase) private var phase
    @AppStorage("metrics") private var saved = ""
    @State private var service = HealthReader()
    @State private var snapshot = Snapshot(period: Period())
    @State private var choosing = false
    @State private var sharing = false
    @State private var busy = false
    @State private var message = ""
    @State private var request: Set<Metric>?
    @State private var selected: Metric = .steps
    @State private var day = 29

    private var fields: Set<Metric> {
        Set(saved.split(separator: ",").compactMap { Metric(rawValue: String($0)) })
    }
    private var available: [Metric] { Metric.allCases.filter { fields.contains($0) } }
    private var date: Date { snapshot.period.dates[day] }

    var body: some View {
        NavigationStack {
            ZStack {
                LinearGradient(colors: [Color(red: 0.14, green: 0.17, blue: 0.26),
                                        Color(red: 0.045, green: 0.08, blue: 0.12),
                                        Color(red: 0.08, green: 0.23, blue: 0.21)],
                               startPoint: .topTrailing, endPoint: .bottomLeading).ignoresSafeArea()
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        if fields.isEmpty { welcome }
                        else {
                            dates
                            chart
                            cards
                            if !busy { status }
                            Button { sharing = true } label: {
                                Label("Share summary", systemImage: "square.and.arrow.up").frame(maxWidth: .infinity)
                            }
                            .buttonStyle(.borderedProminent).controlSize(.large)
                            .foregroundStyle(.black).disabled(busy || snapshot.rows.isEmpty)
                        }
                        if busy { ProgressView("Reading Apple Health…").frame(maxWidth: .infinity) }
                        if !message.isEmpty { Text(message).font(.callout).foregroundStyle(.orange) }
                    }.padding()
                }
                .privacySensitive().opacity(phase == .active ? 1 : 0)
                .refreshable { await refresh() }
            }
            .navigationTitle("Jarv Health")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { choosing = true } label: { Image(systemName: "slider.horizontal.3") }
                        .disabled(busy).accessibilityLabel("Choose measurements")
                }
            }
            .sheet(isPresented: $choosing, onDismiss: applyRequest) {
                FieldSelection(initial: fields.isEmpty ? Set(Metric.allCases) : fields,
                               connected: !fields.isEmpty, onApply: { request = $0 })
            }
            .sheet(isPresented: $sharing) { ShareSummary(snapshot: snapshot) }
            .task { await refresh() }
            .onChange(of: phase) { _, next in
                if next == .active && !choosing && !sharing { Task { await refresh() } }
            }
        }
    }

    private var welcome: some View {
        VStack(alignment: .leading, spacing: 20) {
            Image(systemName: "waveform.path.ecg").font(.system(size: 58, weight: .light)).foregroundStyle(lime)
            Text("Your last 30 days").font(.largeTitle.bold())
            Text("Explore movement, sleep and workouts from your iPhone, Apple Watch and apps that write to Apple Health.")
            Text("Choose what Jarv can read. Measurements stay on this phone until you share a summary.")
                .foregroundStyle(.secondary)
            Button("Connect Apple Health") { choosing = true }
                .buttonStyle(.borderedProminent).controlSize(.large).foregroundStyle(.black).disabled(busy)
        }.padding(22).panel().padding(.top, 50)
    }

    private var dates: some View {
        HStack {
            Button { day -= 1 } label: { Image(systemName: "chevron.left") }
                .disabled(day == 0).accessibilityLabel("Previous day")
            Spacer()
            Button { day = 29 } label: {
                Text(date, format: .dateTime.weekday(.abbreviated).month(.abbreviated).day())
                    .font(.headline).foregroundStyle(.white)
            }.accessibilityHint("Tap to return to today")
            Spacer()
            Button { day += 1 } label: { Image(systemName: "chevron.right") }
                .disabled(day == 29).accessibilityLabel("Next day")
        }.padding(.horizontal, 8)
    }

    private var chart: some View {
        let values = snapshot.period.dates.map { snapshot.value($0, selected) }
        let samples = values.compactMap { $0 }
        return VStack(alignment: .leading, spacing: 12) {
            Label(selected.info.name, systemImage: selected.info.symbol).font(.headline).foregroundStyle(selected.color)
            Text(selected.format(values[day])).font(.largeTitle.weight(.medium)).monospacedDigit()
            Bars(values: values, color: selected.color, active: $day)
            HStack {
                Text(snapshot.period.begin, format: .dateTime.month(.abbreviated).day())
                Spacer()
                Text("Today")
            }.font(.caption).foregroundStyle(.secondary)
            if !samples.isEmpty {
                let mean = samples.reduce(0, +) / Double(samples.count)
                let rounded = selected == .steps || selected == .workouts ? (mean * 10).rounded() / 10 : mean
                Text("Average · " + selected.format(rounded) + " across \(samples.count) days")
                    .font(.footnote).foregroundStyle(.secondary)
            }
        }.padding(20).panel()
    }

    private var cards: some View {
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
            ForEach(available) { key in
                Button { selected = key } label: {
                    VStack(alignment: .leading, spacing: 9) {
                        Image(systemName: key.info.symbol).foregroundStyle(key.color)
                        Text(key.info.name).font(.footnote).foregroundStyle(.secondary)
                        Text(key.format(snapshot.value(date, key))).font(.title3.weight(.medium)).minimumScaleFactor(0.78)
                    }.frame(maxWidth: .infinity, alignment: .leading).padding(16).panel()
                        .overlay(RoundedRectangle(cornerRadius: 23)
                            .strokeBorder(selected == key ? key.color.opacity(0.8) : .clear, lineWidth: 1))
                }.buttonStyle(.plain)
            }
        }
    }

    private var status: some View {
        VStack(alignment: .leading, spacing: 6) {
            if !snapshot.failed.isEmpty {
                Text("Couldn’t read " + snapshot.failed.map { $0.info.name }.joined(separator: ", ") + ". Pull to retry.")
            }
            if snapshot.rows.isEmpty {
                Text("No readings yet. Check this app’s access in Apple Health, unlock your phone and pull to refresh.")
            } else {
                Text("Dashes and gray marks mean no available reading. Sleep is grouped by wake date. Drag across the chart to see a day.")
            }
        }.font(.footnote).foregroundStyle(.secondary)
    }

    private func replaceSnapshot(_ value: Snapshot) {
        if value.period.today != snapshot.period.today { day = 29 }
        snapshot = value
    }

    private func applyRequest() {
        guard let selection = request else { return }
        request = nil
        if selection.isEmpty {
            saved = ""
            replaceSnapshot(Snapshot(period: Period()))
            message = ""
        } else {
            Task { await refresh(authorizing: selection) }
        }
    }

    private func refresh(authorizing selection: Set<Metric>? = nil) async {
        let read = selection ?? fields
        guard !busy, !read.isEmpty else { return }
        busy = true
        message = ""
        defer { busy = false }
        do {
            if selection != nil {
                try await service.authorize(read)
                saved = Metric.allCases.filter { read.contains($0) }.map(\.rawValue).joined(separator: ",")
                replaceSnapshot(Snapshot(period: Period()))
            }
            if !read.contains(selected) { selected = available.first ?? .steps }
            let updated = try await service.read(read)
            replaceSnapshot(updated)
        } catch {
            message = (error as? HealthIssue)?.reason ?? "Check Apple Health permissions and pull to refresh."
        }
    }
}

private extension View {
    func panel() -> some View {
        background(.white.opacity(0.062), in: RoundedRectangle(cornerRadius: 23))
            .overlay(RoundedRectangle(cornerRadius: 23).strokeBorder(.white.opacity(0.1), lineWidth: 1))
    }
}

private struct Bars: View {
    let values: [Double?]
    let color: Color
    @Binding var active: Int

    var body: some View {
        let high = max(1, values.compactMap { $0 }.max() ?? 0)
        GeometryReader { geo in
            HStack(alignment: .bottom, spacing: 0) {
                ForEach(values.indices, id: \.self) { i in
                    let height = geo.size.height * CGFloat((values[i] ?? 0) / high)
                    Capsule()
                        .fill(values[i] == nil ? Color.gray : color)
                        .frame(height: max(3, height))
                        .opacity(active == i ? 1 : 0.50)
                        .padding(.horizontal, 1.4)
                        .frame(width: geo.size.width / CGFloat(values.count))
                }
            }
            .frame(height: geo.size.height, alignment: .bottom).contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0).onChanged { drag in
                let position = Int(drag.location.x / max(1, geo.size.width) * CGFloat(values.count))
                active = min(values.count - 1, max(0, position))
            })
        }.frame(height: 120).accessibilityElement(children: .ignore)
            .accessibilityLabel("Daily chart").accessibilityValue("Day \(active + 1) of 30")
            .accessibilityAdjustableAction { direction in
                if direction == .increment { active = min(29, active + 1) }
                if direction == .decrement { active = max(0, active - 1) }
            }
    }
}

private struct MetricToggles: View {
    let items: [Metric]
    @Binding var set: Set<Metric>

    var body: some View {
        ForEach(items) { metric in
            Toggle(isOn: Binding(get: { set.contains(metric) }, set: { yes in
                if yes { set.insert(metric) } else { set.remove(metric) }
            })) {
                Label(metric.info.name, systemImage: metric.info.symbol)
            }
        }
    }
}

private struct FieldSelection: View {
    @Environment(\.dismiss) private var dismiss
    @State private var selection: Set<Metric>
    let connected: Bool
    let onApply: (Set<Metric>) -> Void

    init(initial: Set<Metric>, connected: Bool, onApply: @escaping (Set<Metric>) -> Void) {
        _selection = State(initialValue: initial)
        self.connected = connected
        self.onApply = onApply
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    MetricToggles(items: Metric.allCases, set: $selection)
                } footer: {
                    Text("Jarv requests read access only. Use the Health app’s privacy settings to revoke permissions.")
                }
                Button(connected ? "Update measurements" : "Connect Apple Health") {
                    onApply(selection)
                    dismiss()
                }.disabled(selection.isEmpty)
                if connected {
                    Button("Stop reading Health", role: .destructive) { onApply([]); dismiss() }
                }
            }.navigationTitle("Measurements").navigationBarTitleDisplayMode(.inline)
                .toolbar { Button("Cancel") { dismiss() } }
        }
    }
}

private struct ShareSummary: View {
    @Environment(\.dismiss) private var dismiss
    let snapshot: Snapshot
    let available: [Metric]
    @State private var selection: Set<Metric>

    init(snapshot: Snapshot) {
        self.snapshot = snapshot
        let keys = Metric.allCases.filter { k in snapshot.rows.values.contains { $0[k] != nil } }
        available = keys
        _selection = State(initialValue: Set(keys))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    MetricToggles(items: available, set: $selection)
                } footer: {
                    Text("Dates and selected daily measurements from the last 30 days go into a plain JSON file. No routes, device identifiers, or raw samples are included.")
                }
                Section {
                    if !selection.isEmpty, let data = try? snapshot.json(including: selection) {
                        ShareLink(item: ShareFile(data: data),
                                  preview: SharePreview("Jarv Health", image: Image(systemName: "waveform.path.ecg"))) {
                            Label("Choose where to share", systemImage: "square.and.arrow.up")
                        }
                    } else { Text("Choose at least one measurement.") }
                } footer: {
                    Text("Use AirDrop to send this to your own Mac. In Jarv, open Health, then Connect and Import summary.")
                }
            }.navigationTitle("Share summary").navigationBarTitleDisplayMode(.inline)
                .toolbar { Button("Done") { dismiss() } }
        }
    }
}
