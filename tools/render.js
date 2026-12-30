// gjs -m tools/render.js <rig.js> <outdir> [plush|shadow|falcon|goat]
// With the last one only the strips of that body, so that four can run at once.
// Renders contact sheets + strips for checks. See tools/check.py.
import Cairo from 'cairo';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import System from 'system';

const [rigPath, out, only] = System.programArgs;
const uri = p => Gio.File.new_for_commandline_arg(p).get_uri();
const {EXTENT} = await import(uri(rigPath));
const here = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const {drawProp} = await import(uri(`${here}/../falcon-cat@local/props.js`));
const {drawAnimal} = await import(uri(`${here}/../falcon-cat@local/animals.js`));
const {paintScene} = await import(uri(`${here}/../falcon-cat@local/scene.js`));
const {COATS, coatById} = await import(uri(`${here}/../falcon-cat@local/coats.js`));
GLib.mkdir_with_parents(out, 0o755);

const REST = {yaw: 0.35, t: 0.6, stride: 0, moving: 0, run: 0, sit: 0, loaf: 0, nap: 0, swat: 0, swatSide: 1, roll: 0,
    stretch: 0, reach: 0, sneak: 0, prance: 0, weary: 0, trot: 0, bound: 0, wild: 0, skid: 0, both: 0, tug: 0, dangle: 0, miss: 0, jump: 0, angry: 0, tilt: 0, hop: 0, crouch: 0, groom: 0, happy: 0, dizzy: 0, mouth: 0, blink: 0, ears: 0, headYaw: 0, headPitch: 0, tail: 0, fly: 0, flap: 0, glide: 0};
const P = o => ({...REST, ...o});
const seq = (n, f) => Array.from({length: n}, (_, i) => f(i / n, i));
const midnight = coatById('midnight'), T = Math.PI * 2;

function sheet(name, rows, cell, scale, bgs, drawing = (cr, c) => drawAnimal(cr, c.pose, c.coat ?? midnight)) {
    const cols = Math.max(...rows.map(r => r.length));
    const s = new Cairo.ImageSurface(Cairo.Format.ARGB32, cols * cell, rows.length * cell);
    const cr = new Cairo.Context(s);
    rows.forEach((row, j) => row.forEach((c, i) => {
        cr.save();
        cr.rectangle(i * cell, j * cell, cell, cell); cr.clip();
        const bg = bgs[(j) % bgs.length]; cr.setSourceRGB(...bg); cr.paint();
        cr.translate((i + .5) * cell, (j + .74) * cell); cr.scale(scale, scale);
        drawing(cr, c);
        cr.restore();
    }));
    cr.$dispose(); s.flush(); s.writeToPNG(`${out}/${name}.png`);
}
const c = (pose, coat) => ({pose: P(pose), coat});
const L = [.92, .92, .91], D = [.13, .14, .17], B = [.24, .45, .72], W = [1, 1, 1];

