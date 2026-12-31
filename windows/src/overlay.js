// The cat on the screen: what falcon-cat@local/overlay.js is to GNOME, for a web page
// that covers the whole desktop.
import {Context} from './cairo.js';
import {CatBrain} from './cat/brain.js';
import {Care, FOCUS} from './cat/care.js';
import {dress, flies, hoofed, lithe, waits} from './cat/coats.js';
import {pointerById} from './cat/pointers.js';
import {PROP_EXTENT, drawProp} from './cat/props.js';
import {EXTENT} from './cat/rig.js';
import {paintScene} from './cat/scene.js';
import {Pointer, shapeOf} from './pointer.js';

const PRESS_TIME = 0.12;  // s, for the dot to shrink while a button is down

export class Overlay {
    /**
     * @param {HTMLCanvasElement[]} canvases - behind the cat, the cat, in front of it
     * @param {object} system - what main.js offers: readPointer(), sleep(), setCursor(), restoreCursors(), movePointer()
     * @param {object} settings - see main.js
     * @param {Function} onSound - called with a name from sounds.js
     */
    constructor([behind, canvas, front], system, settings, onSound) {
        this._canvas = canvas;
        this._props = [behind, front];
        this._system = system;
        this._origin = [0, 0];
        this._pointer = new Pointer(system);
        this._press = 0;
        this._presses = this._meows = this._wheel = null;
        this._down = false;
        this._frame = this._timer = 0;
        this._lastStep = 0;
        this._latest = null;
        this._shown = false;
        this._panel = null;
        this._brain = new CatBrain({size: settings.size, onSound});
        this._care = new Care();
        this._film = false;
        this._lookedAt = Date.now();
        setInterval(() => this._lookAtClock().catch(console.error), 5000);
        this.configure(settings);
    }

    get brain() {
        return this._brain;
    }

    configure(settings) {
        this._settings = settings;
        this._coat = dress(settings.coat, settings.eyes, settings.outline);
        this._brain.setFunny(settings.funny);
        this._brain.setClimbs(settings.climbs);
        this._brain.setGiddy(settings.giddy);
        this._brain.setRolls(settings.rolls);
        this._care.configure({...settings, eyes: settings.restEyes});
        if (settings.focus !== this._focus) {
            this._focus = settings.focus;
            const {minutes} = FOCUS.find(f => f.id === settings.focus) ?? FOCUS[0];
            this._care.focus(minutes);
            if (minutes)
                this._brain.welcome('Shh!');
        }
        // While you focus it does nothing by itself.
        this._brain.setSurprises(settings.surprises, this._care.focusing ? 'calm' : settings.spirit);
        this._brain.setLithe(lithe(this._coat));
        this._brain.setWinged(flies(this._coat));
        this._brain.setHoofed(hoofed(this._coat));
        this._brain.setWaits(waits(this._coat));
        this._brain.setSize(settings.size);
        this._resize();
        this._settle();
    }

    async _lookAtClock() {
        const [idle, battery] = await Promise.all([this._system.readIdle(), this._system.readBattery()]), now = Date.now(), dt = (now - this._lookedAt) / 1000;
        this._lookedAt = now;
        const wish = this._care.look(idle, dt, {film: this._film, battery});
        if (!wish || this._settings.paused || !this._shown)
            return;
        const {kind, lines, treat} = wish;
        if (kind === 'back' || kind === 'rested') {
            this._brain.welcome(lines[0]);
        } else if (this._brain.remind(lines, treat, kind === 'break')) {
            this._care.said(kind, battery);
            if (kind === 'focus')
                this._system.endFocus();
        }
        this.wake();
    }

    /** Play a surprise as soon as the pointer rests: a kind from surprises.js, or any. */
    surprise(kind) {
        this._brain.surprise(kind);
        this.wake();
    }

    /** Where the top left corner of the page is on the desktop, in real pixels. */
    setOrigin(x, y) {
        this._origin = [x, y];
        this._resize();
        this._settle();
    }

    /**
     * The settings panel, while it is open: the cat sits on it.
     *
     * @param {{x: number, y: number, width: number, height: number, room: number}|null} panel - in real pixels;
     *     `room` is how much of the screen is above it
     */
    setPanel(panel) {
        this._panel = panel;
        this._settle();
        this.wake();
    }

    /** Is there room for it on top of the panel? If not, it sits beside it. */
    get high() {
        return !this._panel || this._panel.room >= this._settings.size * 1.1 * this._scale;
    }

    _settle() {
        if (!this._panel) {
            this._brain.setHome(null);
            return;
        }
        const [ox, oy] = this._origin, scale = this._scale, {size} = this._settings;
        const x = (this._panel.x - ox) / scale, y = (this._panel.y - oy) / scale;
        this._brain.setHome(this.high
            // Left of the middle, where its tail hangs beside the switch and not over it.
            ? {x, y, width: this._panel.width / scale * 0.84, flat: false}
            : {x: x - size * 0.75, y: y + this._panel.height / scale - 4, width: 0, flat: true});
    }

