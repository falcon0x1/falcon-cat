// gjs -m tools/test-brain.js : behaviour checks with a simulated pointer.
import System from 'system';
import {CatBrain, STANDOFF_U} from '../falcon-cat@local/brain.js';
import {WorkClock} from '../falcon-cat@local/breaks.js';
import {Care} from '../falcon-cat@local/care.js';
import {SURPRISES} from '../falcon-cat@local/surprises.js';
import {isArrow} from '../falcon-cat@local/dot.js';

let failed = 0;
const ok = (cond, what) => { print(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const SIZE = 96, k = SIZE / 100, DT = 1 / 60;
const RANGES = {stride: [0, 1], moving: [0, 1], run: [0, 1], sit: [0, 1], nap: [0, 1], loaf: [0, 1], swat: [0, 1], roll: [0, 1], stretch: [0, 1],
    reach: [0, 1], sneak: [0, 1], prance: [0, 1], weary: [0, 1], trot: [0, 1], bound: [0, 1], wild: [0, 1], skid: [0, 1], both: [0, 1], tug: [0, 1], dangle: [0, 1], miss: [0, 1], jump: [0, 1], angry: [0, 1], tilt: [0, 1], hop: [0, 1], crouch: [0, 1], groom: [0, 1], happy: [0, 1], dizzy: [0, 1], lean: [-1, 1], bend: [-1, 1], squish: [-.25, .25], aloft: [0, 200], fly: [0, 1], flap: [0, 1], glide: [0, 1],
    mouth: [0, 1], blink: [0, 1], ears: [-1, 1], headYaw: [-1, 1], headPitch: [-1, 1], tail: [-1, 1], yaw: [-3.15, 3.15], t: [0, 1e9]};

function make(size = SIZE) {
    const sounds = [], b = new CatBrain({size, random, onSound: s => sounds.push(s)});
    b.place(800, 500);
    let x = 800, y = 500;
    const run = (secs, move = () => {}) => {
        for (let i = 0; i < secs / DT; i++) {
            const p = move(i * DT); if (p) [x, y] = p;
            const oldYaw = b.pose.yaw, [ox, oy] = [b.x, b.y];
            if (c.edge)
                b.setWindow(b.atRest ? c.edge : null); // as overlay.js does
            b.step(DT, x, y);
            const p2 = b.pose;
            for (const [n, [lo, hi]] of Object.entries(RANGES))
                if (!(p2[n] >= lo && p2[n] <= hi)) { ok(false, `${n}=${p2[n]} out of range`); System.exit(1); }
            const dy = Math.abs(p2.yaw - oldYaw), turn = Math.min(dy, Math.PI * 2 - dy);
            if (turn > 0.25) { ok(false, `yaw jumped ${turn}`); System.exit(1); }
            if (Math.hypot(b.x - ox, b.y - oy) > 100) { ok(false, 'cat teleported'); System.exit(1); }
        }
    };
    const c = {b, run, sounds, dot: () => [x, y], jump: (nx, ny) => { x = nx; y = ny; }};
    return c;
}
// Standoff ellipses between cat and dot: < 0.75 would mean the cat covers the dot.
const gap = c => { const [x, y] = c.dot(), dx = (x - c.b.x) / k, dy = (y - c.b.y) / k; return Math.hypot(dx / STANDOFF_U.side, dy / (dy > 0 ? STANDOFF_U.toward : STANDOFF_U.away)); };

for (const [name, tx, ty] of [['right', 1500, 500], ['left', 100, 500], ['down', 800, 880], ['up', 800, 60], ['diagonal', 1500, 60], ['4k corner', 3800, 2100]]) {
    const c = make(); c.run(.3); c.jump(tx, ty); c.run(1.1);
    ok(gap(c) > .75 && gap(c) < 1.35, `reaches the dot after a jump ${name} (gap ${gap(c).toFixed(2)})`);
    const [x, y] = [c.b.x, c.b.y]; c.run(1); ok(Math.hypot(c.b.x - x, c.b.y - y) < 6, `  and stands still there`);
    const d = c.dot(), want = Math.atan2((d[1] - c.b.y) / .55, d[0] - c.b.x), off = Math.abs(Math.atan2(Math.sin(want - c.b.pose.yaw), Math.cos(want - c.b.pose.yaw)));
    ok(off < .8, `  facing it (off by ${off.toFixed(2)} rad)`);
}
for (const [tx, ty] of [[3800, 2100], [60, 480], [1500, 900], [2500, 40]]) { const c = make(); c.run(.4); c.jump(tx, ty); c.run(.25); let back = 0, spin = 0, far = 1e9;
  for (let i = 0; i < 60; i++) { c.run(1 / 60); const d = Math.hypot(tx - c.b.x, (ty - c.b.y) / .55), a = Math.atan2((ty - c.b.y) / .55, tx - c.b.x) - c.b.pose.yaw; back = Math.max(back, d - far); far = Math.min(far, d); spin = Math.max(spin, Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))); }
  ok(back < 8 && spin < .9, `arrives without overrunning or spinning (back ${back.toFixed(1)} px, off ${spin.toFixed(2)} rad)`); }
{ const c = make(); c.run(1); const [x0, y0] = [c.b.x, c.b.y];
  c.run(2, t => [800 + 8 * Math.sin(t * 5), 500 + 5 * Math.cos(t * 4)]);
  ok(Math.hypot(c.b.x - x0, c.b.y - y0) < 2, 'small precise movements do not make it shuffle'); }
{ const c = make(); c.run(.5); let worst = 9; 
  for (let i = 0; i < 200; i++) { c.run(1 / 60, () => [800 - i * 2, 500]); if (i > 60) worst = Math.min(worst, gap(c)); }
  ok(worst > .3, `gets out of the way when the dot moves slowly through it (closest ${worst.toFixed(2)})`); }
{ const c = make(); c.run(.8); ok(c.b.pose.sit === 0, 'still standing after 0.8 s'); c.run(1.4); ok(c.b.pose.sit === 1, 'sits after about 2 s');
  ok(c.b.fps === 15, 'idles at 15 fps'); c.run(9.3); ok(c.b.pose.loaf === 1 && c.b.pose.nap === 0, 'tucks its paws in first'); c.run(4.2); ok(c.b.pose.nap === 1 && c.b.pose.blink === 1, 'asleep after about 15 s'); ok(c.sounds.join() === 'purr', 'purrs once'); ok(c.b.fps === 8, 'sleeps at 8 fps');
  ok(!c.b.dormant, 'not dormant yet'); { const t = c.b.pose.t; for (let i = 0; i < 8; i++) c.b.step(1 / 8, c.b._px, c.b._py); ok(Math.abs(c.b.pose.t - t - 1) < .01, 'time does not slow down when it is drawn less often'); } c.run(11); ok(c.b.dormant && c.b.fps === 0, 'dormant after a long sleep'); ok(c.b.snoring === 1, 'Zs showing');
  c.run(.5, t => [800 + t * 20, 500]); ok(c.b.pose.nap === 0 && c.b.pose.stretch > 0 && c.sounds.at(-1) === 'chirp', 'wakes with a stretch on a small nudge');
  c.run(3); ok(c.b.pose.stretch === 0 && !c.b.dormant, 'finishes the stretch'); }
{ const c = make(); c.run(30); c.run(1.2, t => [800 + Math.min(1, t * 4) * 900, 500]); ok(gap(c) < 1.6, `wakes and chases a fast move (gap ${gap(c).toFixed(2)})`); }
{ const c = make(); c.run(.5); c.b.press(); c.run(.1); const s1 = c.b.pose.swatSide; ok(c.b.pose.swat > 0, 'swats on click'); c.run(.5); ok(c.b.pose.swat === .4, 'keeps the paw down while the button is held'); c.b.release(); c.run(.4); ok(c.b.pose.swat === 0, 'lifts it on release');
  c.b.press(); c.b.release(); c.run(.1); ok(c.b.pose.swatSide === -s1, 'alternates paws'); }
{ const c = make(); c.run(30); c.b.press(); c.b.release(); c.run(.35); ok(c.b.pose.swat > 0 && c.b.pose.nap < .4 && c.b.pose.stretch === 0, 'a click wakes it into a swat'); }
{ const c = make(); c.run(.5); c.b.meow(); c.b.meow(); c.run(.15); ok(c.b.pose.mouth > .8 && c.sounds.join() === 'meow', 'meows once per right click'); }
// A lithe cat takes fewer, longer strides at the same speed, and still gets there.
{ const strides = lithe => { const c = make(); c.b.setLithe(lithe); c.run(.5); let n = 0, last = c.b.pose.stride;
    c.run(2.5, t => { const s = c.b.pose.stride; n += (s - last + 1) % 1; last = s; return [800 + 280 * t, 500]; });
    const run = c.b.pose.run; c.run(2, () => [1500, 500]); return {n: n / 2.5, run, gap: gap(c)}; };
  const stiff = strides(false), lithe = strides(true);
  ok(lithe.n < 2.8 && lithe.n < .8 * stiff.n, `a lithe cat takes fewer strides (${lithe.n.toFixed(1)} a second, not ${stiff.n.toFixed(1)})`);
  ok(lithe.run > .8 && stiff.run < .4, '  and runs where another trots'); ok(lithe.gap < 1.3, `  and arrives (gap ${lithe.gap.toFixed(2)})`); }
