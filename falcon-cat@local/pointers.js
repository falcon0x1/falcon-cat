// Pointers for every moment the dot cannot say what a click will do: made of paws, of a
// tail, of a fish, a thread of yarn or a feather, or of the dot itself with small signs. The hotspot is always the origin.
import Cairo from 'cairo';

export const POINTER_SIZE = 72; // px, room for the widest pointer

// `system` is the real pointer. The cat reacts the same way to all of them.
export const POINTERS = Object.freeze([
    {id: 'paws', name: 'Paws'},
    {id: 'tail', name: 'Tail'},
    {id: 'fish', name: 'Fish'},
    {id: 'yarn', name: 'Yarn'},
    {id: 'feather', name: 'Feather'},
    {id: 'signs', name: 'Dot with signs'},
    {id: 'system', name: 'System'},
]);

export const pointerById = id => POINTERS.find(p => p.id === id) ?? POINTERS[0];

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

// Any line, with a rim so that it reads on every background.
function line(cr, {fill, edge}, width, path) {
    cr.setLineCap(Cairo.LineCap.ROUND);
    cr.setLineJoin(Cairo.LineJoin.ROUND);
    for (const [colour, w] of [[edge, width + 2 * RIM], [fill, width]]) {
        cr.newPath();
        path();
        cr.setSourceRGB(...colour);
        cr.setLineWidth(w);
        cr.stroke();
    }
}

// An arrow head pointing right, its tip at x.
const chevron = (cr, x, size) => {
    const d = Math.sign(x) * size;
    cr.moveTo(x - d, -size);
    cr.lineTo(x, 0);
    cr.lineTo(x - d, size);
};

