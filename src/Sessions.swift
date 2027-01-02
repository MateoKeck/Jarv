import Foundation
import Darwin

// The renderer acknowledges each chunk after xterm consumes it, including in
// minimized windows. Backpressure reaches the PTY instead of growing a log.
@MainActor
private final class Session {
    let fd: Int32
    private var child: JarvChild
    let id, project, folderKey, kind: String
    let editor: Bool
    var status: Int32?
    var stopping: Bool { child.force_at != 0 }
    var outputPending = false
    private var queued = Data()

    init(pid: Int32, fd: Int32, id: String, project: String, folderKey: String, kind: String, editor: Bool) {
        self.child = JarvChild(pid: pid, master: fd, foreground_first: 0, force_at: 0)
        self.fd = fd
        self.id = id
        self.project = project
        self.folderKey = folderKey
        self.kind = kind
        self.editor = editor
    }

    func send(_ data: Data) throws {
        guard status == nil, !stopping else { throw Problem("This session is ending.") }
        guard data.count + queued.count <= 1024 * 1024 else { throw Problem("The terminal is busy. Wait before pasting.") }
        queued.append(data)
        try flush()
    }

    func flush() throws {
        while !queued.isEmpty && !stopping && status == nil {
            let count = queued.withUnsafeBytes { Darwin.write(fd, $0.baseAddress, $0.count) }
            if count > 0 { queued.removeFirst(count); continue }
            if count == 0 || errno == EAGAIN || errno == EINTR { break }
            queued.removeAll()
            throw Problem("The terminal could not receive input. Check the session before retrying.")
        }
    }

    func reap(wait: Bool = false) {
        guard status == nil else { return }
        var code: Int32 = 1
        if jarv_reap(&child, &code, wait ? 1 : 0) != 0 { status = code }
    }

    func stop() {
        jarv_stop(&child)
    }

    func finishStop() -> Bool {
        jarv_finish_stop(&child) != 0
    }
}

@MainActor
final class Sessions: NSObject {
    typealias Send = (Payload, @escaping (Bool) -> Void) -> Void
    var output: Send?
    private var live = [String: Session]()
    private var timer: Timer?
    private var activity: NSObjectProtocol?
    private var lastPulse = Date.distantPast
    private var pulsePending = false
    private var idleSince: Date?
    private var scratch = [UInt8](repeating: 0, count: 32768)
    var count: Int { live.count }

    func requireIdle(_ project: String) throws {
        if live.values.contains(where: { $0.project == project }) {
            throw Problem("End this workspace’s sessions before changing its folder.")
        }
    }

    func start(_ m: Payload, files: Files) throws {
        let project = try m.id("project")
        let id = try m.id()
        let kind = try m.string("kind")
        let folder = try files.folder(project)
        let path = try files.binary(kind)
        let prompt = try m.string("prompt", limit: 24000)
        let writer = m["writer"] as? Bool == true
        let resume = m["resume"] as? Bool == true
        let rows = try m.size("rows")
        let cols = try m.size("cols")
        guard live[id] == nil, live.count < 16 else { throw Problem("End a session before opening another.") }
        guard !prompt.utf8.contains(0) else { throw Problem("Invalid prompt.") }

        let attrs = try FileManager.default.attributesOfItem(atPath: folder)
        guard let device = attrs[.systemNumber] as? NSNumber, let inode = attrs[.systemFileNumber] as? NSNumber else {
            throw Problem("Jarv could not identify this folder.")
        }
        let folderKey = "\(device):\(inode)"
        for s in live.values where s.folderKey == folderKey {
            if s.kind == kind { throw Problem("This command is already running in that folder.") }
            if writer && s.editor { throw Problem("An agent already started in editing mode in this folder.") }
        }

        var env = ProcessInfo.processInfo.environment
        let dir = URL(fileURLWithPath: path).deletingLastPathComponent().path
        env["PATH"] = ([dir] + files.searchPaths).joined(separator: ":")
        env["PWD"] = folder
        env["TERM"] = "xterm-256color"
        env["COLORTERM"] = "truecolor"
        env["LANG"] = env["LANG"] ?? "en_US.UTF-8"
        env.removeValue(forKey: "CLAUDECODE")
        // Prepare C strings before the fork. Nothing in the child calls Swift.
        var entries: [UnsafeMutablePointer<CChar>?] = env.map { strdup("\($0.key)=\($0.value)") }
        defer { for ptr in entries { free(ptr) } }
        guard !entries.contains(where: { $0 == nil }) else { throw Problem("Not enough memory.") }
        entries.append(nil)
        var fd: Int32 = -1
        let pid = jarv_spawn(kind, path, folder, writer ? 1 : 0, resume ? 1 : 0, prompt, &entries, rows, cols, &fd)
        guard pid > 0 else { throw Problem("Could not start this terminal. Check the project and command.") }
        live[id] = Session(pid: pid, fd: fd, id: id, project: project, folderKey: folderKey, kind: kind, editor: writer)
        idleSince = nil
        if timer == nil {
            let beat = Timer(timeInterval: 0.04, target: self, selector: #selector(pollTerminals(_:)), userInfo: nil, repeats: true)
            beat.tolerance = 0.008
            RunLoop.main.add(beat, forMode: .common)
            timer = beat
            // Keeps the clock honest behind other apps. The Mac can still sleep.
            activity = ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep,
                                                             reason: "Running coding agents")
        }
    }

