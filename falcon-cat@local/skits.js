// What it does to make you take a break: three small comedies, one after the other every time.
// Generators that take one step per frame, like the stories in surprises.js, but these have the whole
// cat in their hands: `act.pose` wins over the pose the brain works out, and nothing else moves it.
// They know where the dot really is, and never keep it from you. Pure logic.

const TAU = 2 * Math.PI, GROUND = 0.55, FRONT = Math.PI / 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = x => (x = clamp(x, 0, 1), x * x * (3 - 2 * x));
const mix = (a, b, p) => a + (b - a) * p;

function* during(seconds, each = () => {}) {
    for (let t = 0; t < seconds;) {
        const dt = yield;
        t += dt;
        each(Math.min(1, t / seconds), dt, t);
    }
}

// Through the air to a place that may move meanwhile.
function* leap(b, act, seconds, high, to) {
    const x0 = b.x, y0 = b.y;
    yield* during(seconds, (p, dt) => {
        const {x, y} = to();
        act.pose.hop = 0.02 + 0.95 * p;
        b._aloft = 4 * high * p * (1 - p);
        b._shift(mix(x0, x, p) - b.x, mix(y0, y, p) - b._aloft * b._k - b.y, dt);
    });
    b._aloft = 0;
    act.pose.hop = 0;
}

function* wiggle(b, act, seconds) {
    act.look = () => Math.atan2((b._py - b.y) / GROUND, b._px - b.x);
    yield* during(seconds, p => { act.pose.crouch = smooth(4 * p) * smooth(4 * (1 - p)); });
}

const aside = b => (b.x < b._px ? -1 : 1);

/** Sits down on the dot, and goes wherever you go. */
function* ride(b, act, line) {
    const k = b._k, seat = () => ({x: b._px, y: b._py - 14 * k});
    act.sit = 0;
    yield* wiggle(b, act, 0.75);
    act.look = () => FRONT;
    yield* leap(b, act, 0.5, 70, seat);
    b._onSound('pat');
    b._soft.squish.v += 5;
    act.sit = 1;
    act.flat = 1;
    b._say(line, 2.6);
    let v = 0, tip = 0, tipV = 0, cheered = false, last = b._px;
    act.look = () => FRONT - clamp(v / 1400, -0.55, 0.55);
    yield* during(6.5, (p, dt, t) => {
        v += ((b._px - last) / dt - v) * (1 - Math.exp(-9 * dt));
        last = b._px;
        // Balancing on a ball: it tips back when you go, and never quite sits still.
        tipV += (-90 * (tip + clamp(v / 1500, -0.8, 0.8)) - 7 * tipV) * dt;
        tip += tipV * dt;
        const shaky = Math.min(1, Math.abs(v) / 500), {x, y} = seat();
        b._shift(x + (9 * tip + 2.2 * Math.sin(t * 5.2) * (1 - shaky)) * k - b.x, y - Math.abs(Math.sin(t * 13)) * 3 * shaky * k - b.y, dt);
        Object.assign(act.pose, {lean: clamp(tip, -1, 1), bend: clamp(-tip + 0.25 * Math.sin(t * 5.2), -1, 1), tilt: 0.6 * Math.max(0, Math.sin(t * 2.6)),
            ears: -0.7 * shaky, mouth: 0.75 * shaky, happy: shaky < 0.15 && t > 2.8 ? smooth((t - 2.8) * 3) * smooth((6.3 - t) * 4) : 0, tail: Math.sin(t * 6)});
        if (shaky > 0.9 && !cheered && t > 1) {
            cheered = true;
            b._say('Wheee!', 1.8);
            b._onSound('chirp');
        }
    });
    act.flat = 0;
    act.sit = 0;
    Object.assign(act.pose, {lean: 0, bend: 0, tilt: 0, mouth: 0, happy: 0});
    const side = b._random() < 0.5 ? -1 : 1;
    yield* leap(b, act, 0.45, 45, () => ({x: b._px + side * 70 * k, y: b._py}));
}

