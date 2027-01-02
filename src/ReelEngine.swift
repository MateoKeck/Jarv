import AppKit
import AVFoundation
import AVKit
import UniformTypeIdentifiers

// Only this process holds the paths. The JS/backup side knows display names,
// trim points and opaque handles issued by the file picker.
struct ReelFile {
    let url: URL
    let bytes: Int
    let changed: Date
    init(_ selected: URL) throws {
        let resolved = selected.resolvingSymlinksInPath()
        let info = try resolved.resourceValues(forKeys: [.isRegularFileKey, .contentModificationDateKey, .fileSizeKey])
        guard selected.isFileURL, info.isRegularFile == true,
              ["mov", "mp4", "m4v"].contains(resolved.pathExtension.lowercased()),
              let size = info.fileSize, size > 0, let date = info.contentModificationDate
        else { throw Problem("Choose a local MOV, MP4 or M4V recording.") }
        url = resolved
        bytes = size
        changed = date
    }
    func asset() throws -> AVURLAsset {
        let current = try ReelFile(URL(fileURLWithPath: url.path))
        guard current.url == url, current.bytes == bytes, current.changed == changed else {
            throw Problem("A video file changed. Relink it before rendering.")
        }
        return AVURLAsset(url: url, options: [
            AVURLAssetReferenceRestrictionsKey: AVAssetReferenceRestrictions.forbidAll.rawValue,
            AVURLAssetPreferPreciseDurationAndTimingKey: true
        ])
    }
}

@MainActor
final class ReelEngine: NSObject, NSWindowDelegate {
    private var files = [String: ReelFile]()
    private var window: NSWindow?
    private var operation: String?
    // Protect the assembly and save panel as well as the actual render.
    var exporting: Bool { operation == "save" || session != nil }
    private var session: AVAssetExportSession?
    private var cancelled = false

    func stopExport() {
        cancelled = true
        session?.cancelExport()
    }

    func call(_ m: Payload) async throws -> Any {
        let verb = try m.string("verb")
        if verb == "release" {
            for handle in (m["handles"] as? [String] ?? []) { files[handle] = nil }
            return true
        }
        if verb == "cancel" {
            stopExport()
            return true
        }
        guard operation == nil else { throw Problem("Finish the current reel operation first.") }
        operation = verb
        cancelled = false
        defer { operation = nil }
        switch verb {
        case "choose":
            let picker = NSOpenPanel()
            picker.title = "Select original recordings"
            picker.allowsMultipleSelection = true
            picker.allowedContentTypes = [.mpeg4Movie, .quickTimeMovie, UTType(filenameExtension: "m4v") ?? .movie]
            guard picker.runModal() == .OK else { return [Payload]() }
            return try await link(picker.urls)
        case "source":
            let file = try lookup(m)
            let source = try file.asset()
            preview(AVPlayerItem(asset: source), title: file.url.lastPathComponent)
        case "play", "save":
            let (movie, cuts) = try await assemble(m)
            if cancelled { return false }
            if verb == "play" {
                let item = AVPlayerItem(asset: movie)
                item.videoComposition = cuts
                preview(item, title: "Reel preview")
            } else {
                let picker = NSSavePanel()
                picker.allowedContentTypes = [.mpeg4Movie]
                picker.nameFieldStringValue = "Reel.mp4"
                picker.message = "Choose a new filename. Existing files will be left alone."
                guard picker.runModal() == .OK, !cancelled, let output = picker.url else { return false }
                return try await render(movie, cuts, output)
            }
        default: throw Problem("Unknown reel operation.")
        }
        return true
    }

    private func lookup(_ item: Payload) throws -> ReelFile {
        guard let file = files[try item.string("handle")] else {
            throw Problem("Relink the original recordings first.")
        }
        return file
    }

    func link(_ urls: [URL]) async throws -> [Payload] {
        guard urls.count <= 16, files.count + urls.count <= 256 else {
            throw Problem("Choose up to 16 videos at a time. Reopen Jarv to release other projects’ media.")
        }
        var result = [Payload]()
        var pending = [String: ReelFile]()
        for url in urls {
            let file = try ReelFile(url)
            let asset = try file.asset()
            guard let video = try await asset.loadTracks(withMediaType: .video).first else {
                throw Problem("A recording has no readable video.")
            }
            let range = try await video.load(.timeRange)
            let seconds = range.duration.seconds
            guard seconds.isFinite, seconds >= 0.1, seconds <= 86400 else { throw Problem("Unsupported clip length.") }
            let id = UUID().uuidString
            pending[id] = file
            let generator = AVAssetImageGenerator(asset: asset)
            generator.maximumSize = CGSize(width: 640, height: 640)
            generator.appliesPreferredTrackTransform = true
            var thumb = ""
            if let frame = try? await generator.image(at: range.start),
               let data = NSBitmapImageRep(cgImage: frame.image).representation(using: .jpeg, properties: [:]) {
                thumb = "data:image/jpeg;base64," + data.base64EncodedString()
            }
            result.append(["handle": id, "name": url.lastPathComponent, "size": file.bytes,
                           "ms": Int(floor(seconds * 1000)), "thumb": thumb])
        }
        files.merge(pending) { _, new in new }
        return result
    }