const PAWS = {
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

const TAIL = {
    // A wavy tail with a head at either end, longer while you drag.
    resize(cr, colours, {angle, press}) {
        cr.rotate(angle);
        const r = 19 + 4 * press;
        line(cr, colours, 4, () => {
            cr.moveTo(-r, 0);
            cr.curveTo(-r * 0.4, -9, r * 0.4, 9, r, 0);
            chevron(cr, -r - 1, 5);
            chevron(cr, r + 1, 5);
        });
    },
    // The tip points, the rest hangs in a hook.
    link(cr, colours, {press}) {
        cr.rotate(-0.35);
        line(cr, colours, 5.4 - press, () => {
            cr.moveTo(0, 2);
            cr.curveTo(0, 12, 0, 17, 2, 21);
            cr.curveTo(5, 28, 15, 27, 16, 20);
            cr.curveTo(16.5, 16.5, 13, 14.5, 11, 16.5);
        });
    },
    text(cr, colours, {press}) {
        const h = 13 + press;
        line(cr, colours, 2, () => {
            cr.moveTo(-5, -h);
            cr.curveTo(-1, -h, 0, -h + 1, 0, -h + 5);
            cr.lineTo(0, h - 5);
            cr.curveTo(0, h - 1, 1, h, 5, h);
        });
    },
    // Rolling up; round the dot if you can still click.
    busy(cr, colours, {t, arrow, dot}) {
        if (arrow)
            dot();
        cr.rotate(t * 5);
        const inner = arrow ? 13 : 3, turns = arrow ? 0.8 : 1.6;
        line(cr, colours, 4, () => {
            for (let i = 0; i <= 40; i++) {
                const k = i / 40, r = inner + (18 - inner) * k;
                cr.lineTo(r * Math.cos(k * turns * TAU), r * Math.sin(k * turns * TAU));
            }
        });
    },
    // A loop that tightens round what it holds.
    grab(cr, colours, {press, closed}) {
        const r = closed ? 6.5 : 9 - 1.5 * press;
        line(cr, colours, 4.4, () => {
            cr.arc(0, 0, r, 0.9, TAU + (closed ? 0.8 : 0.1));
            cr.moveTo(r * Math.cos(0.9), r * Math.sin(0.9));
            cr.curveTo(r * 0.9, r * 1.5, r * 1.3, r * 1.9, r * 2, r * 1.8);
        });
    },
};

const SIGNS = {
    resize(cr, colours, {angle, press, dot}) {
        dot();
        cr.rotate(angle);
        const r = 17 + 4 * press;
        line(cr, colours, 3, () => {
            chevron(cr, -r, 5);
            chevron(cr, r, 5);
        });
    },
    link(cr, colours, {press, dot}) {
        line(cr, colours, 2.4, () => cr.arc(0, 0, 13 - 2.5 * press, 0, TAU));
        dot();
    },
    text(cr, colours, {press}) {
        const h = 11 + press;
        line(cr, colours, 2, () => {
            for (const y of [-h, h]) {
                cr.moveTo(-3.5, y);
                cr.lineTo(3.5, y);
            }
            cr.moveTo(0, -h);
            cr.lineTo(0, h);
        });
    },
    busy(cr, colours, {t, dot}) {
        dot();
        cr.rotate(t * 5);
        line(cr, colours, 2.6, () => {
            for (const a of [0, Math.PI]) {
                cr.newSubPath();
                cr.arc(0, 0, 14, a, a + 1.9);
            }
        });
    },
    // Four corners that close in on the dot.
    grab(cr, colours, {press, closed, dot}) {
        dot();
        const r = closed ? 10 : 13 - 1.5 * press;
        for (let i = 0; i < 4; i++) {
            cr.rotate(Math.PI / 2);
            line(cr, colours, 2.6, () => {
                cr.moveTo(r - 5, r);
                cr.lineTo(r, r);
                cr.lineTo(r, r - 5);
            });
        }
    },
};

// A shape and what is drawn inside it, with a rim round the whole.
function solid(cr, {fill, edge}, path) {
    cr.setLineJoin(Cairo.LineJoin.ROUND);
    cr.newPath();
    path();
    cr.setSourceRGB(...edge);
    cr.setLineWidth(2 * RIM);
    cr.strokePreserve();
    cr.setSourceRGB(...fill);
    cr.fill();
}

const thin = (cr, colour, width, path) => {
    cr.setLineCap(Cairo.LineCap.ROUND);
    cr.newPath();
    path();
    cr.setSourceRGB(...colour);
    cr.setLineWidth(width);
    cr.stroke();
};

// A fish with its nose at the origin, swimming up; about 26 px long. `wag` -1..1 swings its tail.
function fish(cr, colours, wag = 0, eye = 1) {
    const x = 5 * wag;
    solid(cr, colours, () => {
        cr.moveTo(0, 0);
        cr.curveTo(7, 4, 7, 13, 1.6 + x * 0.3, 18);
        cr.curveTo(3 + x, 20, 6 + x, 23, 7 + x, 27);
        cr.curveTo(3 + x, 25, -3 + x, 25, -7 + x, 27);
        cr.curveTo(-6 + x, 23, -3 + x, 20, -1.6 + x * 0.3, 18);
        cr.curveTo(-7, 13, -7, 4, 0, 0);
        cr.closePath();
    });
    // Gills, and an eye on either side as you look down on it.
    thin(cr, colours.pad, 1.3, () => {
        cr.moveTo(-4, 9.4);
        cr.curveTo(-2, 11, 2, 11, 4, 9.4);
    });
    if (eye) {
        for (const s of [-1, 1]) {
            cr.newPath();
            cr.arc(2.7 * s, 5.8, 1.2, 0, TAU);
            cr.setSourceRGB(...colours.edge);
            cr.fill();
        }
    }
}

const FISH = {
    // Two of them swimming apart.
    resize(cr, colours, {angle, press}) {
        cr.rotate(angle + Math.PI / 2);
        const reach = 27 + 3 * press;
        for (const turn of [0, Math.PI])
            put(cr, 0, 0, turn, 1, () => put(cr, 0, -reach, 0, 0.86, () => fish(cr, colours)));
    },
    link(cr, colours, {press}) {
        cr.rotate(-0.45);
        put(cr, 0, 0, 0, 1.06 - 0.1 * press, () => fish(cr, colours, press));
    },
    // The bones that are left: thin enough to read between them.
    text(cr, colours, {press}) {
        const h = 12 + press;
        line(cr, colours, 1.8, () => {
            cr.moveTo(0, -h);
            cr.lineTo(0, h);
            for (const y of [-h, h]) {
                cr.moveTo(-4, y + Math.sign(y) * 2.5);
                cr.lineTo(0, y);
                cr.lineTo(4, y + Math.sign(y) * 2.5);
            }
        });
    },
    // Round and round after its own tail.
    busy(cr, colours, {t, arrow, dot}) {
        if (arrow)
            dot();
        cr.rotate(t * 4);
        for (const turn of [0, Math.PI])
            put(cr, 0, 0, turn, 1, () => put(cr, arrow ? 21 : 17, -8, 0.42, 0.72, () => fish(cr, colours, Math.sin(t * 14))));
    },
    // Held by the tail, it flaps.
    grab(cr, colours, {press, closed}) {
        put(cr, 0, closed ? -15 : -13, closed ? 0.25 : 0, 1.05, () => fish(cr, colours, closed ? 1 : press));
    },
};

// A ball of yarn of radius r at the origin, wound a little further by `turn`.
function ball(cr, colours, r, turn = 0) {
    solid(cr, colours, () => cr.arc(0, 0, r, 0, TAU));
    cr.save();
    cr.rotate(turn);
    thin(cr, colours.pad, r * 0.15, () => {
        for (const [a, bow] of [[0.5, 0.3], [0.5, -0.12], [0.5, -0.52], [2.2, 0.45], [2.2, 0.82]]) {
            const x = Math.cos(a), y = Math.sin(a), half = 0.82 * Math.sqrt(1 - bow * bow);
            const at = (along, out) => [r * (along * x - out * y), r * (along * y + out * x)];
            cr.moveTo(...at(-half, bow));
            cr.curveTo(...at(-half * 0.4, bow + 0.2), ...at(half * 0.4, bow + 0.2), ...at(half, bow));
        }
    });
    cr.restore();
}

const YARN = {
    // The thread between two balls, wound off as you pull.
    resize(cr, colours, {angle, press}) {
        cr.rotate(angle);
        const reach = 18 + 4 * press;
        line(cr, colours, 2.4, () => {
            cr.moveTo(-reach, 0);
            cr.curveTo(-reach * 0.4, -7 + 7 * press, reach * 0.4, 7 - 7 * press, reach, 0);
        });
        for (const s of [-1, 1])
            put(cr, s * reach, 0, 0, 1, () => ball(cr, colours, 7.4, s * press));
    },
    // The end of the thread points; the ball hangs on it.
    link(cr, colours, {press}) {
        line(cr, colours, 3 - 0.4 * press, () => {
            cr.moveTo(0, 0);
            cr.curveTo(-5, 7, 9, 5, 7, 13);
        });
        put(cr, 9, 20, 0, 1 - 0.08 * press, () => ball(cr, colours, 9, press));
    },
    text(cr, colours, {press}) {
        const h = 12 + press;
        line(cr, colours, 1.8, () => {
            cr.moveTo(0, -h);
            cr.lineTo(0, h - 3);
        });
        put(cr, 0, h + 1, 0, 1, () => ball(cr, colours, 4.6));
    },
    busy(cr, colours, {t, arrow, dot}) {
        if (arrow)
            dot();
        const r = arrow ? 18 : 9, a = t * 4.5;
        if (arrow) {
            line(cr, colours, 2.2, () => cr.arc(0, 0, r, a - 2.6, a));
            put(cr, r * Math.cos(a), r * Math.sin(a), 0, 1, () => ball(cr, colours, 6.6, t * 9));
            return;
        }
        line(cr, colours, 2.2, () => {
            cr.moveTo(0, r);
            cr.curveTo(6, r + 5 + 2 * Math.sin(t * 9), 11, r - 3, 17, r + 3);
        });
        ball(cr, colours, r + 1, t * 5);
    },
    // Squeezed when it is held.
    grab(cr, colours, {press, closed}) {
        const flat = closed ? 1 : 0.5 * press;
        cr.scale(1 + 0.12 * flat, 1 - 0.14 * flat);
        ball(cr, colours, 11, 0.4 * flat);
    },
};

// A feather with the point of its quill at the origin, standing on it; about 34 px long.
function feather(cr, colours, sway = 0) {
    const x = 5 * sway;
    line(cr, colours, 1.6, () => {
        cr.moveTo(0, 0);
        cr.lineTo(0.4, 11);
    });
    solid(cr, colours, () => {
        cr.moveTo(0, 8);
        cr.curveTo(8, 11, 9 + x, 21, 3 + x, 34);
        cr.curveTo(-3 + x, 31, -5 + x * 0.6, 27, -5 + x * 0.6, 24);
        cr.lineTo(-3 + x * 0.5, 23);
        cr.lineTo(-6 + x * 0.4, 20);
        cr.curveTo(-6, 15, -4, 10, 0, 8);
        cr.closePath();
    });
    thin(cr, colours.pad, 1.2, () => {
        cr.moveTo(0, 8);
        cr.curveTo(1, 17, 1.5 + x * 0.6, 23, 2 + x * 0.9, 29);
    });
}

const FEATHER = {
    resize(cr, colours, {angle, press}) {
        cr.rotate(angle + Math.PI / 2);
        for (const turn of [0, Math.PI])
            put(cr, 0, 0, turn, 1, () => put(cr, 0, 1 - 2 * press, 0, 0.78, () => feather(cr, colours, 0)));
    },
    // The quill points, as it would to write.
    link(cr, colours, {press}) {
        cr.rotate(-0.55);
        put(cr, 0, 0, 0, 1 - 0.06 * press, () => feather(cr, colours, 0.6 * press));
    },
    text(cr, colours, {press}) {
        const h = 11 + press;
        line(cr, colours, 1.8, () => {
            cr.moveTo(0, -h);
            cr.lineTo(0, h);
            // the barbs at either end
            for (const s of [-1, 1]) {
                for (const y of [h, h - 3.6]) {
                    cr.moveTo(-3.6, s * (y + 2.4));
                    cr.lineTo(0, s * y);
                    cr.lineTo(3.6, s * (y + 2.4));
                }
            }
        });
    },
    // Floats round in a circle.
    busy(cr, colours, {t, arrow, dot}) {
        if (arrow)
            dot();
        cr.rotate(t * 4);
        const r = arrow ? 17 : 11;
        put(cr, r, -11, 0.2 * Math.sin(t * 6), 0.76, () => feather(cr, colours, Math.sin(t * 6)));
        put(cr, -r, 11, Math.PI + 0.2 * Math.sin(t * 6), 0.76, () => feather(cr, colours, Math.sin(t * 6)));
    },
    grab(cr, colours, {press, closed}) {
        const bent = closed ? 1 : 0.4 * press;
        for (const a of [-0.5, 0, 0.5])
            put(cr, 0, 15 - 3 * bent, Math.PI + a * (1 - 0.6 * bent), 0.8, () => feather(cr, colours, a * bent));
    },
};

const PAINT = {paws: PAWS, tail: TAIL, fish: FISH, yarn: YARN, feather: FEATHER, signs: SIGNS};

/**
 * @param {Cairo.Context} cr - origin on the hotspot
 * @param {string} pointer - an id from POINTERS
 * @param {object} shape - from shapes.js, with a kind this file knows
 * @param {object} style - from dotStyle()
 * @param {object} state
 * @param {number} state.press - 0..1, how far the button is down
 * @param {number} state.pop - 0..1, how far it has appeared
 * @param {number} state.t - seconds
 * @param {Function} state.dot - paints the dot at the origin
 */
export function drawPointer(cr, pointer, shape, {fill, edge, laser}, state) {
    // Pads have to stand out: from a laser's bright colour, and from ginger fur.
    const light = 0.3 * fill[0] + 0.59 * fill[1] + 0.11 * fill[2];
    const pad = laser ? fill.map(v => v + (1 - v) * 0.7) : light > 0.45 && light < 0.8 ? DEEP_PINK : PINK;
    // Comes in a little too big and settles.
    const k = state.pop < 1 ? 0.5 + 0.5 * state.pop + 0.35 * Math.sin(Math.PI * state.pop) * state.pop : 1;
    cr.save();
    cr.scale(k, k);
    PAINT[pointer][shape.kind](cr, {fill, edge, pad}, {...shape, ...state});
    cr.restore();
}

export const canDraw = shape => !!shape?.kind && shape.kind in PAWS;
