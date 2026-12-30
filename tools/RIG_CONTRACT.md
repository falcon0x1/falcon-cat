# rig.js contract

ES module for GJS. No imports except `cairo` if needed (`import Cairo from 'cairo'`) and nothing from Shell/St/Clutter.
Pure and stateless: the same arguments always paint the same pixels (no Math.random, no module state that changes output).

    export const EXTENT = {left, right, up, down};      // positive cat units from the origin that bound everything drawn, any pose
    export function drawCat(cr, pose, coat)             // coat: see coats.js; coat.eyes is 'bright' or 'rings', coat.edge draws the sticker edge, coat.build 'plush' or 'sleek' (own proportions, camera and poses),
                                                        // coat.plain: one flat shape, no contours but a few soft lines

## Space
- Origin = the point on the ground under the middle of the body. x right, y DOWN (cairo). Caller has already translated/scaled.
- Unit: a standing cat seen from the side is ~100 units from paw soles (y≈0) to ear tips (y≈-100), and ~95-110 units nose to rump, tail extra.
- Camera looks down at roughly 35 degrees: ground-plane depth is foreshortened (~0.55) and up on the body is up on screen (~0.82).
- `yaw`: heading on the ground, continuous. 0 = faces screen right, PI/2 = faces the viewer (down), PI = left, -PI/2 = faces away (up).
  Every yaw must look right; no snapping between a few fixed views, no mirrored pops.

## pose (all numbers, all always present; every one may be fractional, and combinations happen during transitions)
- yaw, t (seconds, drives breathing and idle tail sway), 
- stride 0..1 wraps: gait phase. moving 0..1: gait amplitude (0 = standing still). run 0..1: 0 = walk, 1 = gallop (longer, lower, spine flexes).
- sit 0..1: 0 standing, 1 sitting upright on haunches, tail wrapped/resting.
- nap 0..1: 0 awake, 1 curled/loafed on the ground asleep, eyes closed. The brain always reaches it through sit=1; blend sit->nap.
- swat 0..1 one-shot (0 and 1 = no swat): a front paw winds up, hits the ground just in front of the cat at ~0.4, returns. swatSide -1|1 picks the paw. Works standing and sitting.
- roll 0..1 one-shot (0 and 1 = normal): drops onto its side, rolls over its back with paws in the air, gets back up.
- stretch 0..1 one-shot (0 and 1 = normal): front paws reach forward, chest down, rump up, then recover.
- reach 0..1: 1 keeps the eyes open during a stretch, for pulling at something.
- loaf 0..1: sitting becomes lying on its belly, paws tucked in.
- walks, shown while moving and not running: sneak (low, long careful steps), prance (high steps, head up), weary (head and
  tail down, short steps), trot (diagonal legs together). Runs: bound (both sides together, big leaps), wild (wide eyes, puffed
  tail). Each 0..1. skid 0..1 one-shot: brakes on stiff front legs.
- tug 0..1: both front paws hold something in front of it (about 58 units ahead) and it leans back, hind legs braced;
  the stride then moves only the hind legs.
- dangle 0..1, with sit: the tail hangs down over the edge it sits on.
- both 0..1: the other paw joins the swat. miss 0..1: the swat lands wide.
- jump 0..1 one-shot: a fright, straight up with a puffed tail. angry 0..1: cross eyes. tilt 0..1: puzzled head.
- hop 0..1 one-shot (0 and 1 = on the ground): a leap, shadow stays below. crouch 0..1: low with the rump up, wiggling.
- lean, bend -1..1 (0 = none): how far the soft parts are behind when it speeds up or turns; squish -0.25..0.25: flatter and wider.
- aloft >= 0: how many units the origin is above the ground, where the shadow is.
- groom 0..1 one-shot, only while sitting: licks the swatSide paw, then wipes its face with it.
- happy 0..1: eyes closed in an upward curve, bouncing. dizzy 0..1: spiral eyes; with roll held at 0.5 the paws paddle.
- mouth 0..1 (meow), blink 0..1 (1 = closed), ears -1..1 (-1 flattened back, 1 perked), headYaw -1..1 and headPitch -1..1 (look relative to the body, about +-50 and +-25 degrees), tail -1..1 (extra tail swing)

## Look
- Sticker cat: one continuous outline of `coat.outline`, ~4 units wide, round the whole silhouette (never between body parts), over a soft drop shadow on the ground.
- Flat fills plus sparse interior contour lines in `coat.line` where one part overlaps another, so limbs read on a black cat.
- It is shown at 64-128 px tall most of the time. Big readable head and ears (head ~40% of height), big eyes, clear legs. Charming first, anatomical second.
- Organic silhouette: neck, shoulders, haunches and tail flow into each other; no visible balls or sausage joints.
- ORIGINAL character. Do not look at, copy or imitate any existing product's cat art, including catcursor.space.

## Budget
- drawCat <= 1.2 ms median in gjs at 160x160 px. It runs inside the compositor process every frame.
- No text, no images, no temporary surfaces larger than needed. Dispose anything that needs it.

## Rolling and chasing
- ball 0..1: rolled up; over: how far round it has rolled, in radians, forwards is positive.
- curl -1..1: bent into a ring after its tail, to its left or right.

`coat.build` is plush, sleek, ink (Shadow: a big head, broad ears, stout legs, a true profile with one eye), pixel (pixel.js: Shadow's
skeleton on a coarse grid; yaw, stride and time go in steps) or falcon.

## Goats
`goat` and `ibex` are the plush skeleton with horns, ears, beard, hooves and a stub of a tail; `hoofed` in the build
switches all of it. A swat raises a hoof and then strikes with the horns. A groom is chewing.
`sip` and `read` 0..1 are for scene.js: how far the drink or the book is out, `treatAge` for how long.

## falcon.js
Takes the same pose and answers it in its own way; animals.js picks the drawing by `coat.build`. Three more numbers are only for it:
- fly 0..1: 0 on its feet, 1 in the air. flap 0..1 wraps: the beat of its wings. glide 0..1: holds them still.
- skid is braking with everything spread, swat a leap with the claws first, held at 0.4 with its wings over what it has,
  groom is preening. `lean` and `bend` also bank it in a turn.