// Big sheets for looking at shape and motion.
sheet('1-turn-walk', [
    seq(8, a => c({yaw: a * T})),
    seq(8, a => c({yaw: 0.2, moving: 1, stride: a})),
    seq(8, a => c({yaw: Math.PI - .2, moving: 1, run: 1, stride: a})),
    seq(8, a => c({yaw: Math.PI / 2 + .15, moving: 1, stride: a})),
    seq(8, a => c({yaw: -Math.PI / 2 + .3, moving: 1, stride: a})),
], 200, 1.25, [L]);
sheet('2-actions', [
    seq(8, a => c({yaw: a * T, sit: 1})),
    [.15, .3, .5, .7, .85, 1, 1, 1].map((n, i) => c({yaw: [.6, .6, .6, .6, .6, .6, 2.6, -1.2][i], sit: 1, nap: n, blink: n})),
    seq(8, a => c({yaw: .5, swat: a})),
    seq(8, a => c({yaw: 2.4, sit: 1, swat: a, swatSide: -1})),
    seq(8, a => c({yaw: .5, roll: a})),
    seq(8, a => c({yaw: 2.7, stretch: a})),
    [c({yaw: 1.1, mouth: 1}), c({yaw: 1.1, sit: 1, mouth: .6}), c({yaw: 1.1, blink: 1}), c({yaw: 1.1, ears: -1}), c({yaw: 1.1, headYaw: 1}), c({yaw: 1.1, headYaw: -1}), c({yaw: 1.1, headPitch: 1}), c({yaw: 1.1, headPitch: -1})],
], 200, 1.25, [L]);
sheet('3-coats', [
    COATS.map(k => c({yaw: .7}, k)), COATS.map(k => c({yaw: 2.2, sit: 1}, k)), COATS.map(k => c({yaw: 3.0, moving: 1, stride: .3}, k)), COATS.map(k => c({yaw: -1, moving: 1, stride: .6}, k)), COATS.map(k => c({yaw: .7, sit: 1, nap: 1, blink: 1}, k)),
], 200, 1.25, [L, B]);
sheet('5-play', [
    seq(8, a => c({yaw: .5, hop: a, moving: 1, run: 1, stride: .3})),
    seq(8, a => c({yaw: 2.5, crouch: Math.min(1, a * 3), t: a})),
    seq(8, a => c({yaw: [1.1, 2.2][+(a >= .5)], sit: 1, groom: (a * 2 % 1) * .8 + .15, t: a * 3})),
    seq(8, a => c({yaw: a * T, happy: 1, moving: .5, stride: a, t: a * 2})),
    seq(8, a => c({yaw: a * T, roll: .5, dizzy: 1, t: a})),
    seq(8, a => c({yaw: a * T, sit: 1, groom: a < .5 ? .3 : .75, t: a * 3})),
], 200, 1.1, [L]);
sheet('6-clicks', [
    seq(8, a => c({yaw: .6, both: 1, swat: a, angry: .6})),
    seq(8, a => c({yaw: 1.1, sit: 1, both: 1, swat: a})),
    seq(8, a => c({yaw: 1.2, jump: a})),
    seq(8, a => c({yaw: .7, miss: 1, swat: a})),
    seq(8, a => c({yaw: a * T, angry: 1, tilt: a})),
], 200, 1.1, [L]);
const going = (o, f = {}) => seq(8, a => c({yaw: .35, moving: 1, stride: a, t: a, ...o, ...f}));
sheet('7-gaits', [going({}), going({trot: 1}), going({prance: 1}), going({sneak: 1}), going({weary: 1}),
    going({run: 1}), going({run: 1, bound: 1}), going({run: 1, wild: 1}), seq(8, a => c({yaw: .35, moving: 1 - a, run: 1 - a, stride: .3, skid: a})),
], 200, 1.1, [L]);
const ringed = id => ({...coatById(id), eyes: 'rings'}), rc = (o, id = 'midnight') => c(o, ringed(id));
sheet('8-ring-eyes', [
    [.6, 1.1, 1.57, 2.2].map(yaw => rc({yaw, sit: 1})).concat([rc({yaw: 1.1, angry: 1}), rc({yaw: 1.1, blink: .5}), rc({yaw: 1.1, jump: .4}), rc({yaw: 1.2, dizzy: 1})]),
    COATS.map(({id}) => rc({yaw: 1.1, sit: 1}, id)),
    [c({yaw: 1.9, sit: 1}), c({yaw: .35, moving: 1, stride: .3}), c({yaw: .5, moving: 1, run: 1, stride: .6}), c({yaw: 1.1, sit: 1, mouth: 1}), c({yaw: 1.1, happy: 1, sit: 1}), c({yaw: .7, sit: 1, nap: 1, blink: 1}), c({yaw: -1.2}), c({yaw: 1, both: 1, swat: .4, angry: 1})].map(x => ({...x, coat: coatById('shadow')})),
], 200, 1.1, [L]);
const shadow = coatById('shadow'), sh = o => c(o, shadow), turn = o => seq(8, a => sh({yaw: a * T + .35, ...o}));
sheet('9-shadow', [
    [sh({yaw: 2.2, sit: 1}), sh({yaw: .35, moving: 1, stride: .3}), sh({yaw: 2.6, nap: 1, sit: 1, loaf: 1, blink: 1}), sh({yaw: 2.5, stretch: .45}), sh({yaw: 2.4, sit: 1, loaf: 1}), sh({yaw: 2.3, sit: 1, swat: .2, tail: 1}), sh({yaw: 2.3, sit: 1, swat: .4}), sh({yaw: .6, sit: 1, loaf: 1})],
    turn({sit: 1}), turn({moving: 1, stride: .3}), turn({sit: 1, loaf: 1}), turn({sit: 1, loaf: 1, nap: 1, blink: 1}), seq(8, a => sh({yaw: .35, moving: 1, run: 1, stride: a})),
    [sh({yaw: 1.1, sit: 1, groom: .3}), sh({yaw: 1.1, sit: 1, groom: .65}), sh({yaw: 1.1, happy: 1}), sh({yaw: 1.2, roll: .5, dizzy: 1}), sh({yaw: .6, crouch: 1}), sh({yaw: .6, both: 1, swat: .4, angry: 1}), sh({yaw: 1.1, sit: 1, jump: .4}), sh({yaw: .4, hop: .5, moving: 1, run: 1})],
    COATS.map(k => c({yaw: 1, sit: 1, loaf: 1}, k)),
], 200, 1.1, [L]);
sheet('10-hauling', [midnight, shadow].flatMap(k => [
    seq(8, a => c({yaw: .5, swat: a}, k)), seq(8, a => c({yaw: 2.4, sit: 1, swat: a, swatSide: -1}, k)),
    seq(8, a => c({yaw: Math.PI, tug: 1, moving: 1, stride: 1 - a, t: a * 2}, k)), [0, .93, 2.21, 3.14, -2.21, -.93, 0, 3.14].map((yaw, i) => c({yaw, tug: i < 6 ? 1 : .5, swat: i < 6 ? 0 : .5, t: i}, k)),
    seq(8, a => c({yaw: a < .5 ? .87 : 2.27, sit: 1, dangle: Math.min(1, .3 + a * 2), loaf: a > .7 ? 1 : 0, t: a * 5}, k)),
]), 200, 1.1, [L]);
// The things of the surprises, with the cat where it belongs.
const thing = (prop, coat, brain = null) => ({prop: {t: .4, alpha: 1, word: null, behind: false, dir: 1, ...prop}, coat, brain});
const boxed = (depth, k, more = {}) => thing({kind: 'box', squash: 0, paw: 0, pawAngle: 0, ...more}, k, {pose: P({yaw: 1.5, sit: 1}), boxed: depth, snoring: 0, dust: 0, tired: 0, word: {age: 0}});
const scene = (cr, {prop, coat, brain}) => {
    drawProp(cr, prop, false, coat);
    if (brain)
        paintScene(cr, brain, coat);
    drawProp(cr, prop, true, coat);
};
sheet('11-things', [
    [thing({kind: 'mouse', run: 1}, midnight), thing({kind: 'mouse', run: 0}, midnight), thing({kind: 'mouse', run: 0, tongue: 1, dir: -1, word: {text: 'nyah!', age: .4}}, midnight), thing({kind: 'mouse', run: 0, caught: 1}, midnight)],
    [...['fish', 'sock', 'yarn'].map(what => thing({kind: 'gift', what, held: 0}, midnight)), thing({kind: 'gift', what: 'fish', held: 1}, midnight)],
    [thing({kind: 'cup', tilt: 0}, midnight), thing({kind: 'cup', tilt: .9, dir: -1}, midnight), thing({kind: 'cup', broken: .3}, midnight), thing({kind: 'cup', broken: 1, word: {text: 'CRASH!', age: .4}}, midnight)],
    [boxed(1, midnight), boxed(1.9, midnight), boxed(1, shadow, {paw: 1, pawAngle: -2.6}), boxed(1, coatById('marmalade'), {paw: 1, pawAngle: .3, reach: .6})],
], 220, 1.4, [W, D, B, W], scene);

