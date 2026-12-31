import AppKit
import ImageIO
import UniformTypeIdentifiers

// Optional and opt-in at the point of use. No key or network error body
// crosses the WebKit bridge. Confirmation is native and per request.
@MainActor
enum PhotoPrompt {
    static let model = "gpt-image-2.5-sunburst"
    static let textModel = "gpt-6.2-sol"
    // Portrait 4:5, square and 9:16. Each edge is a multiple of 16.
    static let sizes = ["1088x1360", "1024x1024", "1152x2048"]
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
        guard let preview = NSImage(data: image) else { throw Problem("Unable to preview the photo.") }
        guard let token = try OpenAIKey.confirm(
            title: "Send one paid image edit to OpenAI?",
            detail: "Uploads the entire current photo\(mask == nil ? "" : " and your selection mask") plus the prompt below. "
                + "Your OpenAI API project is billed for one \(model) request at medium quality.\n\n\(prompt)",
            icon: preview, action: "Send once") else { return "" }
        let response = try await DirectHTTPS.fetch(request(image: image, mask: mask, prompt: prompt, key: token),
                                                   limit: 40_000_000)
        return try picture(response)
    }

    // A new photo from a description. Optional reference photos go to the
    // edits endpoint, where every input image serves as a reference.
    static func generate(_ m: Payload) async throws -> String {
        guard !busy else { throw Problem("Finish the current image request first.") }
        busy = true
        defer { busy = false }
        let prompt = try m.string("prompt", limit: 4000).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !prompt.isEmpty else { throw Problem("Describe the shot first.") }
        let size = try m.string("size", limit: 20)
        guard sizes.contains(size) else { throw Problem("Choose a supported photo shape.") }
        var list: [Any] = []
        if let raw = m["refs"] {
            guard let items = raw as? [Any], items.count <= 3 else {
                throw Problem("Attach up to three reference photos.")
            }
            list = items
        }
        let refs = try list.map { item -> Data in
            guard let text = item as? String else { throw Problem("Invalid reference photo.") }
            return try PhotoEditor.png(["png": text])
        }
        let sent = refs.isEmpty
            ? "Sends the prompt below."
            : "Sends the prompt below and \(refs.count) reference photo\(refs.count == 1 ? "" : "s")."
        guard let token = try OpenAIKey.confirm(
            title: "Generate one paid photo with OpenAI?",
            detail: sent + " Your OpenAI API project is billed for one \(model) request at medium quality.\n\n\(prompt)",
            icon: refs.first.flatMap { NSImage(data: $0) }, action: "Generate once") else { return "" }
        let req = refs.isEmpty
            ? generation(prompt: prompt, size: size, key: token)
            : references(refs, prompt: prompt, size: size, key: token)
        let response = try await DirectHTTPS.fetch(req, limit: 40_000_000)
        return try picture(response)
    }

    // Screenshots of posts the user likes become proposed vibe notes. The
    // user reviews the text before anything is saved.
    static func learn(_ m: Payload) async throws -> String {
        guard !busy else { throw Problem("Finish the current image request first.") }
        busy = true
        defer { busy = false }
        let prompt = try m.string("prompt", limit: 4000).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !prompt.isEmpty else { throw Problem("Write the request first.") }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.jpeg, .png, .heic, .heif, .webP]
        panel.allowsMultipleSelection = true
        panel.title = "Select up to 8 screenshots of posts you like"
        guard panel.runModal() == .OK, !panel.urls.isEmpty else { return "" }
        guard panel.urls.count <= 8 else { throw Problem("Choose up to 8 screenshots. Nothing was sent.") }
        let shots = try panel.urls.map { try screenshot($0) }
        let count = shots.count
        guard let token = try OpenAIKey.confirm(
            title: "Send \(count) screenshot\(count == 1 ? "" : "s") to OpenAI?",
            detail: "Uploads the selected images, resized to 1024 pixels without location data, plus the request below. "
                + "Your OpenAI API project is billed for one \(textModel) request. You review the notes before saving.\n\n\(prompt)",
            icon: NSImage(data: shots[0]), action: "Send once") else { return "" }
        let response = try await DirectHTTPS.fetch(learning(shots, prompt: prompt, key: token), limit: 2_000_000)
        guard let json = (try? JSONSerialization.jsonObject(with: response)) as? Payload,
              let output = json["output"] as? [Payload] else {
            throw Problem("No usable notes came back. Check the provider before retrying.")
        }
        var parts: [String] = []
        for item in output where (item["type"] as? String) == "message" {
            for piece in (item["content"] as? [Payload]) ?? [] where (piece["type"] as? String) == "output_text" {
                if let words = piece["text"] as? String { parts.append(words) }
            }
        }
        let text = parts.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { throw Problem("No usable notes came back. Check the provider before retrying.") }
        return String(text.prefix(4000))
    }

    static func screenshot(_ url: URL) throws -> Data {
        let values = try url.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey])
        guard values.isRegularFile == true, let n = values.fileSize, (1...75_000_000).contains(n),
              let source = CGImageSourceCreateWithURL(url as CFURL, nil) else {
            throw Problem("Choose readable images up to 75 MB. Nothing was sent.")
        }
        return try PhotoEditor.bitmap(source, maxSide: 1024, jpeg: true)
    }

    static func picture(_ response: Data) throws -> String {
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
        var files = [("image[]", image)]
        if let mask { files.append(("mask", mask)) }
        return multipart(fields(size: "auto", prompt: prompt), files, key: key)
    }

    static func references(_ images: [Data], prompt: String, size: String, key: String) -> URLRequest {
        multipart(fields(size: size, prompt: prompt), images.map { ("image[]", $0) }, key: key)
    }

    static func generation(prompt: String, size: String, key: String) -> URLRequest {
        let body: Payload = ["model": model, "prompt": prompt, "n": 1, "size": size,
                             "quality": "medium", "output_format": "png"]
        return json(body, to: "https://api.openai.com/v1/images/generations", key: key, timeout: 360)
    }

    static func learning(_ shots: [Data], prompt: String, key: String) -> URLRequest {
        var content: [Payload] = [["type": "input_text", "text": prompt]]
        for shot in shots {
            content.append(["type": "input_image", "image_url": "data:image/jpeg;base64," + shot.base64EncodedString()])
        }
        let message: Payload = ["role": "user", "content": content]
        let body: Payload = ["model": textModel, "store": false, "input": [message]]
        return json(body, to: "https://api.openai.com/v1/responses", key: key, timeout: 180)
    }

    private static func fields(size: String, prompt: String) -> [(String, String)] {
        [("model", model), ("n", "1"), ("quality", "medium"), ("size", size), ("output_format", "png"), ("prompt", prompt)]
    }

    private static func json(_ body: Payload, to address: String, key: String, timeout: TimeInterval) -> URLRequest {
        var req = URLRequest(url: URL(string: address)!, timeoutInterval: timeout)
        req.httpMethod = "POST"
        req.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        return req
    }

    private static func multipart(_ fields: [(String, String)], _ files: [(String, Data)], key: String) -> URLRequest {
        let boundary = "jarv-\(UUID().uuidString)"
        var body = Data()
        for (name, text) in fields {
            body.append(contentsOf: "--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(text)\r\n".utf8)
        }
        for (name, data) in files {
            // Never use an original path or filename in multipart data.
            body.append(contentsOf: "--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"; filename=\"preview.png\"\r\nContent-Type: image/png\r\n\r\n".utf8)
            body.append(data)
            body.append(contentsOf: "\r\n".utf8)
        }
        body.append(contentsOf: "--\(boundary)--\r\n".utf8)

        var req = URLRequest(url: URL(string: "https://api.openai.com/v1/images/edits")!, timeoutInterval: 360)
        req.httpMethod = "POST"
        req.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        req.httpBody = body
        return req
    }
}

