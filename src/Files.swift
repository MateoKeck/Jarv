import AppKit
import Darwin
import UniformTypeIdentifiers

struct Problem: LocalizedError {
    let text: String
    init(_ text: String) { self.text = text }
    var errorDescription: String? { text }
}

typealias Payload = [String: Any]

func validID(_ s: String) -> Bool {
    s.utf8.count == 25 && s.range(of: "^x[0-9a-f]{24}$", options: .regularExpression) != nil
}

extension Dictionary where Key == String, Value == Any {
    func string(_ key: String, limit: Int = 100) throws -> String {
        guard let s = self[key] as? String, s.utf16.count <= limit else {
            throw Problem("Invalid \(key).")
        }
        return s
    }
    func id(_ key: String = "id") throws -> String {
        let s = try string(key)
        guard validID(s) else { throw Problem("Invalid identifier.") }
        return s
    }
    func size(_ key: String) throws -> Int32 {
        guard let n = self[key] as? Int, (1...2000).contains(n) else {
            throw Problem("Invalid terminal size.")
        }
        return Int32(n)
    }
}

struct Paths: Codable {
    var folders: [String: String] = [:]
    var overrides: [String: String] = [:]
    // Kept out of portable backups. Optional for desktops saved before 1.1.
    var repositories: [String: String]?
}

@MainActor
final class Files {
    static let limit = 16 * 1024 * 1024
    static let agents = ["claude", "codex", "coderabbit"]
    let root: URL
    private let fs = FileManager.default
    private var lock: Int32 = -1
    private(set) var paths = Paths()
    private(set) var binaries = [String: String]()

    init(_ root: URL) throws {
        self.root = root
        try fs.createDirectory(at: root, withIntermediateDirectories: true,
                               attributes: [.posixPermissions: 0o700])
        lock = open(root.appendingPathComponent("lock").path, O_RDWR | O_CREAT | O_CLOEXEC | O_NOFOLLOW, 0o600)
        guard lock >= 0 else { throw Problem("Unable to open the Jarv storage folder.") }
        guard flock(lock, LOCK_EX | LOCK_NB) == 0 else {
            close(lock)
            lock = -1
            throw Problem("Another copy of Jarv has this desktop open. Use that copy or quit it first.")
        }
        let url = root.appendingPathComponent("paths.json")
        if fs.fileExists(atPath: url.path) {
            paths = try JSONDecoder().decode(Paths.self, from: read(url))
        }
        detect()
    }

    deinit { if lock >= 0 { close(lock) } }

