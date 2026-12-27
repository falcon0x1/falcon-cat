// The cat on the screen: what falcon-cat@local/overlay.js is to GNOME, for a web page
// that covers the whole desktop.
import {Context} from './cairo.js';
import {CatBrain} from './cat/brain.js';
import {dress} from './cat/coats.js';
import {pointerById} from './cat/pointers.js';
import {EXTENT} from './cat/rig.js';
import {paintScene} from './cat/scene.js';
import {Pointer, moodOf} from './pointer.js';

const PRESS_TIME = 0.12;  // s, for the dot to shrink while a button is down
const MAX_REPAINT_HZ = 62;

export class Overlay {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {object} system - what main.js offers: readPointer(), sleep(), setCursor(), restoreCursors()
     * @param {object} settings - see main.js
     * @param {Function} onSound - called with 'meow', 'purr' or 'chirp'
     */
    constructor(canvas, system, settings, onSound) {
        this._canvas = canvas;
        this._system = system;
        this._origin = [0, 0];
        this._pointer = new Pointer(system);
        this._press = 0;
        this._presses = this._meows = null;
        this._down = false;
        this._frame = this._timer = 0;
        this._lastStep = this._lastPaint = 0;
        this._shown = false;
        this._brain = new CatBrain({size: settings.size, onSound});
        this.configure(settings);
    }

    get brain() {
        return this._brain;
    }

    configure(settings) {
        this._settings = settings;
        this._coat = dress(settings.coat, settings.eyes, settings.outline);
        this._brain.setFunny(settings.funny);
        this._brain.setSize(settings.size);
        this._resize();
    }

    /** Where the top left corner of the page is on the desktop, in real pixels. */
    setOrigin(x, y) {
        this._origin = [x, y];
        this._resize();
    }

    _resize() {
        const k = this._settings.size / 100, w = Math.ceil((EXTENT.left + EXTENT.right) * k), h = Math.ceil((EXTENT.up + EXTENT.down) * k);
        this._scale = devicePixelRatio;
        this._canvas.width = Math.round(w * this._scale);
        this._canvas.height = Math.round(h * this._scale);
        this._canvas.style.width = `${w}px`;
        this._canvas.style.height = `${h}px`;
        const {dot, paused, keepPointer} = this._settings;
        this._pointer.set({
            coat: this._coat, dot, pointer: pointerById(this._settings.pointer).id, visible: !paused && !keepPointer,
        }, this._scale);
        this._lastPaint = 0;
        this.wake();
    }

    // Three gears, as on GNOME: every frame, a slow timer, and nothing at all.
    wake() {
        if (this._settings.paused)
            this._show(false);
        if (this._frame || this._settings.paused)
            return;
        clearTimeout(this._timer);
        this._timer = 0;
        this._schedule();
    }

    _schedule() {
        this._frame = requestAnimationFrame(async () => {
            try {
                this._tick(await this._system.readPointer());
            } finally {
                this._frame = 0;
                this._shiftGear();
            }
        });
    }

    _shiftGear() {
        if (this._settings.paused) {
            this._show(false);
            return;
        }
        const {fps} = this._brain;
        const busy = fps === Infinity || this._press !== (this._down ? 1 : 0);
        if (busy && this._shown) {
            this._schedule();
            return;
        }
        // Any input brings the first gear back.
        this._system.sleep();
        if (fps && this._shown)
            this._timer = setTimeout(() => this.wake(), 1000 / fps);
    }

    _show(shown) {
        if (this._shown === shown)
            return;
        this._shown = shown;
        this._canvas.style.visibility = shown ? 'visible' : 'hidden';
    }

    _tick({x, y, primary, secondary, presses, meows, shape}) {
        const now = performance.now() / 1000, dt = now - this._lastStep;
        this._lastStep = now;
        if (this._scale !== devicePixelRatio)
            this._resize();
        const px = (x - this._origin[0]) / this._scale, py = (y - this._origin[1]) / this._scale;
        if (this._presses === null) {
            this._brain.place(px, py);
            this._presses = presses;
            this._meows = meows;
        }
        // Games and films hide the pointer, and the cat goes with it.
        this._show(shape !== 0);

        // Counted by the system, so that a click between two frames is not lost.
        for (; this._presses < presses; this._presses++) {
            this._brain.release();
            this._brain.press();
            this._held = true;
        }
        if (!primary && this._held) {
            this._held = false;
            this._brain.release();
        }
        if (this._meows < meows) {
            this._meows = meows;
            this._brain.meow();
        }
        this._down = primary || secondary;
        const goal = this._down ? 1 : 0, step = Math.min(dt, 0.05) / PRESS_TIME;
        this._press = goal > this._press ? Math.min(goal, this._press + step) : Math.max(goal, this._press - step);

        this._brain.setMood(moodOf(shape));
        this._brain.step(dt, px, py);
        const {burst, squash, nudge, pose} = this._brain;
        this._pointer.animate(shape, {press: this._press, burst, squash, nudge, t: pose.t}, now);

        const k = this._settings.size / 100;
        this._canvas.style.transform = `translate(${this._brain.x - EXTENT.left * k}px, ${this._brain.y - EXTENT.up * k}px)`;
        if (now - this._lastPaint > 1 / MAX_REPAINT_HZ - 0.002) {
            this._lastPaint = now;
            this._paint();
        }
    }

    _paint() {
        const {width, height} = this._canvas, ctx = this._canvas.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, width, height);
        ctx.scale(width / (EXTENT.left + EXTENT.right), height / (EXTENT.up + EXTENT.down));
        ctx.translate(EXTENT.left, EXTENT.up);
        paintScene(new Context(ctx), this._brain, this._coat);
    }
}
