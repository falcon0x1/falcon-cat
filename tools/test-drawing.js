// gjs -m tools/test-drawing.js [coat...] : draws every animal in, out of and around its box, and the pictures of
// the panel, at every size. A mistake in cairo's eyes ends the whole GNOME session, so here it may only end this.
import Cairo from 'cairo';
import {CatBrain} from '../falcon-cat@local/brain.js';
import {COATS, dress} from '../falcon-cat@local/coats.js';
import {MOOD_PICTURES, SURPRISE_PICTURES} from '../falcon-cat@local/pictures.js';
import {EXTENT} from '../falcon-cat@local/rig.js';
import {paintScene} from '../falcon-cat@local/scene.js';

const WIDTH = EXTENT.left + EXTENT.right, HEIGHT = EXTENT.up + EXTENT.down;
let drawn = 0;

function on(w, h, scale, paint) {
    const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, Math.ceil(w * scale), Math.ceil(h * scale)), cr = new Cairo.Context(surface);
    cr.scale(scale, scale);
    paint(cr);
    if (cr.status && cr.status() !== Cairo.Status.SUCCESS)
        throw new Error(`cairo status ${cr.status()}`);
    cr.$dispose();
    surface.finish();
    drawn++;
}

for (const id of ARGV.length ? ARGV : COATS.map(c => c.id)) {
    const coat = dress(id, 'match', 'match');
    // The quarters matter: pixels that fall exactly on those of the screen take another way through cairo.
    for (let size = 48; size <= 200; size += id === 'pixel' ? 1 : 13) {
        const brain = new CatBrain({size, random: () => .5});
        brain.place(0, 0);
        brain.step(1 / 30, 30, 10);
        for (const boxed of [0, .25, .5, .75, 1, 1.25, 1.5, 1.75, 2]) {
            brain._boxed = boxed;
            for (const scale of [1, 2]) {
                on(WIDTH, HEIGHT, size / 100 * scale, cr => {
                    cr.translate(EXTENT.left, EXTENT.up);
                    paintScene(cr, brain, coat);
                });
            }
        }
    }
    for (const {w, h, paint} of [...Object.values(MOOD_PICTURES), ...Object.values(SURPRISE_PICTURES)]) {
        for (const scale of [1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4]) {
            for (let t = 0; t < 4.4; t += .4)
                on(w, h, scale, cr => paint(cr, coat, t));
        }
    }
}
print(`${drawn} drawings, all passed`);