for (const [tx, ty] of [[3800, 2100], [60, 480], [1500, 900], [2500, 40]]) { const c = make(); c.b.setLithe(true); c.run(.4); c.jump(tx, ty); c.run(1.6);
  const [x, y] = [c.b.x, c.b.y]; ok(gap(c) < 1.4, `lithe: reaches ${tx},${ty} (gap ${gap(c).toFixed(2)})`); c.run(1); ok(Math.hypot(c.b.x - x, c.b.y - y) < 8, '  and stands still there'); }
{ const c = make(); c.run(.3); const y0 = c.b.pose.yaw; let turned = 0, last = y0, happy = 0;
  c.run(1.2, t => { const y = c.b.pose.yaw; turned += Math.abs(Math.atan2(Math.sin(y - last), Math.cos(y - last))); last = y; happy = Math.max(happy, c.b.pose.happy); return [800 + 90 * Math.sin(t * 26), 500]; });
  ok(turned > 4, `shaking makes it run in circles (${turned.toFixed(1)} rad)`); ok(happy === 0, '  and is not taken for petting');
  c.run(1.6); ok(c.b.pose.roll === .5 && c.b.pose.dizzy === 1, '  then lies dizzy on its back'); ok(Math.sin(c.b.pose.yaw) > .5, '  with its face to you');
  c.run(3.5); ok(c.b.pose.roll === 0 && c.b.pose.dizzy === 0, '  and gets back up'); }
{ const c = make(); c.run(.5); c.run(2.6, t => [800 + 30 * Math.sin(t * 8), 500]); ok(c.b.pose.happy === 1 && c.sounds.join() === 'purr', 'slow strokes beside it make it happy');
  c.run(2.5); ok(c.b.pose.happy === 0 && c.b.pose.sit === 1, '  until they stop'); }
{ const c = make(); c.run(.5); let crouch = 0, swat = 0; c.run(4, t => { crouch = Math.max(crouch, c.b.pose.crouch); swat = Math.max(swat, c.b.pose.swat); return [800 + 6 * Math.sin(t * 9), 500]; }); ok(crouch === 1 && swat > .4, 'stalks and swats at a dot that keeps twitching'); }
{ const c = make(); c.run(.5); let hop = 0, dust = 0; c.run(1.5, t => { hop = Math.max(hop, c.b.pose.hop); dust = Math.max(dust, c.b.dust); return [Math.min(2200, 800 + t * 4000), 500]; }); ok(hop > .8 && dust > .8, 'ends a gallop with a leap and a puff of dust'); }
{ const c = make(); let groom = 0, yawn = 0; for (let i = 0; i < 800; i++) { c.run(1 / 60); groom = Math.max(groom, c.b.pose.groom); if (c.b.pose.nap === 0) yawn = Math.max(yawn, c.b.pose.mouth); } ok(groom > .95 && yawn > .9, 'washes, then yawns before the nap'); }
{ const c = make(); c.run(.5); let burst = 0; for (let i = 0; i < 3; i++) { c.b.press(); c.b.release(); c.run(.2, () => { burst = Math.max(burst, c.b.burst); }); } ok(burst > 0, 'a landed swat bursts');
  c.run(.5); ok(Math.abs(c.b.pose.swat - .2) < .01, 'after quick clicks a paw stays up, ready'); c.run(1.5); ok(c.b.pose.swat === 0, '  but not for ever'); }
{ const c = make(); c.run(.5); c.b.setMood('resize'); c.run(.1); ok(c.b.pose.stretch === 0, 'does not react to an edge it only crosses'); c.run(.8); ok(Math.abs(c.b.pose.stretch - .48) < .001 && c.b.pose.sit === 0, 'stretches towards a window edge');
  c.b.setMood(null); c.run(.4); ok(c.b.pose.stretch === 0, '  and lets go'); c.b.setMood('resize'); c.run(30); ok(c.b.pose.nap === 1 && c.b.pose.stretch === 0, '  or gets bored of it and naps'); }
{ const c = make(); c.run(.5); c.b.setMood('link'); c.run(.6); ok(Math.abs(c.b.pose.swat - .2) < .001, 'raises a paw over a link'); c.b.press(); c.b.release(); c.run(.1); ok(c.b.pose.swat > .4 && c.b.burst > 0, '  and presses it with you');
  c.run(.6); ok(Math.abs(c.b.pose.swat - .2) < .001, '  and offers again'); c.b.setMood(null); c.run(.4); ok(c.b.pose.swat === 0, '  until you leave'); }
{ const c = make(); c.run(.5); c.b.setMood('text'); c.run(3, t => [800 + 5 * Math.sin(t * 9), 500]); ok(c.b.pose.crouch === 0, 'does not stalk while you work on text'); c.run(1.2); ok(c.b.pose.sit === 1, '  but sits down soon'); }
{ const c = make(); c.run(.5); c.b.setMood('busy'); c.run(.6); let turned = 0, last = c.b.pose.yaw; c.run(3, () => { const y = c.b.pose.yaw; turned += Math.atan2(Math.sin(y - last), Math.cos(y - last)); last = y; }); ok(turned > 12, `chases its tail while things load (${turned.toFixed(1)} rad)`);
  c.run(4.5); const dirs = new Set(); c.b.setMood(null); c.run(1); c.b.setMood('busy'); let y1 = c.b.pose.yaw, ringed = 0; c.run(9, () => { const y = c.b.pose.yaw, d = Math.atan2(Math.sin(y - y1), Math.cos(y - y1)); if (Math.abs(d) > .1) dirs.add(Math.sign(d)); y1 = y; ringed = Math.max(ringed, Math.abs(c.b.pose.curl)); });
  ok(dirs.size === 2 && ringed > .9, '  bent into a ring, one way and then the other'); c.run(4); ok(c.b.pose.sit === 1 && Math.abs(c.b.pose.curl) < .01, '  then sits and waits'); }
{ let played = 0, pats = 0, burst = 0, nudge = 0; for (let i = 0; i < 20; i++) { const c = make(); let n = 0, last = 0, washed = 0; c.run(12, () => { const s = c.b.pose.swat; if (s && !last) n++; last = s; burst = Math.max(burst, c.b.burst); nudge = Math.max(nudge, c.b.nudge); washed = Math.max(washed, c.b.pose.groom); }); if (n) { played++; pats = Math.max(pats, n); } if (washed < .9) ok(false, 'washes after playing too'); } ok(played > 5 && played < 19 && pats === 3 && !burst && nudge > .9, `pats a resting dot now and then (${played} of 20 rests, up to ${pats} pats)`); }
{ let tried = 0; for (let i = 0; i < 60; i++) { const c = make(); let n = 0; while (!c.b.pose.swat && n++ < 400) c.run(1 / 60); if (!c.b.pose.swat) continue; tried++; c.run((i % 20) / 60); c.b.press(); c.run(.5); if (c.b.pose.swat !== .4) ok(false, `a click during a pat is lost (${i % 20} frames in)`); } ok(tried > 20, `clicks during a pat still count (${tried} tried)`); }
{ const c = make(); c.b.setMood('text'); let swat = 0; for (let i = 0; i < 8; i++) { c.run(6, () => { swat = Math.max(swat, c.b.pose.swat); }); c.run(.3, t => [800 + 400 * t, 500]); } ok(!swat, '  but not while you write'); }
{ const c = make(); c.run(11); c.run(.5, t => [800 + 900 * t, 500]); ok(c.b.pose.loaf === 0, 'gets up from a loaf at once'); }
const clicks = (c, n, gap, each = () => {}) => { for (let i = 0; i < n; i++) { c.b.press(); c.run(.05, () => { each(); }); c.b.release(); c.run(gap - .05, () => { each(); }); } };
{ const c = make(); c.run(.5); let both = 0, word = ''; const see = () => { both = Math.max(both, c.b.pose.both); if (c.b.word.age) word = c.b.word.text; }; clicks(c, 2, .18, see); c.run(.6, () => { see(); }); ok(both === 1 && /!$/.test(word), `a double click is a slam (${word})`); c.run(1.5); ok(!c.b.pose.swat && !c.b.word.age, '  and it is over soon'); }
{ const c = make(); c.run(.5); let hits = 0, last = 0; clicks(c, 16, .13, () => { if (c.b.burst && c.b.burst < last || c.b.burst && !last) hits++; last = c.b.burst; }); ok(c.b.pose.angry === 1 && hits > 5, `clicking like mad: a frenzy (${hits} hits)`); c.run(1.2); ok(c.b.tired > .5 && c.b.pose.sit === 1, '  then it is out of breath'); c.run(3); ok(c.b.tired === 0 && c.b.pose.angry === 0, '  and recovers'); }
{ const c = make(); c.run(.5); c.b.press(); c.run(1.4); ok(c.b.pose.both === 1 && c.b.pose.crouch === 1 && c.b.squash > 0, 'holding pins the dot'); c.b.release(); c.run(.15); ok(c.b.pose.jump > 0 && c.b.word.text === '!', '  and letting go makes it jump'); c.run(1.5); ok(!c.b.pose.jump && !c.b.pose.both && c.b.squash === 0, '  once'); }
{ const c = make(); c.run(.5); let missed = 0; for (let i = 0; i < 20; i++) { let m = 0; c.b.press(); c.b.release(); c.run(1.5, () => { m = Math.max(m, c.b.pose.miss); }); missed += m; } ok(missed >= 2 && missed <= 4, `misses now and then (${missed} of 20)`); }
{ const c = make(); c.b.setFunny(false); c.run(.5); let odd = 0; const see = () => { odd = Math.max(odd, c.b.pose.both, c.b.pose.angry, c.b.pose.miss, c.b.pose.jump, c.b.word.age); }; clicks(c, 16, .13, see); clicks(c, 12, .6, see); c.b.press(); c.run(1.5, () => { see(); }); c.b.release(); for (let i = 0; i < 4; i++) { c.b.meow(); c.run(1, () => { see(); }); } ok(odd === 0, 'none of that when switched off'); }
{ const c = make(); c.run(30); c.b.press(); c.b.release(); c.run(.4); ok(c.b.pose.angry > .9, 'a click that wakes it earns a cross look'); }
{ const c = make(); c.run(20); let x = 800; c.run(2.5, () => { x += 2; return [x, 500]; }); ok(c.b.pose.weary > .9 && c.b.pose.moving > .5, 'plods when it has just been woken'); c.run(8, () => { x += 2; return [x, 500]; }); ok(c.b.pose.weary < .05, '  until it is awake'); }
{ const c = make(); c.run(.5); c.run(2.6, t => [800 + 30 * Math.sin(t * 8), 500]); c.run(2.5); const [x0] = c.dot(); c.run(1.5, t => [x0 + 130 * t, 500]); ok(c.b.pose.prance > .9, 'struts after being stroked'); }
{ const seen = new Set(), c = make(); let x = 800; for (let i = 0; i < 30; i++) { c.run(1.8); const dir = i % 2 ? -1 : 1; c.run(1.5, () => { x += 2 * dir; return [x, 500]; }); seen.add(['sneak', 'prance'].find(g => c.b.pose[g] > .8) ?? 'plain'); } ok(seen.size === 3, `walks in different ways (${[...seen].join(', ')})`); }
{ const seen = new Set(), c = make(); let x = 800; for (let i = 0; i < 24; i++) { c.run(1.2); const dir = i % 2 ? -1 : 1; let top = {}; c.run(.8, () => { x += 25 * dir; for (const g of ['bound', 'wild']) if (c.b.pose.run > .5) top[g] = Math.max(top[g] ?? 0, c.b.pose[g]); return [x, 500]; }); seen.add(top.wild > .8 ? 'wild' : top.bound > .8 ? 'bound' : 'gallop'); } ok(seen.size === 3, `runs in different ways (${[...seen].join(', ')})`); }
{ const c = make(); c.run(.5); let ends = []; for (let i = 0; i < 4; i++) { let hop = 0, skid = 0; const from = c.dot()[0], to = i % 2 ? 800 : 2200; c.run(1.5, t => { hop = Math.max(hop, c.b.pose.hop); skid = Math.max(skid, c.b.pose.skid); return [from + (to - from) * Math.min(1, t * 2.9), 500]; }); ends.push(hop > .8 ? 'leap' : skid > .8 ? 'skid' : '-'); c.run(1); } ok(ends.join() === 'leap,skid,leap,skid', `ends its runs in turn (${ends})`); }
{ const c = make(); c.run(.5); let wild = 0; c.run(4, t => { wild = Math.max(wild, c.b.pose.wild); return [1500 + 1200 * Math.cos(t * 1.5), 1000 + 700 * Math.sin(t * 1.5)]; }); ok(wild > .9, 'goes wild on a long chase'); }
// Resizing: it holds on to the dot and pulls from the side it is going to.
for (const [name, angle, dx, dy] of [['right', 0, 1, 0], ['left', 0, -1, 0], ['down', Math.PI / 2, 0, 1], ['up', Math.PI / 2, 0, -1], ['a corner', Math.PI / 4, 1, 1]]) {
  const c = make(); c.run(.5); c.b.setMood('resize', angle); c.run(.5); c.b.press(); c.run(.4); const tug = c.b.pose.tug; let [x, y] = c.dot(), off = 0, back = 0;
  c.run(1.6, t => { if (t > .8) { off = Math.max(off, Math.hypot(c.b.x - x, (c.b.y - y) / .55) / k); back = Math.max(back, c.b.pose.moving); } return [x += 4 * dx, y += 4 * dy]; });
  const ahead = (c.b.x - x) * dx + (c.b.y - y) * dy;
  ok(tug === 1 && off < 75 && ahead > 0 && back > .9, `pulls a window ${name} with you (${off.toFixed(0)} units from the dot, ${ahead.toFixed(0)} px ahead)`);
  c.b.release(); c.run(1.5); ok(c.b.pose.tug === 0 && gap(c) < 1.4, '  and lets go'); }
{ const c = make(); c.run(.5); c.b.setMood('resize', 0); c.run(.5); c.b.press(); let x = 800, face = 1, sides = new Set(); for (const d of [1, -1, 1]) { c.run(1.2, () => { face = Math.min(face, Math.sin(c.b.pose.yaw)); return [x += 5 * d, 500]; }); sides.add(Math.sign(c.b.x - x) === d); }
  ok(sides.size === 1 && sides.has(true), '  jumps to the other side when you turn round'); ok(face > -.3, `    with its face to you (${face.toFixed(2)})`); }
{ const c = make(); c.run(.5); c.b.setMood('resize', 0); c.run(.5); c.b.press(); c.run(.05); c.b.release(); let tug = 0; c.run(.6, () => { tug = Math.max(tug, c.b.pose.tug); }); ok(tug === 0, '  but a mere click on an edge is a swat'); }
// Sitting on a window.
{ let went = 0, covers = 0; for (let i = 0; i < 20; i++) { const c = make(); c.b.setWindow({x: 500, y: 300, width: 700}); c.run(12); if (c.b.y === 300 && c.b.pose.sit === 1 && c.b.pose.dangle === 1) went++; if (Math.abs(c.b.x - 800) < 70 && c.b.y > 480) covers++; } ok(went > 6 && went < 20, `sits on the window now and then (${went} of 20 rests)`); }
const climb = () => { for (;;) { const c = make(); c.b.setWindow({x: 500, y: 300, width: 700}); c.run(12); if (c.b.y === 300) return c; } };
{ const c = climb(); c.run(6); ok(c.b.pose.nap === 1 && c.b.pose.dangle === 1, '  and naps there'); c.run(1.8, t => [800 + 100 * Math.min(1, t), 500]); ok(gap(c) < 1.4 && c.b.pose.dangle === 0, `  comes back when the dot moves (gap ${gap(c).toFixed(2)})`); }
{ const c = climb(); c.b.setWindow({x: 540, y: 330, width: 700}); c.run(.1); ok(c.b.y === 330, '  rides along when the window moves'); c.b.setWindow(null); c.run(.2); ok(c.b.word.text === '!', '  gets a fright when it closes'); c.run(3); ok(gap(c) < 1.4, '  and comes back'); }
{ let up = 0; for (let i = 0; i < 10; i++) { const c = make(); c.b.setClimbs(false); c.b.setWindow({x: 500, y: 300, width: 700}); c.run(12); up += c.b.y < 400; } ok(up === 0, '  or never, when switched off'); }
// Surprises: every story, from anywhere on the screen, has to end with the cat back at the dot.
const AREA = {x: 0, y: 30, width: 1920, height: 1050};
const story = (kind, px = 800, py = 500, spirit = 'playful', size = SIZE) => {
  const c = make(size); c.b._surprises.hour = 1; c.b.setSurprises([kind], spirit); c.b.setClimbs(kind === 'cup'); c.b.setArea(AREA); c.b.place(px, py); c.jump(px, py);
  if (kind === 'cup') { c.edge = {x: 500, y: 300, width: 700}; for (let i = 0; i < 40 && !c.b._perch?.up; i++) { c.run(14); if (!c.b._perch?.up) { c.jump(px + i % 2 * 5, py); } } }
  return c; };
