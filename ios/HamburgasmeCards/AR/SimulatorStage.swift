#if targetEnvironment(simulator)
import RealityKit
import UIKit

/// A pretend table for the iPhone simulator, which has no camera and no LiDAR.
/// It shows the same cards, labels and gestures, and nothing about how the real sensors behave.
@MainActor
final class SimulatorStage: TableStage {
    weak var events: TableStageEvents?
    let hasLiDAR = false
    let hint: String? = nil
    var hidesCardsBehindThings = true
    private var view: ARView?

    func makeView() -> ARView {
        let view = ARView(frame: .zero, cameraMode: .nonAR, automaticallyConfigureSession: false)
        view.environment.background = .color(UIColor(red: 0.23, green: 0.22, blue: 0.21, alpha: 1))
        let anchor = AnchorEntity(world: .zero)
        let top = ModelEntity(mesh: .generateBox(size: [1.2, 0.03, 0.8]),
                              materials: [UnlitMaterial(color: UIColor(red: 0.62, green: 0.47, blue: 0.33, alpha: 1))])
        top.position.y = -0.015
        anchor.addChild(top)
        let camera = PerspectiveCamera()
        camera.camera.fieldOfViewInDegrees = 60
        camera.look(at: [0, 0, -0.02], from: [0, 0.75, 0.5], relativeTo: nil)
        anchor.addChild(camera)
        view.scene.addAnchor(anchor)
        self.view = view
        return view
    }

    func start() {}
    func restart() {}
    func pause() {}

    func surface(at point: CGPoint) -> SIMD3<Float>? {
        guard let ray = view?.ray(through: point),
              let hit = TableMath.hit(origin: ray.origin, direction: ray.direction, height: 0),
              abs(hit.x) <= 0.6, abs(hit.z) <= 0.4 else { return nil }
        return hit
    }

    func centreDistance() -> Float? {
        guard let view, let hit = surface(at: CGPoint(x: view.bounds.midX, y: view.bounds.midY)) else { return nil }
        return simd_distance(view.cameraTransform.translation, hit)
    }

    func tableHeight(near point: SIMD3<Float>) -> Float? { 0 }
    func follow(_ id: UUID, at point: SIMD3<Float>) {}
    func unfollow(_ id: UUID) {}
    func tick(tableHeights: [Float]) {}
}
#endif
