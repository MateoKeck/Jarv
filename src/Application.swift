import AppKit
import WebKit
import UserNotifications

@main
struct Jarv {
    @MainActor
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.regular)
        let delegate = Desktop()
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }
}

@MainActor
final class Desktop: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, UNUserNotificationCenterDelegate {
    let resources = Bundle.main.resourceURL!
    var entry: URL { resources.appendingPathComponent("ui/index.html") }
    var window: NSWindow!
    var web: WKWebView!
    var files: Files!
    let sessions = Sessions()
    let planner = Planner()
    let voice = Voice()
    let daybook = Daybook()
    let importer = HealthImporter()
    let github = PullRequests()
    let feeds = MarketFeeds()
    let reels = ReelEngine()
    var ready = false
    var notification: Payload?
    var pendingView: DesktopView?
    private enum QuitState { case idle, checking, approved, forced }
    private var quitState = QuitState.idle
    var quitCheck: Bool { quitState != .idle }
    private var allowedInitialLoad = true
    private var shortcut: NSStatusItem?

    func applicationDidFinishLaunching(_ note: Notification) {
        do {
            #if JARV_SMOKE
            let root = try fixture()
            #else
            let support = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                       appropriateFor: nil, create: true)
            let root = support.appendingPathComponent("Jarv", isDirectory: true)
            #endif
            files = try Files(root)
        } catch {
            fatalScreen(error.localizedDescription)
            return
        }

