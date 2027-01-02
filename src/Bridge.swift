import AppKit
import WebKit

extension Desktop: WKScriptMessageHandlerWithReply {
    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard message.webView === web, message.frameInfo.isMainFrame,
              trusted(message.frameInfo.request.url),
              let m = message.body as? Payload else { return (nil, "Untrusted request.") }
        do { return (try await command(m), nil) }
        catch { return (nil, error.localizedDescription) }
    }

    private func command(_ m: Payload) async throws -> Any {
        let name = try m.string("cmd")
        switch name {
        case "boot":
            var state = try files.boot()
            if let view = pendingView {
                state["openView"] = view.rawValue
                pendingView = nil
            }
            return state
        case "ready":
            ready = true
            if let view = pendingView {
                pendingView = nil
                send(["kind": "view", "view": view.rawValue])
            }
            #if JARV_SMOKE
            checkUI()
            return ["intelligence": false, "calendar": false, "alerts": false,
                    "agentAlerts": ["enabled": false, "sound": true] as Payload, "active": true]
            #else
            let alerts = await planner.alertsOn()
            // Terminals end with the app, so alerts from an earlier run are stale.
            await planner.removeAgentNotices()
            let agentAlerts = await planner.agentAlertsState()
            if let event = notification {
                notification = nil
                DispatchQueue.main.async { self.send(event) }
            }
            return ["intelligence": Intelligence.ready, "calendar": planner.calendarOn, "alerts": alerts,
                    "agentAlerts": agentAlerts, "active": NSApp.isActive]
            #endif
        case "save": try files.save(m.string("data", limit: Files.limit))
        case "export": return try files.export(m.string("type"), data: m.string("data", limit: Files.limit))
        case "choose": return try files.chooseJSON()
        case "zip": return try await importer.read(resources)
        case "marketGet": return try await feeds.get(m)
        case "reel":
            if quitCheck && (m["verb"] as? String) == "save" {
                throw Problem("Cancel quitting before starting an MP4 export.")
            }
            return try await reels.call(m)
        case "photoOpen": return try PhotoEditor.choose()
        case "photoSave": return try PhotoEditor.save(m)
        case "photoPrompt":
            guard !quitCheck else { throw Problem("Cancel quitting before starting a paid photo edit.") }
            return try await PhotoPrompt.edit(m)
        case "marketKey": return try feeds.key(m.string("action"))
        case "copy":
            let text = try m.string("text", limit: 2 * 1024 * 1024)
            let board = NSPasteboard.general
            board.clearContents()
            guard board.setString(text, forType: .string) else { throw Problem("Could not copy the selection.") }
        case "full": window.toggleFullScreen(nil)
        case "shortcuts": revealShortcuts(nil)
        case "link": try openLink(m.string("target"))
        case "catalog":
            files.detect()
            return files.binaries
        case "binary": try files.chooseBinary(m.string("kind"))
        case "finder":
            let path = try files.folder(m.id("project"))
            NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: path)])
        case "folder", "forget":
            let id = try m.id("project")
            try sessions.requireIdle(id)
            if name == "folder" { return try files.chooseFolder(id) }
            try files.forget(id)
            github.cancel(id)
        case "linkRepo":
            let id = try m.id("project")
            let repo = try m.string("repo", limit: 140)
            try files.setRepository(repo, for: id)
            github.cancel(id)
        case "pulls", "openPull":
            let id = try m.id("project")
            let repo = try GitHubRepo(m.string("repo", limit: 140))
            guard files.paths.repositories?[id] == repo.fullName else {
                throw Problem("Link this workspace to a GitHub repository first.")
            }
            if name == "pulls" {
                var after: String?
                if m["after"] != nil { after = try m.string("after", limit: 1024) }
                return try await github.load(id, repo: repo, expanded: m["expanded"] as? Bool == true, after: after)
            }
            guard let number = m["number"] as? Int, let url = repo.pull(number),
                  NSWorkspace.shared.open(url) else { throw Problem("Couldn’t open this pull request.") }
        case "start":
            guard ready else { throw Problem("Wait for the desktop to load.") }
            try sessions.start(m, files: files)
        case "stop": sessions.stop(try m.id())
        case "resize": try sessions.resize(m)
        case "input": try sessions.input(m)
        case "calendar": return try await planner.agenda(prompt: m["prompt"] as? Bool == true)
        case "calendarOff": planner.disconnectCalendar()
        case "alerts": return try await planner.alerts(m["enabled"] as? Bool == true)
        case "agentAlerts":
            return try await planner.agentAlerts(m["enabled"] as? Bool == true, sound: m["sound"] as? Bool != false)
        case "agentNotify": try await planner.notifyAgents(m)
        case "agentClear": try planner.clearAgents(m)
        case "agentBadge":
            let count = m["count"] as? Int ?? 0
            NSApp.dockTile.badgeLabel = count > 0 ? String(min(count, 99)) : nil
        case "schedule": try await planner.schedule(m)
        case "intelligence": return Intelligence.ready
        case "caption": return try await Intelligence.caption(m)
        case "answer": return try await Intelligence.answer(m)
        case "daybook": return try await daybook.call(m)
        case "voices": return voice.voices()
        case "speak":
            let text = try m.string("text", limit: 1200)
            let choice = try m.string("voice", limit: 240)
            await voice.speak(text, voice: choice)
        case "quiet": voice.quiet()
        case "listen":
            guard window.isVisible && !window.isMiniaturized else { throw Problem("Open Jarv to start listening.") }
            try await voice.listen(m.id())
        case "micOff": voice.micOff(try m.id())
        default: throw Problem("Unknown action.")
        }
        return true
    }

    private func openLink(_ key: String) throws {
        let address: String
        switch key {
        case "claude": address = "https://code.claude.com/docs/en/setup"
        case "codex": address = "https://developers.openai.com/codex/cli/"
        case "coderabbit": address = "https://docs.coderabbit.ai/cli"
        case "github": address = "https://cli.github.com/"
        case "ig": address = "https://business.facebook.com/"
        case "tt": address = "https://www.tiktok.com/tiktokstudio"
        case "daybook" where daybook.connected: address = Daybook.address
        default: throw Problem("That link is unavailable.")
        }
        guard let url = URL(string: address), NSWorkspace.shared.open(url) else {
            throw Problem("Unable to open this page.")
        }
    }
}
