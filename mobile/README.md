# Hamburgasme LiDAR

A small iPhone app that tests the LiDAR sensor. It is made with Expo, and it can be built and installed without a Mac.

It needs an iPhone Pro or an iPad Pro with LiDAR.

## What it shows

- The distance to the surface at the centre of the screen.
- **Surfaces**: the 3D surfaces that the phone has scanned, drawn over the camera.
- **Heat map**: the distance of everything in view, from red (near) to blue (5 m).
- **Mark**: aim and mark two points to measure between them. **Clear** removes them.

## The data file

Every marked point and every measurement is saved in one file, `lidar-data.json`. The app creates it if it does not exist, and adds to it after that. **Clear** only clears the screen, not the file.

On the iPhone it is in Files > On My iPhone > Hamburgasme LiDAR. From there it can be shared, for example by email. Deleting the app deletes the file.

```json
{
  "version": 1,
  "unit": "metre",
  "scans": [
    {
      "id": "2026-12-25T12:00:00.000Z",
      "startedAt": "2026-12-25T12:00:00.000Z",
      "points": [
        {
          "id": 1,
          "markedAt": "2026-12-25T12:00:10.000Z",
          "position": { "x": 0, "y": 0, "z": -1 },
          "distanceFromPhone": 1
        },
        {
          "id": 2,
          "markedAt": "2026-12-25T12:00:15.000Z",
          "position": { "x": 0.3, "y": 0, "z": -1 },
          "distanceFromPhone": 1.04
        }
      ],
      "measurements": [
        {
          "id": 1,
          "measuredAt": "2026-12-25T12:00:15.000Z",
          "fromPoint": 1,
          "toPoint": 2,
          "distance": 0.3
        }
      ]
    }
  ]
}
```

A scan is everything marked between opening and closing the app. Positions start from where the phone was when the scan began, so compare them only within one scan. If the file is damaged, the app keeps it under another name and starts a new one.

## Get the app

Every push to the `mobile` branch that changes this folder builds two apps on GitHub. Open the latest **Build the iPhone app** run under Actions and download one from **Artifacts**:

| File | Use |
| --- | --- |
| `HamburgasmeLiDAR.ipa` | Works on its own. Start with this one |
| `HamburgasmeDev.ipa` | Loads the code from the PC, with live reload |

## Install it from Windows

1. Install [Sideloadly](https://sideloadly.io), and iTunes and iCloud from Apple's website (not the Microsoft Store).
2. Connect the iPhone by USB, unlock it and trust the computer.
3. Drag the `.ipa` into Sideloadly, enter an Apple ID and press Start.
4. On the iPhone, trust the Apple ID in Settings > General > VPN & Device Management.
5. Turn on Settings > Privacy & Security > Developer Mode. The phone restarts.

With a free Apple ID the app stops opening after 7 days. Install the same file again to renew it.

## Work on it with live reload

Install `HamburgasmeDev.ipa`, then, with the PC and the iPhone on the same Wi-Fi:

```
cd mobile
npm install
npm start
```

Open Hamburgasme Dev on the iPhone and choose the PC. Changes to `App.tsx` appear at once. Changes in `modules/lidar/ios`, or new native packages, need a new build from GitHub.

## Where things are

- `App.tsx`: the screen.
- `src/scanFile.ts`: reads and writes the JSON file.
- `modules/lidar`: the Swift code that reads the sensor through ARKit.
- `app.config.js`: the app's name, id and permissions.
