import AppKit

// The signed helpers live inside Jarv.app. Target their containing app
// explicitly so another URL handler or an older Jarv installation cannot win.
@main
struct Shortcut {
    @MainActor
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        let bundle = Bundle.main
        let desktop = bundle.bundleURL.deletingLastPathComponent()
            .deletingLastPathComponent().deletingLastPathComponent()
        guard Bundle(url: desktop)?.bundleIdentifier == "dev.mateokeck.jarv.desktop",
              let id = bundle.object(forInfoDictionaryKey: "JarvView") as? String,
              let view = DesktopView(rawValue: id), let url = URL(string: view.address) else {
            fail("Keep this shortcut inside Jarv.app. Open Jarv and choose Show App Shortcuts to add it to your Dock.")
        }
        let config = NSWorkspace.OpenConfiguration()
        config.createsNewApplicationInstance = false
        config.allowsRunningApplicationSubstitution = false
        NSWorkspace.shared.open([url], withApplicationAt: desktop, configuration: config) { _, error in
            DispatchQueue.main.async {
                if let error { fail(error.localizedDescription) }
                exit(0)
            }
        }
        app.run()
    }

    @MainActor
    private static func fail(_ detail: String) -> Never {
        let alert = NSAlert()
        alert.messageText = "Couldn’t open Jarv"
        alert.informativeText = detail
        alert.runModal()
        exit(1)
    }
}
