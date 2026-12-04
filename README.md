# Fling.

Fling is an interactive lock screen prototype. Every notification is an independent glass card, with its own duration, mute timer, and Undo.

```sh
cd /Users/vivianlu/repos/Fling
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the local preview](http://127.0.0.1:8000/). It runs directly in the browser with no build step.

For an iPhone recording, open the Mac's Wi-Fi preview address in Safari on the same network. In the sharing menu, choose **Add to Home Screen**, enable **Open as Web App** if shown, and tap **Add**. Launch **Fling** from its Home Screen icon to fill the display without Safari's toolbar. Keep the preview server running while recording.

Press any notification with a finger or a mouse. Choose **Now**, **2 hr**, **8 hr**, **1 day**, or **Eternity** at 0.7, 1.45, 2.2, 3.9, and 5.8 seconds. **Now** dismisses only the current notification without a mute timer. At each threshold, the card compresses, snaps to the new duration, and recoils. The bright rim and controlled vibration build between thresholds. Eternity replaces the duration row with its own readout.

Flick in any direction to launch the card along your swipe. Longer holds fling faster. A slow drag or stationary release springs back. The confirmation briefly offers Undo, then pops as the remaining cards slide up. Finite holds expire while the prototype remains open.

With the keyboard, Tab to a card and press Enter or Space to charge. Left and Right select a duration. Up releases, and Escape cancels. The system reduced-motion preference disables compression, recoil, vibration, and travel. Color still shows pressure, and mute uses a short fade.

The frosted material, spectral highlights, and trail are generated in CSS. The supplied Notification stack wallpaper provides the lock screen. This prototype simulates muting within the page.

Run checks with `node --test tests/interaction.test.cjs`.
