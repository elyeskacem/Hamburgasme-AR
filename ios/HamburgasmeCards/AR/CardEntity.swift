import RealityKit
import UIKit

/// One card in the scene: a solid panel lying on the table, its size written on its edges.
/// Its own space is metres, x to the right, y up, z towards the reader, 0 on the table under its middle.
@MainActor
final class CardEntity {
    let root = Entity()

    private let body: ModelEntity
    private let picture: ModelEntity
    private let shadow: ModelEntity
    private let frame = OutlineEntity(colour: Palette.bun)
    private let edges = Entity()
    private var bars: [ModelEntity] = []
    private var labels: [CardSize.Side: LabelEntity] = [:]
    private var size: CardSize?

    init(kind: CardKind) {
        let side = kind == .menu ? UIColor(red: 0.23, green: 0.2, blue: 0.17, alpha: 1)
                                 : UIColor(red: 0.78, green: 0.46, blue: 0.09, alpha: 1)
        // The sides have their own tones, so that the thickness is easy to see.
        let tones: [CGFloat] = [1, 1.15, 0.75, 0.9, 0.6, 0.75]
        body = ModelEntity(
            mesh: .generateBox(width: 1, height: 1, depth: 1, splitFaces: true),
            materials: tones.map { UnlitMaterial(color: side.toned($0)) })
        picture = ModelEntity(mesh: .generatePlane(width: 1, depth: 1), materials: [Artwork.material(for: kind)])
        shadow = ModelEntity(mesh: .generatePlane(width: 1, depth: 1), materials: [Artwork.shadow])
        [shadow, body, picture, edges, frame.root].forEach { root.addChild($0) }
        for _ in 0..<9 {
            let bar = ModelEntity(mesh: Artwork.unitBox, materials: [UnlitMaterial(color: Palette.sauce)])
            bars.append(bar)
            edges.addChild(bar)
        }
        for side in CardSize.Side.allCases {
            let label = LabelEntity()
            labels[side] = label
            edges.addChild(label.root)
        }
        frame.root.isEnabled = false
    }

    func show(_ size: CardSize) {
        guard size != self.size else { return }
        self.size = size
        let m = size.metres
        body.scale = m
        body.position.y = m.y / 2
        picture.scale = [m.x, 1, m.z]
        picture.position.y = m.y + 0.0003
        shadow.scale = [m.x * 1.4 + 0.012, 1, m.z * 1.4 + 0.012]
        shadow.position.y = 0.0004
        frame.show(width: m.x, height: m.z, margin: 0.004)

        labels[.width]?.write(Centimetres.label(size.width))
        labels[.height]?.write(Centimetres.label(size.height))
        labels[.thickness]?.write("\(Centimetres.label(size.thickness)) thick")
        let layout = EdgeLayout(size: size, aspect: labels.mapValues { $0.aspect })
        for (bar, wanted) in zip(bars, layout.bars) {
            bar.position = wanted.centre
            bar.scale = wanted.size
        }
        for (side, wanted) in layout.labels { labels[side]?.place(wanted) }
    }

    var isSelected: Bool {
        get { frame.root.isEnabled }
        set { frame.root.isEnabled = newValue }
    }

    var showsSizes: Bool {
        get { edges.isEnabled }
        set { edges.isEnabled = newValue }
    }

    /// Turns the labels so that they can be read from where the phone is.
    func face(viewer: SIMD3<Float>) {
        let local = root.convert(position: viewer, from: nil)
        for (side, label) in labels {
            label.isFlipped = EdgeLayout.isFlipped(side, viewer: local, now: label.isFlipped)
        }
    }
}

/// A thin rectangle at real size: where the next card would land, or which card is chosen.
@MainActor
final class OutlineEntity {
    let root = Entity()
    private var sides: [ModelEntity] = []

    init(colour: UIColor) {
        for _ in 0..<4 {
            let side = ModelEntity(mesh: Artwork.unitBox, materials: [UnlitMaterial(color: colour)])
            sides.append(side)
            root.addChild(side)
        }
    }

    func show(width: Float, height: Float, margin: Float) {
        let line: Float = 0.003, thin: Float = 0.0012
        let w = width + 2 * margin, h = height + 2 * margin
        for (i, z) in [-h / 2, h / 2].enumerated() {
            sides[i].position = [0, thin, z]
            sides[i].scale = [w + line, thin, line]
        }
        for (i, x) in [-w / 2, w / 2].enumerated() {
            sides[i + 2].position = [x, thin, 0]
            sides[i + 2].scale = [line, thin, h + line]
        }
    }
}

/// A red label with white text, redrawn only when the text changes.
@MainActor
final class LabelEntity {
    let root = Entity()
    private(set) var aspect: Float = 3
    private let plane = ModelEntity(mesh: .generatePlane(width: 1, depth: 1), materials: [])
    private var text = ""
    private var turn: Float = 0

