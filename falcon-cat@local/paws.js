// Pointers made of paws, for every moment the dot cannot say what a click will do.
import Cairo from 'cairo';

export const PAWS_SIZE = 72; // px, room for the widest pointer

const TAU = Math.PI * 2;
const RIM = 1.7; // px of `edge` round everything
const PINK = [0.93, 0.6, 0.65], DEEP_PINK = [0.7, 0.27, 0.32];

function ovals(cr, list, grow, colour) {
    cr.setSourceRGB(...colour);
    for (const [x, y, rx, ry] of list) {
        cr.save();
        cr.translate(x, y);
        cr.scale(rx + grow, ry + grow);
        cr.arc(0, 0, 1, 0, TAU);
        cr.restore();
        cr.fill();
    }
}

// A paw pointing up with its toes at the origin, about 16 px wide. `curl` 0..1 pulls the toes in.
function paw(cr, {fill, edge, pad}, curl = 0) {
    const y = 1.6 * curl, x = 1 - 0.12 * curl;
    const shape = [[0, 8.4, 6.4, 5.6], [-5.5 * x, 4.4 + y, 2.7, 3.2], [-2 * x, 2.6 + y, 2.7, 3.3],
        [2 * x, 2.6 + y, 2.7, 3.3], [5.5 * x, 4.4 + y, 2.7, 3.2]];
    ovals(cr, shape, RIM, edge);
    ovals(cr, shape, 0, fill);
    ovals(cr, [[0, 9.4, 3.3, 2.6], [-5.2 * x, 4.6 + y, 1.2, 1.5], [-1.9 * x, 2.9 + y, 1.2, 1.5],
        [1.9 * x, 2.9 + y, 1.2, 1.5], [5.2 * x, 4.6 + y, 1.2, 1.5]], 0, pad);
}

function limb(cr, {fill, edge}, from, to, width) {
    cr.setLineCap(Cairo.LineCap.ROUND);
    for (const [colour, w] of [[edge, width + 2 * RIM], [fill, width]]) {
        cr.moveTo(0, from);
        cr.lineTo(0, to);
        cr.setSourceRGB(...colour);
        cr.setLineWidth(w);
        cr.stroke();
    }
}

const put = (cr, x, y, angle, scale, draw) => {
    cr.save();
    cr.translate(x, y);
    cr.rotate(angle);
    cr.scale(scale, scale);
    draw();
    cr.restore();
};

const PAINT = {
    // Two paws pulling apart, wider while you drag. The hotspot is the middle of the arm.
    resize(cr, colours, {angle, press}) {
        cr.rotate(angle + Math.PI / 2);
        const reach = 19 + 4 * press;
        limb(cr, colours, -reach + 9, reach - 9, 4.4);
        put(cr, 0, -reach, 0, 0.92, () => paw(cr, colours));
        put(cr, 0, reach, Math.PI, 0.92, () => paw(cr, colours));
    },
    // An arm reaching up; the hotspot is between the middle toes.
    link(cr, colours, {press}) {
        cr.rotate(-0.3);
        limb(cr, colours, 11, 24, 6.4);
        put(cr, 0, 0, 0, 1.08 - 0.12 * press, () => paw(cr, colours, press));
    },
    // A thin bar between two small paws, so the letters stay readable.
    text(cr, colours, {press}) {
        limb(cr, colours, -8, 8, 1.6);
        put(cr, 0, -15.5 - press, 0, 0.62, () => paw(cr, colours));
        put(cr, 0, 15.5 + press, Math.PI, 0.62, () => paw(cr, colours));
    },
    // Paw prints walking in a circle; round the dot if you can still click.
    busy(cr, colours, {t, arrow, dot}) {
        if (arrow)
            dot();
        const lead = Math.floor(t * 8);
        for (let i = 0; i < 6; i++) {
            const n = lead - i, a = n * TAU / 7, r = n % 2 ? 17 : 21;
            const fade = Math.max(0, 1 - (i + t * 8 - lead) / 6);
            cr.pushGroup();
            put(cr, r * Math.sin(a), -r * Math.cos(a), a + Math.PI / 2, 0.68, () => paw(cr, colours));
            cr.popGroupToSource();
            cr.paintWithAlpha(fade);
        }
    },
    grab(cr, colours, {press, closed}) {
        put(cr, 0, -9.5, 0, 1.3, () => paw(cr, colours, closed ? 1 : 0.6 * press));
    },
};

/**
 * @param {Cairo.Context} cr - origin on the hotspot
 * @param {object} shape - from shapes.js, with a kind this file knows
 * @param {object} style - from dotStyle()
 * @param {object} state
 * @param {number} state.press - 0..1, how far the button is down
 * @param {number} state.pop - 0..1, how far it has appeared
 * @param {number} state.t - seconds
 * @param {Function} state.dot - paints the dot at the origin
 */
export function drawPaws(cr, shape, {fill, edge, laser}, state) {
    // Pads have to stand out: from a laser's bright colour, and from ginger fur.
    const light = 0.3 * fill[0] + 0.59 * fill[1] + 0.11 * fill[2];
    const pad = laser ? fill.map(v => v + (1 - v) * 0.7) : light > 0.45 && light < 0.8 ? DEEP_PINK : PINK;
    // Comes in a little too big and settles.
    const k = state.pop < 1 ? 0.5 + 0.5 * state.pop + 0.35 * Math.sin(Math.PI * state.pop) * state.pop : 1;
    cr.save();
    cr.scale(k, k);
    PAINT[shape.kind](cr, {fill, edge, pad}, {...shape, ...state});
    cr.restore();
}

export const canDraw = shape => !!shape?.kind && shape.kind in PAINT;
