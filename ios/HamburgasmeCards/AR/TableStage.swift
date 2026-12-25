import RealityKit
import UIKit

/// What the app needs from the world it is running in: the real room, or the pretend table of the simulator.
@MainActor
protocol TableStage: AnyObject {
    var events: TableStageEvents? { get set }
    /// Whether distances and surfaces come from the LiDAR sensor.
    var hasLiDAR: Bool { get }
    /// What the person should do to help the phone, or nil when all is well.
    var hint: String? { get }

    func makeView() -> ARView
    func start()
    /// Forgets the room and scans it again.
    func restart()
    func pause()

    /// The horizontal surface behind a point of the screen, in metres in the world.
    func surface(at point: CGPoint) -> SIMD3<Float>?
    /// Distance in metres from the phone to whatever is in the middle of the picture.
    func centreDistance() -> Float?
    /// The exact height of the table under a point, once the phone knows it.
    func tableHeight(near point: SIMD3<Float>) -> Float?

    /// Asks the phone to keep following a point of the room, and to stop.
    func follow(_ id: UUID, at point: SIMD3<Float>)
    func unfollow(_ id: UUID)

    /// Real things in front of a card hide it.
    var hidesCardsBehindThings: Bool { get set }
    /// Called several times a second with the heights of the tables that have cards on them.
    func tick(tableHeights: [Float])
}

@MainActor
protocol TableStageEvents: AnyObject {
    /// The phone corrected its idea of where a followed point is.
    func followedPoint(_ id: UUID, movedTo point: SIMD3<Float>)
    func cameraDenied()
    func stageFailed(_ message: String)
}
