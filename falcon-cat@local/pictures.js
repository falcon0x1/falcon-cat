// The living pictures of the settings panel: the same on GNOME (panel.js) and on Windows.
import {drawAnimal} from './animals.js';
import {coatById, dress, flies} from './coats.js';
import {dotStyle, drawDot} from './dot.js';
import {drawZs} from './effects.js';
import {drawPointer} from './pointers.js';
import {drawProp} from './props.js';

const REST = {
    yaw: 1.1, t: .6, stride: 0, moving: 0, run: 0, sit: 0, loaf: 0, nap: 0, swat: 0, swatSide: 1, roll: 0, stretch: 0, reach: 0,
    sneak: 0, prance: 0, weary: 0, trot: 0, bound: 0, wild: 0, skid: 0, both: 0, tug: 0, dangle: 0, miss: 0, jump: 0, angry: 0,
    tilt: 0, hop: 0, crouch: 0, groom: 0, happy: 0, dizzy: 0, mouth: 0, blink: 0, ears: 0, headYaw: 0, headPitch: 0, tail: 0,
    fly: 0, flap: 0, glide: 0,
};
const cat = (cr, coat, pose, x = 0, y = 0) => {
    cr.save();
    cr.translate(x, y);
    drawAnimal(cr, {...REST, ...pose}, coat);
    cr.restore();
};

// Short enough for the space there is.
export const SHORT = {box: 'A box', cup: 'A cup', tail: 'Its own tail', midnight: 'Midnight run', calm: 'No surprises', playful: 'Now and then', crazy: 'Every minute'};

// The pictures are alive: each is a short scene that starts over, drawn for the time `t` in seconds.
const {sin, cos, abs, max, min, PI} = Math;
const part = (t, from, to) => max(0, min(1, (t - from) / (to - from)));
const soft = u => u * u * (3 - 2 * u);
const between = (t, a, b, c, d) => soft(part(t, a, b)) * (1 - soft(part(t, c, d)));
const swing = (t, speed, fade) => t < 0 ? 0 : sin(t * speed) * Math.exp(-t * fade);
const blink = t => t % 3.7 < .16 ? sin(PI * (t % 3.7) / .16) : 0;

