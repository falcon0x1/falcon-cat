// The little stories: a mouse, a present, a box, a cup, its own tail, midnight.
// Each is a generator that takes one step per frame, so it reads from top to bottom. They steer the
// cat through a few fields of the brain (errand, gaze, ...), and may put one thing on the screen: `prop`,
// which props.js draws. Pure logic, like brain.js.

export const SURPRISES = Object.freeze([
    {id: 'mouse', name: 'A mouse', about: 'It runs by, and the cat goes after it'},
    {id: 'present', name: 'Presents', about: 'Brings you something, and waits for a thank you'},
    {id: 'box', name: 'A cardboard box', about: 'If it fits, it sits. Mind its paw'},
    {id: 'cup', name: 'Pushes a cup', about: 'Off the top of a window, looking straight at you'},
    {id: 'tail', name: 'Fights its tail', about: 'The tail started it'},
    {id: 'midnight', name: 'Midnight madness', about: 'Races across the screen, after twelve at night'},
]);

// How often, in seconds: at least, at most.
export const SPIRITS = Object.freeze([
    {id: 'calm', name: 'Calm', about: 'No jokes and no surprises', every: null},
    {id: 'playful', name: 'Playful', about: 'Jokes, and a surprise now and then', every: [150, 360]},
    {id: 'crazy', name: 'Crazy', about: 'A surprise every minute or so', every: [35, 80]},
]);

export const spiritById = id => SPIRITS.find(s => s.id === id) ?? SPIRITS[1];

const STILL_FOR = 2.5, STILL_ENOUGH = 10; // it starts when the pointer has rested this long
const PRESENTS = ['fish', 'sock', 'yarn'], THANKS_WAIT = 7, BOX_STAY = [9, 14], FADE = 0.35;
const PAW_HOLDS = 0.4; // see SWAT_HIT in brain.js

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
const smooth = x => x * x * (3 - 2 * x);

export class Surprises {
    /**
     * @param {CatBrain} brain - this is the one other place that touches its private fields
     * @param {Function} random
     */
    constructor(brain, random) {
        this._b = brain;
        this._random = random;
        this._wanted = new Set(SURPRISES.map(s => s.id));
        this._spirit = spiritById('playful');
        this._area = null;
        this._bag = [];
        this._catches = false;
        this.reset();
    }

    reset() {
        this._story = this.prop = this._asked = null;
        this._leaving = false;
        this._wait();
        this._letGo();
    }

    /**
     * @param {string[]} ids - which ones it may do
     * @param {string} spirit - an id from SPIRITS
     */
    configure(ids, spirit) {
        this._wanted = new Set(ids);
        if (this._spirit.id !== spirit) {
            this._spirit = spiritById(spirit);
            this._wait();
        }
        if (this._kind && !this._wanted.has(this._kind))
            this.stop();
    }

    /** The part of the screen that can be used: {x, y, width, height}. */
    setArea(area) {
        this._area = area;
    }

    /** One right away, whatever the mood: this kind, or any. */
    ask(kind = null) {
        if (this.playing)
            this.stop();
        this._asked = kind ?? 'any';
    }

    get playing() {
        return this._story !== null;
    }

    /** It keeps doing what it does while the pointer moves about. */
    get stubborn() {
        return this._stubborn;
    }

    /** The user has something for it to do: back to work. */
    stop() {
        if (!this._story)
            return;
        this._story = null;
        this._leaving = true;
        this._wait();
        this._letGo();
    }

    _letGo() {
        const b = this._b;
        b._errand = b._gaze = null;
        b._alert = b._prowl = b._ownTail = false;
        b._boxed = 0;
        this._stubborn = false;
        this._kind = null;
    }

    _wait() {
        const {every} = this._spirit;
        this._due = every ? every[0] + this._random() * (every[1] - every[0]) : Infinity;
    }

