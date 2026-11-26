// OCR a screenshot with Vision and emit JSON lines with pixel coordinates.
// Coordinates use a top-left origin in the source image's pixels.
import Foundation
import Vision
import ImageIO

struct Line: Codable {
    let text: String
    let confidence: Float
    let x: Double
    let y: Double
    let width: Double
    let height: Double
}

struct Output: Codable {
    let imageWidth: Int
    let imageHeight: Int
    let text: String
    let lines: [Line]
}

struct Failure: Codable {
    let error: String
}

func fail(_ message: String, code: Int32 = 1) -> Never {
    let data = (try? JSONEncoder().encode(Failure(error: message))) ?? Data("{\"error\":\"unknown\"}".utf8)
    FileHandle.standardError.write(data)
    FileHandle.standardError.write(Data("\n".utf8))
    exit(code)
}

let arguments = CommandLine.arguments
guard arguments.count >= 2 else {
    fail("usage: webot-ocr <image-path>")
}
let path = arguments[1]
let url = URL(fileURLWithPath: path)

guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
    fail("cannot load image: \(path)")
}

let width = Double(image.width)
let height = Double(image.height)

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = ["zh-Hans", "en-US"]
request.usesLanguageCorrection = true

do {
    try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
} catch {
    fail("vision failed: \(error)")
}

var lines: [Line] = []
for observation in request.results ?? [] {
    guard let candidate = observation.topCandidates(1).first else { continue }
    let box = observation.boundingBox
    let x = box.origin.x * width
    let y = (1.0 - box.origin.y - box.size.height) * height
    lines.append(Line(
        text: candidate.string,
        confidence: candidate.confidence,
        x: x,
        y: y,
        width: box.size.width * width,
        height: box.size.height * height
    ))
}

// Reading order: top to bottom, then left to right, tolerating small baseline drift.
lines.sort { lhs, rhs in
    if abs(lhs.y - rhs.y) > 6 { return lhs.y < rhs.y }
    return lhs.x < rhs.x
}

let output = Output(
    imageWidth: image.width,
    imageHeight: image.height,
    text: lines.map(\.text).joined(separator: "\n"),
    lines: lines
)

do {
    let data = try JSONEncoder().encode(output)
    FileHandle.standardOutput.write(data)
    FileHandle.standardOutput.write(Data("\n".utf8))
} catch {
    fail("encode failed: \(error)")
}
