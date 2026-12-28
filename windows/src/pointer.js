// The dot and the paws. Here they are the real Windows pointer: each picture is handed
// to the system, which then moves it itself, with no lag at all.
import {Context} from './cairo.js';
import {dotStyle, drawDot, drawNudge} from './cat/dot.js';
import {POINTER_SIZE, canDraw, drawPointer} from './cat/pointers.js';

// Windows' own numbers for its pointers, and what each of them means to the cat.
// The others ("not allowed", a crosshair, ...) are left alone.
const SHAPES = new Map([
    [32512, {kind: 'arrow'}],
    [32513, {kind: 'text'}],
    [32514, {kind: 'busy'}],
    [32650, {kind: 'busy', arrow: true}],
    [32649, {kind: 'link'}],
    [32644, {kind: 'resize', angle: 0}],
    [32645, {kind: 'resize', angle: Math.PI / 2}],
    [32642, {kind: 'resize', angle: Math.PI / 4}],
    [32643, {kind: 'resize', angle: -Math.PI / 4}],
]);
const REST = Object.freeze({press: 0, burst: 0, squash: 0, nudge: 0, t: 0});
const MAX_HZ = 40; // while one is moving

/** What a pointer means to the cat, or null. */
export const shapeOf = id => {
    const shape = SHAPES.get(id);
    return canDraw(shape) ? shape : null;
};

export class Pointer {
    /**
     * @param {object} system
     * @param {Function} system.setCursor - (id, size, hotspot, rgba bytes)
     * @param {Function} system.restoreCursors - back to the ones Windows came with
     */
    constructor({setCursor, restoreCursors}) {
        this._setCursor = setCursor;
        this._restoreCursors = restoreCursors;
        this._canvas = new OffscreenCanvas(1, 1);
        this._moving = null; // the one that is not at rest
        this._last = 0;
        this._on = false;
    }

    /** Draw them all again: after a change of colours, style or scale. */
    set({coat, dot, pointer, visible}, scale) {
        this._style = dotStyle(dot, coat);
        this._pointer = pointer;
        this._size = 2 * Math.round(POINTER_SIZE * scale / 2);
        this._moving = null;
        if (this._on)
            this._restoreCursors();
        this._on = visible;
        if (visible) {
            for (const id of SHAPES.keys())
                this._send(id, REST);
        }
    }

    /**
     * @param {number} id - the pointer that is showing
     * @param {object} state - press, burst, squash, nudge and t, as in dot.js and pointers.js
     * @param {number} now - seconds
     */
    animate(id, state, now) {
        if (!this._on)
            return;
        if (this._moving !== null && this._moving !== id) {
            this._send(this._moving, REST);
            this._moving = null;
        }
        const moving = state.press || state.burst || state.squash || state.nudge || SHAPES.get(id)?.kind === 'busy';
        if (moving ? now - this._last < 1 / MAX_HZ : this._moving === null)
            return;
        this._last = now;
        this._send(id, moving ? state : REST);
        this._moving = moving ? id : null;
    }

    _send(id, state) {
        const shape = SHAPES.get(id);
        if (!shape || shape.kind !== 'arrow' && this._pointer === 'system')
            return;
        const size = this._size;
        this._setCursor(id, size, size / 2, this.picture(shape, state, size));
    }

    /** @returns {Uint8ClampedArray} RGBA */
    picture(shape, {press, burst, squash, nudge, t}, size) {
        this._canvas.width = this._canvas.height = size;
        const ctx = this._canvas.getContext('2d', {willReadFrequently: true});
        ctx.scale(size / POINTER_SIZE, size / POINTER_SIZE);
        ctx.translate(POINTER_SIZE / 2, POINTER_SIZE / 2);
        const cr = new Context(ctx), style = this._style;
        const dot = () => {
            if (nudge)
                drawNudge(cr, style, nudge);
            drawDot(cr, style, press, burst, squash);
        };
        if (canDraw(shape))
            drawPointer(cr, this._pointer, shape, style, {press, pop: 1, t, dot});
        else
            dot();
        return ctx.getImageData(0, 0, size, size).data;
    }
}