    step(dt) {
        const {prop} = this;
        if (prop) {
            prop.t += dt;
            if (prop.word && (prop.word.age += dt / 1.2) >= 1)
                prop.word = null;
            if (prop.v)
                cardboard(prop, this._b._k, dt, prop.onHit);
            prop.alpha = clamp(prop.alpha + (this._leaving ? -dt : dt) / FADE, 0, 1);
            if (this._leaving && !prop.alpha) {
                this.prop = null;
                this._leaving = false;
            }
        }
        if (this._story) {
            if (this._story.next(dt).done)
                this.stop();
            return;
        }
        this._due -= dt;
        if (!this._area || this.prop || !(this._asked || this._due < 0))
            return;
        const b = this._b;
        if (b._home && !this._asked || this._asked === 'cup' && b._home && !b._home.flat && !b._perch?.up)
            return;
        // Not while you type or wait for something, and never in the middle of something else.
        const free = b._still > (this._asked ? 0.7 : STILL_FOR) && (this._asked || b._still < STILL_ENOUGH && b._mood !== 'text' && b._mood !== 'busy');
        if (!free || b._held || b._walking && !b._home || b._silly || b._swat || b._petLeft || b._hop || b._jump || b._tired)
            return;
        const kind = SURPRISES.some(s => s.id === this._asked) && (this._asked !== 'cup' || b._perch?.up && b._window) ? this._asked : this._choose();
        this._asked = null;
        if (!kind) {
            this._wait();
            return;
        }
        this._begin(kind);
    }

    /** @param {string} kind - an id from SURPRISES */
    _begin(kind) {
        const b = this._b;
        b._still = Math.min(b._still, 3); // awake, but still at rest
        b._slept = b._groom = b._yawn = b._pats = 0;
        b._clicks = [];
        if (kind !== 'cup')
            b._perch = null;
        this._from = [b._px, b._py];
        this._kind = kind;
        this._story = {mouse, present, box, cup, tail, midnight}[kind](this, b, b._k, this._area);
    }

    // All of them in turn, in a new order every time.
    _choose() {
        const b = this._b, hour = this.hour ?? new Date().getHours();
        const can = id => this._wanted.has(id) && (id !== 'cup' || b._perch?.up && b._window) && (id !== 'midnight' || hour < 5 || this._asked);
        for (let round = 0; round < 2; round++) {
            const i = this._bag.findIndex(can);
            if (i >= 0)
                return this._bag.splice(i, 1)[0];
            this._bag = SURPRISES.map(s => s.id);
            for (let j = this._bag.length - 1; j > 0; j--) {
                const n = Math.floor(this._random() * (j + 1));
                [this._bag[j], this._bag[n]] = [this._bag[n], this._bag[j]];
            }
            // The cup needs a window to be sitting on, so it takes its chance when there is one.
            if (can('cup'))
                this._bag.unshift(...this._bag.splice(this._bag.indexOf('cup'), 1));
        }
        return null;
    }

    /** How far the pointer is from where it was when this began, in pixels. */
    get strayed() {
        const b = this._b;
        const {x, y} = b._watch ?? {x: b._px, y: b._py};
        return Math.hypot(x - this._from[0], y - this._from[1]);
    }

    put(kind, x, y, more = {}) {
        this._leaving = false;
        return this.prop = {kind, x, y, t: 0, alpha: 0, word: null, behind: false, dir: 1, ...more};
    }

    between(lo, hi) {
        return lo + this._random() * (hi - lo);
    }
}

function* pause(seconds, each = () => {}) {
    for (let t = 0; t < seconds;) {
        const dt = yield;
        t += dt;
        each(Math.min(1, t / seconds), dt);
    }
}

// Go there and wait until it has arrived (or has had more than enough time).
function* go(b, x, y, speed, near = 4) {
    b._errand = {x, y, speed, near};
    for (let t = 0; t < 9 && Math.hypot(x - b.x, y - b.y) > (near + 1) * b._k;)
        t += yield;
}

