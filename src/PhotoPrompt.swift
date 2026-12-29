import AppKit
import ImageIO
import UniformTypeIdentifiers

// Optional and opt-in at the point of use. No key or network error body
// crosses the WebKit bridge. Confirmation is native and per request.
@MainActor
enum PhotoPrompt {
    static let model = "gpt-image-2.5-sunburst"
    private(set) static var busy = false

    static func edit(_ m: Payload) async throws -> String {
        guard !busy else { throw Problem("Finish the current photo request first.") }
        busy = true
        defer { busy = false }
        let prompt = try m.string("prompt", limit: 600).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !prompt.isEmpty else { throw Problem("Describe the edit first.") }
        let image = try PhotoEditor.png(m)
        var mask: Data?
        if m["mask"] != nil { mask = try PhotoEditor.png(m, "mask") }

        let alert = NSAlert()
        alert.messageText = "Send one paid image edit to OpenAI?"
        alert.informativeText = """
            Uploads the entire current photo\(mask == nil ? "" : " and your selection mask") plus the prompt below. \
            Your OpenAI API project is billed for one \(model) request at medium quality. \
            The key is used once and is never saved by Jarv.
            \n\(prompt)
            """
        guard let preview = NSImage(data: image) else { throw Problem("Unable to preview the photo.") }
        alert.icon = preview
        let key = NSSecureTextField(frame: NSRect(x: 0, y: 0, width: 312, height: 27))
        key.placeholderString = "OpenAI API key"
        alert.accessoryView = key
        alert.addButton(withTitle: "Cancel")
        alert.addButton(withTitle: "Send once")
        alert.window.initialFirstResponder = key
        guard alert.runModal() == .alertSecondButtonReturn else { return "" }
        let token = key.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        key.stringValue = ""
        guard token.range(of: #"\A[A-Za-z0-9_-]{12,512}\z"#, options: .regularExpression) != nil else {
            throw Problem("The key format is invalid. Nothing was sent.")
        }

        let req = request(image: image, mask: mask, prompt: prompt, key: token)
        let response = try await DirectHTTPS.fetch(req, limit: 40_000_000)
        guard let json = (try? JSONSerialization.jsonObject(with: response)) as? Payload,
              let output = json["data"] as? [Payload], output.count == 1,
              let encoded = output[0]["b64_json"] as? String,
              let raw = Data(base64Encoded: encoded),
              let source = CGImageSourceCreateWithData(raw as CFData, nil) else {
            throw Problem("No usable image came back. Check the provider before retrying.")
        }
        return try PhotoEditor.bitmap(source).base64EncodedString()
    }

    static func request(image: Data, mask: Data?, prompt: String, key: String) -> URLRequest {
        let boundary = "jarv-\(UUID().uuidString)"
        var body = Data()
        func field(_ name: String, _ text: String) {
            body.append(contentsOf: "--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(text)\r\n".utf8)
        }
        func file(_ name: String, _ data: Data) {
            // Never use an original path or filename in multipart data.
            body.append(contentsOf: "--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"; filename=\"preview.png\"\r\nContent-Type: image/png\r\n\r\n".utf8)
            body.append(data)
            body.append(contentsOf: "\r\n".utf8)
        }
        field("model", model)
        field("n", "1")
        field("quality", "medium")
        field("size", "auto")
        field("output_format", "png")
        field("prompt", prompt)
        file("image[]", image)
        if let mask { file("mask", mask) }
        body.append(contentsOf: "--\(boundary)--\r\n".utf8)

        var req = URLRequest(url: URL(string: "https://api.openai.com/v1/images/edits")!, timeoutInterval: 360)
        req.httpMethod = "POST"
        req.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        req.httpBody = body
        return req
    }
}
