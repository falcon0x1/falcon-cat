// Everything on screen: the cat, the dot, and hiding the real pointer.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {CatBrain} from './brain.js';
import {dress} from './coats.js';
import {dotStyle, drawDot, drawNudge, isArrow} from './dot.js';
import {drawDust, drawHearts, drawStars, drawSweat, drawWord, drawZs} from './effects.js';
import {POINTER_SIZE, canDraw, drawPointer, pointerById} from './pointers.js';
import {drawCat, EXTENT} from './rig.js';
import {ShapeLibrary, fingerprint} from './shapes.js';

const POP_TIME = 0.14;       // s, for a new pointer shape to appear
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

export class Overlay {
    /**
     * @param {object} params
     * @param {string} params.coat - an id from coats.js
     * @param {string} params.eyes - an id from coats.js
     * @param {string} params.dot - an id from dot.js
     * @param {string} params.pointer - an id from pointers.js
     * @param {boolean} params.funny - jokes when you click
     * @param {number} params.size - standing height in pixels
     * @param {boolean} params.keepPointer - leave the normal pointer visible
     * @param {Function} params.onSound - called with 'meow', 'purr' or 'chirp'
     */
    constructor({coat, eyes, dot, pointer, funny, size, keepPointer, onSound}) {
        this._tracker = global.backend.get_cursor_tracker();
        this._seat = global.stage.get_context().get_backend().get_default_seat();
        this._idleMonitor = global.backend.get_core_idle_monitor();
        this._eyes = eyes;
        this._coat = dress(coat, eyes);
        this._dotId = dot;
        this._pointer = pointerById(pointer).id;
        this._shape = {kind: 'arrow'}; // what the pointer means, from shapes.js; null = leave it to the real one
        this._shapeAsked = 0;
        this._pop = 1;
        this._burst = this._squash = 0;
        this._keepPointer = keepPointer;
        this._hiders = new Set();
        this._press = 0;
        this._pressed = this._primary = this._secondary = false;
        this._timeoutId = this._watchId = 0;
        this._lastStep = this._lastPaint = 0;

        this._brain = new CatBrain({size, onSound});
        this._brain.setFunny(funny);
        this._brain.place(...global.get_pointer());

        this._cat = new Canvas((cr, w, h) => this._paintCat(cr, w, h));
        this._dot = new Canvas((cr, w, h) => {
            cr.scale(w / POINTER_SIZE, h / POINTER_SIZE);
            cr.translate(POINTER_SIZE / 2, POINTER_SIZE / 2);
            const style = dotStyle(this._dotId, this._coat);
            const dot = () => {
                if (this._brain.nudge)
                    drawNudge(cr, style, this._brain.nudge);
                drawDot(cr, style, this._press, this._burst, this._squash);
            };
            if (canDraw(this._shape) && this._pointer !== 'system')
                drawPointer(cr, this._pointer, this._shape, style, {press: this._press, pop: this._pop, t: this._brain.pose.t, dot});
            else
                dot();
        });
        this._dot.set_size(POINTER_SIZE, POINTER_SIZE);
        // Straight on the stage: above windows, menus and the overview alike.
        global.stage.add_child(this._cat);
        global.stage.add_child(this._dot);

        this._timeline = new Clutter.Timeline({actor: global.stage, duration: 1000, repeat_count: -1});
        this._timeline.connect('new-frame', () => this._tick());

        this._trackerIds = [
            this._tracker.connect('position-invalidated', () => this._wake()),
            this._tracker.connect('cursor-changed', () => this._syncAppCursor()),
        ];

        this._shapes = new ShapeLibrary();
        this._interface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._themeId = this._interface.connect('changed::cursor-theme', () => this._learnShapes());
        this._learnShapes();

        this.setSize(size);
        this._syncAppCursor();
        this._syncVisible();
    }

    destroy() {
        this._destroyed = true;
        this._stopClock();
        this._shapes.cancel();
        this._interface.disconnect(this._themeId);
        this._trackerIds.forEach(id => this._tracker.disconnect(id));
        this._holdPointer(false);
        this._holdUnredirect(false);
        this._cat.destroy();
        this._dot.destroy();
    }

    setEyes(id) {
        this._eyes = id;
        this.setCoat(this._coat.id);
    }

    setCoat(id) {
        this._coat = dress(id, this._eyes);
        this._cat.queue_repaint();
        this._dot.queue_repaint();
        this._wake();
    }

    setDot(id) {
        this._dotId = id;
        this._dot.queue_repaint();
        this._wake();
    }

    setPointer(id) {
        this._pointer = pointerById(id).id;
        this._dot.queue_repaint();
        this._syncVisible();
    }

    setFunny(funny) {
        this._brain.setFunny(funny);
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
        const sprite = this._tracker.get_sprite();
        if (sprite)
            this._readShape(sprite).catch(logError);
        else
            this._shapeAsked++;
        this.setHidden('app', !sprite);
    }

