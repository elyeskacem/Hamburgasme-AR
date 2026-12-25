import ARKit
import ExpoModulesCore

public class LidarModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Lidar")

    Function("isSupported") { () -> Bool in
      return ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth)
    }

    View(LidarView.self) {
      Events("onReading", "onStatus")

      Prop("showMesh") { (view: LidarView, value: Bool) in
        view.setShowMesh(value)
      }

      Prop("showHeatmap") { (view: LidarView, value: Bool) in
        view.setShowHeatmap(value)
      }

      // Drops a marker on the surface at the centre of the screen.
      AsyncFunction("markPoint") { (view: LidarView) -> [String: Double]? in
        return view.markPoint()
      }

      AsyncFunction("clearPoints") { (view: LidarView) in
        view.clearPoints()
      }
    }
  }
}
