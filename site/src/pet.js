// One animal on the page: the brain and the drawing are those of the apps.
import {Context} from './cairo.js';
import {CatBrain} from './cat/brain.js';
import {coatById, dress, flies, hoofed, lithe, waits} from './cat/coats.js';
import {PROP_EXTENT, drawProp} from './cat/props.js';
import {EXTENT} from './cat/rig.js';
import {paintScene} from './cat/scene.js';

const sharp = () => Math.min(2, devicePixelRatio);

export class Pet {
    /**
     * @param {HTMLElement} home - where its canvases go
     * @param {string} coat - an id from coats.js
     * @param {number} size
     */
    constructor(home, coat, size) {
        this.size = size;
        this.brain = new CatBrain({size});
        this._sheets = [[PROP_EXTENT], [EXTENT], [PROP_EXTENT]].map(([extent]) => {
            const canvas = home.appendChild(document.createElement('canvas'));
            const k = size / 100, w = (extent.left + extent.right) * k, h = (extent.up + extent.down) * k;
            Object.assign(canvas.style, {width: `${w}px`, height: `${h}px`, visibility: 'hidden'});
            canvas.width = Math.round(w * sharp());
            canvas.height = Math.round(h * sharp());
            return {canvas, extent};
        });
        this._due = 0;
        this.wear(coat);
    }

    wear(id) {
        const {brain} = this, coat = this.coat = dress(id, 'match', 'on');
        brain.setLithe(lithe(coat));
        brain.setWinged(flies(coat));
        brain.setHoofed(hoofed(coat));
        brain.setWaits(waits(coat));
        this._due = 0;
    }

    /** The point it is after, in pixels from the corner of its home. */
    step(dt, x, y) {
        const {brain} = this;
        brain.step(dt, x, y);
        this._due -= dt;
        if (this._due > 0 && brain.fps !== Infinity)
            return;
        this._due = brain.fps === Infinity ? 0 : 1 / Math.max(brain.fps, 4);
        const {prop} = brain;
        this._draw(0, prop, cr => drawProp(cr, prop, false, this.coat));
        this._draw(1, brain, cr => paintScene(cr, brain, this.coat));
        this._draw(2, prop, cr => drawProp(cr, prop, true, this.coat));
    }

    hide() {
        this._sheets.forEach(({canvas}) => { canvas.style.visibility = 'hidden'; });
    }

    _draw(i, at, paint) {
        const {canvas, extent} = this._sheets[i], k = this.size / 100;
        canvas.style.visibility = at ? 'visible' : 'hidden';
        if (!at)
            return;
        canvas.style.transform = `translate(${at.x - extent.left * k}px, ${at.y - extent.up * k}px)`;
        paint(sheet(canvas, extent));
    }
}

function sheet(canvas, {left, right, up, down}) {
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(canvas.width / (left + right), canvas.height / (up + down));
    ctx.translate(left, up);
    return new Context(ctx);
}

/** A still picture of one, sitting. */
export function portrait(canvas, id) {
    const coat = coatById(id), brain = new CatBrain({size: 100, random: () => 0.5});
    brain.setWinged(flies(coat));
    brain.setHoofed(hoofed(coat));
    brain.place(0, 0);
    for (let i = 0; i < 240; i++)
        brain.step(1 / 60, -60, 40);
    canvas.width = canvas.height = 224;
    paintScene(sheet(canvas, {left: 74, right: 74, up: 122, down: 26}), brain, dress(id, 'match', 'on'));
}
