#if !targetEnvironment(simulator)
import ARKit
import RealityKit
import UIKit

/// The real room, seen by the camera and, on iPhones that have it, measured by the LiDAR sensor.
@MainActor
final class RoomStage: NSObject, TableStage {
    weak var events: TableStageEvents?
    let hasLiDAR = ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh)
        && ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth)

    private let view = ARView(frame: .zero, cameraMode: .ar, automaticallyConfigureSession: false)
    private let roomMesh = RoomMesh()
    private var planes: [UUID: ARPlaneAnchor] = [:]
    private var followed: [UUID: ARAnchor] = [:]
    private var interrupted = false

    func makeView() -> ARView {
        view.session.delegate = self
        view.scene.addAnchor(roomMesh.root)
        // RoomMesh does this instead of RealityKit; see there why.
        view.environment.sceneUnderstanding.options = []
        view.renderOptions.insert(.disableMotionBlur)
        view.renderOptions.insert(.disableDepthOfField)
        return view
    }

    // MARK: Session

    private var configuration: ARWorldTrackingConfiguration {
        let configuration = ARWorldTrackingConfiguration()
        configuration.planeDetection = [.horizontal]
        if hasLiDAR {
            configuration.sceneReconstruction = .mesh
            configuration.frameSemantics.insert(.sceneDepth)
        }
        // Hands and people in front of the cards.
        let withPeople = configuration.frameSemantics.union(.personSegmentationWithDepth)
        if ARWorldTrackingConfiguration.supportsFrameSemantics(withPeople) {
            configuration.frameSemantics = withPeople
        }
        return configuration
    }

    func start() {
        guard ARWorldTrackingConfiguration.isSupported else {
            events?.stageFailed("This iPhone can't run AR.")
            return
        }
        view.session.run(configuration)
    }

    func restart() {
        planes = [:]
        followed = [:]
        roomMesh.clear()
        view.session.run(configuration, options: [.resetTracking, .removeExistingAnchors, .resetSceneReconstruction])
    }

    func pause() { view.session.pause() }

    var hint: String? {
        if interrupted { return "Paused" }
        guard let camera = view.session.currentFrame?.camera else { return "Starting the camera" }
        switch camera.trackingState {
        case .normal:
            return nil
        case .notAvailable:
            return "Starting the camera"
        case .limited(let reason):
            switch reason {
            case .excessiveMotion: return "Move the phone more slowly"
            case .insufficientFeatures: return "Point at something with more detail or light"
            case .relocalizing: return "Point at the same table again, or start over in the menu"
            default: return "Move the phone slowly over the table"
            }
        }
    }

    // MARK: Surfaces

    func surface(at point: CGPoint) -> SIMD3<Float>? {
        guard let camera = view.session.currentFrame?.camera, case .normal = camera.trackingState else { return nil }
        let known = view.raycast(from: point, allowing: .existingPlaneGeometry, alignment: .horizontal).first
        let measured = view.raycast(from: point, allowing: .estimatedPlane, alignment: .horizontal).first
        guard let first = position(known) else { return position(measured) }
        guard let second = position(measured) else { return first }
        // The floor can be known before the table is. Then what was measured just now is clearly nearer.
        let eye = view.cameraTransform.translation
        return simd_distance(eye, second) < simd_distance(eye, first) - 0.05 ? second : first
    }

    private func position(_ result: ARRaycastResult?) -> SIMD3<Float>? {
        result.map { SIMD3($0.worldTransform.columns.3.x, $0.worldTransform.columns.3.y, $0.worldTransform.columns.3.z) }
    }

    func tableHeight(near point: SIMD3<Float>) -> Float? {
        planes.values
            .filter { plane in
                let extent = plane.planeExtent
                return TableMath.plane(plane.transform, centre: plane.center,
                                       extent: SIMD2(extent.width, extent.height), turn: extent.rotationOnYAxis,
                                       reaches: point, margin: 0.05)
            }
            .map { ($0.transform * SIMD4($0.center, 1)).y }
            .filter { abs($0 - point.y) < 0.05 }
            .min { abs($0 - point.y) < abs($1 - point.y) }
    }

    // MARK: Distance

    func centreDistance() -> Float? {
        guard let frame = view.session.currentFrame else { return nil }
        if hasLiDAR { return frame.sceneDepth.flatMap(Self.centre) }
        let middle = CGPoint(x: view.bounds.midX, y: view.bounds.midY)
        guard let hit = view.raycast(from: middle, allowing: .estimatedPlane, alignment: .any).first,
              let point = position(hit) else { return nil }
        return simd_distance(view.cameraTransform.translation, point)
    }

    /// The middle of the LiDAR depth picture: the median of a small patch, without the pixels it is unsure of.
    private static func centre(of depth: ARDepthData) -> Float? {
        guard let confidence = depth.confidenceMap else { return nil }
        let map = depth.depthMap
        CVPixelBufferLockBaseAddress(map, .readOnly)
        CVPixelBufferLockBaseAddress(confidence, .readOnly)
        defer {
            CVPixelBufferUnlockBaseAddress(confidence, .readOnly)
            CVPixelBufferUnlockBaseAddress(map, .readOnly)
        }
        guard let depths = CVPixelBufferGetBaseAddress(map),
              let trusts = CVPixelBufferGetBaseAddress(confidence) else { return nil }
        let depthRow = CVPixelBufferGetBytesPerRow(map), trustRow = CVPixelBufferGetBytesPerRow(confidence)
        let x = CVPixelBufferGetWidth(map) / 2, y = CVPixelBufferGetHeight(map) / 2
        var values: [Float] = []
        for row in (y - 2)...(y + 2) {
            let depthLine = (depths + row * depthRow).assumingMemoryBound(to: Float32.self)
            let trustLine = (trusts + row * trustRow).assumingMemoryBound(to: UInt8.self)
            for column in (x - 2)...(x + 2)
            where Int(trustLine[column]) >= ARConfidenceLevel.medium.rawValue
                && depthLine[column].isFinite && depthLine[column] > 0 {
                values.append(depthLine[column])
            }
        }
        return TableMath.median(values)
    }

    // MARK: Following

    func follow(_ id: UUID, at point: SIMD3<Float>) {
        unfollow(id)
        var transform = matrix_identity_float4x4
        transform.columns.3 = SIMD4(point, 1)
        let anchor = ARAnchor(name: id.uuidString, transform: transform)
        followed[id] = anchor
        view.session.add(anchor: anchor)
    }

    func unfollow(_ id: UUID) {
        if let anchor = followed.removeValue(forKey: id) { view.session.remove(anchor: anchor) }
    }

    // MARK: Hiding

    var hidesCardsBehindThings = true {
        didSet {
            roomMesh.root.isEnabled = hidesCardsBehindThings
            if hidesCardsBehindThings {
                view.renderOptions.remove(.disablePersonOcclusion)
            } else {
                view.renderOptions.insert(.disablePersonOcclusion)
            }
        }
    }

    func tick(tableHeights: [Float]) {
        guard hasLiDAR, hidesCardsBehindThings else { return }
        roomMesh.step(tableHeights: tableHeights)
    }
}