// Each is a drawing, its scale, and where its feet are in a box of 108 by 60.
const MOOD_SCENES = {
    calm: [(cr, coat, t) => {
        cat(cr, coat, {t, yaw: .7, sit: 1, loaf: 1, nap: 1, blink: 1});
        cr.save();
        cr.translate(34, -44);
        drawZs(cr, t, 1, coat.line, coat.outline);
        cr.restore();
    }, .6, 53, 47],
    playful: [(cr, coat, t) => {
        const at = t % 2.3, paw = at < 1.3 ? at / .65 % 1 : 0;
        cat(cr, coat, {t, yaw: .75 + .12 * sin(t * 2), both: 1, swat: paw, swatSide: at < .65 ? 1 : -1, tail: sin(t * 5), hop: at > 1.5 && at < 2 ? (at - 1.5) * 2 : 0, blink: blink(t)});
    }, .43, 53, 51],
    crazy: [(cr, coat, t) => cat(cr, coat, {t, yaw: .3 + .15 * sin(t * 1.7), moving: 1, run: 1, wild: 1, stride: t * 2.3 % 1, ears: -1, fly: 1, flap: t * 3 % 1}), .5, 53, 52],
};
const prop = (cr, kind, more, coat = null, front = true) => {
    cr.save();
    drawProp(cr, {kind, t: 0, alpha: 1, word: null, behind: false, dir: 1, ...more}, front, coat);
    cr.restore();
};
// The same, in a box of 108 by 54.
const STICKERS = {
    mouse: [(cr, coat, t) => {
        // Runs, stops to sniff, runs on.
        const at = t % 3.2, run = at < 1.9 ? 1 : 0;
        cr.translate(run ? 4 * sin(t * 4) : 4 * sin((t - at + 1.9) * 4), 0);
        prop(cr, 'mouse', {t, run});
    }, 1.1, 58, 46],
    present: [(cr, coat, t) => {
        const at = t % 2.6, hop = abs(sin(PI * part(at, 0, .5))) * 13 + abs(sin(PI * part(at, .5, .8))) * 4;
        cr.save();
        cr.translate(22 + 4 * sin(t * 2.4), -2);
        prop(cr, 'gift', {what: 'yarn', held: 0, t});
        cr.restore();
        cr.translate(-14, 2 - hop);
        cr.rotate(.35 * sin(PI * 2 * part(at, 0, .8)));
        prop(cr, 'gift', {what: 'fish', held: 0, t});
    }, .92, 48, 44],
    box: [(cr, coat, t) => {
        // Up, a look round, down again with a rattle.
        const at = t % 4.4, up = between(at, .5, .8, 3, 3.2) + .12 * swing(at - .8, 16, 5), jolt = swing(at - .55, 19, 4) + swing(at - 3.15, 19, 4);
        const box = {tilt: .07 * jolt, flap: .5 * jolt, squash: .05 * jolt, paw: 0, pawAngle: 0};
        prop(cr, 'box', box, coat, false);
        cr.save();
        // The slope at the top is on purpose: see scene.js.
        for (const [i, [x, y]] of [[-60, -200], [60, -201], [60, -46], [43, -46], [43, 0], [-43, 0], [-43, -46], [-60, -46]].entries())
            i ? cr.lineTo(x, y) : cr.moveTo(x, y);
        cr.closePath();
        cr.clip();
        cat(cr, coat, {t, yaw: 1.5, sit: 1, headYaw: .8 * sin(part(at, 1.1, 2.8) * PI * 2), blink: blink(t)}, 0, 40 - 34 * up);
        cr.restore();
        prop(cr, 'box', box, coat);
    }, .45, 54, 48],
    cup: [(cr, coat, t) => {
        const at = t % 2.8;
        cr.translate(0, -1);
        prop(cr, 'cup', {tilt: .42 * between(at, .2, .7, 1, 1.15) + .3 * swing(at - 1.15, 13, 3), broken: 0});
    }, 1.15, 50, 44],
    tail: [(cr, coat, t) => {
        // Round and round, then out of breath.
        const at = t % 3.4, turn = soft(part(at, .3, 2.3)), busy = between(at, .3, .5, 2.1, 2.5);
        cat(cr, coat, {t, yaw: 2.3 + turn * PI * 6, moving: .9 * busy, stride: t * 2.6 % 1, headYaw: 1 - .6 * part(at, 2.3, 2.6), tail: busy, ears: -.5, bend: -.6 * busy});
    }, .4, 54, 48],
    midnight: [(cr, coat, t) => {
        cr.setSourceRGB(.96, .8, .36);
        cr.newPath();
        cr.arc(-92, -78, 19, .6, 3.9);
        cr.curveTo(-101, -84, -92, -66, -76.3, -67.3);
        cr.closePath();
        cr.fill();
        if (flies(coat)) { // room for its wings
            cr.translate(4, 4);
            cr.scale(.74, .74);
        }
        cat(cr, coat, {t, yaw: .15, moving: 1, run: 1, wild: 1, bound: 1, stride: (t * 2 + .1) % 1, fly: 1, flap: t * 3 % 1}, 14, 0);
    }, .42, 54, 46],
};

/**
 * @typedef {object} Picture
 * @property {number} w - the box it is made for
 * @property {number} h
 * @property {Function} paint - (cr, coat, t): draws it in that box, as it is `t` seconds after it began
 */
const picture = (w, h, [draw, scale, x, y]) => ({
    w, h,
    paint(cr, coat, t = 1) {
        cr.save();
        cr.translate(x, y);
        cr.scale(scale, scale);
        draw(cr, coat, t);
        cr.restore();
    },
});
const all = (w, h, scenes) => Object.fromEntries(Object.entries(scenes).map(([id, scene]) => [id, picture(w, h, scene)]));
const edged = draw => (cr, coat, t) => draw(cr, {...coat, edge: true}, t);

/** @type {Object<string, Picture>} by the ids in SPIRITS */
export const MOOD_PICTURES = all(108, 60, MOOD_SCENES);

