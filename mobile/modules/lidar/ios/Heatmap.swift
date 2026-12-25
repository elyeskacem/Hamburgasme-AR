import CoreVideo
import UIKit

/// Turns a depth map into a picture: red is near, blue is far.
enum Heatmap {
  /// The sensor reaches about five metres.
  private static let maxDistance: Float = 5

  /// One RGBA colour for each of 256 distances.
  private static let palette: [UInt32] = (0..<256).map { step in
    let hue = CGFloat(step) / 255 * 0.66
    var red: CGFloat = 0
    var green: CGFloat = 0
    var blue: CGFloat = 0
    var alpha: CGFloat = 0
    UIColor(hue: hue, saturation: 1, brightness: 1, alpha: 1)
      .getRed(&red, green: &green, blue: &blue, alpha: &alpha)
    let r = UInt32(max(0, min(1, red)) * 255)
    let g = UInt32(max(0, min(1, green)) * 255)
    let b = UInt32(max(0, min(1, blue)) * 255)
    return r | (g << 8) | (b << 16) | (255 << 24)
  }

  static func image(from depthMap: CVPixelBuffer) -> UIImage? {
    CVPixelBufferLockBaseAddress(depthMap, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(depthMap, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(depthMap) else { return nil }

    let width = CVPixelBufferGetWidth(depthMap)
    let height = CVPixelBufferGetHeight(depthMap)
    let stride = CVPixelBufferGetBytesPerRow(depthMap)

    var pixels = [UInt32](repeating: 0, count: width * height)
    for y in 0..<height {
      let row = (base + y * stride).assumingMemoryBound(to: Float32.self)
      for x in 0..<width where row[x].isFinite {
        let ratio = max(0, min(1, row[x] / maxDistance))
        pixels[y * width + x] = palette[Int(ratio * 255)]
      }
    }

    let data = pixels.withUnsafeBufferPointer { Data(buffer: $0) }
    guard let provider = CGDataProvider(data: data as CFData),
      let picture = CGImage(
        width: width,
        height: height,
        bitsPerComponent: 8,
        bitsPerPixel: 32,
        bytesPerRow: width * 4,
        space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
        provider: provider,
        decode: nil,
        shouldInterpolate: true,
        intent: .defaultIntent
      )
    else { return nil }

    // The sensor is mounted sideways; turn the picture for portrait.
    return UIImage(cgImage: picture, scale: 1, orientation: .right)
  }
}