    _resize() {
        const k = this._settings.size / 100;
        this._scale = devicePixelRatio;
        for (const [canvas, extent] of [[this._canvas, EXTENT], ...this._props.map(p => [p, PROP_EXTENT])]) {
            const w = Math.ceil((extent.left + extent.right) * k), h = Math.ceil((extent.up + extent.down) * k);
            canvas.width = Math.round(w * this._scale);
            canvas.height = Math.round(h * this._scale);
            canvas.style.width = `${w}px`;
            canvas.style.height = `${h}px`;
        }
        const {dot, paused, keepPointer} = this._settings;
        this._pointer.set({
            coat: this._coat, dot, pointer: pointerById(this._settings.pointer).id, visible: !paused && !keepPointer,
        }, this._scale);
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
        // Asking where the pointer is takes a moment. While it moves, each frame draws with the last
        // answer and asks for the next, so that a slow answer never costs a frame.
        this._frame = requestAnimationFrame(async time => {
            try {
                const latest = this._latest;
                this._latest = latest && this._ask();
                this._tick(await (latest ?? this._ask()), time / 1000);
            } finally {
                this._frame = 0;
                this._shiftGear();
            }
        });
    }

    _ask() {
        const answer = this._system.readPointer();
        answer.catch(() => {}); // it is reported where it is used
        return answer;
    }

    _shiftGear() {
        if (this._settings.paused) {
            this._show(false);
            return;
        }
        const {fps} = this._brain;
        const busy = fps === Infinity || this._press !== (this._down ? 1 : 0);
        if (busy && this._shown) {
            this._latest ??= this._ask();
            this._schedule();
            return;
        }
        // Do not go to sleep on an old answer.
        if (this._latest) {
            this._latest = null;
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
        if (!shown)
            this._props.forEach(p => { p.style.visibility = 'hidden'; });
    }

    _tick({x, y, primary, secondary, presses, meows, wheel, shape, window, screen}, now) {
        const dt = now - this._lastStep;
        this._lastStep = now;
        if (this._scale !== devicePixelRatio)
            this._resize();
        const px = (x - this._origin[0]) / this._scale, py = (y - this._origin[1]) / this._scale;
        if (this._presses === null) {
            this._brain.place(px, py);
            this._presses = presses;
            this._wheel = wheel;
            this._meows = meows;
        }
        // Games and films hide the pointer, and the cat goes with it.
        this._show(shape !== 0);

        // In 120ths of a notch, away from you is positive.
        if (wheel !== this._wheel) {
            this._brain.scroll((this._wheel - wheel) / 120);
            this._wheel = wheel;
        }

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

        const known = shapeOf(shape);
        this._brain.setMood(known?.kind ?? null, known?.angle);
        this._brain.setWindow(this._windowEdge(window));
        this._film = !screen;
        this._brain.setArea(this._freeArea(screen));
        this._brain.step(dt, px, py);
        const {burst, squash, nudge, pose} = this._brain;
        this._pointer.animate(shape, {press: this._press, burst, squash, nudge, t: pose.t}, now);
        this._system.movePointer?.(shape, px, py);

        const k = this._settings.size / 100;
        this._canvas.style.transform = `translate(${this._brain.x - EXTENT.left * k}px, ${this._brain.y - EXTENT.up * k}px)`;
        this._paint();
    }

    // The screen the pointer is on, without the taskbar; none while something fills it.
    _freeArea(screen) {
        if (!screen)
            return null;
        const [ox, oy] = this._origin, scale = this._scale;
        return {x: (screen.x - ox) / scale, y: (screen.y - oy) / scale, width: screen.width / scale, height: screen.height / scale};
    }

    // The top of the window in use, if a cat fits between it and the top of the screen.
    _windowEdge(window) {
        if (!window || window.room < this._settings.size * 1.2 * this._scale)
            return null;
        const [ox, oy] = this._origin, scale = this._scale;
        return {x: (window.x - ox) / scale, y: (window.y - oy) / scale, width: window.width / scale};
    }

    _paint() {
        paintScene(this._sheet(this._canvas, EXTENT), this._brain, this._coat);
        const {prop} = this._brain, k = this._settings.size / 100;
        for (const [i, canvas] of this._props.entries()) {
            canvas.style.visibility = prop && this._shown ? 'visible' : 'hidden';
            if (!prop)
                continue;
            canvas.style.transform = `translate(${prop.x - PROP_EXTENT.left * k}px, ${prop.y - PROP_EXTENT.up * k}px)`;
            drawProp(this._sheet(canvas, PROP_EXTENT), prop, i === 1, this._coat);
        }
    }

    // Wiped clean, in cat units, with the origin where things stand.
    _sheet(canvas, extent) {
        const {width, height} = canvas, ctx = canvas.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, width, height);
        ctx.scale(width / (extent.left + extent.right), height / (extent.up + extent.down));
        ctx.translate(extent.left, extent.up);
        return new Context(ctx);
    }
}