/** @type {Object<string, Picture>} by the ids in SURPRISES */
export const SURPRISE_PICTURES = all(108, 54, Object.fromEntries(
    Object.entries(STICKERS).map(([id, [draw, ...place]], i) => [id, [edged((cr, coat, t) => draw(cr, coat, t + i * .7)), ...place]])));

const sitting = edged((cr, coat, t) => cat(cr, coat, {t, sit: 1, blink: blink(t + 2), tail: sin(t * 1.4)}));

/** @type {Object<string, Picture>} either end of the size slider */
export const SIZE_PICTURES = {small: picture(26, 26, [sitting, .22, 13, 22]), big: picture(44, 40, [sitting, .31, 22, 36])};

/** A cat in a round window. It follows the pointer with its eyes, and blinks in its own time. */
export class Portrait {
    /**
     * @param {string} id - from COATS
     * @param {number} i - which one in the row
     */
    constructor(id, i) {
        this._id = id;
        this._i = i;
        this._yaw = this._pitch = this._ears = this._shut = 0;
        this._seen = '';
        this.w = this.h = 40;
    }

    /**
     * @param {number} t - s
     * @param {number} dt - s
     * @param {{dx: number, dy: number, over: boolean}|null} pointer - from the middle of the window; null = not there
     * @returns {boolean} whether there is anything new to draw: most of the time most of them sit still
     */
    look(t, dt, pointer) {
        const follow = 1 - Math.exp(-dt * 9), {dx, dy, over} = pointer ?? {};
        this._yaw += ((pointer && !over ? -max(-1, min(1, dx / 130)) : 0) - this._yaw) * follow;
        this._pitch += ((pointer ? over ? .5 : -max(-.9, min(.5, dy / 160)) : 0) - this._pitch) * follow;
        this._ears += ((over ? 1 : 0) - this._ears) * follow;
        this._shut = blink(t + this._i * 1.31);
        const seen = [this._yaw, this._pitch, this._ears, this._shut].map(v => v.toFixed(2)).join();
        if (seen === this._seen)
            return false;
        this._seen = seen;
        return true;
    }

    paint(cr, {eyes, outline}) {
        cr.save();
        // A falcon has its face lower down; horns need room.
        const {build} = coatById(this._id), size = {goat: .4, ibex: .36}[build] ?? .52;
        cr.translate(20, ({falcon: 54, ink: 57, pixel: 54, goat: 52, ibex: 51}[build] ?? 63) - 3 * this._ears);
        cr.scale(size, size);
        cat(cr, dress(this._id, eyes, outline), {yaw: 1.35, sit: 1, headYaw: this._yaw, headPitch: this._pitch, ears: this._ears, blink: this._shut});
        cr.restore();
    }
}

/** @returns {Picture} a dot, by its id in DOTS */
export const dotPicture = id => picture(24, 24, [(cr, coat) => drawDot(cr, dotStyle(id, coat), 0, 0), .8, 12, 12]);

const ARROW = [[-6, -9], [-6, 8], [-2, 4.5], [1, 11], [4, 9.6], [1.2, 3.4], [6.5, 3]];
const POINTER_PLACES = {paws: [1, 18, 10], tail: [.75, 13, 11], fish: [.92, 10, 6], yarn: [.84, 11, 6], feather: [.84, 8, 5], signs: [.7, 18, 19], system: [1, 18, 18]};

/** @returns {Picture} what the dot turns into over a link, by its id in POINTERS */
export const pointerPicture = id => picture(36, 36, [(cr, coat) => {
    const style = dotStyle('match', {...coat, outline: [1, 1, 1]});
    if (id !== 'system') {
        drawPointer(cr, id, {kind: 'link'}, style, {press: 0, pop: 1, t: 0, dot: () => drawDot(cr, style, 0, 0)});
        return;
    }
    ARROW.forEach(([x, y], i) => i ? cr.lineTo(x, y) : cr.moveTo(x, y));
    cr.closePath();
    cr.setSourceRGB(1, 1, 1);
    cr.fillPreserve();
    cr.setSourceRGB(.1, .1, .12);
    cr.setLineWidth(1.4);
    cr.stroke();
}, ...POINTER_PLACES[id]]);
