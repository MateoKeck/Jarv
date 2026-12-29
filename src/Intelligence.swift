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

    // A separate session gets only the text the creator reviewed. It has
    // neither tools nor access to assistant history, media or publishing.
    static func caption(_ m: Payload) async throws -> String {
        #if canImport(FoundationModels)
        if #available(macOS 26.0, *), ready {
            let request = try m.string("text", limit: 4000)
            let session = LanguageModelSession(instructions: """
                Write a short personal social media caption based on the user's text. \
                Describe only details the user provides. Do not invent names, locations, \
                dates, experiences or claims about posted content. Respect the user's \
                tone. Return just the suggested caption. You have no tools.
                """)
            let response = try await session.respond(to: request)
            let result = response.content.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !result.isEmpty, result.utf16.count <= 3500 else {
                throw Problem("The model didn’t return a usable caption. Ask for a shorter draft.")
            }
            return result
        }
        #endif
        throw Problem("Apple Intelligence is unavailable. You can still copy the request and paste a suggestion.")
    }
}