function* mouse(s, b, k, area) {
    const right = area.x + area.width, dir = s._random() < 0.5 ? 1 : -1;
    const y = clamp(b.y + s.between(-60, 60) * k, area.y + 130 * k, area.y + area.height - 25 * k);
    const edge = dir > 0 ? area.x : right, m = s.put('mouse', edge - 20 * k * dir, y, {dir, run: 1, tongue: 0, caught: 0});
    const ahead = to => (to - m.x) * dir;
    const run = (speed, dt) => {
        m.run = 1;
        m.x += m.dir * speed * k * dt;
        m.y = y + 7 * k * Math.sin(m.t * 5);
    };
    b._errand = {x: b.x, y: b.y, speed: 0, near: 1000};

    const stop = b.x - dir * 185 * k;
    while (ahead(stop) > 0 || (m.x - edge) * dir < 45 * k) {
        if (ahead(b.x) < 520 * k)
            b._gaze = m;
        run(430, yield);
    }
    b._gaze = m;
    m.run = 0;
    b._onSound('squeak');
    yield* pause(0.6);
    b._say('!');
    b._alert = b._prowl = true;
    yield* pause(0.75);

    // Off it goes, right under the cat's nose.
    b._onSound('squeak');
    b._prowl = false;
    const far = dir > 0 ? right : area.x, room = (far - b.x) * dir;
    const catches = s._catches = !s._catches && room > 800 * k;
    b._errand = {x: b.x, y, speed: catches ? 900 : 600, near: 8};
    let ran = 0, last = b.x;
    while (ahead(far) > -25 * k) {
        run(ran || (m.x - b.x) * dir > 0 ? 500 : 640, yield);
        ran += Math.abs(b.x - last);
        last = b.x;
        if ((m.x - b.x) * dir > 30 * k || ran > 30 * k)
            Object.assign(b._errand, {x: m.x + dir * (catches ? 130 : -52) * k, y: m.y}); // to catch it, aim ahead
        const gap = (m.x - b.x) * dir;
        if (catches && ran > 150 * k && gap < 66 * k)
            break;
        if (!catches && ran > Math.min(380 * k, room * 0.4))
            break;
    }

    if (catches && ahead(far) > 0) {
        Object.assign(b._errand, {x: m.x - dir * 56 * k, y: m.y, near: 3});
        m.run = 0;
        b._slamming = true;
        b._swat = 0.01;
        yield* pause(0.24);
        m.caught = 1;
        b._say('GOTCHA!');
        b._onSound('squeak');
        yield* pause(1.5, () => {
            b._slamming = true;
            b._swat = Math.min(b._swat || PAW_HOLDS, PAW_HOLDS);
        });
        // It only wanted to win.
        m.caught = 0;
        b._proud = 1.6;
        b._errand.near = 1000;
        yield* pause(0.4);
    } else if (ahead(far) > 0) {
        // Its feet run out from under it.
        Object.assign(b._errand, {x: b.x + dir * 45 * k, y: b.y, speed: 300, near: 6});
        b._skid = b._dust = 0.001;
        while ((m.x - b.x) * dir < 175 * k && ahead(far) > 70 * k)
            run(500, yield);
        m.run = 0;
        m.dir = -dir;
        yield* pause(0.25);
        m.tongue = 1;
        m.word = {text: 'nyah!', age: 0.001};
        b._grumpy = 1.6;
        b._onSound('squeak');
        yield* pause(1.3);
        m.tongue = 0;
        m.dir = dir;
    }
    while (ahead(far) > -25 * k)
        run(560, yield);
    s.prop = null;
    b._gaze = null;
    b._alert = false;
    yield* pause(0.7);
}

function* present(s, b, k, area) {
    const x0 = b.x, y0 = b.y, left = b.x - area.x < area.x + area.width - b.x;
    const kind = PRESENTS[Math.floor(s._random() * PRESENTS.length)];
    b._say('?');
    yield* pause(0.5);
    // Out of the picture...
    yield* go(b, left ? area.x - 110 * k : area.x + area.width + 110 * k, clamp(y0 + s.between(-90, 90) * k, area.y + 130 * k, area.y + area.height - 20 * k), 560);
    yield* pause(0.8);
    // ... and back with something in its mouth, very pleased with itself.
    const gift = s.put('gift', b.x, b.y, {what: kind, held: 1});
    const carry = () => {
        gift.x = b.x + 44 * k * Math.cos(b._yaw);
        gift.y = b.y + (24 * Math.sin(b._yaw) - 47) * k;
        gift.behind = Math.sin(b._yaw) < -0.25;
        gift.dir = Math.cos(b._yaw) < 0 ? -1 : 1;
    };
    b._restedFor = 0;
    b._walkStyle = 'prance';
    b._errand = {x: x0, y: y0, speed: 215, near: 4};
    for (let t = 0; t < 14 && Math.hypot(x0 - b.x, y0 - b.y) > 5 * k; t += yield)
        carry();
    b._gaze = {x: b.x, y: b.y + 100 * k}; // you
    yield* pause(0.35, carry);
    const fx = gift.x, fy = gift.y, tx = b.x + (b._px > b.x ? 40 : -40) * k, ty = b.y + 16 * k;
    gift.behind = false;
    yield* pause(0.22, p => {
        gift.held = 1 - p;
        gift.x = fx + (tx - fx) * p;
        gift.y = fy + (ty - fy) * p * p;
    });
    b._onSound('chirp');
    b._say('mrrp?');
    s._from = b._watch ? [b._watch.x, b._watch.y] : [b._px, b._py];
    s._stubborn = true;
    let thanked = false;
    for (let t = 0; t < THANKS_WAIT && !thanked; t += yield)
        thanked = s.strayed > 3 || b._held;
    if (thanked) {
        b._proud = 1.8;
        b._onSound('purr');
        yield* pause(1.3);
    }
}

