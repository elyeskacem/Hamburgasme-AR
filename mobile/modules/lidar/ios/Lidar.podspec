Pod::Spec.new do |s|
  s.name           = 'Lidar'
  s.version        = '1.0.0'
  s.summary        = 'Reads the LiDAR sensor through ARKit'
  s.description    = 'A camera view that reports LiDAR distances and shows the scanned surfaces'
  s.author         = ''
  s.homepage       = 'https://github.com/elyeskacem/Hamburgasme-AR'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'ARKit', 'RealityKit'

  s.source_files = '**/*.swift'
end
