// The live-reload build gets its own name and id, so that both can be
// installed on the same phone.
const isDevelopment = process.env.APP_VARIANT === 'development';

module.exports = {
  name: isDevelopment ? 'Hamburgasme Dev' : 'Hamburgasme LiDAR',
  slug: 'hamburgasme-ar',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  platforms: ['ios'],
  plugins: [
    // Shows the JSON file in the iPhone's Files app.
    ['expo-file-system', { enableFileSharing: true, supportsOpeningDocumentsInPlace: true }],
  ],
  ios: {
    bundleIdentifier: `com.elyeskacem.hamburgasmear${isDevelopment ? '.dev' : ''}`,
    supportsTablet: false,
    infoPlist: {
      NSCameraUsageDescription: 'The camera and the LiDAR sensor measure distances around you.',
    },
  },
};
