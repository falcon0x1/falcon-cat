// The little signs around the cat: Zs, hearts, dizzy stars and landing dust.
// Units are cat units (100 = its height). Everything is a pure function of time.
import Cairo from 'cairo';

const TAU = Math.PI * 2;
const HEART = [0.93, 0.36, 0.45], STAR = [0.98, 0.76, 0.24], DUST = [0.62, 0.6, 0.58];

// Paint the current path twice: a wide rim that reads on any wallpaper, then the colour.
function sticker(cr, path, colour, edge, alpha, rim) {
    cr.setLineJoin(Cairo.LineJoin.ROUND);
    path();
    cr.setLineWidth(rim);
    cr.setSourceRGBA(...edge, alpha);
    cr.strokePreserve();
    cr.setSourceRGBA(...colour, alpha);
    cr.fill();
}

export function drawZs(cr, t, strength, colour, edge) {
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

/** Hearts drifting up from the head, left and right in turn. */
export function drawHearts(cr, t, strength, edge) {
    for (let i = 0; i < 4; i++) {
        const age = (t / 1.9 + i / 4) % 1, side = i % 2 ? 1 : -1;
        const alpha = strength * Math.min(1, age * 6, (1 - age) * 2.5);
        const s = 5 + 4.5 * Math.min(1, age * 2.5);
        cr.save();
        cr.translate(side * (22 + 14 * age + 3 * Math.sin(age * 9 + i)), 6 - 40 * age);
        cr.rotate(side * 0.2);
        sticker(cr, () => {
            cr.moveTo(0, s);
            cr.curveTo(-s * 1.7, -s * 0.1, -s * 0.9, -s * 1.3, 0, -s * 0.45);
            cr.curveTo(s * 0.9, -s * 1.3, s * 1.7, -s * 0.1, 0, s);
            cr.closePath();
        }, HEART, edge, alpha, 4);
        cr.restore();
    }
}

/** Stars going round a dizzy head; the ones at the back are smaller. */
export function drawStars(cr, t, strength, edge) {
    for (let i = 0; i < 4; i++) {
        const a = t * 4.2 + i * TAU / 4, near = 0.5 + 0.5 * Math.sin(a);
        const s = 4 + 2.6 * near;
        cr.save();
        cr.translate(29 * Math.cos(a), 9 * Math.sin(a));
        cr.rotate(t * 2 + i);
        sticker(cr, () => {
            for (let j = 0; j < 10; j++) {
                const r = j % 2 ? s * 0.48 : s, b = j * TAU / 10;
                cr.lineTo(r * Math.cos(b), r * Math.sin(b));
            }
            cr.closePath();
        }, STAR, edge, strength * (0.55 + 0.45 * near), 3.4);
        cr.restore();
    }
}

/** Puffs that spread along the ground where it lands. `age` runs 0..1. */
export function drawDust(cr, age) {
    const out = 1 - (1 - age) ** 2;
    for (let i = 0; i < 7; i++) {
        const a = i * TAU / 7 + 0.4;
        cr.setSourceRGBA(...DUST, 0.42 * (1 - age));
        cr.arc((20 + 30 * out) * Math.cos(a), (9 + 15 * out) * Math.sin(a) - 5 * out, 3 + 5 * out, 0, TAU);
        cr.fill();
    }
}
