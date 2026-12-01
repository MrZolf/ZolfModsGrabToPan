# Zolf Mods Grab To Pan

Version 1.4.0 - diagnostic build.

This build emits verbose diagnostic messages to the Firefox/Zen Browser Console.

## Important Sine setting

Set Sine's **Browser Console Mode** to **Multiprocess (Slower)** for this test. The mod must observe input events associated with webpage content. Parent process only may load the chrome script successfully while not exposing the content-document events needed for this feature.

## Install

1. Remove/disable every older copy of Zolf Mods Grab To Pan.
2. Install this version through Sine.
3. Set Browser Console Mode to Multiprocess (Slower).
4. Restart Zen.
5. Open a normal webpage (not `about:` or `chrome:`).

## Diagnostic test

1. Open Browser Console with `Ctrl+Shift+J`.
2. Make sure the context is Browser Console, not Web Console.
3. Run:

   `ZolfGrabToPanDebug.status()`

4. Click the webpage, press and release the configured activation key, then try activation key + configured mouse button + drag.
5. Run `ZolfGrabToPanDebug.dump()`.
6. Copy all console lines beginning with `[Zolf Mods Grab To Pan` and the object returned by `status()`.

## What the diagnostics report

- Whether the script loaded and which process it runs in
- All resolved Sine preferences and preference changes
- Whether browser tabs expose `contentDocument`
- Whether content documents and frames receive listeners
- Keydown/keyup in chrome and content documents
- Mousedown events, button number, modifier state, and skip reasons
- Pan start/finish, selected scroll target, scroll coordinates, and movement
- Event counters and active drag count

Diagnostics are intentionally verbose in this build. You can turn them off from Browser Console with:

`ZolfGrabToPanDebug.disable()`

Turn them back on with:

`ZolfGrabToPanDebug.enable()`
