// The cat with everything that floats round it. Shared by GNOME and Windows.
import {drawAnimal} from './animals.js';
import {drawDust, drawHearts, drawStars, drawSweat, drawWord, drawZs} from './effects.js';
import {drawPixelTreat} from './pixel.js';
import {drawTreat} from './props.js';

/** How far below the ground outside the cat is drawn, in cat units. */
const boxDepth = boxed => 28 * boxed - 22;

/**
 * @param {Cairo.Context} cr - origin at the cat's feet, in cat units
 * @param {CatBrain} brain
 * @param {object} coat - from coats.js
 */
export function paintScene(cr, brain, coat) {
    const {pose, snoring, dust, tired, word} = brain, {line, outline} = coat;
    if (dust)
        drawDust(cr, dust);
    if (brain.boxed) {
        // props.js draws the box; this is what sticks out of it.
        cr.save();
        // One edge has to slope, out of sight: with right angles only, cairo keeps a clip as a list of boxes,
        // and aborts, GNOME Shell and all, when Pixel's squares fall exactly on the pixels of the screen.
        cr.moveTo(-100, -200);
        cr.lineTo(100, -201);
        for (const [x, y] of [[100, -46], [43, -46], [43, 0], [-43, 0], [-43, -46], [-100, -46]])
            cr.lineTo(x, y);
        cr.closePath();
        cr.clip();
        cr.translate(0, boxDepth(brain.boxed));
        drawAnimal(cr, pose, coat);
        cr.restore();
    } else {
        drawAnimal(cr, pose, coat);
    }
    if (pose.sip > 0 || pose.read > 0)
        (coat.build === 'pixel' ? drawPixelTreat : drawTreat)(cr, pose, coat);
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