for (const {id} of SURPRISES) {
  let seen = 0, back = 0, longest = 0, props = 0, sounds = new Set();
  const spots = id === 'cup' ? [[800, 500], [600, 700], [1150, 900]] : [[800, 500], [10, 40], [1910, 1070], [960, 1075], [15, 1000], [1900, 35], [400, 600], [1500, 300]];
  for (const [i, [px, py]] of spots.entries()) {
    const c = story(id, px, py, 'calm', [48, 96, 200][i % 3]); c.run(1.5); c.b.surprise(); let t = 0;
    while (!c.b._surprises.playing && t < 8) { c.run(.1); t += .1; }
    seen += c.b._surprises.playing; t = 0;
    while (c.b._surprises.playing && t < 60) { c.run(.05); t += .05; props = Math.max(props, c.b.prop?.alpha ?? 0); }
    longest = Math.max(longest, t); c.sounds.forEach(s => sounds.add(s)); c.run(4);
    if (!c.b.prop && !c.b.boxed && (id === 'cup' || Math.hypot(px - c.b.x, py - c.b.y) < 170 * [.48, .96, 2][i % 3])) back++; else print(`     ${id} from ${px},${py}: cat at ${c.b.x.toFixed()},${c.b.y.toFixed()} prop ${c.b.prop?.kind}`); }
  ok(seen === spots.length && back === seen && longest < 45, `${id}: ${seen} of ${spots.length} start, ${back} end well, at most ${longest.toFixed(0)} s, sounds: ${[...sounds].join(' ')}`);
  ok(props === (['tail', 'midnight'].includes(id) ? 0 : 1), '  with its thing on the screen'); }
{ let caught = 0, laughed = 0; for (let i = 0; i < 2; i++) { const c = story('mouse', 960, 500); c.b._surprises._catches = !!i; c.run(1.5); c.b.surprise(); c.run(22, () => { const p = c.b.prop; if (p?.caught) caught |= 1 << i; if (p?.tongue) laughed |= 1 << i; }); } ok(caught + laughed === 3 && caught && laughed, `it catches the mouse one time and not the next (${caught}, ${laughed})`); }
{ let word = 0, happy = 0; for (const thank of [true, false]) { const c = story('present'); c.run(1.5); c.b.surprise(); let t = 0; while (!c.b._surprises.stubborn && t++ < 600) c.run(.05); if (thank) c.run(.3, u => [800 + 60 * u, 500]); let h = 0; c.run(2, () => { h = Math.max(h, c.b.pose.happy); }); if (thank) happy = h; else word = h; } ok(happy > .9 && word === 0, `is happy if you thank it for the present, and only then (${happy.toFixed(1)}, ${word.toFixed(1)})`); }
{ const c = story('box'); c.run(1.5); c.b.surprise(); let t = 0; while (!(c.b.boxed > .9) && t++ < 400) c.run(.05); const {x, y} = c.b.prop; let paw = 0; c.run(1.5, u => { paw = Math.max(paw, c.b.prop?.paw ?? 0); return [x - 90 * Math.min(1, u * 2), y - 60 + 8 * Math.sin(u * 20)]; }); ok(c.b.boxed > .5 && paw > .8, `a paw comes out of the box when you come close (${paw.toFixed(2)})`); }
{ let through = 0, bounced = 0, inn = 0, out = 0, rest = 1; for (const px of [500, 1400]) { const c = story('box', px); c.run(1.5); c.b.surprise(); let was = false, down = false, jumped = 0; const look = () => { const p = c.b.prop, q = c.b.pose; if (!p) return;
    down ||= p.v.lift > 0; if (down && p.lift > 4 && !c.b.boxed) bounced |= 1; const off = Math.abs(c.b.x - p.x) / k; if (down && off > 25 && off < 70 && q.aloft + 20 * Math.sin(Math.PI * q.hop) < 45) through++; if (!was && c.b.boxed) inn++; if (was && !c.b.boxed) out++; was = !!c.b.boxed; rest = Math.abs(p.tilt) + Math.abs(p.squash); };
    c.run(26, () => { look(); }); }
  ok(bounced && inn === 2 && out === 2 && through === 0, `the box bounces, and the cat jumps over its side both ways (in ${inn}, out ${out}, ${through} steps through the wall)`); ok(rest < .05, '  and the box comes to rest'); }
{ const swing = lithe => { const c = make(); c.b.setLithe(lithe); c.run(1); let most = 0, end = 0; c.run(.6, t => [800 + 1000 * t, 500]); c.run(.6, t => [1400 - 1000 * t, 500 + 60 * t]); c.run(.8, () => { most = Math.max(most, Math.abs(c.b.pose.lean) + Math.abs(c.b.pose.bend)); }); c.run(2); end = Math.abs(c.b.pose.lean) + Math.abs(c.b.pose.bend); return [most, end]; };
  const [a, b] = swing(true), [x] = swing(false); ok(a > .15 && b < .02 && x === 0, `a supple cat swings out of a turn and settles (${a.toFixed(2)}, ${b.toFixed(3)})`); }
{ let stopped = 0; for (const {id} of SURPRISES) { if (id === 'box') continue; const c = story(id); c.run(1.5); c.b.surprise(); let t = 0; while (!c.b._surprises.playing && t++ < 80) c.run(.1); c.run(1); c.run(1.5, u => { const [x0, y0] = c.dot(); return [Math.min(1700, x0 + 8), y0]; }); c.run(1); if (!c.b._surprises.playing && !c.b.prop && gap(c) < 1.6) stopped++; else print('     still at it:', id, gap(c)); } ok(stopped === 5, `drops everything when you move on (${stopped} of 5)`); }
{ const count = (spirit, ids, area = AREA, mood = null) => { const c = make(); let n = 0, was = false; c.b._surprises.hour = 14; c.b.setSurprises(ids, spirit); c.b.setArea(area); c.b.setMood(mood); for (let i = 0; i < 90; i++) { c.run(12, u => { const now = c.b._surprises.playing; n += now && !was; was = now; if (!now && u > 11) return [800 + 200 * (i % 2) + 100 * (u - 11), 500]; }); } return n; };
  const all = SURPRISES.map(s => s.id), [calm, playful, crazy] = ['calm', 'playful', 'crazy'].map(s => count(s, all));
  ok(calm === 0 && playful >= 2 && playful <= 8 && crazy > 9 && crazy > playful, `in 18 minutes: ${calm} surprises when calm, ${playful} when playful, ${crazy} when crazy`);
  ok(count('crazy', []) === 0 && count('crazy', ['midnight']) === 0 && count('crazy', all, null) === 0 && count('crazy', all, AREA, 'text') === 0, '  none switched off, by day (midnight), in full screen or while you write'); }
{ const c = make(); c.b.setSurprises([], 'calm'); c.run(.5); let odd = 0; clicks(c, 16, .13, () => { odd = Math.max(odd, c.b.pose.both, c.b.pose.angry); }); ok(odd === 0, 'a calm cat makes no jokes'); }
{ const home = {x: 600, y: 400, width: 376, flat: false}, wander = t => [900 + 500 * Math.sin(t * 3), 600 + 200 * Math.cos(t * 2)];
  const c = make(); c.b.setArea(AREA); c.b.setSurprises(SURPRISES.map(s => s.id), 'calm'); c.run(1); c.b.setHome(home); c.run(3, wander);
  let off = 0; c.run(4, t => { off = Math.max(off, Math.hypot(c.b.x - 788, c.b.y - 400)); return wander(t); }); ok(off < 4, `sits on the settings panel whatever the pointer does (${off.toFixed(1)} px off)`);
  let good = 0; for (const {id} of SURPRISES) { c.b.surprise(id); let t = 0, kind = false; while (!c.b._surprises.playing && t++ < 100) c.run(.1, wander); kind = c.b._surprises.playing; t = 0; while (c.b._surprises.playing && t++ < 600) c.run(.1, wander); c.run(5, wander); if (kind && Math.hypot(c.b.x - 788, c.b.y - 400) < 4) good++; else print(`     ${id}: ${kind}, cat at ${c.b.x.toFixed()},${c.b.y.toFixed()}`); }
  ok(good === 6, `  shows each surprise there, even a calm cat, and goes back up (${good} of 6)`);
  c.b.setHome(null); c.run(4, () => [1400, 800]); ok(gap(c) < 1.6, '  and returns to the pointer when it closes'); }
