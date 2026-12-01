# Grab to Pan - Sine mod for Zen

Hold a configurable modifier key and drag with a mouse button to pan/scroll the page.

## Settings

All settings are exposed in Sine's mod settings panel. No manual `about:config` setup is required.

- Enable Grab to Pan: on/off
- Activation key: Alt, Ctrl, Shift, Space
- Mouse button: left, middle, right
- Show grab cursor
- Invert horizontal movement
- Invert vertical movement
- Ignore interactive elements

Settings are stored as the mod's preferences and read by the script. Changes are observed live where possible.

## Defaults

- Activation key: Alt
- Mouse button: Left
- Cursor feedback: enabled
- Ignore interactive elements: enabled

## Install

1. Install Sine in Zen Browser.
2. In Sine settings, enable JavaScript mods from unofficial sources if installing from a non-store repo.
3. Install this repository through Sine.
4. Restart Zen.

## Notes / limitations

- Experimental JS mod. Browser chrome, PDFs, and some special pages may not be handled.
- It targets a scrollable ancestor beneath the cursor. If no scrollable ancestor is found, it falls back to page scrolling.
- Some sites intercept mouse events; nested or cross-origin frames may not work consistently.
- JavaScript Sine mods have privileged browser access. Review the script before installing.
