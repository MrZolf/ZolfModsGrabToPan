# Zolf Mods Grab To Pan

Version 1.5.0

## Why this version is different

Versions through 1.4 attempted to access remote tab documents through `browser.contentDocument`. In Zen's multiprocess architecture this commonly returns `null` for remote tabs. This version removes tab scanning and instead installs a Firefox message-manager frame script with `Services.mm.loadFrameScript(..., true)`. The frame script runs alongside content documents in remote processes and reports events back to the browser process.

## Install

1. Remove/disable older copies of Zolf Mods Grab To Pan.
2. Install this version through Sine.
3. Restart Zen.
4. Open an ordinary webpage and hold Alt. The cursor should become a grab hand. Hold Alt + left mouse button and drag to pan.

No manual `about:config` entries are required. Settings remain in the Sine mod preferences.

## Diagnostics

Open Browser Console (`Ctrl+Shift+J`) and run:

```js
ZolfGrabToPanDebug.status()
```

Expected: `frameScriptLoaded: true`. After loading a normal webpage, `stats.contentReady` should increase. Pressing/releasing the activation key should increment `stats.keyDown` and `stats.keyUp`. Matching mouse down should increment `stats.mouseDown`; successful drag should increment `stats.panStarted`.

To resend settings to all frames:

```js
ZolfGrabToPanDebug.testBroadcast()
```

To reset diagnostic counters:

```js
ZolfGrabToPanDebug.reset()
```

## Notes

- This version does not scan `gBrowser.browsers` or read `browser.contentDocument`.
- It uses Firefox's message manager to inject a frame script into remote content processes.
- Browser-internal pages (`about:`, `chrome:`) may reject content interaction and are not the target use case.
