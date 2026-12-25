#if !targetEnvironment(simulator)
import ARKit
import Combine
import RealityKit

/// The room as the LiDAR sensor scanned it, drawn invisibly so that real things hide the cards behind them.
///
/// RealityKit can do this by itself, but then the scanned table top, which is some millimetres off,
/// also hides cards that lie flat on it. So this builds the mesh without the part close to the tables.
@MainActor
final class RoomMesh {
    let root = AnchorEntity(world: .zero)

    nonisolated private static let margin: Float = 0.025
    private var pieces: [UUID: ModelEntity] = [:]
    private var latest: [UUID: ARMeshAnchor] = [:]
    private var waiting: [UUID] = []
    private var heights: [Float] = []
    private var building = false

    func update(_ anchor: ARMeshAnchor) {
        latest[anchor.identifier] = anchor
        if !waiting.contains(anchor.identifier) { waiting.append(anchor.identifier) }
    }

    func remove(_ id: UUID) {
        latest[id] = nil
        waiting.removeAll { $0 == id }
        pieces.removeValue(forKey: id)?.removeFromParent()
    }

    func clear() {
        latest.keys.forEach(remove)
    }

    /// Builds one piece at a time, so that the picture stays smooth.
    func step(tableHeights: [Float]) {
        if !same(tableHeights, heights) {
            heights = tableHeights
            waiting = Array(latest.keys)
        }
        // Without cards there is nothing to hide.
        guard !heights.isEmpty, !building, let id = waiting.first else { return }
        waiting.removeFirst()
        guard let anchor = latest[id] else { return }
        building = true
        let heights = self.heights
        Task { [weak self] in
            let descriptor = await Task.detached(priority: .utility) {
                Self.descriptor(of: anchor, without: heights)
            }.value
            self?.show(descriptor, for: anchor)
        }
    }

    private func same(_ a: [Float], _ b: [Float]) -> Bool {
        a.count == b.count && zip(a, b).allSatisfy { abs($0 - $1) < 0.012 }
    }

    private func show(_ descriptor: MeshDescriptor?, for anchor: ARMeshAnchor) {
        building = false
        guard latest[anchor.identifier] != nil else { return }
        guard let descriptor, let mesh = try? MeshResource.generate(from: [descriptor]) else {
            pieces.removeValue(forKey: anchor.identifier)?.removeFromParent()
            return
        }
        let piece = pieces[anchor.identifier] ?? ModelEntity()
        piece.model = ModelComponent(mesh: mesh, materials: [OcclusionMaterial()])
        piece.transform = Transform(matrix: anchor.transform)
        if piece.parent == nil {
            pieces[anchor.identifier] = piece
            root.addChild(piece)
        }
    }

    nonisolated private static func descriptor(of anchor: ARMeshAnchor, without heights: [Float]) -> MeshDescriptor? {
        let vertices = anchor.geometry.vertices, faces = anchor.geometry.faces
        guard vertices.count > 0, faces.count > 0, faces.bytesPerIndex == MemoryLayout<UInt32>.size else { return nil }

        let start = vertices.buffer.contents().advanced(by: vertices.offset)
        let positions = (0..<vertices.count).map { i -> SIMD3<Float> in
            let p = start.advanced(by: i * vertices.stride).assumingMemoryBound(to: (Float, Float, Float).self).pointee
            return SIMD3(p.0, p.1, p.2)
        }
        let all = faces.buffer.contents().bindMemory(to: UInt32.self, capacity: faces.count * 3)
        let kept = TableMath.hidingTriangles(
            positions: positions, indices: Array(UnsafeBufferPointer(start: all, count: faces.count * 3)),
            transform: anchor.transform, tableHeights: heights, margin: margin)
        guard !kept.isEmpty else { return nil }

        var descriptor = MeshDescriptor(name: "room")
        descriptor.positions = MeshBuffer(positions)
        descriptor.primitives = .triangles(kept)
        return descriptor
    }
}
#endif