// The session calls its delegate on the main queue, because no other queue was set.
extension RoomStage: ARSessionDelegate {
    nonisolated func session(_ session: ARSession, didAdd anchors: [ARAnchor]) {
        MainActor.assumeIsolated { take(anchors) }
    }

    nonisolated func session(_ session: ARSession, didUpdate anchors: [ARAnchor]) {
        MainActor.assumeIsolated { take(anchors) }
    }

    nonisolated func session(_ session: ARSession, didRemove anchors: [ARAnchor]) {
        MainActor.assumeIsolated {
            for anchor in anchors {
                planes[anchor.identifier] = nil
                roomMesh.remove(anchor.identifier)
            }
        }
    }

    private func take(_ anchors: [ARAnchor]) {
        for anchor in anchors {
            if let plane = anchor as? ARPlaneAnchor {
                planes[plane.identifier] = plane
            } else if let mesh = anchor as? ARMeshAnchor {
                roomMesh.update(mesh)
            } else if let name = anchor.name, let id = UUID(uuidString: name),
                      followed[id]?.identifier == anchor.identifier {
                let p = anchor.transform.columns.3
                events?.followedPoint(id, movedTo: SIMD3(p.x, p.y, p.z))
            }
        }
    }

    nonisolated func sessionWasInterrupted(_ session: ARSession) {
        MainActor.assumeIsolated { interrupted = true }
    }

    nonisolated func sessionInterruptionEnded(_ session: ARSession) {
        MainActor.assumeIsolated { interrupted = false }
    }

    /// After a call or a look at another app, the phone tries to find the same table again.
    nonisolated func sessionShouldAttemptRelocalization(_ session: ARSession) -> Bool { true }

    nonisolated func session(_ session: ARSession, didFailWithError error: Error) {
        MainActor.assumeIsolated {
            if (error as? ARError)?.code == .cameraUnauthorized {
                events?.cameraDenied()
            } else {
                events?.stageFailed(error.localizedDescription)
            }
        }
    }
}
#endif