/** Pulls you away from your work with all its might, loses its grip and ends up on its back. */
function* tug(b, act, line) {
    const k = b._k, side = aside(b), hold = (more = 0) => ({x: b._px + side * (58 + more) * k, y: b._py + 5 * k});
    act.sit = 0;
    act.look = () => side > 0 ? Math.PI - 0.12 : 0.12;
    yield* leap(b, act, 0.4, 28, hold);
    b._onSound('pat');
    b._say(line, 2.2);
    let again = false;
    yield* during(4.2, (p, dt, t) => {
        // Three heaves, each with more legs and less dignity.
        const heave = Math.max(0, Math.sin(t * TAU / 1.4 - 0.6)), at = hold(5 * heave + 1.4 * Math.sin(t * 40) * heave);
        b._shift(at.x - b.x, at.y - b.y, dt);
        act.legs = -(1 + 4.5 * heave) * (0.6 + p);
        Object.assign(act.pose, {tug: smooth(t * 5), moving: 0.4 + 0.6 * heave, angry: smooth(t * 2), ears: -0.8, blink: 0.75 * heave, squish: 0.1 * heave, tail: Math.sin(t * 15)});
        if (heave > 0.9 && b._random() < dt * 5)
            b._dust = b._dust || 0.001;
        if (t > 2.4 && !again) {
            again = true;
            b._say('Come ON!', 1.7);
        }
    });
    // And then its paws slip.
    act.legs = 0;
    Object.assign(act.pose, {tug: 0, moving: 0, angry: 0, blink: 0, squish: 0});
    b._wobble = 0.001;
    const x0 = b.x, y0 = b.y;
    yield* during(0.55, p => {
        b._aloft = 4 * 40 * p * (1 - p);
        b.x = x0 + side * 120 * k * p;
        b.y = y0 - b._aloft * k;
        act.pose.roll = 0.5 * p;
    });
    b._aloft = 0;
    b._dust = 0.001;
    b._onSound('thump');
    b._say('OOF!', 1.5);
    yield* during(1.9, (p, dt, t) => Object.assign(act.pose, {roll: 0.5 + 0.03 * Math.sin(t * 9) * (1 - p), dizzy: smooth(5 * p) * smooth(5 * (1 - p))}));
    yield* during(0.5, p => { act.pose.roll = 0.5 + 0.5 * p; });
    act.pose.roll = 0;
}

/** Dies of overwork, beautifully. Then has a look whether you got up. */
function* faint(b, act, line) {
    const k = b._k, x0 = b.x, y0 = b.y;
    act.sit = 0;
    act.look = () => FRONT + 0.5;
    b._say(line, 2.4);
    yield* during(2.1, (p, dt, t) => {
        // Which way will it go?
        const sway = Math.sin(t * 4.6) * smooth(2 * p);
        b.x = x0 + 17 * sway * k;
        b.y = y0;
        act.legs = 1.5 * Math.cos(t * 4.6);
        Object.assign(act.pose, {moving: 0.6 * smooth(3 * p), lean: 0.9 * sway, bend: 0.8 * sway, tilt: p, blink: 0.55 + 0.3 * sway, weary: 1, ears: -0.9, mouth: 0.5 * smooth((p - 0.6) * 4)});
    });
    act.legs = 0;
    const x1 = b.x;
    yield* during(0.55, p => {
        b.x = mix(x1, x0, p);
        Object.assign(act.pose, {roll: 0.5 * p * p, moving: 0, lean: 0, bend: 0, tilt: 1 - p, blink: 1, weary: 1 - p, mouth: 1 - p});
    });
    b._dust = 0.001;
    b._soft.squish.v += 4;
    b._onSound('thump');
    const lie = (seconds, eyes, kick = 0) => during(seconds, (p, dt, t) => {
        act.pose.roll = 0.5 + kick * Math.sin(t * 26) * Math.exp(-5 * t);
        act.pose.blink = eyes;
    });
    yield* lie(1.3, 1, 0.035);
    yield* lie(0.8, 0); // did you see that?
    yield* lie(0.9, 1);
    yield* lie(0.55, 0.45); // still there?
    yield* lie(0.7, 1, 0.045);
    b._say('...', 1.3);
    yield* lie(1, 0);
    yield* during(0.5, p => { act.pose.roll = 0.5 + 0.5 * p; });
    act.pose.roll = 0;
}

export const SKITS = [ride, tug, faint];