    private func read(_ url: URL) throws -> Data {
        let info = try url.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey, .isSymbolicLinkKey])
        guard info.isRegularFile == true, info.isSymbolicLink != true,
              let size = info.fileSize, size > 0, size <= Self.limit else {
            throw Problem("Choose a regular, nonempty file up to 16 MB.")
        }
        let file = try FileHandle(forReadingFrom: url)
        defer { try? file.close() }
        var data = Data()
        while let chunk = try file.read(upToCount: 65536), !chunk.isEmpty {
            data.append(chunk)
            guard data.count <= Self.limit else { throw Problem("That file is too large.") }
        }
        return data
    }

    private func utf8(_ url: URL) throws -> String {
        guard let s = String(data: try read(url), encoding: .utf8), !s.isEmpty else {
            throw Problem("Could not read this UTF-8 file.")
        }
        return s
    }

    private func write(_ data: Data, to url: URL) throws {
        guard data.count <= Self.limit else { throw Problem("That file exceeds 16 MB.") }
        // Create a private temporary file in the destination directory, then rename.
        let temp = url.deletingLastPathComponent().appendingPathComponent(".jarv-\(UUID().uuidString)")
        let fd = open(temp.path, O_CREAT | O_EXCL | O_CLOEXEC | O_WRONLY, 0o600)
        guard fd >= 0 else { throw Problem("Unable to write to this folder.") }
        defer { try? fs.removeItem(at: temp) }
        let file = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        try file.write(contentsOf: data)
        try file.close()
        guard rename(temp.path, url.path) == 0 else { throw Problem("Unable to replace this file.") }
    }

    func boot() throws -> Payload {
        let url = root.appendingPathComponent("state.json")
        let data = fs.fileExists(atPath: url.path) ? try utf8(url) : ""
        return ["data": data, "folders": paths.folders, "binaries": binaries,
                "repositories": paths.repositories ?? [:]]
    }

    func save(_ text: String) throws {
        let data = Data(text.utf8)
        guard data.count <= Self.limit,
              let object = try JSONSerialization.jsonObject(with: data) as? Payload,
              object["version"] as? Int == 1 else { throw Problem("Invalid desktop file.") }
        try write(data, to: root.appendingPathComponent("state.json"))
    }

    private func update(_ next: Paths) throws {
        try write(JSONEncoder().encode(next), to: root.appendingPathComponent("paths.json"))
        paths = next
    }

    func chooseFolder(_ project: String) throws -> String {
        let panel = NSOpenPanel()
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        panel.message = "Choose a trusted project folder. Review the folder again before starting an agent."
        panel.prompt = "Use This Folder"
        guard panel.runModal() == .OK, let url = panel.url else { return "" }
        let path = url.resolvingSymlinksInPath().standardizedFileURL.path
        var next = paths
        next.folders[project] = path
        try update(next)
        return path
    }

    func folder(_ project: String) throws -> String {
        var directory: ObjCBool = false
        guard let path = paths.folders[project],
              URL(fileURLWithPath: path).resolvingSymlinksInPath().standardizedFileURL.path == path,
              fs.fileExists(atPath: path, isDirectory: &directory), directory.boolValue else {
            throw Problem("Select the project folder again. Its location may have changed.")
        }
        return path
    }

    func forget(_ project: String) throws {
        var next = paths
        next.folders.removeValue(forKey: project)
        next.repositories?.removeValue(forKey: project)
        try update(next)
    }

    func setRepository(_ name: String, for project: String) throws {
        let repo: GitHubRepo? = name.isEmpty ? nil : (try GitHubRepo(name))
        var next = paths
        var links = paths.repositories ?? [:]
        if let repo, links.contains(where: { $0.key != project && $0.value.lowercased() == repo.fullName.lowercased() }) {
            throw Problem("This repository is already linked to another workspace.")
        }
        links[project] = repo?.fullName
        next.repositories = links
        try update(next)
    }

    var searchPaths: [String] {
        let home = fs.homeDirectoryForCurrentUser.path
        let nvm = home + "/.nvm/versions/node/"
        let versions = ((try? fs.contentsOfDirectory(atPath: nvm)) ?? [])
            .filter { $0.hasPrefix("v") }.sorted { $0.localizedStandardCompare($1) == .orderedDescending }
        let known = [home + "/.local/bin", "/opt/homebrew/bin", "/usr/local/bin",
                     home + "/.volta/bin", home + "/.bun/bin", home + "/.cargo/bin",
                     home + "/.npm-global/bin", home + "/Library/pnpm", home + "/.asdf/shims",
                     home + "/.local/share/mise/shims"]
        let inherited = (ProcessInfo.processInfo.environment["PATH"] ?? "")
            .components(separatedBy: ":").filter { $0.hasPrefix("/") }
        return known + versions.prefix(8).map { nvm + $0 + "/bin" } + inherited +
            ["/usr/bin", "/bin", "/usr/sbin", "/sbin"]
    }

    private func executable(_ path: String) -> Bool {
        var directory: ObjCBool = false
        return path.hasPrefix("/") && fs.fileExists(atPath: path, isDirectory: &directory)
            && !directory.boolValue && fs.isExecutableFile(atPath: path)
    }

    func detect() {
        for kind in Self.agents {
            let candidates = paths.overrides[kind].map { [$0] } ?? searchPaths.map { $0 + "/" + kind }
            binaries[kind] = candidates.first(where: executable) ?? ""
        }
    }

    func chooseBinary(_ kind: String) throws {
        guard Self.agents.contains(kind) else { throw Problem("Unknown agent.") }
        let panel = NSOpenPanel()
        panel.showsHiddenFiles = true
        panel.message = "Choose the installed \(kind) command. It will run as your Mac user."
        panel.prompt = "Use Executable"
        guard panel.runModal() == .OK, let url = panel.url else { return }
        guard executable(url.path) else { throw Problem("That file is not executable.") }
        var next = paths
        next.overrides[kind] = url.path
        try update(next)
        detect()
    }

    func binary(_ kind: String) throws -> String {
        if kind == "shell" || kind == "aux" { return "/bin/zsh" }
        guard let path = binaries[kind], executable(path) else {
            throw Problem("Install \(kind) or use Locate CLI in Coding tools.")
        }
        return path
    }

    func export(_ type: String, data: String) throws -> Bool {
        let json = ["projects", "planner", "records", "markets", "creator"].contains(type)
        guard json || ["memory", "journal", "skill", "post"].contains(type) else {
            throw Problem("Unknown file type.")
        }
        let panel = NSSavePanel()
        let suffix = json ? "json" : (type == "post" ? "ics" : "md")
        panel.allowedContentTypes = [UTType(filenameExtension: suffix) ?? .plainText]
        panel.nameFieldStringValue = type == "skill" ? "SKILL.md" : "Jarv-\(type).\(suffix)"
        panel.message = "This export is plain text. Choose a private folder outside your Git repositories."
        guard panel.runModal() == .OK, let url = panel.url else { return false }
        try write(Data(data.utf8), to: url)
        return true
    }

    func chooseJSON() throws -> String {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.json]
        guard panel.runModal() == .OK, let url = panel.url else { return "" }
        return try utf8(url)
    }
}
