// The dot that stands in for the arrow, and telling the arrow from other cursors.
import Cairo from 'cairo';

const hex = s => [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
const WHITE = [1, 1, 1], INK = hex('17161c');

// `match` takes the cat's own colours. A laser glows and has a bright core.
export const DOTS = Object.freeze([
    {id: 'match', name: 'Same as the cat'},
    {id: 'black', name: 'Black', fill: INK, edge: WHITE},
    {id: 'white', name: 'White', fill: WHITE, edge: INK},
    {id: 'red', name: 'Red laser', fill: hex('ed0d1f'), edge: WHITE, laser: true},
    {id: 'green', name: 'Green laser', fill: hex('12b84a'), edge: WHITE, laser: true},
    {id: 'blue', name: 'Blue laser', fill: hex('1677f0'), edge: WHITE, laser: true},
    {id: 'gold', name: 'Gold', fill: hex('f4b63f'), edge: INK},
]);

export const dotById = id => DOTS.find(d => d.id === id) ?? DOTS[0];

/** The colours of a dot once it is known which cat it belongs to. */
export const dotStyle = (id, coat) => {
    const {fill = coat.base, edge = coat.outline, laser = false} = dotById(id);
    return {fill, edge, laser};
};

/**
 * Is this cursor the plain arrow (or an arrow with a badge)? The shell does not say
 * which shape is showing, but only arrows are clicked with their top left corner;
 * resize, text, hand and drag cursors have their hotspot further in.
 *
 * @param {number} hotX - hotspot
 * @param {number} hotY - hotspot
 * @param {number} width - of the cursor image
 * @param {number} height - of the cursor image
 */
export const isArrow = (hotX, hotY, width, height) => hotX < 0.24 * width && hotY < 0.24 * height;

/** The little lines either side of a dot that has just been patted. `age` runs 0..1. */
export function drawNudge(cr, {fill, edge}, age) {
    const r = 11 + 3 * age, alpha = Math.min(1, (1 - age) * 2.5), shake = 0.25 * Math.sin(age * 18);
    cr.save();
    cr.setLineCap(Cairo.LineCap.ROUND);
    for (const [colour, width] of [[edge, 3.4], [fill, 1.5]]) {
        for (const side of [Math.PI * 1.15, Math.PI * 0.15]) {
            for (const [out, half] of [[0, 0.32], [4.5, 0.26]]) {
                cr.newSubPath();
                cr.arc(0, 0, r + out, side + shake - half, side + shake + half);
            }
        }
        cr.setSourceRGBA(...colour, alpha);
        cr.setLineWidth(width);
        cr.stroke();
    }
    cr.restore();
}

/**
 * @param {Cairo.Context} cr - origin on the hotspot
 * @param {object} style - from dotStyle()
 * @param {number} press - 0..1, how far the button is down
 * @param {number} burst - 0..1, progress of the lines that fly off when the paw lands; 0 = none
 * @param {number} squash - how flat it is; it stays centred on the hotspot
 */
export function drawDot(cr, {fill, edge, laser}, press, burst, squash = 0) {
    if (laser) {
        const glow = new Cairo.RadialGradient(0, 0, 2, 0, 0, 15);
        glow.addColorStopRGBA(0, ...fill, 0.55);
        glow.addColorStopRGBA(0.45, ...fill, 0.16);
        glow.addColorStopRGBA(1, ...fill, 0);
        cr.setSource(glow);
        cr.arc(0, 0, 15, 0, 2 * Math.PI);
        cr.fill();
    }

    if (burst > 0 && burst < 1) {
        const out = 1 - (1 - burst) ** 2, alpha = Math.min(1, (1 - burst) * 2.2);
        const from = 10 + 9 * out, to = from + 6.5 * (1 - burst) + 0.5;
        cr.setLineCap(Cairo.LineCap.ROUND);
        for (const [colour, width] of [[edge, 5], [fill, 2.4]]) {
            for (let i = 0; i < 8; i++) {
                const a = (i + 0.5) * Math.PI / 4;
                cr.moveTo(from * Math.cos(a), from * Math.sin(a));
                cr.lineTo(to * Math.cos(a), to * Math.sin(a));
            }
            cr.setSourceRGBA(...colour, alpha);
            cr.setLineWidth(width);
            cr.stroke();
        }
    }

    const disc = (colour, a, radius) => {
        cr.setSourceRGBA(...colour, a);
        cr.arc(0, 0, radius, 0, 2 * Math.PI);
        cr.fill();
    };
    cr.save();
    cr.scale(1 + squash, 1 - squash);
    const r = (laser ? 4.6 : 5.4) - 1.3 * press;
    disc(edge, 0.95, r + (laser ? 1.5 : 2)); // keeps it visible on its own colour
    disc(fill, 1, r);
    if (laser)
        disc(fill.map(v => v + (1 - v) * 0.8), 1, r * 0.4);
    cr.restore();
}