// Cardboard: light, a little springy, with loose flaps. Everything in cat units and seconds; `v` holds the speeds.
const BOX_GRAVITY = 1500, BOX_BOUNCE = 0.34, BOX_GRIP = 6.5;

function cardboard(p, k, dt, onHit) {
    const {v} = p;
    for (let n = Math.ceil(dt / 0.008), i = 0, h = dt / n; i < n; i++) {
        const spring = (name, stiff, damp) => {
            v[name] -= (stiff * stiff * p[name] + 2 * damp * stiff * v[name]) * h;
            p[name] += v[name] * h;
        };
        if (p.lift > 0 || v.lift > 0) {
            v.lift -= BOX_GRAVITY * h;
            p.lift += v.lift * h;
            p.tilt += v.tilt * h;
            // Air gets under the flaps.
            v.flap += clamp(-v.lift / 40, -10, 14) * h;
            if (p.lift <= 0) {
                const hit = -v.lift;
                p.lift = 0;
                v.lift = hit > 110 ? hit * BOX_BOUNCE : 0;
                v.squash += hit * 0.0075;
                v.flap -= hit * 0.02;
                // It comes down on a corner and is thrown over to the other one.
                v.tilt = -v.tilt * 0.45 - p.tilt * 9;
                onHit?.(hit);
            }
        } else {
            spring('tilt', 17, 0.17);
            v.slide *= Math.exp(-BOX_GRIP * h);
        }
        p.x += v.slide * k * h;
        spring('squash', 30, 0.2);
        spring('flap', 15, 0.13);
    }
    p.squash = clamp(p.squash, -0.12, 0.3);
    p.y = p.ground - p.lift * k;
}

// A leap from where it is to (x, y), `high` cat units over the straight line. Ends when `until` says so.
function* leap(b, x, y, high, seconds, until = () => false) {
    const k = b._k, x0 = b.x, y0 = b.y + b._aloft * k, up0 = b._aloft;
    for (let t = 0; t < seconds;) {
        t += yield;
        const u = Math.min(1, t / seconds), up = up0 * (1 - u) + 4 * high * u * (1 - u);
        b.x = x0 + (x - x0) * u;
        b._aloft = Math.max(0, up);
        b.y = y0 + (y - y0) * u - b._aloft * k;
        b._hop = 0.02 + 0.93 * u;
        if (u > 0.4 && until(up))
            break;
    }
}

