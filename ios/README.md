# Hamburgasme Cards for iPhone

An iPhone app that puts the Menu and Game cards on a real table, at their real size in centimetres. It uses the LiDAR sensor, which a web page can't do. It is written in Swift with Apple's own ARKit and RealityKit, and nothing else.

It needs iOS 17 or later. Without LiDAR the app still works with the camera alone, and says so on the screen.

## What it does

- Choose **Menu** or **Game**, aim the dot at the table and tap **Place**, as often as you like.
- Every card is on its own: drag to move it, tap it to choose it, then pinch to resize and twist to turn.
- Type the width, height and thickness in cm, or use − and +. The size is written along the card's edges.
- Read the distance from the phone to the dot, and to the chosen card.
- Take a photo of the table with the cards on it, saved in Photos.

## Get the app without a Mac

Every push to `ios-lidar` that changes this folder builds the app on GitHub. Open the latest green **Build the iPhone cards app** run under Actions, signed in to GitHub, and download `HamburgasmeCards.ipa` from **Artifacts**.

## Install it from Windows

1. Install [Sideloadly](https://sideloadly.io), and iTunes and iCloud from the links on its page (not the Microsoft Store versions).
2. Connect the iPhone by USB, unlock it and trust the computer.
3. Drag `HamburgasmeCards.ipa` into Sideloadly, enter an Apple ID and press Start.
4. On the iPhone, trust the Apple ID in Settings > General > VPN & Device Management.
5. Turn on Settings > Privacy & Security > Developer Mode. The phone restarts.

With a free Apple ID, Apple lets the app run for 7 days and allows 3 such apps on a phone. Install the same file again to renew it.

## Install it from a Mac

Open `HamburgasmeCards.xcodeproj` in Xcode 16 or later, choose your team under Signing & Capabilities, connect the iPhone and press Run. The 7 days apply here too.

## Where things are

- `HamburgasmeCards/Model`: sizes, positions and labels. Plain maths, covered by the tests.
- `HamburgasmeCards/AR/RoomStage.swift`: camera, LiDAR distance, finding the table.
- `HamburgasmeCards/AR/RoomMesh.swift`: the scanned room that hides cards behind real things.
- `HamburgasmeCards/AR/SimulatorStage.swift`: a pretend table for the simulator, which has no camera or LiDAR.
- `HamburgasmeCards/TableController.swift`: the cards and the gestures.
- `HamburgasmeCards/UI`: the screens.
