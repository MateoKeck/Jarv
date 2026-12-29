import AppKit
import UniformTypeIdentifiers

@MainActor
final class HealthImporter {
    private var active: Process?

    func read(_ resources: URL) async throws -> String {
        guard active == nil else { throw Problem("Already reading an Apple Health export.") }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.zip]
        panel.prompt = "Read Locally"
        panel.message = "Choose your own Apple Health export. Only daily totals return to Jarv for review."
        guard panel.runModal() == .OK, let url = panel.url else { return "" }
        let process = Process()
        let pipe = Pipe()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        process.arguments = ["-I", "-S", "-B", resources.appendingPathComponent("apple_health.py").path, url.path]
        process.standardInput = FileHandle.nullDevice
        process.standardOutput = pipe
        process.standardError = FileHandle.nullDevice
        try process.run()
        active = process
        defer { active = nil }

        return try await withCheckedThrowingContinuation { c in
            DispatchQueue.global(qos: .userInitiated).async {
                do {
                    let output = try pipe.fileHandleForReading.readToEnd() ?? Data()
                    process.waitUntilExit()
                    guard output.count <= 256000, let text = String(data: output, encoding: .utf8) else {
                        throw Problem("Unable to read this export.")
                    }
                    if process.terminationStatus != 0 || text.isEmpty {
                        throw Problem(text.isEmpty ? "Check Apple’s Command Line Tools and try the original Health ZIP." : String(text.prefix(250)))
                    }
                    c.resume(returning: text)
                } catch {
                    if process.isRunning { process.terminate() }
                    c.resume(throwing: error)
                }
            }
        }
    }

    func cancel() {
        if let active, active.isRunning { active.terminate() }
    }
}
