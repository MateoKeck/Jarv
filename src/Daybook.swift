import Foundation

private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@MainActor
final class Daybook {
    static let address = "http://127.0.0.1:8765/"
    private(set) var connected = false
    private var busy = false
    private var generation = 0

    func call(_ m: Payload) async throws -> Payload {
        let type = try m.string("type")
        if type == "off" {
            generation += 1
            connected = false
            return [:]
        }
        guard !busy else { throw Problem("Waiting for Daybook. Check its window before trying again.") }
        let path: String
        switch type {
        case "status": path = "api/status"
        case "send": path = "api/agent/turn"
        case "health": path = "api/fitness/brief"
        default: throw Problem("Unknown Daybook action.")
        }
        guard type == "status" || connected else { throw Problem("Connect Daybook in Jarvis first.") }
        let token = generation
        var request = URLRequest(url: URL(string: Self.address + path)!)
        request.timeoutInterval = type == "send" ? 150 : 12
        if type == "send" {
            let text = try m.string("text", limit: 4000)
            guard !text.isEmpty else { throw Problem("Enter a message first.") }
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: ["session_id": "main", "text": text])
        }
        busy = true
        defer { busy = false }
        let data: Data
        do { data = try await Self.fetch(request) }
        catch { throw Problem("Daybook did not return a usable response. Check the local service on port 8765.") }
        guard token == generation else { throw Problem("Daybook disconnected.") }
        guard let obj = try JSONSerialization.jsonObject(with: data) as? Payload else {
            throw Problem("Unexpected Daybook response.")
        }
        if type == "status" {
            guard let assistant = obj["assistant"] as? Payload, obj["connections"] != nil else {
                throw Problem("Jarv did not recognize the service at this address.")
            }
            connected = true
            return ["model": assistant["enabled"] as? Bool == true]
        }
        guard let spoken = obj["spoken"] as? String else { throw Problem("Check the reply in Daybook.") }
        return ["spoken": String(spoken.prefix(1600))]
    }

    nonisolated private static func fetch(_ request: URLRequest) async throws -> Data {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.urlCredentialStorage = nil
        config.httpShouldSetCookies = false
        config.connectionProxyDictionary = [:]
        config.timeoutIntervalForResource = request.timeoutInterval
        let session = URLSession(configuration: config, delegate: NoRedirects(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        let (bytes, response) = try await session.bytes(for: request)
        let limit = 2 * 1024 * 1024
        guard let http = response as? HTTPURLResponse, http.url == request.url, http.statusCode == 200,
              http.mimeType == "application/json", http.expectedContentLength <= Int64(limit) else {
            throw Problem("Unexpected Daybook response.")
        }
        var data = Data()
        for try await byte in bytes {
            if data.count >= limit { throw Problem("Response too large.") }
            data.append(byte)
        }
        return data
    }
}