    init() { root.addChild(plane) }

    func write(_ text: String) {
        guard text != self.text, let picture = Artwork.label(text) else { return }
        self.text = text
        aspect = picture.aspect
        plane.model?.materials = [picture.material]
    }

    func place(_ label: EdgeLayout.Label) {
        root.position = label.centre
        turn = label.turn
        plane.scale = [label.size.x, 1, label.size.y]
        rotate()
    }

    var isFlipped = false {
        didSet { if isFlipped != oldValue { rotate() } }
    }

    private func rotate() {
        root.orientation = simd_quatf(angle: turn + (isFlipped ? .pi : 0), axis: [0, 1, 0])
    }
}

enum Palette {
    static let ink = UIColor(red: 0.043, green: 0.035, blue: 0.031, alpha: 1)
    static let bun = UIColor(red: 0.961, green: 0.690, blue: 0.384, alpha: 1)
    static let sauce = UIColor(red: 0.898, green: 0.122, blue: 0.153, alpha: 1)
    static let text = UIColor(red: 1, green: 0.965, blue: 0.918, alpha: 1)
}

extension UIColor {
    func toned(_ k: CGFloat) -> UIColor {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        getRed(&r, green: &g, blue: &b, alpha: &a)
        return UIColor(red: min(1, r * k), green: min(1, g * k), blue: min(1, b * k), alpha: a)
    }
}

/// Pictures and shapes that all cards share.
@MainActor
enum Artwork {
    static let unitBox = MeshResource.generateBox(size: 1)

    private static var prints: [CardKind: UnlitMaterial] = [:]
    private static var pictures: [String: (material: UnlitMaterial, aspect: Float)] = [:]

    static func material(for kind: CardKind) -> UnlitMaterial {
        if let ready = prints[kind] { return ready }
        var material = UnlitMaterial(color: .white)
        if let image = UIImage(named: kind.imageName)?.cgImage, let texture = makeTexture(image) {
            material.color = .init(tint: .white, texture: .init(texture))
        }
        prints[kind] = material
        return material
    }

    /// A soft dark patch under a card, so that it looks like it lies on the table.
    static let shadow: UnlitMaterial = {
        let side = 128
        // How dark one line of pixels is: 0 at the rim, 1 from a quarter of the way in.
        let ramp = (0..<side).map { i -> Float in
            let fromRim = Float(min(i, side - 1 - i)) / (Float(side) * 0.28)
            let t = min(1, fromRim)
            return t * t * (3 - 2 * t)
        }
        var pixels: [UInt8] = []
        pixels.reserveCapacity(side * side * 4)
        for y in 0..<side {
            for x in 0..<side {
                let value = UInt8(255 * ramp[x] * ramp[y])
                pixels.append(contentsOf: [value, value, value, value])
            }
        }
        var material = UnlitMaterial(color: .black)
        material.blending = .transparent(opacity: 0.0)
        if let data = CGDataProvider(data: Data(pixels) as CFData),
           let image = CGImage(width: side, height: side, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: side * 4,
                               space: CGColorSpaceCreateDeviceRGB(),
                               bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                               provider: data, decode: nil, shouldInterpolate: true, intent: .defaultIntent),
           let texture = try? TextureResource.generate(from: image, options: .init(semantic: .raw)) {
            material.blending = .transparent(opacity: .init(scale: 0.5, texture: .init(texture)))
        }
        return material
    }()

    static func label(_ text: String) -> (material: UnlitMaterial, aspect: Float)? {
        if let ready = pictures[text] { return ready }
        let font = UIFont.systemFont(ofSize: 72, weight: .bold)
        let attributes: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: UIColor.white]
        let written = (text as NSString).size(withAttributes: attributes)
        let size = CGSize(width: ceil(written.width) + 48, height: 104)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let image = UIGraphicsImageRenderer(size: size, format: format).image { context in
            Palette.sauce.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            (text as NSString).draw(at: CGPoint(x: 24, y: (size.height - written.height) / 2), withAttributes: attributes)
        }
        guard let picture = image.cgImage, let texture = makeTexture(picture) else { return nil }
        var material = UnlitMaterial(color: .white)
        material.color = .init(tint: .white, texture: .init(texture))
        // A pinch goes through many sizes; the old ones are not needed any more.
        if pictures.count > 150 { pictures.removeAll() }
        let ready = (material, Float(size.width / size.height))
        pictures[text] = ready
        return ready
    }

    private static func makeTexture(_ image: CGImage) -> TextureResource? {
        try? TextureResource.generate(from: image, options: .init(semantic: .color))
    }
}
