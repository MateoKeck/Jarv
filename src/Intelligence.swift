import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

// This session has no tools. Command proposals go back to the editor.
@MainActor
enum Intelligence {
    static var ready: Bool {
        #if canImport(FoundationModels)
        if #available(macOS 26.0, *), case .available = SystemLanguageModel.default.availability {
            return true
        }
        #endif
        return false
    }

    static func answer(_ m: Payload) async throws -> String {
        #if canImport(FoundationModels)
        if #available(macOS 26.0, *), ready {
            let question = try m.string("text", limit: 4000)
            var context = ""
            for turn in ((m["history"] as? [Payload]) ?? []).suffix(2) {
                let q = try turn.string("question", limit: 900)
                let a = try turn.string("answer", limit: 950)
                context += "User: \(q)\nAssistant: \(a)\n"
            }
            let session = LanguageModelSession(instructions: """
                You are Jarvis, a concise personal assistant. You have no access to live data, \
                files, personal records, accounts or tools. Never claim you took an action. \
                If the user's request fits a shortcut, respond on one line with COMMAND: \
                followed by a suggested command for the user to review. Available commands are \
                daily brief, weekly review, fitness brief, agent status, agenda, open planner, \
                remind me to <task> tomorrow at <time>, remember <text>, recall <search>, \
                journal <entry>, ask both agents to <prompt>, and start a 25 minute timer. \
                Otherwise answer the question directly. If you cannot answer, say so.
                """)
            let reply = try await session.respond(to: context + "User: " + question)
            return String(reply.content.prefix(5000))
        }
        #endif
        throw Problem("The on-device model is unavailable. Try a command or connect Daybook.")
    }
}
