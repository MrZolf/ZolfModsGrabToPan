# Grab to Pan - Sine mod for Zen

Hold the configured modifier and drag with the configured mouse button to pan/scroll the page.

## Defaults
- Activation key: `Alt`
- Mouse button: Left
- Cursor feedback: enabled
- Ignore interactive elements: enabled

## Install
1. Install Sine in Zen Browser.
2. In Sine settings, enable JavaScript mods from unofficial sources.
3. Install this mod from a GitHub repository after uploading this folder to your own repo, or install locally using Sine's local mod option if available.
4. Restart Zen.

## Preferences
Set in `about:config` (create the preference if needed):

| Preference | Type | Default | Description |
|---|---|---:|---|
| `sine.grabpan.enabled` | Boolean | `true` | Enable/disable the mod |
| `sine.grabpan.modifier` | String | `Alt` | `Alt`, `Ctrl`, `Shift`, or `Space` |
| `sine.grabpan.mouseButton` | Integer | `0` | `0` left, `1` middle, `2` right |
| `sine.grabpan.cursor` | Boolean | `true` | Show grab/grabbing cursor |
| `sine.grabpan.invertX` | Boolean | `false` | Invert horizontal movement |
| `sine.grabpan.invertY` | Boolean | `false` | Invert vertical movement |
| `sine.grabpan.ignoreInteractive` | Boolean | `true` | Don't initiate on links, form fields, media, or draggable elements |

## Notes / limitations
- This is an experimental first build. Browser chrome, PDFs, and some special pages are not handled.
- It targets the scrollable ancestor beneath the cursor. If no scrollable ancestor is found, it falls back to the page.
- It may not work on some pages that aggressively intercept mouse events or in cross-origin embedded frames.
- JavaScript Sine mods have privileged browser access. Review the script before installing.
# ZolfModsGrabToPan