        makeMenus()
        let size = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1440, height: 900)
        let rect = NSRect(x: 0, y: 0, width: min(1500, size.width * 0.95), height: min(960, size.height * 0.90))
        window = NSWindow(contentRect: rect, styleMask: [.titled, .closable, .resizable, .miniaturizable],
                          backing: .buffered, defer: false)
        window.title = "Jarv"
        window.contentMinSize = NSSize(width: 800, height: 500)
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.appearance = NSAppearance(named: .darkAqua)
        window.center()
        #if !JARV_SMOKE
        window.setFrameAutosaveName("JarvDesktop")
        UNUserNotificationCenter.current().delegate = self
        #endif

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        // Tab reaches every button, not only text fields.
        config.preferences.tabFocusesLinks = true
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "jarv")
        web = WKWebView(frame: rect, configuration: config)
        web.navigationDelegate = self
        web.allowsBackForwardNavigationGestures = false
        window.contentView = web
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        sessions.output = { [weak self] e, ack in self?.send(e, ack: ack) }
        voice.emit = { [weak self] e in self?.send(e) }
        web.loadFileURL(entry, allowingReadAccessTo: entry.deletingLastPathComponent())
    }

    func trusted(_ url: URL?) -> Bool {
        guard let url, url.isFileURL, url.query == nil,
              url.host == nil || url.host == "" || url.host == "localhost" else { return false }
        return url.standardizedFileURL == entry.standardizedFileURL
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard allowedInitialLoad, action.targetFrame?.isMainFrame == true, trusted(action.request.url) else {
            return .cancel
        }
        allowedInitialLoad = false
        return .allow
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        reels.stopExport()
        voice.stop()
        sessions.stopAll()
        fatalScreen("The desktop process stopped. Reopen Jarv to load your last saved data. Terminals have ended.")
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if !ready { fatalScreen("The desktop couldn’t load. Rebuild from the complete Jarv source folder.") }
    }

    func send(_ event: Payload, ack: ((Bool) -> Void)? = nil) {
        guard ready else { ack?(false); return }
        web.callAsyncJavaScript("return await window.jarvEvent(e)", arguments: ["e": event], in: nil, in: .page) { result in
            if case .success = result { ack?(true) } else { ack?(false) }
        }
    }

    private func fatalScreen(_ message: String) {
        #if JARV_SMOKE
        print("error: \(message)")
        exit(1)
        #else
        quitState = .forced
        let alert = NSAlert()
        alert.messageText = "Could not open Jarv"
        alert.informativeText = message
        alert.runModal()
        NSApp.terminate(nil)
        #endif
    }

    func applicationDidResignActive(_ notification: Notification) {
        voice.stop()
        send(["kind": "blur"])
        send(["kind": "focus", "on": false])
    }

    func applicationDidBecomeActive(_ notification: Notification) {
        send(["kind": "focus", "on": window?.isMiniaturized == false])
    }

    func windowDidDeminiaturize(_ notification: Notification) {
        send(["kind": "focus", "on": NSApp.isActive])
    }

    func windowWillMiniaturize(_ notification: Notification) {
        voice.stop()
        send(["kind": "blur"])
        send(["kind": "focus", "on": false])
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }

    private func mediaBlocksQuit() -> Bool {
        if PhotoPrompt.busy {
            send(["kind": "error", "message": "Finish the current image request before quitting."])
            return true
        }
        if reels.exporting {
            send(["kind": "error", "message": "Finish or cancel the MP4 export before quitting."])
            return true
        }
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if quitState == .forced { return .terminateNow }
        // Check even on reentry from terminate() after the final flush.
        if mediaBlocksQuit() {
            if quitState == .approved { quitState = .idle }
            return .terminateCancel
        }
        if quitState == .approved || !ready { return .terminateNow }
        guard !quitCheck else { return .terminateCancel }
        quitState = .checking
        voice.stop()
        send(["kind": "blur"])
        if sessions.count > 0 && !confirmQuit("Quit and end \(sessions.count) active sessions?",
                         "Minimize Jarv to keep your processes running. Terminal screens are not saved.") {
            if quitState == .checking { quitState = .idle }
            return .terminateCancel
        }
        web.callAsyncJavaScript("return await window.jarvFlush()", arguments: [:], in: nil, in: .page) { [weak self] result in
            guard let self else { return }
            defer { if self.quitState == .checking { self.quitState = .idle } }
            guard self.quitState == .checking, !self.mediaBlocksQuit() else { return }
            var saved = false
            if case .success(let value) = result { saved = (value as? Bool) == true }
            if saved || self.confirmQuit("Quit without saving all edits?", "Cancel to save edited photos as PNGs in Creator Studio or export recent changes from Data and backup.") {
                // The modal alert can run the main loop while awaiting a decision.
                guard self.quitState == .checking, !self.mediaBlocksQuit() else { return }
                self.quitState = .approved
                sender.terminate(nil)
            }
        }
        return .terminateCancel
    }

    private func confirmQuit(_ message: String, _ details: String) -> Bool {
        let alert = NSAlert()
        alert.messageText = message
        alert.informativeText = details
        alert.addButton(withTitle: "Cancel")
        alert.addButton(withTitle: "Quit")
        return alert.runModal() == .alertSecondButtonReturn
    }

    func applicationWillTerminate(_ notification: Notification) {
        importer.cancel()
        github.cancelAll()
        voice.stop()
        sessions.stopAll()
    }

    private func bringForward() {
        NSApp.activate(ignoringOtherApps: true)
        if window?.isMiniaturized == true { window?.deminiaturize(nil) }
        window?.makeKeyAndOrderFront(nil)
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        guard urls.count == 1, let view = DesktopView(url: urls[0]) else { return }
        openView(view)
    }

    private func openView(_ view: DesktopView) {
        bringForward()
        guard !quitCheck, NSApp.modalWindow == nil else { return }
        if ready { send(["kind": "view", "view": view.rawValue]) }
        else { pendingView = view }
    }

    func applicationDockMenu(_ sender: NSApplication) -> NSMenu? {
        let menu = NSMenu()
        for view in DesktopView.allCases {
            let item = menu.addItem(withTitle: view.name, action: #selector(chooseView(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = view.rawValue
        }
        return menu
    }

    @objc private func chooseView(_ item: NSMenuItem) {
        if let value = item.representedObject as? String, let view = DesktopView(rawValue: value) {
            openView(view)
        }
    }

    @objc func revealShortcuts(_ sender: Any?) {
        let helpers = Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers")
        NSWorkspace.shared.activateFileViewerSelecting(DesktopView.allCases.map {
            helpers.appendingPathComponent($0.name + ".app")
        })
    }

    // A deliberate click reveals the app. It does not start the microphone.
    @objc private func summonJarvis(_ sender: Any?) {
        bringForward()
        guard ready, !quitCheck, NSApp.modalWindow == nil else { return }
        send(["kind": "summon"])
    }

    @objc private func toggleShortcut(_ item: NSMenuItem) {
        let visible = shortcut == nil
        UserDefaults.standard.set(!visible, forKey: "hideJarvisShortcut")
        showShortcut(visible, item: item)
    }

    private func showShortcut(_ visible: Bool, item: NSMenuItem) {
        item.state = visible ? .on : .off
        if visible && shortcut == nil {
            let handle = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
            let symbol = NSImage(systemSymbolName: "waveform.circle", accessibilityDescription: "Show Jarvis")
            symbol?.isTemplate = true
            handle.button?.image = symbol
            handle.button?.toolTip = "Show Jarvis"
            handle.button?.target = self
            handle.button?.action = #selector(summonJarvis(_:))
            shortcut = handle
        } else if !visible, let existing = shortcut {
            NSStatusBar.system.removeStatusItem(existing)
            shortcut = nil
        }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
                                             didReceive response: UNNotificationResponse,
                                             withCompletionHandler completionHandler: @escaping () -> Void) {
        let id = response.notification.request.identifier
        DispatchQueue.main.async { [weak self] in
            defer { completionHandler() }
            guard let self else { return }
            self.bringForward()
            let event: Payload = id.hasPrefix("agent.")
                ? ["kind": "agent", "ref": id]
                : ["kind": "notify", "brief": id == "brief", "ref": id]
            if self.ready { self.send(event) } else { self.notification = event }
        }
    }

    // Reminders stay quiet while Jarv is in front. Agent alerts are only sent when you step away.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
                                             willPresent notification: UNNotification,
                                             withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler(notification.request.identifier.hasPrefix("agent.") ? [.banner, .list, .sound] : [])
    }

    private func makeMenus() {
        let bar = NSMenu()
        func submenu(_ name: String) -> NSMenu {
            let item = bar.addItem(withTitle: name, action: nil, keyEquivalent: "")
            let sub = NSMenu(title: name)
            item.submenu = sub
            return sub
        }
        let app = submenu("Jarv")
        app.addItem(withTitle: "About Jarv", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        #if !JARV_SMOKE
        let shortcutItem = app.addItem(withTitle: "Show Jarvis in Menu Bar", action: #selector(toggleShortcut(_:)), keyEquivalent: "")
        shortcutItem.target = self
        showShortcut(!UserDefaults.standard.bool(forKey: "hideJarvisShortcut"), item: shortcutItem)
        app.addItem(withTitle: "Show App Shortcuts", action: #selector(revealShortcuts(_:)), keyEquivalent: "").target = self
        app.addItem(.separator())
        #endif
        app.addItem(withTitle: "Hide Jarv", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "Quit Jarv", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let edit = submenu("Edit")
        for (label, command, key) in [("Undo", "undo:", "z"), ("Redo", "redo:", "Z"),
                                      ("Cut", "cut:", "x"), ("Copy", "copy:", "c"),
                                      ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")] {
            edit.addItem(withTitle: label, action: Selector(command), keyEquivalent: key)
        }
        let windows = submenu("Window")
        windows.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        let item = windows.addItem(withTitle: "Toggle Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        item.keyEquivalentModifierMask = [.command, .control]
        NSApp.mainMenu = bar
        NSApp.windowsMenu = windows
    }
}
