// gjs -m tools/test-brain.js : behaviour checks with a simulated pointer.
import System from 'system';
import {CatBrain, STANDOFF_U} from '../falcon-cat@local/brain.js';

let failed = 0;
const ok = (cond, what) => { print(`${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failed++; };
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const SIZE = 96, k = SIZE / 100, DT = 1 / 60;
const RANGES = {stride: [0, 1], moving: [0, 1], run: [0, 1], sit: [0, 1], nap: [0, 1], swat: [0, 1], roll: [0, 1], stretch: [0, 1],
    mouth: [0, 1], blink: [0, 1], ears: [-1, 1], headYaw: [-1, 1], headPitch: [-1, 1], tail: [-1, 1], yaw: [-3.15, 3.15], t: [0, 1e9]};

function make(size = SIZE) {
    const sounds = [], b = new CatBrain({size, random, onSound: s => sounds.push(s)});
    b.place(800, 500);
    let x = 800, y = 500;
    const run = (secs, move = () => {}) => {
        for (let i = 0; i < secs / DT; i++) {
            const p = move(i * DT); if (p) [x, y] = p;
            const oldYaw = b.pose.yaw, [ox, oy] = [b.x, b.y];
            b.step(DT, x, y);
            const p2 = b.pose;
            for (const [n, [lo, hi]] of Object.entries(RANGES))
                if (!(p2[n] >= lo && p2[n] <= hi)) { ok(false, `${n}=${p2[n]} out of range`); System.exit(1); }
            const dy = Math.abs(p2.yaw - oldYaw), turn = Math.min(dy, Math.PI * 2 - dy);
            if (turn > 0.25) { ok(false, `yaw jumped ${turn}`); System.exit(1); }
            if (Math.hypot(b.x - ox, b.y - oy) > 100) { ok(false, 'cat teleported'); System.exit(1); }
        }
    };
    return {b, run, sounds, dot: () => [x, y], jump: (nx, ny) => { x = nx; y = ny; }};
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
  ok(c.b.fps === 30, 'idles at 30 fps'); c.run(9.5); ok(c.b.pose.nap === 1 && c.b.pose.blink === 1, 'asleep after about 11 s'); ok(c.sounds.join() === 'purr', 'purrs once'); ok(c.b.fps === 15, 'sleeps at 15 fps');
  ok(!c.b.dormant, 'not dormant yet'); c.run(46); ok(c.b.dormant && c.b.fps === 0, 'dormant after a long sleep'); ok(c.b.snoring === 1, 'Zs showing');
  c.run(.5, t => [800 + t * 20, 500]); ok(c.b.pose.nap === 0 && c.b.pose.stretch > 0 && c.sounds.at(-1) === 'chirp', 'wakes with a stretch on a small nudge');
  c.run(3); ok(c.b.pose.stretch === 0 && !c.b.dormant, 'finishes the stretch'); }
{ const c = make(); c.run(30); c.run(1.2, t => [800 + Math.min(1, t * 4) * 900, 500]); ok(gap(c) < 1.6, `wakes and chases a fast move (gap ${gap(c).toFixed(2)})`); }
{ const c = make(); c.run(.5); c.b.press(); c.run(.1); const s1 = c.b.pose.swatSide; ok(c.b.pose.swat > 0, 'swats on click'); c.run(.5); ok(c.b.pose.swat === .4, 'keeps the paw down while the button is held'); c.b.release(); c.run(.4); ok(c.b.pose.swat === 0, 'lifts it on release');
  c.b.press(); c.b.release(); c.run(.1); ok(c.b.pose.swatSide === -s1, 'alternates paws'); }
{ const c = make(); c.run(30); c.b.press(); c.b.release(); c.run(.35); ok(c.b.pose.swat > 0 && c.b.pose.nap < .4 && c.b.pose.stretch === 0, 'a click wakes it into a swat'); }
{ const c = make(); c.run(.5); c.b.meow(); c.b.meow(); c.run(.15); ok(c.b.pose.mouth > .8 && c.sounds.join() === 'meow', 'meows once per right click'); }
{ const c = make(); c.run(.3); let rolled = 0; c.run(1.2, t => { rolled = Math.max(rolled, c.b.pose.roll); return [800 + 90 * Math.sin(t * 26), 500]; }); ok(rolled > 0, 'shaking makes it roll'); c.run(2.5); ok(c.b.pose.roll === 0, 'and it gets back up'); }
{ const c = make(); let rolled = 0; c.run(6, t => { rolled = Math.max(rolled, c.b.pose.roll); return [800 + 400 * Math.sin(t * 2.5), 500 + 200 * Math.sin(t * 1.7)]; }); ok(rolled === 0, 'ordinary back-and-forth does not'); }
for (const size of [48, 96, 200]) { const c = make(size); let v = [0, 0], p = [800, 500];
  for (let i = 0; i < 400; i++) { if (random() < .3) v = [(random() - .5) * 6000 * (random() ** 3), (random() - .5) * 4000 * (random() ** 3)]; if (random() < .2) v = [0, 0]; if (random() < .3) c.b.press(); if (random() < .3) c.b.release(); if (random() < .1) c.b.meow();
    c.run(random() * (random() < .05 ? 20 : .5), () => (p = [Math.min(3840, Math.max(0, p[0] + v[0] * DT)), Math.min(2160, Math.max(0, p[1] + v[1] * DT))])); }
  ok(true, `fuzz at size ${size}: every value stayed in range`); }
print(failed ? `${failed} FAILED` : 'all passed'); System.exit(failed ? 1 : 0);