    // Normalize the bounding box after the source transform. This respects
    // portrait iPhone metadata, including rotations with nonzero origins.
    static func framing(_ natural: CGSize, _ transform: CGAffineTransform, _ output: CGSize,
                        fill: Bool, position: CGFloat) throws -> CGAffineTransform {
        let bounds = CGRect(origin: .zero, size: natural).applying(transform)
        guard bounds.width > 0, bounds.height > 0, bounds.width.isFinite, bounds.height.isFinite,
              bounds.minX.isFinite, bounds.minY.isFinite else { throw Problem("Invalid frame dimensions.") }
        let x = output.width / bounds.width, y = output.height / bounds.height
        let factor = fill ? max(x, y) : min(x, y)
        let dx = (output.width - bounds.width * factor) * (fill ? position : 0.5) - bounds.minX * factor
        let dy = (output.height - bounds.height * factor) * 0.5 - bounds.minY * factor
        return transform.concatenating(CGAffineTransform(scaleX: factor, y: factor))
            .concatenating(CGAffineTransform(translationX: dx, y: dy))
    }

    func assemble(_ recipe: Payload) async throws -> (AVMutableComposition, AVMutableVideoComposition) {
        guard let clips = recipe["clips"] as? [Payload], (1...16).contains(clips.count),
              let fill = recipe["fill"] as? Bool, let mute = recipe["mute"] as? Bool
        else { throw Problem("Choose one to sixteen cuts.") }
        let movie = AVMutableComposition()
        let comp = AVMutableVideoComposition()
        comp.frameDuration = CMTime(value: 1, timescale: 30)
        comp.renderSize = CGSize(width: 1080, height: 1920)
        guard let track = movie.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else {
            throw Problem("Couldn’t create a video track.")
        }
        var audio: AVMutableCompositionTrack?
        var instructions = [AVMutableVideoCompositionInstruction]()
        var at = CMTime.zero
        for clip in clips {
            guard let start = clip["start"] as? Int, let end = clip["end"] as? Int,
                  start >= 0, start < end, end <= 86400000, end - start >= 100,
                  let pos = clip["pos"] as? Int, (0...100).contains(pos)
            else { throw Problem("Check the cuts and framing.") }
            let asset = try lookup(clip).asset()
            guard let video = try await asset.loadTracks(withMediaType: .video).first else {
                throw Problem("Couldn’t read a video track.")
            }
            let (span, size, transform) = try await video.load(.timeRange, .naturalSize, .preferredTransform)
            let range = CMTimeRange(start: span.start + CMTime(value: Int64(start), timescale: 1000),
                                    duration: CMTime(value: Int64(end - start), timescale: 1000))
            guard range.end <= span.end, at + range.duration <= CMTime(value: 180, timescale: 1)
            else { throw Problem("Keep the reel under three minutes and each cut within its source.") }
            try track.insertTimeRange(range, of: video, at: at)
            if !mute, let sound = try await asset.loadTracks(withMediaType: .audio).first {
                let soundSpan = try await sound.load(.timeRange)
                let shared = CMTimeRangeGetIntersection(range, otherRange: soundSpan)
                if shared.isValid && shared.duration > .zero {
                    if audio == nil {
                        audio = movie.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid)
                    }
                    guard let audio else { throw Problem("Couldn’t create the audio track.") }
                    try audio.insertTimeRange(shared, of: sound, at: at + (shared.start - range.start))
                }
            }
            let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: track)
            let frame = try Self.framing(size, transform, comp.renderSize, fill: fill, position: CGFloat(pos) / 100)
            layer.setTransform(frame, at: at)
            let cut = AVMutableVideoCompositionInstruction()
            cut.timeRange = CMTimeRange(start: at, duration: range.duration)
            cut.layerInstructions = [layer]
            cut.backgroundColor = NSColor.black.cgColor
            instructions.append(cut)
            at = at + range.duration
        }
        comp.instructions = instructions
        return (movie, comp)
    }

    func render(_ movie: AVMutableComposition, _ cuts: AVMutableVideoComposition, _ output: URL) async throws -> Bool {
        let fs = FileManager.default
        guard !fs.fileExists(atPath: output.path) else { throw Problem("Use a new filename. No file was replaced.") }
        guard let task = AVAssetExportSession(asset: movie, presetName: AVAssetExportPresetHighestQuality),
              task.supportedFileTypes.contains(.mp4) else { throw Problem("This Mac can’t export that movie.") }
        let dir = try fs.url(for: .itemReplacementDirectory, in: .userDomainMask, appropriateFor: output, create: true)
        let temp = dir.appendingPathComponent("reel.mp4")
        defer {
            try? fs.removeItem(at: dir)
            session = nil
        }
        task.outputURL = temp
        task.outputFileType = .mp4
        task.videoComposition = cuts
        task.metadata = []
        task.shouldOptimizeForNetworkUse = true
        session = task
        await task.export()
        if cancelled || task.status == .cancelled { return false }
        guard task.status == .completed else {
            throw Problem("MP4 export failed. Check available space and the original files.")
        }
        try fs.moveItem(at: temp, to: output)
        return true
    }

    private func preview(_ item: AVPlayerItem, title: String) {
        window?.close()
        let player = AVPlayer(playerItem: item)
        let size = NSSize(width: 420, height: 660)
        let view = AVPlayerView(frame: NSRect(origin: .zero, size: size))
        view.player = player
        let win = NSWindow(contentRect: view.frame, styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        win.title = title
        win.contentView = view
        win.isReleasedWhenClosed = false
        win.delegate = self
        window = win
        win.center()
        win.makeKeyAndOrderFront(nil)
        player.play()
    }

    func windowWillClose(_ note: Notification) {
        (window?.contentView as? AVPlayerView)?.player?.pause()
        window = nil
    }
}
