# Falcon Cat

Your mouse pointer becomes a dot, and a small cat, or a falcon, chases it around the desktop.
It is a GNOME Shell extension for GNOME 50, and works on Wayland. There is also a
[version for Windows](#windows).

**[Try it on the website](https://falcon0x1.github.io/falcon-cat/)**, without installing anything.

![The cats and the falcons](docs/coats.png)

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
| wait while something loads | drinks an iced coffee, reads a book or chases its tail, something else each time |
| scroll | rolls up and tumbles along with the wheel, forwards or backwards. On GNOME that is over the desktop and the top bar, and over apps too after `./install.sh --wheel` |
| shake the pointer side to side | runs in circles, falls over dizzy, shakes it off |
| work for 50 minutes | sits down with a coffee, says how long you have been at it and leaves the dot alone: time for a break. Reading counts, being away does not, and nothing is written down or sent |
| ask it to look after you | tells you when to rest your eyes, drink, go to bed or charge the laptop, and stays quiet while you focus for 25 or 50 minutes. You choose which, under **More settings** |
| stop for a second | sits down, watches the dot, sometimes pats it, washes its face |
| stop for seven seconds | tucks its paws in, like a loaf |
| stop for a bit longer | yawns, lies down and naps |
| nudge it after a long nap | stretches |

Leave the mouse alone for a moment and, now and then, something happens:

| Surprise | |
| --- | --- |
| A mouse | runs by, and the cat goes after it. It catches it one time; the next it slips and gets a tongue stuck out at it |
| Presents | it walks off and comes back with a fish, a sock or a ball of wool for you. Move the mouse to say thank you |
| A cardboard box | falls from the sky, and the cat gets in. Come close and out shoots a paw |
| Pushes a cup | off the top of a window, looking straight at you |
| Fights its tail | the tail started it |
| Midnight madness | after twelve at night: across the screen and back, for no reason |

Move on and it drops everything and comes along. There are no surprises while you type, or while something fills the screen.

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

## The falcon

Horus, Sahara and Blizzard are falcons. They have a body and ways of their own:

| You | The falcon |
| --- | --- |
| move the pointer far | flies after it, beating its wings and gliding |
| stop | spreads its wings to brake, and lands beside the dot |
| move a little | walks a few steps, nodding |
| click | leaps up and strikes with its claws, and spreads its wings over what it has while you hold |
| right or middle click | cries |
| stop for a while | preens, sinks down into its feathers and sleeps |

It does all the surprises as well.

## The cat icon in the top bar

Click it and a panel opens, with everything to choose as living pictures. The cat comes and sits on top of it, so you
see at once what you are choosing.

- **Fourteen cats, three falcons and two goats**, looking out of round windows. Shadow is plain black, slim and tall-eared, with a white outline that **Light edge** switches off; Nile is
  slim too, with spots. Pixel is made of squares, wears a hat and sleeps on a book. The goats, white Billy and Sinai the ibex,
  strike with their horns and bleat.
- **Size**, and **Show the cat**: off means your normal pointer back and no cat.
- **Mood**: *Calm* makes no jokes and no surprises, *Playful* has a surprise every few minutes, *Crazy* one every
  minute or so.
- **Surprises**: press one to see it right away. Untick those that should not come by themselves.
- **Sounds** are off by default.
- **More settings**: its eyes and light edge, sitting on windows, funny clicks, getting dizzy, rolling when you scroll,
  after how long it tells you to take a break, whether there is a dot instead of the
  arrow, its colour, what it turns into over links, text and edges (paws, a tail, fish, yarn, feathers, or the dot with
  signs), and **Reset everything**.

What would do nothing right now is greyed out.

The cat hides itself when an app hides the pointer (games, full-screen video), on the lock
screen, while the screen magnifier is on, and in pictures taken with the screenshot tool.

## Windows

The same cat for Windows 10 and 11, in `windows/`. It is an early version. The cat icon sits in the
notification area by the clock (perhaps behind the little `^`). Click it and a small panel opens, with everything to
choose as pictures. The cat comes and sits on top of it, so you see at once what you are choosing. The right mouse
button has a short menu: show the cat, surprise me, settings, quit.

**[Download the installer](https://github.com/falcon0x1/falcon-cat/releases/latest)**, open it, then start Falcon Cat
from the Start menu.

Windows warns about an unknown publisher the first time, because the installer is not signed:
**More info**, then **Run anyway**.

What is different from GNOME:

- The cat cannot sit on top of some full-screen games, the Start menu or permission prompts.
- It does not see clicks on programs that run as administrator.
- It shows up in screenshots, unless you choose **Hide from screen sharing** under **More settings**.
- **Ctrl + Alt + K** shows or hides it from anywhere.

To build it on Windows you need Node and Rust: `npm install` and `npm run build` in `windows/`. On Linux,
with mingw-w64 and nsis, `npm run build-from-linux` makes the same installer. Every push also builds one, under
**Actions** on GitHub.

## If something goes wrong

    gnome-extensions disable falcon-cat@local

brings the normal pointer back at once. On Windows, end `falcon-cat` in the Task Manager; the normal
pointer comes back by itself.

## For tinkering

- `falcon-cat@local/rig.js` draws the cat, `brain.js` decides what it does, `overlay.js` puts it on
  screen, `extension.js` starts it all, `panel.js` is the settings panel and `pictures.js` what moves in it, `pixel.js` draws the cat made of squares, `surprises.js`
  has the little stories, `props.js` draws the mouse, the box and the rest, `coats.js` has the colours,
  `dot.js` is the dot, `pointers.js` the paws and tails, `shapes.js` recognises the pointer's shape,
  `effects.js` the hearts, stars, dust and Zs.
- `gjs -m tools/test-brain.js` checks the behaviour, `gjs -m tools/test-shapes.js` the recognition
  of pointer shapes. `tools/test-shell.sh` runs the extension in
  throwaway headless shells with a virtual mouse, away from your session.
- `gjs -m tools/render.js falcon-cat@local/rig.js <folder>` then `tools/check.py <folder>` renders
  every pose and checks the drawing.
- `scene.js` and all the drawing files are shared with Windows. There, `windows/src/cairo.js` draws them on a
  web page, `windows/src/panel.js` is the settings panel, `windows/src-tauri` is the window, the mouse and the system pointers, and
  `node windows/test/run.mjs` tries the page with a pretend Windows (needs Playwright).

## License

Copyright © 2026 [falcon0x1](https://github.com/falcon0x1). All rights reserved.

You can use Falcon Cat for free. You may not publish or sell it, or parts of it, or present it as your own work.
Share the link instead. The full terms are in [LICENSE](LICENSE).