for (const [name, hot, arrow] of [['Yaru arrow', [4, 4], true], ['Adwaita arrow', [3, 1], true], ['Yaru hand', [8, 5], false], ['Adwaita hand', [7, 5], false], ['text', [11, 12], false], ['corner resize', [10, 10], false], ['west resize', [6, 13], false], ['north resize', [13, 6], false]])
  ok(isArrow(...hot, 24, 24) === arrow, `${name} is ${arrow ? '' : 'not '}an arrow`);
{ const c = make(); let rolled = 0; c.run(6, t => { rolled = Math.max(rolled, c.b.pose.roll); return [800 + 400 * Math.sin(t * 2.5), 500 + 200 * Math.sin(t * 1.7)]; }); ok(rolled === 0, 'ordinary back-and-forth does not'); }
for (const kind of ['sip', 'read']) { const c = make(); c.b.setWaits([kind]); c.run(.5); c.b.setMood('busy'); let bowed = 0; c.run(5, () => { bowed = Math.max(bowed, -c.b.pose.headPitch); });
  ok(c.b.pose[kind] === 1 && c.b.pose.sit === 1 && bowed > .8, `while things load it can ${kind}`); ok(Math.sin(c.b.pose.yaw) > .6, '  where you can see it'); c.run(20); ok(c.b.pose.nap === 0 && c.b.pose[kind] === 1, '  for as long as it takes'); ok(c.b.fps === 15, '  without redrawing all the time');
  c.b.setMood(null); c.run(.5); ok(c.b.pose[kind] === 0, '  and puts it away'); c.b.setMood('busy'); c.run(70); ok(c.b.pose.nap === 1 && c.b.pose[kind] === 0, '  but it does fall asleep in the end'); }
{ const c = make(), seen = new Set(); c.b.setWaits(['tail', 'sip', 'read']); for (let i = 0; i < 3; i++) { c.b.setMood('busy'); c.run(4); seen.add(c.b.pose.sip ? 'sip' : c.b.pose.read ? 'read' : 'tail'); c.b.setMood(null); c.run(1); } ok(seen.size === 3, 'something else each time'); }
{ const c = make(); c.b.setGiddy(false); c.run(.3); let spun = 0; c.run(2, t => { spun = Math.max(spun, c.b.pose.roll, c.b.pose.dizzy); return [800 + 90 * Math.sin(t * 26), 500]; }); ok(spun === 0, 'it can be told not to get dizzy'); }
for (const way of [1, -1]) { const c = make(); c.run(1); let most = 0, ball = 0; const see = () => { ball = Math.max(ball, c.b.pose.ball); if (Math.abs(c.b.pose.over) > Math.abs(most)) most = c.b.pose.over; };
  for (let i = 0; i < 8; i++) { c.b.scroll(way); c.run(.1, () => { see(); }); } c.run(1.5, () => { see(); });
  ok(ball === 1 && Math.sign(most) === way && Math.abs(most) > 4, `rolls ${way > 0 ? 'forwards' : 'backwards'} with the wheel (${most.toFixed(1)} rad)`); ok(c.b.pose.ball === 0 && c.b.pose.over === 0, '  and ends on its feet'); }
{ const c = make(); c.run(20); c.b.setRolls(false); c.b.scroll(3); c.run(.3); ok(c.b.pose.ball === 0 && c.b.pose.nap > .9, '  not if you switched that off'); }
{ const c = make(); c.b.setWinged(true); c.run(1); let up = 0, early = 0; c.run(1, t => { up = Math.max(up, c.b.pose.fly); return [800 + 900 * Math.min(1, t * 2), 500]; }); ok(up === 1, 'with wings it flies after the dot');
  let brake = 0; c.run(2, () => { brake = Math.max(brake, c.b.pose.skid); }); ok(c.b.pose.fly === 0 && gap(c) < 1.4 && c.b.pose.sit > 0, `  and lands beside it (${gap(c).toFixed(2)})`);
  c.run(1, t => { early = Math.max(early, c.b.pose.fly); return [1700 + 60 * t, 500]; }); ok(early === 0, '  but walks a few steps');
  c.run(1); c.sounds.length = 0; c.b.press(); let hit = 0; c.run(.4, () => { hit = Math.max(hit, c.b.pose.swat); }); c.b.release(); ok(hit === .4, '  strikes and holds on with the button'); c.b.meow(); c.run(1); ok(c.sounds.includes('screech') && !c.sounds.includes('meow'), `  cries like a falcon (${c.sounds})`);
  c.b.setWinged(false); c.run(.6, t => [1700 - 900 * t, 500]); ok(c.b.pose.fly === 0, '  a cat does not'); }
{ const c = make(); let brakes = 0; c.b.setWinged(true); c.run(1); for (const x of [2600, 200, 2600]) { c.run(.35, t => [c.b._px + (x - c.b._px) * .2, 500]); c.run(1.4, () => { brakes = Math.max(brakes, c.b.pose.skid); }); } ok(brakes > .5, `spreads its wings to brake (${brakes.toFixed(2)})`); }
for (const [size, winged] of [[48, false], [96, false], [200, false], [96, true]]) { const c = make(size); c.b.setWinged(winged); c.b.setArea(AREA); c.b.setSurprises(SURPRISES.map(s => s.id), 'crazy'); let v = [0, 0], p = [800, 500];
  for (let i = 0; i < 400; i++) { if (random() < .3) v = [(random() - .5) * 6000 * (random() ** 3), (random() - .5) * 4000 * (random() ** 3)]; if (random() < .2) v = [0, 0]; if (random() < .3) c.b.press(); if (random() < .3) c.b.release(); if (random() < .1) c.b.meow(); if (random() < .2) c.b.setMood([null, 'resize', 'link', 'text', 'busy', 'grab'][Math.floor(random() * 6)], [0, 1, 2, -1][Math.floor(random() * 4)] * Math.PI / 4);
    if (random() < .05) c.b.surprise();
    if (random() < .1) c.b.setWindow(random() < .3 ? null : {x: random() * 2000, y: 150 + random() * 1500, width: 50 + random() * 1500});
    c.run(random() * (random() < .05 ? 20 : .5), () => (p = [Math.min(3840, Math.max(0, p[0] + v[0] * DT)), Math.min(2160, Math.max(0, p[1] + v[1] * DT))])); }
  ok(true, `fuzz at size ${size}${winged ? ', winged' : ''}: every value stayed in range`); }
{ const h = (id, plan) => { const c = new WorkClock(id), out = []; let t = 0, idle = 0; for (const [secs, quiet] of plan) for (let i = 0; i < secs; i += 5) { t += 5; idle = quiet ? idle + 5 : 1; const w = c.look(idle, 5); if (w) { out.push(`${w}@${Math.round(t / 60)}`); if (w === 'ask') c.asked(); } } return [out.join(), c]; };
  const M = 60, busy = m => [m * M, false], quiet = m => [m * M, true], read = n => Array.from({length: n}, () => [busy(1), quiet(1)]).flat();
  let [out, c] = h('50', read(26)); ok(/^ask@5[01]$/.test(out), `after 50 minutes of reading and scrolling it asks for a break (${out})`);
  [out] = h('50', [busy(70)]); ok(out === 'ask@55,ask@70', `if you never stop it waits a little, then asks anyway (${out})`);
  [out] = h('50', [busy(30), quiet(6), busy(40)]); ok(!out.includes('ask'), `a real break starts it afresh (${out})`);
  [out] = h('50', [busy(51), quiet(8), busy(1)]); ok(/back@/.test(out), `and it is glad to have you back (${out})`);
  [out] = h('off', [busy(200)]); ok(!out, '  never, if you say so');
  [, c] = h('50', [busy(40)]); ok(c.look(1, 3600) !== 'ask' && c.worked === 0, '  and a sleeping computer is a break too'); }
{ const c = make(); c.run(2); ok(c.b.remind(['50 min!', 'Break?'], 'sip'), 'it can go on strike'); let words = new Set(), sip = 0, far = 0; const [x, y] = [c.b.x, c.b.y]; c.run(10, t => { words.add(c.b.word.age ? c.b.word.text : ''); sip = Math.max(sip, c.b.pose.sip); far = Math.max(far, Math.hypot(c.b.x - x, c.b.y - y)); return [800 + 300 * Math.sin(t * 2), 500]; });
  ok(sip === 1 && words.has('50 min!') && words.has('Break?') && far < 60, `  sits with a coffee and says so, whatever the dot does (${[...words].join(' ')}, ${far.toFixed()} px)`); c.run(5, () => [1500, 800]); ok(gap(c) < 1.6 && c.b.pose.sip === 0, '  and chases again afterwards'); }
{ const M = 60, noon = new Date(2027, 0, 5, 12), day = {breaks: 'off', eyes: false, water: false, bedtime: 'off', battery: true};
  const live = (wants, minutes, world = () => ({}), start = noon, focus = 0) => { const c = new Care(), out = []; c.configure({...day, ...wants}); c.focus(focus); for (let t = 0; t < minutes * M; t += 5) { const w = {now: new Date(+start + t * 1000), ...world(t / M)}, wish = c.look(3, 5, w); if (wish) { out.push(`${wish.kind}@${Math.round(t / M)}`); if (!['back', 'rested'].includes(wish.kind)) c.said(wish.kind, w.battery); } } return out.join(); };
  let out = live({}, 300); ok(!out, 'cares only as far as you ask it to');
  out = live({eyes: true}, 45); ok(/^eyes@20,rested@2[01],eyes@4[01],rested@4[01]$/.test(out), `eyes: look away every 20 minutes, then thanks (${out})`);
  out = live({water: true}, 125); ok(out === 'water@60,water@120', `water every hour (${out})`);
  out = live({bedtime: '0'}, 420, undefined, new Date(2027, 0, 5, 23)); ok(out.startsWith('bed@60,bed@80') && !/@3[6-9]\d/.test(out), `bed after midnight, until morning (${out.slice(0, 40)}...)`);
  out = live({}, 100, m => ({battery: {level: 50 - m / 2, charging: m > 85}})); ok(out === 'battery@60,battery@80', `the battery at 20 and 10 % (${out})`);
  out = live({breaks: '50', eyes: true, water: true}, 24, undefined, noon, 25); ok(!out, 'nothing disturbs you while you focus');
  out = live({breaks: '50', eyes: true}, 40, undefined, noon, 25); ok(out.startsWith('focus@25') && !/break/.test(out), `  and it tells you when the time is up (${out})`);
  out = live({breaks: '50', eyes: true, water: true}, 180, () => ({film: true})); ok(!out, '  nor in a film'); }
{ const c = make(); c.run(2); ok(c.b.remind(['Look away!', '20 seconds']), 'it can speak without a coffee'); const words = new Set(); let sip = 0; c.run(9, () => { words.add(c.b.word.age ? c.b.word.text : ''); sip = Math.max(sip, c.b.pose.sip); }); ok(!sip && words.has('Look away!') && words.has('20 seconds'), `  (${[...words].join(' | ')})`); }
for (const [i, name] of ['rides on the dot', 'pulls at the dot', 'dies of overwork'].entries()) {
  const c = make(); c.b._skits = i; c.run(2); c.b.remind(['50 min!', 'Break?'], 'sip', true);
  const words = new Set(), sum = {sip: 0, roll: 0, tug: 0, near: 0, bad: 0}; let sat = 0;
  const watch = () => { const p = c.b.pose; words.add(c.b.word.age ? c.b.word.text : ''); for (const key of ['sip', 'roll', 'tug']) sum[key] = Math.max(sum[key], p[key]); if (Object.values(p).some(v => !Number.isFinite(v))) sum.bad++; };
  c.run(3, watch); c.run(3, t => { watch(); const at = [500 + 300 * Math.sin(t * 2), 500]; sat = t > 0.4 ? Math.max(sat, Math.abs(c.b.x - at[0])) : 0; return at; });
  c.run(12, watch);
  ok(!sum.bad && sum.sip > 0.9 && words.has('50 min!') && words.has('Break?') && [sat < 60, sum.tug > 0.9 && sum.roll > 0.4, sum.roll > 0.4][i], `it ${name}, then has a coffee (${[...words].filter(Boolean).join(' ')})`);
  c.run(6); c.run(2, t => [500 + 200 * t, 500]); ok(!c.b._skit && !c.b._strike && Math.abs(c.b.x - 900) < 200, '  and comes along again');
}
{ const c = make(); c.run(2); c.b.remind(['50 min!', 'Break?'], 'sip', true); c.run(2); c.b.press(); c.run(0.2); c.b.release(); c.run(0.5); c.b.setHome({x: 100, y: 200, width: 300, flat: false}); c.run(4); ok(!c.b._skit && c.b.pose.aloft === 0, 'the panel ends it at once'); }
{ const c = make(); c.b.setFunny(false); c.run(2); c.b.remind(['50 min!', 'Break?'], 'sip', true); ok(!c.b._skit && c.b._strike, 'without funny clicks it just has the coffee'); }
print(failed ? `${failed} FAILED` : 'all passed'); System.exit(failed ? 1 : 0);