// Real size: 80 px tall cat, on the backgrounds a desktop really has.
const small = k => [c({yaw: 0}, k), c({yaw: .8, moving: 1, stride: .2}, k), c({yaw: 1.6, moving: 1, stride: .6}, k), c({yaw: 3.0, moving: 1, run: 1, stride: .5}, k), c({yaw: -1.6}, k), c({yaw: .9, sit: 1}, k), c({yaw: .9, sit: 1, nap: 1, blink: 1}, k), c({yaw: .5, swat: .4}, k)];
sheet('4-real-size', [small(midnight), small(midnight), small(midnight), small(coatById('marmalade')), small(coatById('snow'))], 130, .8, [W, D, B, W, W]);

// Strips for the numeric checks: 200x220 cells on transparent, origin at (100,150)... sized from EXTENT + 30 margin.
const M = 30, cw = Math.ceil(EXTENT.left + EXTENT.right + 2 * M), ch = Math.ceil(EXTENT.up + EXTENT.down + 2 * M);
const strips = {
    yaw_stand: seq(180, a => P({yaw: a * T})), yaw_sit: seq(180, a => P({yaw: a * T, sit: 1})), yaw_nap: seq(180, a => P({yaw: a * T, sit: 1, nap: 1, blink: 1})),
    walk: seq(48, a => P({moving: 1, stride: a})), gallop: seq(48, a => P({yaw: 2.8, moving: 1, run: 1, stride: a})),
    sit: seq(40, a => P({sit: a})), nap: seq(40, a => P({sit: 1, nap: a, blink: a})),
    swat: seq(40, a => P({swat: a})), roll: seq(80, a => P({roll: a})), stretch: seq(60, a => P({stretch: a})),
    moving: seq(30, a => P({stride: .3, moving: a})), run: seq(30, a => P({stride: .3, moving: 1, run: a})),
    loaf: seq(40, a => P({yaw: 2.4, sit: 1, loaf: a})), doze: seq(60, a => P({yaw: 2.4, sit: 1, loaf: 1, nap: a})), loaf_turn: seq(80, a => P({yaw: a * T, sit: 1, loaf: 1})),
    hop: seq(40, a => P({hop: a, moving: 1, run: 1, stride: .3})), crouch: seq(40, a => P({crouch: a})),
    groom: seq(120, a => P({yaw: 1.1, sit: 1, groom: a, t: a * 2.8})), happy: seq(40, a => P({yaw: 1.1, happy: a})), dizzy: seq(40, a => P({yaw: .9, roll: .5, dizzy: a})),
    ball: seq(30, a => P({ball: a})), over: seq(90, a => P({ball: 1, over: a * T})), curl: seq(40, a => P({moving: 1, stride: a, curl: 2 * a - 1})),
    slam: seq(60, a => P({both: 1, swat: a})), jump: seq(40, a => P({jump: a})), angry: seq(40, a => P({yaw: 1.1, angry: a})),
    ...Object.fromEntries(['trot', 'prance', 'sneak', 'weary'].map(g => [g, seq(48, a => P({moving: 1, stride: a, [g]: 1}))])),
    bound: seq(48, a => P({moving: 1, run: 1, stride: a, bound: 1})), wild: seq(48, a => P({moving: 1, run: 1, stride: a, wild: 1})),
    tug: seq(40, a => P({yaw: 2.6, tug: a})), haul: seq(48, a => P({yaw: 3, tug: 1, moving: 1, stride: a})), dangle: seq(40, a => P({yaw: 2.2, sit: 1, dangle: a})),
    skid: seq(40, a => P({moving: 1, run: 1, stride: .3, skid: a})),
    headYaw: seq(40, a => P({headYaw: a * 2 - 1})), time: seq(60, a => P({t: a * 4})),
    extremes: [0, .8, 1.6, 2.4, 3.1, -2.3, -1.6, -.8].flatMap(yaw => [P({yaw, moving: 1, run: 1, stride: .1, tail: 1}), P({yaw, moving: 1, run: 1, stride: .6, tail: -1}), P({yaw, roll: .35}), P({yaw, roll: .6}), P({yaw, stretch: .5}), P({yaw, hop: .5}), P({yaw, jump: .5}), P({yaw, skid: .4}), P({yaw, tug: 1}), P({yaw, tug: 1, hop: .5}), P({yaw, sit: 1, dangle: 1}), P({yaw, sit: 1, loaf: 1, dangle: 1}), P({yaw, moving: 1, run: 1, bound: 1, stride: .1}), P({yaw, moving: 1, run: 1, bound: 1, wild: 1, stride: .6}), P({yaw, moving: 1, prance: 1, stride: .2}), P({yaw, both: 1, swat: .2}), P({yaw, both: 1, swat: .4}), P({yaw, sit: 1, jump: .5}), P({yaw, crouch: 1, t: .1}), P({yaw, happy: 1, t: .2}), P({yaw, sit: 1, groom: .75}), P({yaw, swat: .2}), P({yaw, sit: 1, headPitch: -1, ears: 1}), P({yaw, sit: 1, loaf: 1, headPitch: 1}), P({yaw, sit: 1, tail: 1}), P({yaw, sit: 1, tail: -1})]),
};
// The other builds go through all of it as well.
const horus = coatById('horus'), sinai = coatById('sinai');
for (const [name, poses] of Object.entries(strips)) {
    strips[`shadow_${name}`] = poses;
    strips[`falcon_${name}`] = poses;
    strips[`goat_${name}`] = poses;
}
Object.assign(strips, {
    falcon_flap: seq(60, a => P({yaw: .4, fly: 1, flap: a})), falcon_circle: seq(180, a => P({yaw: a * T, fly: 1, flap: .2})), falcon_away: seq(40, a => P({yaw: .4, fly: a, flap: a})),
    falcon_brake: seq(60, a => P({yaw: 2.6, fly: 1 - a, skid: a, flap: a * 2 % 1})), falcon_glide: seq(40, a => P({yaw: 2.6, fly: 1, glide: a, flap: .3})),
    falcon_flying: seq(16, i => i).flatMap(yaw => [P({yaw: yaw * T, fly: 1, flap: .25}), P({yaw: yaw * T, fly: 1, flap: .75}), P({yaw: yaw * T, fly: 1, glide: 1, bend: 1}), P({yaw: yaw * T, skid: .4, fly: .6, flap: .25})]),
});
const meta = {margin: M, cw, ch, extent: EXTENT, strips: {}};
for (const [name, poses] of Object.entries(strips)) {
    if (only && only !== (/^(shadow|falcon|goat)_/.exec(name)?.[1] ?? 'plush'))
        continue;
    const cols = 20, rows = Math.ceil(poses.length / cols);
    const s = new Cairo.ImageSurface(Cairo.Format.ARGB32, cols * cw, rows * ch), cr = new Cairo.Context(s);
    poses.forEach((p, i) => { cr.save(); cr.rectangle((i % cols) * cw, Math.floor(i / cols) * ch, cw, ch); cr.clip(); cr.translate((i % cols) * cw + M + EXTENT.left, Math.floor(i / cols) * ch + M + EXTENT.up); drawAnimal(cr, p, name.startsWith('shadow_') ? shadow : name.startsWith('falcon_') ? horus : name.startsWith('goat_') ? sinai : midnight); cr.restore(); });
    cr.$dispose(); s.flush(); s.writeToPNG(`${out}/strip-${name}.png`);
    meta.strips[name] = {n: poses.length, cols, wraps: ['loaf_turn', 'yaw_stand', 'yaw_sit', 'yaw_nap', 'walk', 'gallop', 'swat', 'roll', 'stretch', 'hop', 'groom', 'slam', 'jump', 'trot', 'prance', 'sneak', 'weary', 'bound', 'wild', 'skid', 'haul', 'over', 'flap', 'circle'].includes(name.replace(/^(shadow|falcon|goat)_/, ''))};
}

// Timing at the real pixel size: 100 px tall cat at 1.25 scale.
const px = 1.25, s = new Cairo.ImageSurface(Cairo.Format.ARGB32, 260, 260), times = [];
const mix = [midnight, horus, coatById('marmalade'), coatById('calico'), coatById('shadow')];
for (let i = 0; i < 900; i++) {
    const cr = new Cairo.Context(s);
    const t0 = GLib.get_monotonic_time();
    cr.save(); cr.setOperator(Cairo.Operator.CLEAR); cr.paint(); cr.restore();
    cr.translate(130, 190); cr.scale(px, px);
    drawAnimal(cr, P({yaw: i * .05, moving: 1, stride: (i * .03) % 1, t: i / 60}), mix[i % 5]);
    cr.$dispose(); s.flush();
    if (i >= 100) times.push((GLib.get_monotonic_time() - t0) / 1000);
}
times.sort((a, b) => a - b);
meta.ms = {median: times[times.length >> 1], p95: times[Math.floor(times.length * .95)]};
GLib.file_set_contents(`${out}/meta.json`, JSON.stringify(meta));