function* box(s, b, k, area) {
    const side = b.x - area.x > area.x + area.width - b.x ? -1 : 1;
    // On the far side of the cat, seen from the dot, if there is room.
    const away = b.x > b._px ? 1 : -1, fits = v => v > area.x + 70 * k && v < area.x + area.width - 70 * k;
    const x = fits(b.x + away * 150 * k) ? b.x + away * 150 * k : b.x + side * 260 * k;
    const y = clamp(b.y, area.y + 130 * k, area.y + area.height - 20 * k);
    const turn = s._random() < 0.5 ? 1 : -1;
    const p = s.put('box', x, y - 260 * k, {ground: y, lift: 260, tilt: 0.16 * turn, squash: 0, flap: 0.5, paw: 0, pawAngle: 0,
        v: {lift: 0, tilt: -0.35 * turn, squash: 0, flap: 0, slide: 0}});
    b._errand = {x: b.x, y: b.y, speed: 0, near: 1000};
    b._gaze = p;
    let first = true;
    p.onHit = hit => {
        if (hit > 150)
            b._onSound(first ? 'thump' : 'pat');
        if (first)
            b._fright();
        first = false;
    };
    yield* pause(1.75);
    // A look at it from all sides would be wise. No. It gets ready next to it...
    const from = b.x > x ? 1 : -1;
    yield* go(b, p.x + from * 118 * k, y + 1, 300, 3);
    b._errand = {x: b.x, y: b.y, speed: 0, near: 1000};
    b._gaze = {x: b.x - from * 400 * k, y: b.y + 60 * k};
    b._alert = b._prowl = true;
    yield* pause(0.62);
    b._prowl = false;
    // ...and in over the side. From the rim on, `boxed` says how deep it is: 1 = eyes over the edge.
    s._stubborn = true;
    const inside = up => (22 - up) / 28;
    yield* leap(b, p.x, y + 1, 60, 0.5, up => Math.abs(b.x - p.x) < 22 * k && up < 21);
    let depth = inside(b._aloft), speed = 11;
    b.y = y + 1;
    b._aloft = b._hop = 0;
    b._alert = false;
    b._boxed = depth;
    b._onSound('pat');
    p.v.slide = -from * 95;
    p.v.tilt += -from * 1.5;
    p.v.squash += 2.6;
    p.v.flap += 9;

    let want = 1, change = 1.3, busy = 0, cool = 0;
    // What the cat does in there, the box feels.
    const sink = dt => {
        const before = speed;
        speed += ((want - depth) * 190 - 10.5 * speed) * dt;
        depth += speed * dt;
        if (depth > 2.1) {
            depth = 2.1;
            p.v.squash += Math.abs(speed) * 0.12;
            speed *= -0.25;
        }
        p.v.squash += clamp((before - speed) * 0.03, -0.5, 0.5);
        b._boxed = Math.max(0.05, depth);
        b.x = p.x;
    };
    const stay = s.between(...BOX_STAY);
    for (let t = 0; t < stay;) {
        const dt = yield;
        t += dt;
        // Eyes over the rim; now and then only the ears.
        if ((change -= dt) < 0) {
            want = want === 1 ? s.between(1.6, 1.95) : 1;
            change = want === 1 ? s.between(1.4, 2.6) : s.between(0.6, 1.2);
            if (want > 1 && s._random() < 0.6) {
                // It turns round in there, and the box hops with it.
                p.v.lift = 95;
                p.v.tilt = (s._random() < 0.5 ? 1 : -1) * 0.9;
                p.lift = 0.01;
                p.v.flap += 5;
            }
        }
        const dx = b._px - p.x, dy = b._py - (y - 42 * k), far = Math.hypot(dx, dy);
        b._gaze = far < 420 * k ? {x: b._px, y: Math.max(b._py, y + 90 * k)} : {x: p.x, y: y + 100 * k};
        cool -= dt;
        // Something comes close: out shoots a paw.
        if (far < 125 * k && far > 20 * k && cool < 0 && (b._still < 0.4 || b._held)) {
            cool = 0.85;
            p.reach = Math.min(1, far / (100 * k));
            p.pawAngle = Math.atan2(dy, dx);
            p.strike = 0.001;
            want = 1;
            change = Math.max(change, 0.8);
        }
        if (p.strike) {
            const before = p.strike;
            p.strike += dt / 0.42;
            // It keeps its eye on you until it lands.
            if (before < 0.26) {
                p.reach = Math.min(1, far / (100 * k));
                p.pawAngle = Math.atan2(dy, dx);
            }
            if (before < 0.26 && p.strike >= 0.26) {
                p.v.tilt += Math.sign(dx) * 1.1;
                p.v.slide += Math.sign(dx) * 30;
                p.v.flap += 5;
                if (far < 125 * k) {
                    b._burst = b._wobble = 0.001;
                    b._onSound('pat');
                }
            }
            if (p.strike >= 1)
                p.strike = 0;
        }
        // Out like a shot, a little too far, and back at leisure.
        const q = p.strike;
        p.paw = !q ? 0 : q < 0.26 ? 1.06 * (1 - (1 - q / 0.26) ** 3) : q < 0.42 ? 1.06 - 0.06 * smooth((q - 0.26) / 0.16) : 1 - smooth((q - 0.42) / 0.58);
        sink(dt);
        // You have moved on to other things, so it does too.
        busy = b._still < 0.1 && far > 200 * k ? busy + dt : Math.max(0, busy - dt / 2);
        if (busy > 1.6)
            break;
    }
    // Down for a run-up, and out on the side where you are.
    p.paw = 0;
    b._alert = true;
    let out = b._px > p.x ? 1 : -1;
    if (!fits(p.x + out * 130 * k))
        out = -out;
    want = 2;
    for (let t = 0; t < 0.3;) {
        const dt = yield;
        t += dt;
        b._gaze = {x: p.x + out * 400 * k, y: y + 60 * k};
        sink(dt);
    }
    p.v.slide = -out * 70;
    p.v.tilt -= out * 1.7;
    p.v.squash += 2;
    p.v.flap += 10;
    for (speed = -9; depth > 0.12;) {
        const dt = yield;
        depth += speed * dt;
        b._boxed = Math.max(0.05, depth);
    }
    b._boxed = 0;
    b._aloft = 22 - 28 * depth;
    b.y -= b._aloft * k;
    yield* leap(b, p.x + out * 128 * k, y, 56, 0.46);
    b._aloft = 0;
    b.y = y;
    b._onSound('pat');
    yield* pause(0.25);
}

