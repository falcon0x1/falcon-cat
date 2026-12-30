// The things that come with a surprise: a mouse, presents, a box, a cup. Shared by GNOME and Windows.
// Units are cat units (100 = the cat's height); the origin is where the thing stands on the ground.
import Cairo from 'cairo';
import {drawWord} from './effects.js';

/** Everything drawProp() paints stays within this. */
export const PROP_EXTENT = {left: 110, right: 110, up: 170, down: 100};

const TAU = Math.PI * 2, {sin, cos, abs} = Math;
const RIM = [1, 1, 1], LINE = [0.2, 0.17, 0.2];
const hex = s => [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
const GREY = hex('b3b1c0'), GREY_DARK = hex('918fa2'), GREY_LIGHT = hex('dddbe6'), PINK = hex('f5a9b8'), PINK_LIGHT = hex('fbcdd6'), NOSE = hex('e8708a'), RED = hex('e4555c'), RED_DARK = hex('b93842'),
    FISH = hex('74b4e4'), FISH_LIGHT = hex('d9effb'), FIN = hex('4a8ac4'), WOOL = hex('ec6f8c'), WOOL_DARK = hex('c4486a'), WOOL_LIGHT = hex('fba6ba'),
    SOCK = hex('f2efe8'), CARD = hex('d0a064'), CARD_DARK = hex('8a6338'), CARD_LIGHT = hex('e2b980'), CHINA = hex('fbf8f1'), CHINA_DARK = hex('8a8684'), BLUE = hex('3f7fc4'), COFFEE = hex('6b4128');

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

// One light rim round all the parts, then each part with a thin line of its own, darker than the part.
function sticker(cr, parts) {
    cr.setLineJoin(Cairo.LineJoin.ROUND);
    cr.setLineCap(Cairo.LineCap.ROUND);
    for (const [path, , wire] of parts) {
        path();
        cr.setSourceRGB(...RIM);
        cr.setLineWidth((wire ?? 1.4) + 6);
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
            cr.setSourceRGB(...colour.map((c, i) => c * 0.5 + LINE[i] * 0.2));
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

// Soft light and shade on a part: whatever `paint` does stays inside `path`.
function within(cr, path, paint) {
    cr.save();
    cr.newPath();
    path();
    cr.clip();
    paint();
    cr.restore();
}

function tint(cr, colour, alpha = 1) {
    cr.setSourceRGBA(...colour, alpha);
    cr.fill();
}

function pen(cr, colour, width, alpha = 1) {
    cr.setSourceRGBA(...colour, alpha);
    cr.setLineWidth(width);
    cr.stroke();
}

// Big, dark and shiny, like the cats'.
function eye(cr, x, y, r) {
    oval(cr, x, y, r, r * 1.15);
    tint(cr, LINE);
    oval(cr, x + r * 0.3, y - r * 0.42, r * 0.4, r * 0.4);
    tint(cr, RIM);
    oval(cr, x - r * 0.35, y + r * 0.45, r * 0.2, r * 0.2);
    tint(cr, RIM, 0.8);
}

function drawMouse(cr, {t, run, tongue, caught, dir}) {
    const p = t * 26, bounce = run * 2.4 * abs(sin(p)), breathe = run ? 0 : 0.6 * sin(t * 9);
    shadow(cr, 18, 4);
    cr.scale(dir, 1);
    if (caught)
        cr.scale(1.25, 0.55);
    cr.translate(0, -bounce);
    // It runs on four pink feet that hardly touch the ground.
    const foot = (x, o) => () => oval(cr, x + run * 5 * sin(p + o), -1.6 - run * 2.4 * Math.max(0, cos(p + o)), 3.6, 2, -run * 0.3 * cos(p + o));
    const wag = 4 * sin(t * (run ? 20 : 5));
    // One drop: round behind, and running out into the nose.
    const body = () => {
        cr.moveTo(-17, -9);
        cr.curveTo(-18, -23 - breathe, -5, -25 - breathe, 5, -21.5 - breathe);
        cr.curveTo(13, -19, 19, -13, 22, -9.4);
        cr.curveTo(23.2, -7.2, 21, -5.4, 18, -4.6);
        cr.curveTo(10, -2, -2, -1.6, -8, -2);
        cr.curveTo(-14, -2.4, -17, -4, -17, -9);
        cr.closePath();
    };
    const flat = run * 0.25;
    sticker(cr, [
        [() => { cr.moveTo(-14, -6); cr.curveTo(-24, -2, -27, -16 + wag, -34, -13 - wag); cr.curveTo(-39, -11 - wag, -37, -6 - wag, -34, -7 - wag); }, PINK, 2.4],
        [foot(-10, 0), PINK], [foot(9, 2), PINK],
        [() => oval(cr, 8.5, -23 - breathe, 6, 6.8, 0.3 - flat), GREY_DARK],
        [body, GREY],
        [foot(-5, 3.1), PINK], [foot(5, 5.1), PINK],
        ...tongue ? [[() => { cr.moveTo(14.5, -4.8); cr.curveTo(14, 2.6, 20.5, 3, 19.6, -4.8); cr.closePath(); }, RED]] : [],
        [() => oval(cr, 0.5, -24 - breathe, 8, 8.8, -0.25 - flat), GREY],
    ]);
    within(cr, body, () => {
        oval(cr, 4, -1, 20, 6.5);
        tint(cr, GREY_LIGHT, 0.85);
        oval(cr, -8, -20 - breathe, 8, 3.4, -0.35);
        tint(cr, RIM, 0.22);
    });
    oval(cr, 0.5, -24 - breathe, 7.3, 8.1, -0.25 - flat); // the near ear, clear of the shine on its back
    tint(cr, GREY);
    oval(cr, 1, -23.4 - breathe, 5.2, 6, -0.25 - flat);
    tint(cr, PINK);
    oval(cr, 1.6, -21.8 - breathe, 3.4, 4, -0.25 - flat);
    tint(cr, PINK_LIGHT, 0.7);
    oval(cr, 9, -8.4, 2.8, 1.8);
    tint(cr, PINK, 0.65);
    oval(cr, 22, -8.8, 2.4, 2.1);
    tint(cr, NOSE);
    oval(cr, 22.4, -9.6, 0.7, 0.5);
    tint(cr, RIM, 0.8);
    for (const y of [-1.6, 0.4, 2.4]) {
        lines(cr, [17, -7.4 + y * 0.4], [25 - abs(y - 0.4), -6.6 + y * 1.9 + 0.5 * sin(t * 30) * (1 - run)]);
        pen(cr, LINE, 0.8, 0.55);
    }
    if (tongue || caught) {
        lines(cr, [10, -15], [13.6, -12.8], [10, -11]); // eyes squeezed shut
        pen(cr, LINE, 1.8);
    } else {
        eye(cr, 12.4, -13, 2.7);
    }
}

const PRESENTS = {
    fish(cr) {
        const body = () => {
            cr.moveTo(-14, -8);
            cr.curveTo(-6, -22, 13, -21, 20, -9);
            cr.curveTo(21, -7.6, 21, -6.6, 20, -5.4);
            cr.curveTo(12, 5, -6, 5, -14, -8);
            cr.closePath();
        };
        sticker(cr, [
            [() => { cr.moveTo(-11, -8); cr.curveTo(-17, -10, -20, -20, -27, -17); cr.curveTo(-31, -15, -26, -10, -24, -8); cr.curveTo(-26, -5, -31, 0, -27, 2); cr.curveTo(-20, 4, -17, -5, -11, -8); cr.closePath(); }, FIN],
            [() => { cr.moveTo(-5, -16); cr.curveTo(-4, -23, 4, -25, 7, -23); cr.curveTo(8, -21, 7, -18, 8, -16); cr.closePath(); }, FIN],
            [body, FISH],
        ]);
        within(cr, body, () => {
            oval(cr, 5, 2.5, 19, 6.5);
            tint(cr, FISH_LIGHT);
            oval(cr, 2, -16.4, 9, 2.2, -0.05);
            tint(cr, RIM, 0.35);
            for (const [x, y] of [[-9.4, -8.4], [-4.4, -12], [-4.4, -4.8], [0, -8.4]]) {
                cr.newSubPath();
                cr.arc(x, y, 2.3, -1.1, 1.1);
                pen(cr, FIN, 1.2, 0.75);
            }
        });
        cr.moveTo(7.4, -14.6);
        cr.curveTo(4.8, -11, 4.8, -6, 7.4, -2.6);
        pen(cr, FIN, 1.3);
        cr.moveTo(5.4, -6.4);
        cr.curveTo(1, -7.4, -1.6, -3.4, 0.2, -1.4);
        cr.curveTo(3, -1, 5, -3, 5.4, -6.4);
        cr.closePath();
        tint(cr, FIN);
        oval(cr, 11.4, -4.6, 2.2, 1.4);
        tint(cr, PINK, 0.8);
        eye(cr, 13.4, -9.8, 2.8);
        cr.moveTo(17, -4);
        cr.curveTo(18, -3.2, 19.2, -3.6, 19.8, -4.6);
        pen(cr, LINE, 1.2);
    },
    sock(cr) {
        const foot = () => {
            cr.moveTo(-9.5, -28);
            cr.lineTo(5, -28);
            cr.curveTo(5, -21, 4.4, -16, 6, -13.6);
            cr.curveTo(9, -10.6, 21.5, -12.6, 21.5, -5);
            cr.curveTo(21.5, 1.4, 13, 1.4, 5, 1.4);
            cr.curveTo(-7, 1.4, -11, -2.4, -10.4, -11);
            cr.closePath();
        };
        const cuff = () => {
            cr.moveTo(-10, -33);
            cr.curveTo(-6, -34.4, 1.6, -34.4, 5.6, -33);
            cr.curveTo(7.4, -31, 7.4, -28, 6, -26.4);
            cr.curveTo(2, -25, -6.4, -25, -10.6, -26.4);
            cr.curveTo(-12, -28, -12, -31, -10, -33);
            cr.closePath();
        };
        sticker(cr, [[foot, SOCK]]);
        within(cr, foot, () => {
            for (const y of [-21.4, -15]) {
                cr.moveTo(-14, y);
                cr.curveTo(-7, y + 2, 2, y + 2, 9, y - 0.4);
                pen(cr, RED, 3.2);
            }
            oval(cr, 21, -5, 7, 9);
            tint(cr, RED);
            oval(cr, -10, 0, 8, 7.4);
            tint(cr, RED);
            oval(cr, 6, 3, 17, 3.4);
            tint(cr, LINE, 0.1);
        });
        sticker(cr, [[cuff, RED]]);
        for (const x of [-7, -3.4, 0.2, 3.6]) {
            lines(cr, [x, -31.6], [x, -27.6]);
            pen(cr, RED_DARK, 1.1, 0.7);
        }
        oval(cr, 4.6, -5.6, 2.2, 2.6); // of course there is a hole in it
        tint(cr, LINE, 0.85);
        for (const a of [0.4, 1.7, 3, 4.3, 5.5]) {
            lines(cr, [4.6 + 2.6 * cos(a), -5.6 + 3 * sin(a)], [4.6 + 4.2 * cos(a), -5.6 + 4.6 * sin(a)]);
            pen(cr, WOOL_DARK, 1, 0.8);
        }
    },
    yarn(cr, t) {
        const ball = () => oval(cr, 0, -12.5, 14.5, 14.5);
        sticker(cr, [
            [() => { cr.moveTo(8, -2); cr.curveTo(18, 4, 21, -6, 27, -3 + sin(t * 2)); cr.curveTo(33, 0 + sin(t * 2), 29, 4, 26, 1.4); }, WOOL, 2.6],
            [ball, WOOL],
        ]);
        within(cr, ball, () => {
            // Wound three ways, each over the last.
            for (const [turn, x, y, n] of [[0.5, 0, -12.5, 6], [-0.75, -7, -18, 4], [1.75, 6, -7, 4]]) {
                cr.save();
                cr.translate(x, y);
                cr.rotate(turn);
                if (n < 6) {
                    oval(cr, 0, 0, 15, 2.3 * n * 0.62);
                    tint(cr, WOOL);
                }
                for (let i = 0; i < n; i++) {
                    const v = (i - (n - 1) / 2) * (n < 6 ? 2.7 : 4.6);
                    cr.moveTo(-15, v * 0.55);
                    cr.curveTo(-6, v * 1.25, 6, v * 1.25, 15, v * 0.55);
                    pen(cr, i % 2 ? WOOL_DARK : WOOL_LIGHT, 1.35, 0.85);
                }
                cr.restore();
            }
            oval(cr, 2, -1.5, 15, 5);
            tint(cr, WOOL_DARK, 0.28);
            oval(cr, -5.4, -20.4, 4.6, 2.6, -0.6);
            tint(cr, RIM, 0.4);
        });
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
        [() => { cr.moveTo(10, -21); cr.curveTo(23, -23, 22, -5, 8, -7); }, CHINA_DARK, 5.4],
        [() => { cr.moveTo(10, -21); cr.curveTo(23, -23, 22, -5, 8, -7); }, CHINA, 2.8],
        [() => { cr.moveTo(-12, -27); cr.lineTo(12, -27); cr.curveTo(12, -8, 9, 0, 6, 0); cr.lineTo(-6, 0); cr.curveTo(-9, 0, -12, -8, -12, -27); cr.closePath(); }, CHINA],
        [() => oval(cr, 0, -27, 12, 3.4), COFFEE],
        [() => area(cr, [-11.4, -18], [11.4, -18], [10.6, -13], [-10.6, -13]), BLUE],
    ]);
}

// Where the end of a straw is for each: how far ahead of it and how high, and the camera of rig.js.
const MOUTHS = {falcon: [38, 60, .829, .559], sleek: [31, 61, .914, .406], ink: [34, 58, .914, .406], pixel: [34, 58, .914, .406]}, MOUTH = [36, 60, .829, .559];

/** @returns {{x: number, y: number, mx: number, my: number}} where the thing stands, `far` ahead of a sitting animal, and where the mouth is */
export function treatPlace(pose, coat, far) {
    const [f, u, up, along] = MOUTHS[coat.build] ?? MOUTH, x = cos(pose.yaw), y = sin(pose.yaw);
    return {x: x * far, y: y * far * along + 5, mx: x * f, my: y * f * along - u * up};
}

function drawDrink(cr, {x, y, mx, my}, {treatAge}) {
    const full = 1 - 0.75 * (treatAge % 22) / 22, glass = () => {
        cr.moveTo(-13, -29);
        cr.lineTo(13, -29);
        cr.lineTo(10, -2);
        cr.curveTo(9.6, 0.6, 8, 1, 6, 1);
        cr.lineTo(-6, 1);
        cr.curveTo(-8, 1, -9.6, 0.6, -10, -2);
        cr.closePath();
    };
    const tx = mx - x, ty = my - y, straw = () => { cr.moveTo(2, -4); cr.lineTo(tx * 0.45 + 2, ty * 0.66); cr.lineTo(tx, ty); };
    shadow(cr, 15, 4.5);
    sticker(cr, [[straw, RED, 3.4]]);
    sticker(cr, [[glass, [0.93, 0.96, 0.98]]]);
    within(cr, glass, () => {
        const top = 1 - 25 * full;
        area(cr, [-14, top], [14, top], [14, 3], [-14, 3]);
        tint(cr, COFFEE);
        // the milk sinks slowly
        cr.moveTo(-14, top);
        cr.lineTo(14, top);
        cr.curveTo(8, top + 9, 3, top + 3, -2, top + 8);
        cr.curveTo(-6, top + 11, -10, top + 4, -14, top + 6);
        cr.closePath();
        tint(cr, CARD_LIGHT);
        for (const [i, [a, b]] of [[-5.5, 4], [4.5, 5]].entries()) {
            cr.save();
            cr.translate(a, top + b + 0.6 * sin(treatAge * 2 + i * 2));
            cr.rotate(0.3 - i * 0.7);
            area(cr, [-3.6, -3.6], [3.6, -3.6], [3.6, 3.6], [-3.6, 3.6]);
            tint(cr, RIM, 0.55);
            cr.restore();
        }
        area(cr, [-9.4, -26], [-6.4, -26], [-5, -3], [-7.6, -3]);
        tint(cr, RIM, 0.5);
    });
    cr.moveTo(-9, -29);
    cr.lineTo(9, -29);
    pen(cr, RIM, 1.6, 0.9);
}

function drawBook(cr, {treatAge}) {
    const page = (side, lift = 0, w = 31) => () => {
        cr.moveTo(0, -11);
        cr.curveTo(side * w * 0.3, -17 - lift, side * w * 0.7, -15 - lift, side * w, -12 - lift);
        cr.lineTo(side * (w + 4), 6 - lift);
        cr.curveTo(side * w * 0.75, 3 - lift, side * w * 0.3, 1 - lift, 0, 8);
        cr.closePath();
    };
    shadow(cr, 40, 11);
    sticker(cr, [[() => area(cr, [-34, -12], [34, -12], [38, 9], [-38, 9]), RED]]);
    sticker(cr, [[page(-1), SOCK], [page(1), SOCK]]);
    for (const side of [-1, 1]) {
        for (const [i, l] of [22, 24, 17].entries()) {
            const y = -9.6 + i * 4.6;
            cr.moveTo(side * 6, y);
            cr.curveTo(side * 12, y - 3, side * l * 0.8, y - 3, side * l, y - 1.6);
            pen(cr, LINE, 1.3, 0.35);
        }
    }
    const at = treatAge % 3.2 - 2.5;
    if (at > 0) {
        const k = at / 0.7, x = cos(Math.PI * k), up = sin(Math.PI * k);
        sticker(cr, [[page(Math.sign(x) || 1, 24 * up, 31 * abs(x) + 1), RIM]]);
    }
}

/**
 * What it has in front of it while something loads.
 *
 * @param {Cairo.Context} cr - origin on the ground under the animal, in cat units
 * @param {object} pose - its sip and read say how far the thing is out
 * @param {object} coat - from coats.js
 */
export function drawTreat(cr, pose, coat) {
    const out = pose.sip || pose.read, place = treatPlace(pose, coat, pose.sip ? 53 : 50), grow = out + 0.35 * sin(Math.PI * out) * out;
    cr.save();
    cr.translate(place.x, place.y);
    cr.scale(grow, grow);
    if (pose.sip)
        drawDrink(cr, place, pose);
    else
        drawBook(cr, pose);
    cr.restore();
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
