# Falcon Cat

Your mouse pointer becomes a dot, and a small cat chases it around the desktop.
It is a GNOME Shell extension for GNOME 50, and works on Wayland. There is also a
[version for Windows](#windows).

![The eight coats](docs/coats.png)

## Install

    ./install.sh

Then log out and back in once (GNOME only finds new extensions at login).
To remove it: `./install.sh --remove`

## What the cat does

| You | The cat |
| --- | --- |
| move the pointer | walks after it, or gallops if you are quick |
| wake it and move | plods along, head down and half asleep |
| stroke it, then move | struts, tail and paws high |
| move slowly | now and then sneaks up on the dot |
| chase it for a while | goes wild: wide eyes, puffed tail |
| stop suddenly | leaps the last bit, or skids to a halt |
| click | hits the dot with its whole body behind it, and keeps its paw down while you hold |
| double click | slams both paws down: BONK! |
| click like mad | drums on the dot with both paws, then sits there panting |
| hold the button | pins the dot and wiggles; let go and it jumps |
| click while it sleeps | gives you a cross look |
| click once, now and then | misses, and wonders why |
| stroke slowly back and forth next to it | is happy: purrs, dances, hearts |
| twitch the dot a little | crouches, wiggles and pounces |
| right or middle click | meows, and every third time gets a fright |
| shake the pointer side to side | runs in circles, falls over dizzy, shakes it off |
| stop for a second | sits down, watches the dot, sometimes pats it, washes its face |
| stop for seven seconds | tucks its paws in, like a loaf |
| stop for a bit longer | yawns, lies down and naps |
| nudge it after a long nap | stretches |

The centre of the dot is exactly where you click. The cat keeps to one side so it does not
cover it, and clicks go straight through the cat.

Where the arrow would change shape, the dot turns into paws and the cat joins in:

| Pointer | Paws | The cat |
| --- | --- | --- |
| resize, in any direction | two paws pulling apart | stretches towards the edge; while you drag, it holds on and pulls with you |
| link | a paw reaching up | raises its paw, and presses when you do |
| text | a thin bar between two small paws | sits down and leaves the text alone |
| busy | paw prints going round | chases its tail |
| grab | a paw that closes | |

Any other shape, such as "not allowed" or a drawing app's brush, is shown by the real pointer.

## The cat icon in the top bar

- **Pause the cat**: normal pointer back, cat gone.
- **Coat** and **Size**: eight cats, 48 to 200 pixels tall. Shadow is plain black, slim and
  tall-eared.
- **Eyes**: bright ones with a sparkle, or thin rings. They match the cat unless you pick one.
- **Outline**: the light edge round the cat, which keeps it visible on dark windows. Every cat has it
  except Shadow, unless you switch it on or off.
- **Dot**: the colour of the dot. It matches the cat unless you pick black, white, gold or a red,
  green or blue laser.
- **Resize, link and text**: what the pointer turns into there. Paws, a tail, the dot with small
  signs, or your system's own.
- **Funny clicks**: switch it off for one plain swat per click.
- **Keep the normal pointer**: the cat follows your usual pointer instead of a dot.
- **Sits on windows**: when you leave the mouse alone for a while, it may go and sit on top of the window you
  are using, tail hanging down, until you move again. Not on a maximized window: there is no room above it.
- **Sounds**: meow, chirp, purr and a soft pat. Off by default.

The cat hides itself when an app hides the pointer (games, full-screen video), on the lock
screen, while the screen magnifier is on, and in pictures taken with the screenshot tool.

## Windows

The same cat for Windows 10 and 11, in `windows/`. It is a first trial version. The cat icon sits in the
notification area by the clock (perhaps behind the little `^`), with the same menu, plus
**Start with Windows** and **Quit**.

**[Download the installer](https://github.com/falcon0x1/falcon-cat/releases/latest)**, open it, then start Falcon Cat
from the Start menu.

Windows warns about an unknown publisher the first time, because the installer is not signed:
**More info**, then **Run anyway**.

What is different from GNOME:

- Sizes are picked from a list instead of a slider.
- The cat cannot sit on top of some full-screen games, the Start menu or permission prompts.
- It does not see clicks on programs that run as administrator.
- It shows up in screenshots.

To build it on Windows you need Node and Rust: `npm install` and `npm run build` in `windows/`. On Linux,
with mingw-w64 and nsis, `npm run build-from-linux` makes the same installer. Every push also builds one, under
**Actions** on GitHub.

## If something goes wrong

    gnome-extensions disable falcon-cat@local

brings the normal pointer back at once. On Windows, end `falcon-cat` in the Task Manager; the normal
pointer comes back by itself.

## For tinkering

- `falcon-cat@local/rig.js` draws the cat, `brain.js` decides what it does, `overlay.js` puts it on
  screen, `extension.js` is the menu, `coats.js` has the colours,
  `dot.js` is the dot, `pointers.js` the paws and tails, `shapes.js` recognises the pointer's shape,
  `effects.js` the hearts, stars, dust and Zs.
- `gjs -m tools/test-brain.js` checks the behaviour, `gjs -m tools/test-shapes.js` the recognition
  of pointer shapes. `tools/test-shell.sh` runs the extension in
  throwaway headless shells with a virtual mouse, away from your session.
- `gjs -m tools/render.js falcon-cat@local/rig.js <folder>` then `tools/check.py <folder>` renders
  every pose and checks the drawing.
- `scene.js` and all the drawing files are shared with Windows. There, `windows/src/cairo.js` draws them on a
  web page, `windows/src-tauri` is the window, the mouse and the system pointers, and
  `node windows/test/run.mjs` tries the page with a pretend Windows (needs Playwright).
