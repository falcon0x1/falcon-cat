// Everything on screen: the cat, the laser dot, and hiding the real pointer.

import Clutter from 'gi://Clutter';
import Cairo from 'cairo';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {CatBrain} from './brain.js';
import {coatById} from './coats.js';
import {drawCat, EXTENT} from './rig.js';

const DOT_SIZE = 30;         // px, glow included
const PRESS_TIME = 0.12;     // s, for the dot to shrink while a button is down
const MAX_REPAINT_HZ = 62;   // the cat is moved every frame but redrawn at most this often

const Canvas = GObject.registerClass(
class FalconCatCanvas extends St.DrawingArea {
    _init(paint) {
        super._init({reactive: false});
        this._paint = paint;
    }

    vfunc_repaint() {
        const cr = this.get_context();
        try {
            const [w, h] = this.get_surface_size();
            this._paint(cr, w, h);
        } finally {
            cr.$dispose();
        }
    }
});

function drawDot(cr, press) {
    const glow = new Cairo.RadialGradient(0, 0, 2, 0, 0, DOT_SIZE / 2);
    glow.addColorStopRGBA(0, 1, 0.1, 0.15, 0.55);
    glow.addColorStopRGBA(0.45, 1, 0.1, 0.15, 0.16);
    glow.addColorStopRGBA(1, 1, 0.1, 0.15, 0);
    cr.setSource(glow);
    cr.arc(0, 0, DOT_SIZE / 2, 0, 2 * Math.PI);
    cr.fill();

    const disc = (r, g, b, a, radius) => {
        cr.setSourceRGBA(r, g, b, a);
        cr.arc(0, 0, radius, 0, 2 * Math.PI);
        cr.fill();
    };
    const r = 4.6 - 1.3 * press;
    disc(1, 1, 1, 0.95, r + 1.5); // keeps it visible on red
    disc(0.93, 0.05, 0.12, 1, r);
    disc(1, 0.78, 0.76, 1, r * 0.4);
}

function drawZs(cr, t, strength, colour, edge) {
    cr.setLineCap(Cairo.LineCap.ROUND);
    cr.setLineJoin(Cairo.LineJoin.ROUND);
    for (let i = 0; i < 3; i++) {
        const age = (t / 3.3 + i / 3) % 1;
        const alpha = strength * Math.min(1, age * 5, (1 - age) * 3);
        const s = 3 + 5.5 * age;
        cr.save();
        cr.translate(age * 17 + 2.5 * Math.sin(age * 7), -age * 44);
        cr.rotate(-0.14);
        const z = () => {
            cr.moveTo(-s, -s);
            cr.lineTo(s, -s);
            cr.lineTo(-s, s);
            cr.lineTo(s, s);
        };
        z();
        cr.setLineWidth(7);
        cr.setSourceRGBA(...edge, alpha);
        cr.stroke();
        z();
        cr.setLineWidth(3);
        cr.setSourceRGBA(...colour, alpha);
        cr.stroke();
        cr.restore();
    }
}

export class Overlay {
    /**
     * @param {object} params
     * @param {string} params.coat - an id from coats.js
     * @param {number} params.size - standing height in pixels
     * @param {boolean} params.keepPointer - leave the normal pointer visible
     * @param {Function} params.onSound - called with 'meow', 'purr' or 'chirp'
     */
    constructor({coat, size, keepPointer, onSound}) {
        this._tracker = global.backend.get_cursor_tracker();
        this._seat = global.stage.get_context().get_backend().get_default_seat();
        this._idleMonitor = global.backend.get_core_idle_monitor();
        this._coat = coatById(coat);
        this._keepPointer = keepPointer;
        this._hiders = new Set();
        this._press = 0;
        this._pressed = this._primary = this._secondary = false;
        this._timeoutId = this._watchId = 0;
        this._lastStep = this._lastPaint = 0;

        this._brain = new CatBrain({size, onSound});
        this._brain.place(...global.get_pointer());

        this._cat = new Canvas((cr, w, h) => this._paintCat(cr, w, h));
        this._dot = new Canvas((cr, w, h) => {
            cr.scale(w / DOT_SIZE, h / DOT_SIZE);
            cr.translate(DOT_SIZE / 2, DOT_SIZE / 2);
            drawDot(cr, this._press);
        });
        this._dot.set_size(DOT_SIZE, DOT_SIZE);
        // Straight on the stage: above windows, menus and the overview alike.
        global.stage.add_child(this._cat);
        global.stage.add_child(this._dot);

        this._timeline = new Clutter.Timeline({actor: global.stage, duration: 1000, repeat_count: -1});
        this._timeline.connect('new-frame', () => this._tick());

        this._trackerIds = [
            this._tracker.connect('position-invalidated', () => this._wake()),
            this._tracker.connect('cursor-changed', () => this._syncAppCursor()),
        ];

        this.setSize(size);
        this._syncAppCursor();
        this._syncVisible();
    }

    destroy() {
        this._stopClock();
        this._trackerIds.forEach(id => this._tracker.disconnect(id));
        this._holdPointer(false);
        this._holdUnredirect(false);
        this._cat.destroy();
        this._dot.destroy();
    }

    setCoat(id) {
        this._coat = coatById(id);
        this._cat.queue_repaint();
        this._wake();
    }

