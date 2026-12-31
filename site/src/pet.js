// One animal on the page, and the dot it is after: the brain and the drawing are those of the apps.
import {Context} from './cairo.js';
import {CatBrain} from './cat/brain.js';
import {dress, flies, hoofed, lithe} from './cat/coats.js';
import {dotStyle, drawDot} from './cat/dot.js';
import {POINTER_SIZE, drawPointer} from './cat/pointers.js';
import {PROP_EXTENT, drawProp} from './cat/props.js';
import {EXTENT} from './cat/rig.js';
import {paintScene} from './cat/scene.js';

const DOT = {left: POINTER_SIZE / 2, right: POINTER_SIZE / 2, up: POINTER_SIZE / 2, down: POINTER_SIZE / 2};
const SHARP = () => Math.min(2, devicePixelRatio);

export class Pet {
    /**
     * @param {HTMLElement} home - where its canvases go
     * @param {Function} onSound
     */
    constructor(home, onSound) {
        this.brain = new CatBrain({size: 100, onSound});
        this._sheets = [PROP_EXTENT, EXTENT, PROP_EXTENT, DOT].map(extent => ({canvas: home.appendChild(document.createElement('canvas')), extent}));
        this.kind = null;
        this.pressed = this._press = 0;
    }

    /** What the settings of the app say. */
    wear({coat, eyes, outline, dot, pointer, size, spirit, surprises, funny, climbs, giddy, rolls}, scale) {
        const {brain} = this, c = this.coat = dress(coat, eyes, outline);
        brain.setLithe(lithe(c));
        brain.setWinged(flies(c));
        brain.setHoofed(hoofed(c));
        brain.setWaits(['read', 'sip']);
        brain.setFunny(funny);
        brain.setClimbs(climbs);
        brain.setGiddy(giddy);
        brain.setRolls(rolls);
        brain.setSurprises(surprises, spirit === 'crazy' ? 'playful' : spirit);
        this._dot = dotStyle(dot, c);
        this._paws = pointer;
        if (this.size !== size * scale)
            this._resize(size * scale);
    }

    _resize(size) {
        this.size = size;
        this.brain.setSize(size);
        this._sheets.forEach((sheet, i) => {
            const {canvas, extent} = sheet, k = sheet.k = i === 3 ? size / 90 : size / 100;
            const w = (extent.left + extent.right) * k, h = (extent.up + extent.down) * k;
            Object.assign(canvas.style, {width: `${w}px`, height: `${h}px`});
            canvas.width = Math.round(w * SHARP());
            canvas.height = Math.round(h * SHARP());
        });
    }

    press(on) {
        if (on === !!this.pressed)
            return;
        this.pressed = on ? 1 : 0;
        if (on)
            this.brain.press();
        else
            this.brain.release();
    }

    step(dt, x, y) {
        this.brain.step(dt, x, y);
        this._press += Math.max(-dt / .12, Math.min(dt / .12, this.pressed - this._press));
        this._at = {x, y};
    }

    /** Somewhere it would only be in the way. */
    hideDot() {
        this._paint(3, null);
    }

    draw(shown) {
        const {brain, coat} = this, {prop, burst, squash, pose} = brain;
        this._paint(0, shown && prop, cr => drawProp(cr, prop, false, coat));
        this._paint(1, shown && brain, cr => paintScene(cr, brain, coat));
        this._paint(2, shown && prop, cr => drawProp(cr, prop, true, coat));
        this._paint(3, shown && this._at, cr => {
            const dot = () => drawDot(cr, this._dot, this._press, burst, squash);
            if (this.kind)
                drawPointer(cr, this._paws, {kind: this.kind}, this._dot, {press: this._press, pop: 1, t: pose.t, dot});
            else
                dot();
        });
    }

    _paint(i, at, paint) {
        const sheet = this._sheets[i], {canvas, extent, k} = sheet, {left, right, up, down} = extent;
        if (sheet.shown !== !!at) {
            sheet.shown = !!at;
            canvas.style.visibility = at ? 'visible' : 'hidden';
        }
        if (!at)
            return;
        canvas.style.transform = `translate(${at.x - left * k}px, ${at.y - up * k}px)`;
        const ctx = canvas.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.scale(canvas.width / (left + right), canvas.height / (up + down));
        ctx.translate(left, up);
        paint(new Context(ctx));
    }
}