function* cup(s, b, k, area) {
    const perch = b._perch, w = b._window;
    const room = 104 * k, right = w.x + w.width - b.x, side = right > room && (right < b.x - w.x || b.x - w.x < room || s._random() < 0.5) ? 1 : -1;
    const c = s.put('cup', b.x + side * 58 * k, b.y, {tilt: 0, broken: 0, dir: side});
    const you = {x: b.x + side * 30 * k, y: b.y + 100 * k}, at = {x: b.x + side * 100 * k, y: b.y + 45 * k};
    const push = () => {
        c.x = b.x + side * (58 + pushed) * k;
        c.y = b.y;
    };
    let pushed = 0;
    b._gaze = you;
    yield* pause(1.1, push);
    for (const [how, look] of [[7, 0.9], [8, 1.1], [0, 1.3], [24, 0]]) {
        b._gaze = at;
        yield* pause(0.4, push);
        b._swatSide = -side;
        b._swat = 0.01;
        yield* pause(0.17, push);
        const from = pushed;
        if (how) {
            b._onSound('pat');
            yield* pause(0.16, q => {
                pushed = from + how * smooth(q);
                c.tilt = 0.12 * Math.sin(Math.PI * q);
                push();
            });
        }
        // Yes, it knows you are watching.
        b._gaze = you;
        yield* pause(look, push);
        if (!s._b._perch || s._b._perch !== perch)
            return;
    }
    // Over the edge.
    b._gaze = {x: c.x, y: b.y + 300 * k};
    const floor = Math.min(area.y + area.height - 14 * k, b.y + 560 * k);
    let v = -60 * k;
    while (c.y < floor) {
        const dt = yield;
        v += 1500 * k * dt;
        c.y = Math.min(floor, c.y + v * dt);
        c.x += side * 40 * k * dt;
        c.tilt += 5 * dt;
    }
    c.tilt = 0;
    c.word = {text: 'CRASH!', age: 0.001};
    b._onSound('crash');
    yield* pause(0.9, q => { c.broken = Math.max(0.02, q); });
    // Who, me?
    b._gaze = {x: b.x - side * 100 * k, y: b.y + 30 * k};
    yield* pause(1.6);
}

function* tail(s, b, k) {
    b._errand = {x: b.x, y: b.y, speed: 0, near: 1000};
    b._gaze = {x: b.x - 100 * k * Math.cos(b._yaw), y: b.y + 40 * k};
    yield* pause(0.7);
    b._say('?');
    yield* pause(0.9);
    b._fright();
    b._alert = true;
    yield* pause(0.6);
    b._prowl = true;
    yield* pause(0.6);
    b._prowl = false;
    b._ownTail = true;
    yield* pause(2.1);
    b._ownTail = false;
    b._say('OUCH!');
    b._onSound('squeak');
    b._jump = b._jump || 0.001;
    yield* pause(0.8);
    // Nothing happened. Nobody saw it.
    b._alert = false;
    b._gaze = {x: b.x + 60 * k, y: b.y + 60 * k};
    yield* pause(1.6);
}

function* midnight(s, b, k, area) {
    const left = area.x + 70 * k, right = area.x + area.width - 70 * k;
    const line = () => clamp(b.y + s.between(-220, 220) * k, area.y + 130 * k, area.y + area.height - 20 * k);
    b._gaze = {x: b.x, y: b.y + 100 * k};
    b._alert = true;
    b._errand = {x: b.x, y: b.y, speed: 0, near: 1000};
    yield* pause(0.5);
    b._say('!');
    b._prowl = true;
    yield* pause(0.7);
    b._prowl = false;
    b._gaze = null;
    b._runFor = 9; // straight to wild
    b._runStyle = 'wild';
    let there = b.x - left > right - b.x;
    for (let i = 0; i < 4; i++, there = !there)
        yield* go(b, there ? left : right, line(), 1250, 45);
    b._alert = false;
    b._errand = {x: b.x, y: b.y, speed: 0, near: 1000};
    b._skid = b._dust = 0.001;
    b._gaze = {x: b.x, y: b.y + 100 * k};
    yield* pause(1.9);
    b._say('...');
    yield* pause(1);
}
