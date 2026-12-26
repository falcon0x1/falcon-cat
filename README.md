# Falcon Cat

Your mouse pointer becomes a red laser dot, and a small cat chases it around the desktop.
It is a GNOME Shell extension for GNOME 50, and works on Wayland.

![The seven coats](docs/coats.png)

## Install

    ./install.sh

Then log out and back in once (GNOME only finds new extensions at login).
To remove it: `./install.sh --remove`

## What the cat does

| You | The cat |
| --- | --- |
| move the pointer | walks after it, or gallops if you are quick |
| click | swats at the dot, and keeps its paw down while you hold |
| right or middle click | meows |
| shake the pointer side to side | rolls over |
| stop for a second | sits down and watches the dot |
| stop for ten seconds | curls up and naps |
| nudge it after a long nap | stretches |

The centre of the dot is exactly where you click. The cat keeps to one side so it does not
cover it, and clicks go straight through the cat.

## The cat icon in the top bar

- **Pause the cat**: normal pointer back, cat gone.
- **Coat** and **Size**: seven cats, 48 to 200 pixels tall.
- **Keep the normal pointer**: the cat follows your usual pointer instead of a dot. Handy if you
  miss the text and resize cursors, which a dot cannot show.
- **Sounds**: meow, chirp and purr. Off by default.

The cat hides itself when an app hides the pointer (games, full-screen video), on the lock
screen, while the screen magnifier is on, and in pictures taken with the screenshot tool.

## If something goes wrong

    gnome-extensions disable falcon-cat@local

brings the normal pointer back at once.

## For tinkering

- `falcon-cat@local/rig.js` draws the cat, `brain.js` decides what it does, `overlay.js` puts it on
  screen, `extension.js` is the menu, `coats.js` has the colours.
- `gjs -m tools/test-brain.js` checks the behaviour. `tools/test-shell.sh` runs the extension in
  throwaway headless shells with a virtual mouse, away from your session.
- `gjs -m tools/render.js falcon-cat@local/rig.js <folder>` then `tools/check.py <folder>` renders
  every pose and checks the drawing.