    setSize(size) {
        this._size = size;
        this._brain.setSize(size);
        const k = size / 100;
        this._cat.set_size(
            Math.ceil((EXTENT.left + EXTENT.right) * k),
            Math.ceil((EXTENT.up + EXTENT.down) * k));
        this._cat.queue_repaint();
        this._wake();
    }

    setKeepPointer(keep) {
        this._keepPointer = keep;
        this._syncVisible();
    }

    /**
     * Hide or show the cat for a named reason; it shows when no reason is left.
     *
     * @param {string} reason
     * @param {boolean} hidden
     */
    setHidden(reason, hidden) {
        if (hidden)
            this._hiders.add(reason);
        else
            this._hiders.delete(reason);
        this._syncVisible();
    }

    // Games and video players hide the pointer; the cat goes with it.
    _syncAppCursor() {
        this.setHidden('app', !this._tracker.get_sprite());
    }

    _syncVisible() {
        const show = this._hiders.size === 0;
        this._cat.visible = show;
        this._dot.visible = show && !this._keepPointer;
        this._holdPointer(show && !this._keepPointer);
        this._holdUnredirect(show);
        if (show)
            this._wake();
        else
            this._stopClock();
    }

    _holdPointer(hold) {
        if (hold === !!this._holdingPointer)
            return;
        this._holdingPointer = hold;
        if (hold) {
            // Without this, apps would stop getting hover events.
            this._seat.inhibit_unfocus();
            this._tracker.inhibit_cursor_visibility();
        } else {
            this._tracker.uninhibit_cursor_visibility();
            this._seat.uninhibit_unfocus();
        }
    }

    // A fullscreen window may bypass the compositor, and with it the cat.
    _holdUnredirect(hold) {
        if (hold === !!this._holdingUnredirect)
            return;
        this._holdingUnredirect = hold;
        if (hold)
            global.compositor.disable_unredirect();
        else
            global.compositor.enable_unredirect();
    }

    // Read from the pointer state: events for a focused window go straight to that
    // app, so an event filter in the shell would miss most clicks. GNOME 50 reports
    // right and middle under each other's names, so the cat treats them alike.
    _readButtons(mask) {
        const {BUTTON1_MASK, BUTTON2_MASK, BUTTON3_MASK} = Clutter.ModifierType;
        const primary = (mask & BUTTON1_MASK) !== 0;
        const secondary = (mask & (BUTTON2_MASK | BUTTON3_MASK)) !== 0;
        if (primary && !this._primary)
            this._brain.press();
        else if (!primary && this._primary)
            this._brain.release();
        if (secondary && !this._secondary)
            this._brain.meow();
        this._primary = primary;
        this._secondary = secondary;
        this._pressed = primary || secondary;
    }

    // Three gears: every display frame while something moves, a slow timer while
    // it idles, and nothing at all once it has been asleep for a while. In the
    // slower two, any input brings back the first for at least one frame.
    _wake() {
        if (this._hiders.size || this._timeline.is_playing())
            return;
        this._stopClock();
        this._timeline.start();
    }

    _stopClock() {
        this._timeline.stop();
        if (this._timeoutId)
            GLib.source_remove(this._timeoutId);
        this._timeoutId = 0;
        if (this._watchId)
            this._idleMonitor.remove_watch(this._watchId);
        this._watchId = 0;
    }

    _shiftGear() {
        const {fps} = this._brain;
        const busy = fps === Infinity || this._press !== (this._pressed ? 1 : 0);
        if (busy) {
            this._wake();
            return;
        }
        if (this._timeline.is_playing())
            this._stopClock();
        if (!this._watchId) {
            this._watchId = this._idleMonitor.add_user_active_watch(() => {
                this._watchId = 0;
                this._wake();
            });
        }
        if (fps && !this._timeoutId) {
            this._timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000 / fps, () => {
                this._timeoutId = 0;
                this._tick();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _tick() {
        const now = GLib.get_monotonic_time() / 1e6;
        const dt = now - this._lastStep;
        this._lastStep = now;

        const [px, py, mask] = global.get_pointer();
        this._readButtons(mask);
        // Translations, because set_position() would redraw the canvas once more per frame.
        this._dot.set_translation(px - DOT_SIZE / 2, py - DOT_SIZE / 2, 0);
        const pressGoal = this._pressed ? 1 : 0;
        if (this._press !== pressGoal) {
            const step = Math.min(dt, 0.05) / PRESS_TIME;
            this._press = pressGoal ? Math.min(1, this._press + step) : Math.max(0, this._press - step);
            this._dot.queue_repaint();
        }

        this._brain.step(dt, px, py);
        const k = this._size / 100;
        this._cat.set_translation(this._brain.x - EXTENT.left * k, this._brain.y - EXTENT.up * k, 0);
        if (now - this._lastPaint > 1 / MAX_REPAINT_HZ - 0.002) {
            this._lastPaint = now;
            this._cat.queue_repaint();
        }
        this._shiftGear();
    }

    _paintCat(cr, w, h) {
        cr.scale(w / (EXTENT.left + EXTENT.right), h / (EXTENT.up + EXTENT.down));
        cr.translate(EXTENT.left, EXTENT.up);
        const {pose, snoring} = this._brain;
        drawCat(cr, pose, this._coat);
        if (snoring > 0) {
            // Over its head, whichever way it curled up.
            cr.translate(26 * Math.cos(pose.yaw) + 8, -50);
            drawZs(cr, pose.t, snoring, this._coat.line, this._coat.outline);
        }
    }
}
