import AppKit
import Foundation
import WebKit
import AVFoundation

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
                    Task { @MainActor in
                        do {
                            try await self.checkReel()
                            print("Synthetic reel exported and verified.")
                            try self.checkPhoto()
                            print("Synthetic photo and request verified offline.")
                            exit(0)
                        } catch {
                            print("error: Media probe \(error.localizedDescription)")
                            exit(1)
                        }
                    }
                case .failure(let error):
                    print("error: \(error.localizedDescription)")
                    exit(1)
                }
            }
        }
    }

    // A 2 x 1 RGBA PNG with one opaque pixel, one transparent pixel and
    // a tEXt comment. All data is fabricated. Nothing is submitted.
    private func checkPhoto() throws {
        let input = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAFnRFWHRDb21tZW50AHN5bnRoZXRpYy1vbmx5n3EQYgAAAA9JREFUeJxj+M/A8J8BCAAM/AH/azqekwAAAABJRU5ErkJggg=="
        let comment = Data("synthetic-only".utf8)
        guard Data(base64Encoded: input)?.range(of: comment) != nil else {
            throw Problem("The synthetic PNG is missing its comment.")
        }
        let bitmap = try PhotoEditor.png(["png": input])
        guard bitmap.range(of: comment) == nil,
              let image = NSBitmapImageRep(data: bitmap), image.pixelsWide == 2, image.pixelsHigh == 1,
              image.colorAt(x: 0, y: 0)?.alphaComponent == 1,
              image.colorAt(x: 1, y: 0)?.alphaComponent == 0 else {
            throw Problem("Photo conversion retained metadata or changed the mask.")
        }
        guard (try? PhotoEditor.png(["png": "invalid!"])) == nil else {
            throw Problem("Photo conversion accepted invalid data.")
        }
        let placeholder = "test-marker"
        for includeMask in [false, true] {
            let req = PhotoPrompt.request(image: bitmap, mask: includeMask ? bitmap : nil,
                                          prompt: "Test edit", key: placeholder)
            guard req.httpMethod == "POST", req.url?.absoluteString == "https://api.openai.com/v1/images/edits",
                  req.value(forHTTPHeaderField: "Authorization") == "Bearer " + placeholder,
                  let body = req.httpBody, body.range(of: Data(placeholder.utf8)) == nil,
                  body.range(of: bitmap) != nil else {
                throw Problem("Wrong destination, authentication or content for a photo edit.")
            }
            let fields = String(decoding: body, as: UTF8.self)
            guard fields.contains("name=\"image[]\"; filename=\"preview.png\""),
                  fields.contains("name=\"mask\"; filename=\"preview.png\"") == includeMask,
                  fields.contains(PhotoPrompt.model), fields.contains("Test edit") else {
                throw Problem("Missing or unexpected multipart field.")
            }
        }
        let made = PhotoPrompt.generation(prompt: "Test shot", size: "1088x1360", key: placeholder)
        guard made.url?.absoluteString == "https://api.openai.com/v1/images/generations",
              made.value(forHTTPHeaderField: "Authorization") == "Bearer " + placeholder,
              let madeBody = made.httpBody, madeBody.range(of: Data(placeholder.utf8)) == nil,
              let shot = (try? JSONSerialization.jsonObject(with: madeBody)) as? Payload,
              shot["model"] as? String == PhotoPrompt.model, shot["size"] as? String == "1088x1360",
              shot["prompt"] as? String == "Test shot" else {
            throw Problem("Wrong destination or content for a generated photo.")
        }
        let guided = PhotoPrompt.references([bitmap, bitmap], prompt: "Test shot", size: "1024x1024", key: placeholder)
        let guidedFields = String(decoding: guided.httpBody ?? Data(), as: UTF8.self)
        guard guided.url?.absoluteString == "https://api.openai.com/v1/images/edits",
              guidedFields.components(separatedBy: "name=\"image[]\"; filename=\"preview.png\"").count == 3,
              guidedFields.contains("1024x1024"), !guidedFields.contains("name=\"mask\""),
              !guidedFields.contains(placeholder) else {
            throw Problem("Wrong reference photos for a generated photo.")
        }
        let learn = PhotoPrompt.learning([bitmap], prompt: "Test vibe", key: placeholder)
        guard learn.url?.absoluteString == "https://api.openai.com/v1/responses",
              let learnBody = learn.httpBody, learnBody.range(of: Data(placeholder.utf8)) == nil,
              let notes = (try? JSONSerialization.jsonObject(with: learnBody)) as? Payload,
              notes["model"] as? String == PhotoPrompt.textModel, notes["store"] as? Bool == false,
              let input = notes["input"] as? [Payload], input.count == 1,
              let parts = input[0]["content"] as? [Payload], parts.count == 2,
              parts[1]["type"] as? String == "input_image" else {
            throw Problem("Wrong destination or content for vibe notes.")
        }
    }

    // Synthetic inputs: three seconds of landscape orange without a sound
    // track and two seconds of portrait blue with a silent mono AAC track.
    private func checkReel() async throws {
        let size = CGSize(width: 1920, height: 1080)
        let target = CGSize(width: 1080, height: 1920)
        let rotated = CGAffineTransform(a: 0, b: 1, c: -1, d: 0, tx: 0, ty: 0)
        let frame = try ReelEngine.framing(size, rotated, target, fill: true, position: 0.5)
        guard CGRect(origin: .zero, size: size).applying(frame) == CGRect(origin: .zero, size: target)
        else { throw Problem("Portrait transform lost the frame.") }
        let names = ["orange.mp4", "blue.mp4"]
        let sources = try await reels.link(names.map { resources.appendingPathComponent($0) })
        guard sources.count == 2 else { throw Problem("Missing synthetic media.") }
        let clips: [Payload] = try sources.map { row in
            ["handle": try row.string("handle"), "start": 100, "end": 600, "pos": 50]
        }
        let (movie, cuts) = try await reels.assemble(["fill": true, "mute": false, "clips": clips])
        let url = files.root.appendingPathComponent("output.mp4")
        guard try await reels.render(movie, cuts, url) else { throw Problem("Export was cancelled.") }
        let asset = try ReelFile(url).asset()
        let audio = try await asset.loadTracks(withMediaType: .audio)
        let duration = try await asset.load(.duration)
        guard let track = try await asset.loadTracks(withMediaType: .video).first,
              audio.count == 1, abs(duration.seconds - 1) < 0.10 else {
            throw Problem("Expected video, audio and a one second reel.")
        }
        let outputSize = try await track.load(.naturalSize)
        guard outputSize == target else { throw Problem("Exported dimensions were \(outputSize).") }
        let decoder = AVAssetImageGenerator(asset: asset)
        decoder.maximumSize = CGSize(width: 64, height: 64)
        decoder.requestedTimeToleranceBefore = CMTime(value: 1, timescale: 20)
        decoder.requestedTimeToleranceAfter = decoder.requestedTimeToleranceBefore
        for (i, mark) in [0.25, 0.75].enumerated() {
            let shot = try await decoder.image(at: CMTime(seconds: mark, preferredTimescale: 600))
            let bmp = NSBitmapImageRep(cgImage: shot.image)
            guard abs(shot.actualTime.seconds - mark) < 0.07,
                  let color = bmp.colorAt(x: bmp.pixelsWide / 2, y: bmp.pixelsHigh / 2)?.usingColorSpace(.sRGB) else {
                throw Problem("Could not decode frame at \(mark).")
            }
            // Allow YUV and color-profile variation, while rejecting a repeated,
            // blank or swapped frame on either side of the cut.
            let rgb: [CGFloat] = i == 0 ? [0.98, 0.42, 0.31] : [0.31, 0.42, 0.98]
            guard abs(color.redComponent - rgb[0]) < 0.20,
                  abs(color.greenComponent - rgb[1]) < 0.20,
                  abs(color.blueComponent - rgb[2]) < 0.20 else {
                throw Problem("Wrong clip at \(mark) seconds.")
            }
        }
        let original = try Data(contentsOf: url)
        var rejected = false
        do { _ = try await reels.render(movie, cuts, url) }
        catch { rejected = true }
        guard rejected, try Data(contentsOf: url) == original else { throw Problem("An export replaced a file.") }
        let (silent, _) = try await reels.assemble(["fill": false, "mute": true, "clips": clips])
        let mutedTracks = try await silent.loadTracks(withMediaType: .audio)
        guard mutedTracks.isEmpty else { throw Problem("Mute left an audio track.") }
    }
}