// Every paid request gets its own native confirmation. A key kept for the
// session lives in memory only. Quitting or Forget key clears it.
@MainActor
enum OpenAIKey {
    private static var held: String?

    static func confirm(title: String, detail: String, icon: NSImage?, action: String) throws -> String? {
        let alert = NSAlert()
        alert.messageText = title
        if let icon { alert.icon = icon }
        alert.addButton(withTitle: "Cancel")
        alert.addButton(withTitle: action)
        if let kept = held {
            alert.informativeText = detail + "\n\nUses the API key kept in memory until Jarv quits."
            alert.addButton(withTitle: "Forget key")
            let answer = alert.runModal()
            if answer == .alertThirdButtonReturn { held = nil }
            return answer == .alertSecondButtonReturn ? kept : nil
        }
        alert.informativeText = detail + "\n\nJarv never writes the key to disk."
        let field = NSSecureTextField(frame: NSRect(x: 0, y: 26, width: 312, height: 27))
        field.placeholderString = "OpenAI API key"
        let keep = NSButton(checkboxWithTitle: "Keep in memory until Jarv quits", target: nil, action: nil)
        keep.frame = NSRect(x: 0, y: 0, width: 312, height: 20)
        let box = NSView(frame: NSRect(x: 0, y: 0, width: 312, height: 53))
        box.addSubview(field)
        box.addSubview(keep)
        alert.accessoryView = box
        alert.window.initialFirstResponder = field
        let answer = alert.runModal()
        let token = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        field.stringValue = ""
        guard answer == .alertSecondButtonReturn else { return nil }
        guard token.range(of: #"\A[A-Za-z0-9_-]{12,512}\z"#, options: .regularExpression) != nil else {
            throw Problem("The key format is invalid. Nothing was sent.")
        }
        if keep.state == .on { held = token }
        return token
    }
}
