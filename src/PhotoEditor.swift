import AppKit
import ImageIO
import UniformTypeIdentifiers

@MainActor
enum PhotoEditor {
    static let side = 2048

    static func choose() throws -> Payload {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.jpeg, .png, .heic, .heif, .webP]
        panel.title = "Select a local photo"
        guard panel.runModal() == .OK, let url = panel.url else { return [:] }
        let values = try url.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey])
        guard values.isRegularFile == true, let n = values.fileSize, (1...75_000_000).contains(n),
              let source = CGImageSourceCreateWithURL(url as CFURL, nil) else {
            throw Problem("Choose a readable photo up to 75 MB.")
        }
        // Bake orientation into a new bitmap. Never copy EXIF or GPS properties.
        let data = try bitmap(source)
        return ["name": url.lastPathComponent, "png": data.base64EncodedString()]
    }

    static func bitmap(_ source: CGImageSource, maxSide: Int = PhotoEditor.side, jpeg: Bool = false) throws -> Data {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: maxSide
        ]
        let format: NSBitmapImageRep.FileType = jpeg ? .jpeg : .png
        let properties: [NSBitmapImageRep.PropertyKey: Any] = jpeg ? [.compressionFactor: 0.82] : [:]
        guard let value = CGImageSourceGetType(source),
              let type = UTType(value as String), [UTType.jpeg, .png, .heic, .heif, .webP].contains(type),
              let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              cg.width > 0, cg.height > 0, cg.width <= maxSide, cg.height <= maxSide,
              let data = NSBitmapImageRep(cgImage: cg).representation(using: format, properties: properties),
              data.count <= 22_000_000 else { throw Problem("Couldn’t decode this photo. Try JPEG or PNG.") }
        return data
    }

    static func png(_ m: Payload, _ key: String = "png") throws -> Data {
        let text = try m.string(key, limit: 30_000_000)
        guard let data = Data(base64Encoded: text), data.count <= 22_000_000,
              let src = CGImageSourceCreateWithData(data as CFData, nil),
              let value = CGImageSourceGetType(src), (value as String) == UTType.png.identifier,
              let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any],
              let w = props[kCGImagePropertyPixelWidth] as? Int, (1...side).contains(w),
              let h = props[kCGImagePropertyPixelHeight] as? Int, (1...side).contains(h)
        else { throw Problem("Expected a PNG preview up to 2048 pixels per side.") }
        return try bitmap(src)
    }

    static func save(_ m: Payload) throws -> Bool {
        let data = try png(m)
        let panel = NSSavePanel()
        panel.nameFieldStringValue = "Edited.png"
        panel.allowedContentTypes = [.png]
        panel.message = "Choose a new name and a private folder. The original stays unchanged."
        guard panel.runModal() == .OK, let output = panel.url else { return false }
        try data.write(to: output, options: .withoutOverwriting)
        return true
    }
}
