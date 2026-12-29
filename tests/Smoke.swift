import Foundation
import WebKit

// Only compiled by Launch.command --smoke. Never uses real data or CLI accounts.
extension Desktop {
    func fixture() throws -> URL {
        let dir = Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent("fixture")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: false)
        let paths = Paths(folders: ["xabcdefabcdefabcdefabcdef": dir.resolvingSymlinksInPath().path],
                          overrides: ["codex": "/bin/echo", "claude": "/bin/echo", "coderabbit": "/bin/echo"])
        try JSONEncoder().encode(paths).write(to: dir.appendingPathComponent("paths.json"))
        DispatchQueue.main.asyncAfter(deadline: .now() + 60) { [weak self] in
            self?.sessions.stopAll()
            print("error: Mac desktop smoke test timed out")
            exit(1)
        }
        return dir
    }

    func checkUI() {
        DispatchQueue.main.async { [self] in
            guard let source = try? String(contentsOf: resources.appendingPathComponent("smoke.js"), encoding: .utf8) else {
                print("error: Desktop probe missing")
                exit(1)
            }
            web.callAsyncJavaScript(source + "\nreturn await checkDesktop();", arguments: [:], in: nil, in: .page) { result in
                self.sessions.stopAll()
                switch result {
                case .success(let value):
                    guard (value as? String) == "OK" else {
                        print("error: \(String(describing: value))")
                        exit(1)
                    }
                    print("Desktop probe passed.")
                    exit(0)
                case .failure(let error):
                    print("error: \(error.localizedDescription)")
                    exit(1)
                }
            }
        }
    }
}
