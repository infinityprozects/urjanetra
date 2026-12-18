import Foundation
import ImageIO
import Vision

let data = FileHandle.standardInput.readDataToEndOfFile()
guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
    exit(1)
}

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = ["en-US"]
try VNImageRequestHandler(cgImage: image).perform([request])
let rows = request.results ?? []
// Merge fragments on the same line so short bill labels and values stay together.
var lines: [(Double, [(Double, String)])] = []
for row in rows {
    guard let recognized = row.topCandidates(1).first else { continue }
    let y = Double(row.boundingBox.midY)
    let fragment = (Double(row.boundingBox.minX), recognized.string)
    if let index = lines.firstIndex(where: { abs($0.0 - y) < 0.012 }) {
        lines[index].1.append(fragment)
    } else {
        lines.append((y, [fragment]))
    }
}
for (_, fragments) in lines.sorted(by: { $0.0 > $1.0 }) {
    print(fragments.sorted(by: { $0.0 < $1.0 }).map { $0.1 }.joined(separator: " "))
}