    async _learnShapes() {
        await this._shapes.load(this._interface.get_string('cursor-theme'));
        if (!this._destroyed)
            this._syncAppCursor();
    }

    // The dot stands in for the arrow and pointers.js for the shapes it can draw. Anything
    // else (a brush, a crosshair, "not allowed") is shown by the real pointer itself.
    async _readShape(sprite) {
        const asked = ++this._shapeAsked;
        const [hotX, hotY] = this._tracker.get_hot(), width = sprite.get_width(), height = sprite.get_height();
        let shape = null;
        if (this._shapes.ready) {
            // The only way to a texture's pixels from here. It takes a millisecond or two.
            const pixbuf = await new Promise((resolve, reject) => {
                Shell.Screenshot.composite_to_stream(sprite, 0, 0, width, height, 1, null, 0, 0, 1,
                    Gio.MemoryOutputStream.new_resizable(), (_, result) => {
                        try {
                            resolve(Shell.Screenshot.composite_to_stream_finish(result));
                        } catch (e) {
                            reject(e);
                        }
                    });
            });
            // The pointer may have changed again, or the cat may be gone.
            if (asked !== this._shapeAsked || this._destroyed)
                return;
            shape = this._shapes.identify(fingerprint(pixbuf.width, pixbuf.height, hotX, hotY,
                pixbuf.get_pixels(), 0, pixbuf.rowstride, false));
        }
        if (!canDraw(shape))
            shape = isArrow(hotX, hotY, width, height) ? {kind: 'arrow'} : null;
        this._setShape(shape);
    }

    _setShape(shape) {
        const old = this._shape;
        this._shape = shape;
        this._brain.setMood(canDraw(shape) ? shape.kind : null);
        // The next frame of an animated pointer is the same shape, not a new one.
        if (old?.kind === shape?.kind && old?.angle === shape?.angle && old?.closed === shape?.closed && old?.arrow === shape?.arrow)
            return;
        this._pop = canDraw(shape) && old?.kind !== shape.kind ? 0 : 1;
        this._dot.queue_repaint();
        this._syncVisible();
    }

    _syncVisible() {
        const show = this._hiders.size === 0;
        this._cat.visible = show;
        const ours = this._shape?.kind === 'arrow' || canDraw(this._shape) && this._pointer !== 'system';
        const dot = show && ours && !this._keepPointer;
        this._dot.visible = dot;
        this._holdPointer(dot);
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
        const busy = fps === Infinity || this._press !== (this._pressed ? 1 : 0) || this._pop < 1;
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
        this._dot.set_translation(px - POINTER_SIZE / 2, py - POINTER_SIZE / 2, 0);
        const pressGoal = this._pressed ? 1 : 0;
        if (this._press !== pressGoal) {
            const step = Math.min(dt, 0.05) / PRESS_TIME;
            this._press = pressGoal ? Math.min(1, this._press + step) : Math.max(0, this._press - step);
            this._dot.queue_repaint();
        }

        if (this._pop < 1) {
            this._pop = Math.min(1, this._pop + Math.min(dt, 0.05) / POP_TIME);
            this._dot.queue_repaint();
        }
        if (this._shape?.kind === 'busy')
            this._dot.queue_repaint();

        this._brain.step(dt, px, py);
        if (this._burst !== this._brain.burst || this._squash !== this._brain.squash || this._brain.nudge) {
            this._burst = this._brain.burst;
            this._squash = this._brain.squash;
            this._dot.queue_repaint();
        }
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
        const {pose, snoring, dust, tired, word} = this._brain, {line, outline} = this._coat;
        if (dust)
            drawDust(cr, dust);
        drawCat(cr, pose, this._coat);
        // Signs float over its head, whichever way it faces.
        const above = (forward, up, draw) => {
            cr.save();
            cr.translate(forward * Math.cos(pose.yaw), forward * Math.sin(pose.yaw) * 0.55 - up);
            draw();
            cr.restore();
        };
        if (snoring > 0) {
            cr.save();
            cr.translate(26 * Math.cos(pose.yaw) + 8, -50);
            drawZs(cr, pose.t, snoring, line, outline);
            cr.restore();
        }
        if (pose.happy > 0)
            above(26, 84, () => drawHearts(cr, pose.t, pose.happy, outline));
        if (tired > 0)
            above(20, 82, () => drawSweat(cr, pose.t, tired, outline));
        if (word.age) {
            // Marks go beside the head; words need the room above it.
            const mark = word.text.length < 3;
            above(mark ? 0 : 14, mark ? 96 : 112, () => {
                cr.translate(mark ? 58 : 0, 0);
                drawWord(cr, word.text, word.age, line, outline);
            });
        }
        if (pose.dizzy > 0) {
            // The head is on the floor in the middle of a roll.
            const lying = Math.sin(Math.PI * pose.roll);
            above(34, 100 - 48 * lying, () => drawStars(cr, pose.t, pose.dizzy, outline));
        }
    }
}
