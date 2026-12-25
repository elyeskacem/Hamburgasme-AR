import ARKit
import ExpoModulesCore
import RealityKit
import UIKit

/// The camera picture, with live distances measured by the LiDAR sensor.
class LidarView: ExpoView, ARSessionDelegate {
  let onReading = EventDispatcher()
  let onStatus = EventDispatcher()

  private let arView = ARView(frame: .zero, cameraMode: .ar, automaticallyConfigureSession: false)
  private let heatmapView = UIImageView()
  private var markers: [AnchorEntity] = []
  private var showHeatmap = false
  private var running = false
  private var lastReadingTime: TimeInterval = 0

  /// Seconds between two readings sent to JavaScript.
  private let readingInterval: TimeInterval = 0.1

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true

    arView.session.delegate = self
    addSubview(arView)

    heatmapView.contentMode = .scaleAspectFill
    heatmapView.alpha = 0.6
    heatmapView.isHidden = true
    heatmapView.isUserInteractionEnabled = false
    addSubview(heatmapView)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    arView.frame = bounds
    heatmapView.frame = bounds
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      stop()
    } else {
      start()
    }
  }

  // MARK: - Session

  private func start() {
    guard !running else { return }
    guard ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth) else {
      onStatus(["state": "unsupported", "message": "This device has no LiDAR sensor."])
      return
    }

    let configuration = ARWorldTrackingConfiguration()
    configuration.frameSemantics = [.sceneDepth]
    if ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh) {
      configuration.sceneReconstruction = .mesh
    }
    arView.session.run(configuration, options: [.resetTracking, .removeExistingAnchors])
    running = true
    // Nobody touches the screen while scanning, so keep it on.
    UIApplication.shared.isIdleTimerDisabled = true
  }

  private func stop() {
    guard running else { return }
    arView.session.pause()
    running = false
    UIApplication.shared.isIdleTimerDisabled = false
  }

  func session(_ session: ARSession, didUpdate frame: ARFrame) {
    guard frame.timestamp - lastReadingTime >= readingInterval else { return }
    lastReadingTime = frame.timestamp

    var reading: [String: Any] = ["tracking": trackingName(frame.camera.trackingState)]
    if let distance = centreDistance(frame) {
      reading["distance"] = Double(distance)
    }
    onReading(reading)

    if showHeatmap, let depthMap = frame.sceneDepth?.depthMap {
      heatmapView.image = Heatmap.image(from: depthMap)
    }
  }

  func session(_ session: ARSession, didFailWithError error: Error) {
    let denied = (error as? ARError)?.code == .cameraUnauthorized
    running = false
    onStatus([
      "state": denied ? "cameraDenied" : "failed",
      "message": error.localizedDescription
    ])
  }

  func sessionWasInterrupted(_ session: ARSession) {
    onStatus(["state": "interrupted", "message": "Scanning is paused."])
  }

  func sessionInterruptionEnded(_ session: ARSession) {
    onStatus(["state": "running", "message": ""])
  }

  private func trackingName(_ state: ARCamera.TrackingState) -> String {
    switch state {
    case .normal:
      return "normal"
    case .notAvailable:
      return "starting"
    case .limited(let reason):
      switch reason {
      case .excessiveMotion:
        return "tooFast"
      case .insufficientFeatures:
        return "tooPlain"
      default:
        return "starting"
      }
    }
  }

  // MARK: - Distance

  /// Distance in metres at the centre of the picture: the median of a small
  /// patch, skipping the pixels the sensor is unsure about.
  private func centreDistance(_ frame: ARFrame) -> Float? {
    guard let depth = frame.sceneDepth, let confidence = depth.confidenceMap else { return nil }
    let depthMap = depth.depthMap

    CVPixelBufferLockBaseAddress(depthMap, .readOnly)
    CVPixelBufferLockBaseAddress(confidence, .readOnly)
    defer {
      CVPixelBufferUnlockBaseAddress(confidence, .readOnly)
      CVPixelBufferUnlockBaseAddress(depthMap, .readOnly)
    }
    guard let depthBase = CVPixelBufferGetBaseAddress(depthMap),
      let confidenceBase = CVPixelBufferGetBaseAddress(confidence)
    else { return nil }

    let depthStride = CVPixelBufferGetBytesPerRow(depthMap)
    let confidenceStride = CVPixelBufferGetBytesPerRow(confidence)
    let centreX = CVPixelBufferGetWidth(depthMap) / 2
    let centreY = CVPixelBufferGetHeight(depthMap) / 2
    let radius = 3

    var values: [Float] = []
    for y in (centreY - radius)...(centreY + radius) {
      let depthRow = (depthBase + y * depthStride).assumingMemoryBound(to: Float32.self)
      let confidenceRow = (confidenceBase + y * confidenceStride).assumingMemoryBound(to: UInt8.self)
      for x in (centreX - radius)...(centreX + radius) {
        let value = depthRow[x]
        let isSure = Int(confidenceRow[x]) >= ARConfidenceLevel.medium.rawValue
        if isSure && value.isFinite && value > 0 {
          values.append(value)
        }
      }
    }
    guard !values.isEmpty else { return nil }
    values.sort()
    return values[values.count / 2]
  }

  // MARK: - Measuring

  /// Marks the surface under the crosshair. Returns its position and distance in metres,
  /// or nil when there is no reliable distance or the phone has lost its place.
  func markPoint() -> [String: Double]? {
    guard let frame = arView.session.currentFrame,
      case .normal = frame.camera.trackingState,
      let distance = centreDistance(frame)
    else { return nil }

    // The camera looks along its own -Z axis.
    let point = frame.camera.transform * SIMD4<Float>(0, 0, -distance, 1)
    let position = SIMD3<Float>(point.x, point.y, point.z)

    let marker = AnchorEntity(world: position)
    marker.addChild(
      ModelEntity(
        mesh: .generateSphere(radius: 0.006),
        materials: [UnlitMaterial(color: .systemOrange)]
      )
    )
    arView.scene.addAnchor(marker)
    markers.append(marker)

    return [
      "x": Double(position.x),
      "y": Double(position.y),
      "z": Double(position.z),
      "distance": Double(distance)
    ]
  }

  func clearPoints() {
    markers.forEach { arView.scene.removeAnchor($0) }
    markers.removeAll()
  }

  // MARK: - Display

  func setShowMesh(_ value: Bool) {
    if value {
      arView.debugOptions.insert(.showSceneUnderstanding)
    } else {
      arView.debugOptions.remove(.showSceneUnderstanding)
    }
  }

  func setShowHeatmap(_ value: Bool) {
    showHeatmap = value
    heatmapView.isHidden = !value
    if !value {
      heatmapView.image = nil
    }
  }
}
