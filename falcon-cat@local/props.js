// The things that come with a surprise: a mouse, presents, a box, a cup. Shared by GNOME and Windows.
// Units are cat units (100 = the cat's height); the origin is where the thing stands on the ground.
import Cairo from 'cairo';
import {drawWord} from './effects.js';

/** Everything drawProp() paints stays within this. */
export const PROP_EXTENT = {left: 110, right: 110, up: 170, down: 100};

const TAU = Math.PI * 2, {sin, cos, abs} = Math;
const RIM = [1, 1, 1], LINE = [0.2, 0.17, 0.2];
const hex = s => [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
const GREY = hex('a9a7b4'), PINK = hex('f0a3b0'), RED = hex('dd4a4f'), FISH = hex('6fa8d6'), FIN = hex('4c86b8'), WOOL = hex('e2607c'),
    SOCK = hex('f2efe8'), CARD = hex('d0a064'), CARD_DARK = hex('8a6338'), CARD_LIGHT = hex('e2b980'), CHINA = hex('fbf8f1'), BLUE = hex('3f7fc4'), COFFEE = hex('6b4128');

function oval(cr, x, y, rx, ry, turn = 0) {
    cr.save();
    cr.translate(x, y);
    cr.rotate(turn);
    cr.scale(rx, ry);
    cr.newSubPath();
    cr.arc(0, 0, 1, 0, TAU);
    cr.closePath();
    cr.restore();
}

function lines(cr, ...points) {
    points.forEach(([x, y], i) => i ? cr.lineTo(x, y) : cr.moveTo(x, y));
}

function area(cr, ...points) {
    lines(cr, ...points);
    cr.closePath();
}

// One light rim round all the parts, then each part with a thin line of its own.
function sticker(cr, parts) {
    cr.setLineJoin(Cairo.LineJoin.ROUND);
    cr.setLineCap(Cairo.LineCap.ROUND);
    for (const [path, , wire] of parts) {
        path();
        cr.setSourceRGB(...RIM);
        cr.setLineWidth((wire ?? 1.4) + 4.4);
        cr.stroke();
    }
    for (const [path, colour, wire] of parts) {
        path();
        if (wire) {
            cr.setSourceRGB(...colour);
            cr.setLineWidth(wire);
        } else {
            cr.setSourceRGB(...colour);
            cr.fillPreserve();
            cr.setSourceRGB(...LINE);
            cr.setLineWidth(1.4);
        }
        cr.stroke();
    }
}

function shadow(cr, rx, ry, dark = 0.2) {
    cr.setSourceRGBA(0, 0, 0.04, dark);
    oval(cr, 0, 1, rx, ry);
    cr.fill();
}

function drawMouse(cr, {t, run, tongue, caught, dir}) {
    const p = t * 26, bounce = run * 2.4 * abs(sin(p)), breathe = run ? 0 : 0.5 * sin(t * 9);
    shadow(cr, 17, 4);
    cr.scale(dir, 1);
    if (caught)
        cr.scale(1.25, 0.55);
    cr.translate(0, -bounce);
    const leg = (x, o) => () => {
        const a = run * sin(p + o);
        lines(cr, [x, -4], [x + 5 * a, -0.5 - run * 2 * Math.max(0, cos(p + o))]);
    };
    const wag = 4 * sin(t * (run ? 20 : 5));
    sticker(cr, [
        [() => { cr.moveTo(-15, -6); cr.curveTo(-23, -4, -26, -14 + wag, -36, -10 - wag); }, PINK, 2],
        [leg(-8, 0), PINK, 2.6], [leg(8, 2), PINK, 2.6], [leg(-4, 3.1), PINK, 2.6], [leg(5, 5.1), PINK, 2.6],
        [() => oval(cr, 5, -19 - breathe, 5.6, 6), GREY],
        [() => {
            cr.moveTo(-16, -7);
            cr.curveTo(-16, -19 - breathe, -3, -21 - breathe, 7, -17 - breathe);
            cr.curveTo(13, -15, 18, -11, 20, -8);
            cr.curveTo(18, -4, 10, -2.4, 0, -2.4);
            cr.curveTo(-10, -2.4, -16, -3, -16, -7);
            cr.closePath();
        }, GREY],
        [() => oval(cr, 1, -20 - breathe, 6.4, 6.8), PINK],
        ...tongue ? [[() => { cr.moveTo(14, -4.5); cr.curveTo(14, 2, 20, 3, 19.5, -5); cr.closePath(); }, RED]] : [],
    ]);
    cr.setSourceRGB(...LINE);
    oval(cr, 20, -8, 1.9, 1.7);
    cr.fill();
    cr.setLineWidth(1.6);
    if (tongue || caught) {
        lines(cr, [9.5, -13.5], [12.5, -11.5], [9.5, -9.8]); // eyes squeezed shut
        cr.stroke();
    } else {
        oval(cr, 11, -11.8, 1.9, 2.3);
        cr.fill();
        cr.setSourceRGB(...RIM);
        oval(cr, 11.6, -12.6, 0.7, 0.7);
        cr.fill();
    }
}

const PRESENTS = {
    fish(cr) {
        sticker(cr, [
            [() => area(cr, [-13, -7], [-25, -15], [-22, -7], [-25, 1]), FIN],
            [() => { cr.moveTo(-15, -7); cr.curveTo(-6, -19, 11, -18, 19, -7); cr.curveTo(11, 3, -6, 4, -15, -7); cr.closePath(); }, FISH],
            [() => { cr.moveTo(-2, -7); cr.curveTo(-6, -10, -8, -5, -4, -2); cr.closePath(); }, FIN],
        ]);
        cr.setSourceRGB(...RIM);
        oval(cr, 11.5, -9, 3, 3);
        cr.fill();
        cr.setSourceRGB(...LINE);
        oval(cr, 12, -9, 1.5, 1.6);
        cr.fill();
    },
    sock(cr) {
        const foot = () => {
            cr.moveTo(-9, -29);
            cr.lineTo(4, -29);
            cr.lineTo(4, -14);
            cr.curveTo(6, -10, 20, -12, 20, -5);
            cr.curveTo(20, 1, 12, 1, 5, 1);
            cr.curveTo(-7, 1, -10, -3, -9, -13);
            cr.closePath();
        };
        sticker(cr, [[foot, SOCK], [() => area(cr, [-10, -31], [5, -31], [5, -26], [-10, -26]), RED],
            [() => area(cr, [-9, -21], [4, -21], [4, -17.5], [-9, -17.5]), RED], [() => oval(cr, 15.5, -5, 4, 4.6), RED]]);
        cr.setSourceRGB(...LINE); // of course there is a hole in it
        oval(cr, -2, -7, 2, 2.4);
        cr.fill();
    },
    yarn(cr, t) {
        sticker(cr, [
            [() => { cr.moveTo(9, -3); cr.curveTo(18, 3, 22, -5, 30, 0 + sin(t * 2)); }, WOOL, 2.4],
            [() => oval(cr, 0, -11, 13, 13), WOOL],
        ]);
        cr.setSourceRGBA(...LINE, 0.55);
        cr.setLineWidth(1.3);
        for (const [a, b] of [[0.5, 5], [0.5, 9], [2.2, 4], [2.2, 8], [-0.9, 6]]) {
            cr.save();
            cr.translate(0, -11);
            cr.rotate(a);
            cr.moveTo(-11, 0);
            cr.curveTo(-5, -b, 5, -b, 11, 0);
            cr.restore();
            cr.stroke();
        }
    },
};

function drawGift(cr, {what, held, dir, t}) {
    if (held < 0.5)
        shadow(cr, 20, 5);
    cr.scale(dir, 1);
    cr.rotate(held * (0.25 + 0.12 * sin(t * 11)));
    cr.translate(0, held * 10);
    PRESENTS[what](cr, t);
}

// The cat sits between the back of it and the front.
function drawBox(cr, {squash, paw, pawAngle, reach = 1, tilt = 0, flap = 0, lift = 0}, front, coat) {
    const h = 40 * (1 - squash), w = 1 + squash * 0.5;
    if (!front) {
        const far = Math.min(1, lift / 95);
        cr.save();
        cr.translate(0, lift);
        shadow(cr, 62 * (1 - 0.4 * far), 15 * (1 - 0.4 * far), 0.26 * (1 - far));
        cr.restore();
    }
    // It rocks on the edge it leans to.
    const foot = 48 * Math.sign(tilt);
    cr.translate(foot, 8);
    cr.rotate(tilt);
    cr.translate(-foot, -8);
    // Squeezed towards the floor, and wider for it.
    cr.scale(w, 1);
    // Flaps hang on their folds: 0 = at rest, 1 = up in the air.
    const up = Math.max(-0.7, Math.min(1.3, flap));
    if (!front) {
        sticker(cr, [
            [() => area(cr, [-40, -h - 12], [40, -h - 12], [33 + 4 * up, -h - 27 - 11 * up], [-46 + 6 * up, -h - 25 - 12 * up]), CARD_LIGHT],
            [() => area(cr, [-40, -10], [40, -10], [40, -h - 12], [-40, -h - 12]), CARD_DARK],
        ]);
        cr.setSourceRGB(...CARD_DARK);
        area(cr, [-48, 8], [-40, -h - 12], [40, -h - 12], [48, 8]);
        cr.fill();
        return;
    }
    if (paw > 0) {
        // Out over the rim, in the cat's own colours.
        const l = (18 + 82 * reach) * paw, ax = cos(pawAngle), ay = sin(pawAngle), x = 16 * ax, y = -h + 16;
        const arm = () => lines(cr, [x, y], [x + ax * l * 0.6, y + ay * l * 0.6 - 7 * paw], [x + ax * l, y + ay * l]);
        cr.setLineCap(Cairo.LineCap.ROUND);
        cr.setLineJoin(Cairo.LineJoin.ROUND);
        for (const [colour, width] of [...coat.edge ? [[coat.outline, 21]] : [], [coat.build === 'falcon' ? coat.nose : coat.base, coat.build === 'falcon' ? 8 : 13]]) {
            arm();
            cr.setSourceRGB(...colour);
            cr.setLineWidth(width);
            cr.stroke();
        }
    }
    sticker(cr, [
        [() => area(cr, [-40, -h - 12], [-48, -h + 8], [-66 + 7 * up, -h + 14 - 30 * up], [-59 + 9 * up, -h - 7 - 24 * up]), CARD_LIGHT],
        [() => area(cr, [40, -h - 12], [48, -h + 8], [66 - 7 * up, -h + 14 - 30 * up], [59 - 9 * up, -h - 7 - 24 * up]), CARD_LIGHT],
        [() => area(cr, [-48, 8], [48, 8], [48, -h + 8], [-48, -h + 8]), CARD],
        [() => area(cr, [-48, -h + 8], [48, -h + 8], [53 + 2 * up, -h + 21 - 11 * up], [-53 - 2 * up, -h + 21 - 11 * up]), CARD_LIGHT],
    ]);
    // A label: this way up. More or less.
    cr.setSourceRGB(...CARD_DARK);
    cr.setLineWidth(2);
    for (const x of [27, 36]) {
        lines(cr, [x, 3], [x, -6]);
        lines(cr, [x - 3, -3], [x, -6.5], [x + 3, -3]);
        cr.stroke();
    }
}

function drawCup(cr, {tilt, broken, dir}) {
    if (broken) {
        const out = 1 - (1 - broken) ** 3;
        cr.setSourceRGBA(...COFFEE, 0.85);
        oval(cr, 0, 2, 26 * out, 6 * out);
        cr.fill();
        for (let i = 0; i < 7; i++) {
            const a = Math.PI * (1.08 + i * 0.14), far = 20 + 13 * (i * 37 % 5) / 4;
            cr.save();
            cr.translate(cos(a) * far * out * 1.3, sin(a) * far * 1.6 * sin(Math.PI * Math.min(1, out)) - 1);
            cr.rotate(i * 1.9 + out * 5 * (i % 2 ? 1 : -1));
            sticker(cr, [[() => area(cr, [-5, 3], [5, 4], [2 - i % 3, -5]), i % 3 ? CHINA : BLUE]]);
            cr.restore();
        }
        return;
    }
    cr.scale(dir, 1);
    cr.translate(0, -14);
    cr.rotate(tilt);
    cr.translate(0, 14);
    sticker(cr, [
        [() => { cr.moveTo(10, -21); cr.curveTo(23, -23, 22, -5, 8, -7); }, CHINA, 4],
        [() => { cr.moveTo(-12, -27); cr.lineTo(12, -27); cr.curveTo(12, -8, 9, 0, 6, 0); cr.lineTo(-6, 0); cr.curveTo(-9, 0, -12, -8, -12, -27); cr.closePath(); }, CHINA],
        [() => oval(cr, 0, -27, 12, 3.4), COFFEE],
        [() => area(cr, [-11.4, -18], [11.4, -18], [10.6, -13], [-10.6, -13]), BLUE],
    ]);
}

/**
 * @param {Cairo.Context} cr - origin where the thing stands
 * @param {object} prop - from surprises.js
 * @param {boolean} front - the layer over the cat, or the one behind it
 * @param {object} coat - of the cat
 */
export function drawProp(cr, prop, front, coat) {
    const {kind, behind, alpha, word} = prop;
    if (kind !== 'box' && front === behind)
        return;
    const faint = alpha < 1;
    if (faint)
        cr.pushGroup();
    cr.save();
    if (kind === 'box')
        drawBox(cr, prop, front, coat);
    else
        ({mouse: drawMouse, gift: drawGift, cup: drawCup})[kind](cr, prop);
    cr.restore();
    if (word) {
        cr.save();
        cr.translate(0, -52);
        drawWord(cr, word.text, word.age, LINE, RIM);
        cr.restore();
    }
    if (faint) {
        cr.popGroupToSource();
        cr.paintWithAlpha(alpha);
    }
}
