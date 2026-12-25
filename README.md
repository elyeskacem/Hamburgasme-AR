# Hamburgasme AR

A web page that puts the two Hamburgasme posters on a real table through the phone's camera, at their real size in centimetres.

Live: https://elyeskacem.github.io/Hamburgasme-AR/

## What it does

- Choose the Menu or the Game poster and place as many as you like.
- Drag to move, pinch to resize, twist to turn, lay flat or stand up.
- Set width, height and thickness in cm, for one poster or for all of them. The start screen draws the poster to scale, and the size is written on its edges there, in AR and in Apple AR.
- See the distance from the phone to the table and to every poster.
- Take a photo with the posters in it and save it.

## Which phone does what

| Phone | AR engine | Sizes and distance |
| --- | --- | --- |
| Android with ARCore, in Chrome | WebXR, the phone's own AR | Measured by the phone |
| iPhone, and other Android phones | 8th Wall engine, in the page | True after a 10-second step: fit a frame over a bank-size card or an A4 sheet. A guess, shown with ≈, if you skip it |
| iPhone, “Open in Apple AR” | Apple AR Quick Look | True size, uses LiDAR on iPhones that have it, no distance shown. “Check the size” adds a frame that a real bank card should fit in. “Test C” takes a table size in metres and lays 2 Menu and 2 Game posters in its corners |

Safari does not let web pages use LiDAR, so the live distance on iPhone cannot come from it.

## Work on it

```
npm install
npm run dev
```

The camera needs HTTPS, so test on a phone with the live site. Add `?sim` to the address to run the 8th Wall engine on a computer with a pretend camera; the true distance is shown in the tab's title.

Every push to `main` builds the site and deploys it to GitHub Pages (`.github/workflows/deploy.yml`). In the repository settings, Pages must have **GitHub Actions** as its source.

## Credits

This product includes the 8th Wall XR Engine by Niantic Spatial. Copyright © 2026 Niantic Spatial, Inc. All rights reserved. It is copied unmodified into the build from [`@8thwall/engine-binary`](https://github.com/8thwall/engine), under the [XR Engine License Agreement](https://github.com/8thwall/engine/blob/main/LICENSE), and is provided “as is” without warranties. That licence does not allow a paid product whose value comes mainly from the engine.

Also uses [three.js](https://threejs.org) (MIT) and the Poppins font (OFL).
