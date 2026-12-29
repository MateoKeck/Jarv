import Foundation

// Accept repository names, never paths, flags, queries, or arbitrary URLs.
struct GitHubRepo {
    let owner: String
    let name: String
    var fullName: String { owner + "/" + name }

    init(_ fullName: String) throws {
        let pattern = #"\A[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_.-]{1,100}\z"#
        let parts = fullName.components(separatedBy: "/")
        guard fullName.range(of: pattern, options: .regularExpression) != nil,
              parts.count == 2, parts[1] != ".", parts[1] != ".." else {
            throw Problem("Use a GitHub repository name such as owner/project.")
        }
        owner = parts[0]
        name = parts[1]
    }

    func pull(_ n: Int) -> URL? {
        guard n > 0, n <= Int(Int32.max) else { return nil }
        return URL(string: "https://github.com/\(fullName)/pull/\(n)")
    }

    // Fixed query with raw variables. No PR bodies, logs, patches or mutation.
    func arguments(expanded: Bool, after: String?) -> [String] {
        let query = """
        query($owner: String!, $repo: String!, $after: String) {
          repository(owner: $owner, name: $repo) {
            nameWithOwner
            pullRequests(first: \(expanded ? 60 : 12), after: $after, states: OPEN, orderBy: {field: UPDATED_AT, direction: DESC}) {
              totalCount
              pageInfo { hasNextPage endCursor }
              nodes {
                number title headRefOid isDraft reviewDecision
                commits(last: 1) {
                  nodes {
                    commit {
                      oid
                      statusCheckRollup {
                        state
                        contexts(first: 40) {
                          totalCount
                          nodes {
                            __typename
                            ... on StatusContext { context state }
                            ... on CheckRun { name status conclusion title checkSuite { app { slug } } }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
        """
        var args = ["api", "graphql", "--hostname", "github.com",
                    "-f", "query=" + query, "-f", "owner=" + owner, "-f", "repo=" + name]
        if let after { args += ["-f", "after=" + after] }
        return args
    }
}

@MainActor
final class PullRequests {
    private var active = [String: Process]()

    func cancel(_ project: String) {
        if let process = active.removeValue(forKey: project), process.isRunning { process.terminate() }
    }

    func cancelAll() {
        for key in Array(active.keys) { cancel(key) }
    }

    func load(_ project: String, repo: GitHubRepo, expanded: Bool, after: String?) async throws -> String {
        if let after {
            guard expanded, (1...1024).contains(after.utf8.count),
                  after.utf8.allSatisfy({ $0 >= 33 && $0 <= 126 }) else {
                throw Problem("Invalid GitHub page. Refresh the newest PRs.")
            }
        }
        guard active[project] == nil, active.count < 4 else {
            throw Problem("Wait for the current GitHub refresh and try again.")
        }
        let fs = FileManager.default
        let locations = ["/opt/homebrew/bin/gh", "/usr/local/bin/gh"]
        guard let executable = locations.first(where: { fs.isExecutableFile(atPath: $0) }) else {
            throw Problem("Install GitHub CLI, then run gh auth login in Terminal.")
        }
        let process = Process()
        let pipe = Pipe()
        process.executableURL = URL(fileURLWithPath: executable)
        process.arguments = repo.arguments(expanded: expanded, after: after)
        process.currentDirectoryURL = URL(fileURLWithPath: "/")
        process.environment = ["HOME": fs.homeDirectoryForCurrentUser.path,
                               "PATH": "/usr/bin:/bin:/usr/sbin:/sbin",
                               "GH_PROMPT_DISABLED": "1", "GH_NO_UPDATE_NOTIFIER": "1"]
        process.standardInput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        process.standardOutput = pipe
        try process.run()
        active[project] = process
        let timeout = Task {
            try? await Task.sleep(nanoseconds: 25_000_000_000)
            if !Task.isCancelled, process.isRunning { process.terminate() }
        }
        defer {
            timeout.cancel()
            if active[project] === process { active[project] = nil }
        }
        let response: String = try await withCheckedThrowingContinuation { c in
            DispatchQueue.global(qos: .userInitiated).async {
                let file = pipe.fileHandleForReading
                defer { try? file.close() }
                do {
                    var data = Data()
                    while let chunk = try file.read(upToCount: 32768), !chunk.isEmpty {
                        let limit = expanded ? 4_194_304 : 1_048_576
                        guard data.count + chunk.count <= limit else {
                            throw Problem("The GitHub response is too large.")
                        }
                        data.append(chunk)
                    }
                    process.waitUntilExit()
                    guard process.terminationStatus == 0, !data.isEmpty,
                          let text = String(data: data, encoding: .utf8) else {
                        throw Problem("GitHub unavailable. Check the repository, internet connection and gh auth status.")
                    }
                    c.resume(returning: text)
                } catch {
                    if process.isRunning { process.terminate() }
                    c.resume(throwing: error)
                }
            }
        }
        guard active[project] === process else { throw Problem("The GitHub link changed.") }
        return response
    }
}