    private func rest() {
        timer?.invalidate()
        timer = nil
        pulsePending = false
        idleSince = nil
        if let activity { ProcessInfo.processInfo.endActivity(activity) }
        activity = nil
    }

    // The page slows its own timers when it is covered, so the app keeps time for it.
    private func pulse() {
        guard !pulsePending, Date().timeIntervalSince(lastPulse) >= 2 else { return }
        lastPulse = Date()
        pulsePending = true
        output?(["kind": "pulse"], { [weak self] _ in self?.pulsePending = false })
    }

    func resize(_ m: Payload) throws {
        guard let s = live[try m.id()] else { return }
        _ = try jarv_resize(s.fd, m.size("rows"), m.size("cols"))
    }

    func input(_ m: Payload) throws {
        guard let s = live[try m.id()] else { throw Problem("This terminal has ended.") }
        let text = try m.string("text", limit: 128000)
        if m["binary"] as? Bool == true {
            guard text.utf16.allSatisfy({ $0 < 256 }) else { throw Problem("Invalid input bytes.") }
            try s.send(Data(text.utf16.map { UInt8($0) }))
        } else {
            try s.send(Data(text.utf8))
        }
    }

    func stop(_ id: String) { live[id]?.stop() }

    @objc private func pollTerminals(_ tick: Timer) {
        for s in live.values {
            s.reap()
            do { try s.flush() }
            catch { output?(["kind": "error", "message": error.localizedDescription], { _ in }) }
            drain(s)
        }
        pulse()
        // Keep time a little longer, so an alert for the last exit leaves promptly.
        if live.isEmpty, let idle = idleSince, Date().timeIntervalSince(idle) > 6 { rest() }
    }

    private func drain(_ s: Session) {
        guard live[s.id] === s, !s.outputPending else { return }
        let n = scratch.withUnsafeMutableBytes { Darwin.read(s.fd, $0.baseAddress, $0.count) }
        if n < 0 && errno == EINTR { return }
        if n > 0 {
            s.outputPending = true
            let bytes = Data(scratch.prefix(n)).base64EncodedString()
            output?(["kind": "bytes", "id": s.id, "data": bytes], { [weak self, weak s] ok in
                guard let self, let s, self.live[s.id] === s else { return }
                s.outputPending = false
                if ok { self.drain(s) } else { s.stop() }
            })
        } else if let status = s.status {
            live.removeValue(forKey: s.id)
            close(s.fd)
            output?(["kind": "exit", "id": s.id, "code": Int(status)], { _ in })
            if live.isEmpty { idleSince = Date() }
        }
    }

    func stopAll() {
        rest()
        // Keep each PTY attached through the last foreground signal.
        // Advance deadlines together, then close before any blocking reap.
        // A Mac child can wait for unread output even while exiting.
        var pending = Array(live.values)
        for s in pending { s.stop() }
        while !pending.isEmpty {
            pending.removeAll { s in
                guard s.finishStop() else { return false }
                close(s.fd)
                return true
            }
            if !pending.isEmpty { usleep(10000) }
        }
        for s in live.values { s.reap(wait: true) }
        live.removeAll()
    }
}
