// The cat's behaviour. Pure logic: it knows where the laser dot is and what was
// clicked, and answers with a position and a pose. Nothing here touches the shell,
// so tools/test-brain.js can run it on its own.
//
// Distances are stage pixels unless a name ends in U ("cat units": 100 = its height).

import {SKITS} from './skits.js';
import {Surprises} from './surprises.js';

const TAU = Math.PI * 2;
const GROUND = 0.55; // how much the camera foreshortens depth on the ground

// Where the cat likes to stand relative to the dot, so that it never covers what
// you are pointing at. Walking away from you its whole body is above its feet on
// screen, so it needs the most room there.
export const STANDOFF_U = {side: 78, toward: 44, away: 122};

const SIT_AFTER = 1.1;       // seconds without moving
const LOAF_AFTER = 7;        // paws in
const NAP_AFTER = 13;
const DORMANT_AFTER = 10;    // seconds asleep before the picture freezes, to save power
const STRETCH_IF_SLEPT = 5;
const FOLLOW_RATE = 8.5;     // 1/s, how eagerly it closes the gap
const MAX_SPEED = 5600;      // px/s
const TUMBLE = {step: 0.8, push: 7, most: 17, after: 0.3}; // radians a notch of the wheel is good for, and how it rolls on
const LITHE = {follow: 19, off: 24, side: 0.74, strollAfter: 0.3, stroll: 2.6}; // a lithe cat keeps right up with the dot, stands closer, and strolls round it when it stops
const MAX_POINTER_SPEED = 3000;
const SWAT_TIME = 0.42, BIG_SWAT_TIME = 0.54, ROLL_TIME = 1.7, STRETCH_TIME = 1.4, MEOW_TIME = 0.55, BLINK_TIME = 0.17;
const SWAT_HIT = 0.4;        // the paw is on the ground here; it stays while the button is held
const SHAKE_TURNS = 5, SHAKE_WINDOW = 1.0, SHAKE_MIN_PX = 30, SHAKE_COOLDOWN = 2;
const SPIN_TIME = 1.15, DIZZY_TIME = 1.5, SHAKE_OFF_TIME = 0.7; // round and round, on its back, then clears its head
const STROKES = 4, STROKE_WINDOW = 2.4, STROKE_MIN_U = 22, STROKE_MAX_U = 190, STROKE_MIN_SECS = 0.75;
const PET_LINGER = 0.9;      // seconds it stays happy after the last stroke
const HOP_TIME = 0.36, HOP_COOLDOWN = 1.1;
const STALK_AFTER = 0.9, STALK_TIME = 1.5, STALK_COOLDOWN = 9;
const GROOM_TIME = 3.2, YAWN_TIME = 1.3;
const PLAY_ODDS = 0.6, PATS = [2, 3], PAT_GAP = 0.35; // toying with a dot that lies still
const BURST_TIME = 0.32, DUST_TIME = 0.45;
const READY_CLICKS = 3, READY_WINDOW = 1.2, READY_TIME = 0.9, READY_POSE = 0.2;
// Clicking jokes. A plain single click stays a plain swat most of the time.
const DOUBLE_CLICK = 0.4, SLAM_TIME = 0.5;
const FRENZY_CLICKS = 5, FRENZY_LINGER = 0.45, FRENZY_SWAT_TIME = 0.19, TIRED_AFTER = 1.2, TIRED_TIME = 2.4;
const PIN_AFTER = 0.7, JUMP_TIME = 0.55, PUZZLED_TIME = 1.2, GRUMPY_TIME = 1.4;
const STRIKE = 12; // s it sits with its coffee and leaves the dot alone, when it has something to tell you
const WORD_TIME = 0.9, WOBBLE_TIME = 0.7, NUDGE_TIME = 0.5;
const SLAM_WORDS = ['BONK!', 'POW!', 'BAP!', 'GOTCHA!'], MISS_EVERY = [5, 9], FRIGHT_EVERY = 3;

// Ways of going. It picks one when it sets off after a rest, and for each run.
const NEW_GAIT_AFTER = 1.5, WEARY_FOR = 7, PROUD_FOR = 12, WILD_AFTER = 1.6, SKID_TIME = 0.55;
const WALKS = ['plain', 'plain', 'prance', 'sneak'], RUNS = ['gallop', 'bound', 'gallop', 'wild'];

// How the cat answers the pointer's shape. Crossing something quickly is not worth an answer.
const MOOD_DELAY = 0.15, REACH_TIME = 4, REACH_POSE = 0.48, OFFER_TIME = 3, CHASE_DELAY = 0.5, CHASE_TIME = 9.3;
// One go at its own tail: spots it, winds up, whirls after it, runs down, thinks again and tries the other way.
const CHASE = {wind: 0.45, whirl: 2.1, end: 3.1, speed: 10.5};

// Resizing a window with you: it grabs the dot and hauls, always from the side you are pulling to.
const GRAB_AFTER = 0.13, HAUL_U = 60, OVER_TIME = 0.34, OVER_AFTER_U = 26, HAUL_WORDS = ['hnng', 'heave', 'hup'];

// Left alone, it may go and sit on top of the window you are using.
const PERCH_AFTER = [4, 6], PERCH_ODDS = 0.65, PERCH_REACH_U = 1500, PERCH_SPEED_U = 330;

// With wings it flies anywhere further than a few steps, and lands with them spread.
const TAKE_OFF_U = 105, LAND_U = 26, FLAP_HZ = 3.1, WINGED_SOUNDS = {meow: 'screech', purr: 'trill', chirp: 'trill'}, HOOFED_SOUNDS = {meow: 'bleat', chirp: 'bleat', purr: 'bleat'};
const TREAT_TIME = 45, SIP = {every: 3.6, from: 0.7, to: 2.6}; // with a drink or a book it waits a good while before it nods off

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (lo, hi, v) => {
    const x = clamp((v - lo) / (hi - lo), 0, 1);
    return x * x * (3 - 2 * x);
};
const wrap = a => a - TAU * Math.round(a / TAU);
const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
const toward = (from, to, step) => from < to ? Math.min(to, from + step) : Math.max(to, from - step);

/** A weight on a spring: `at` swings back to 0, `v` is its speed. */
function swing(o, stiff, damp, dt) {
    for (let n = Math.ceil(dt / 0.01), i = 0; i < n; i++) {
        o.v -= (stiff * stiff * o.at + 2 * damp * stiff * o.v) * dt / n;
        o.at += o.v * dt / n;
    }
}

export class CatBrain {
    /**
     * @param {object} params
     * @param {number} params.size - standing height in pixels
     * @param {Function} [params.onSound] - called with a name from sounds.js
     * @param {Function} [params.random] - replaceable for tests
     */
    constructor({size, onSound = () => {}, random = Math.random}) {
        this._onSound = name => onSound((this._winged ? WINGED_SOUNDS : this._hoofed ? HOOFED_SOUNDS : {})[name] ?? name);
        this._hoofed = false;
        this._waits = ['tail'];
        this._waitNext = 0;
        this._treat = this._treatAge = 0; // how far the drink or the book is out, and since when
        this._treating = false;
        this._treatKind = 'sip';
        this._winged = false;
        this._funny = true;
        this._lithe = false;
        this._stroll = null;
        this._mayStroll = false;
        this._giddy = this._rolls = true;
        this._ball = this._ballAt = this._ballV = this._ballDue = this._ballLeft = 0; // rolled up, how far round, and how much is still to come
        this._climbs = true;
        this._window = null;
        this._strike = 0;
        this._lines = []; // what it will still say while it is at it
        this._strikeTreat = null;
        this._skit = this._act = null; // the comedy before a break, and what it has the cat do
        this._skits = 0;
        this._home = this._watch = null;
        this._random = random;
        this._surprises = new Surprises(this, random);
        this.setSize(size);
        this.place(0, 0);
    }

    setSize(size) {
        this._k = size / 100;
    }

    /** Put the cat, awake and standing, next to the dot. */
    place(px, py) {
        this._px = px;
        this._py = py;
        this._pvx = this._pvy = 0;
        this._restX = px;
        this._restY = py;
        this.x = px - STANDOFF_U.side * this._k;
        this.y = py;
        this._vx = this._vy = 0;
        this._walking = false;
        this._held = false;

        this._t = 0;
        this._still = 0;
        this._slept = 0;
        this._snoring = 0;
        this._stride = 0;
        this._yaw = 0;
        this._sit = this._nap = this._moving = this._run = this._rush = 0;
        this._swat = this._roll = this._stretch = this._meow = 0;
        this._swatSide = 1;
        this._blink = 0;
        this._nextBlink = 2;
        this._ears = this._headYaw = this._headPitch = this._tail = 0;
        this._glance = 0;
        this._nextGlance = 3;
        this._turns = [];
        this._extremeX = px;
        this._shakeDir = 1;
        this._lastShake = -Infinity;

        this._spin = this._dizzy = this._dizzyLeft = this._shakeOff = 0;
        this._strokes = [];
        this._strokeX = px;
        this._strokeDir = 1;
        this._petLeft = this._happy = 0;
        this._hop = 0;
        this._aloft = 0;
        this._fly = this._flap = this._glide = 0;
        this._flying = false;
        this._soft = {lean: {at: 0, v: 0}, bend: {at: 0, v: 0}, squish: {at: 0, v: 0}, x: this.x, y: this.y, yaw: 0, vx: 0, vy: 0, flying: false};
        this._yawV = 0;
        this._sinceHop = HOP_COOLDOWN;
        this._fuss = this._stalk = this._crouch = 0;
        this._sinceStalk = STALK_COOLDOWN;
        this._groom = this._yawn = 0;
        this._nextGroom = 2.2;
        this._burst = this._dust = 0;
        this._clicks = [];
        this._ready = this._lift = 0;
        this._walkStyle = 'plain';
        this._runStyle = 'gallop';
        this._restedFor = this._runFor = 0;
        this._sinceWoken = this._sincePetted = Infinity;
        this._sneak = this._prance = this._weary = this._trot = this._bound = this._wild = this._skid = 0;
        this._skidNext = false;
        this._loaf = this._pats = this._patWait = this._nudge = 0;
        this._patting = false;
        this._slamNext = false;
        this._slamming = this._missing = this._pinned = false;
        this._both = this._miss = this._angry = this._tilt = 0;
        this._frenzy = this._frenzied = this._tired = this._grumpy = 0;
        this._jump = this._puzzled = this._heldFor = this._wobble = 0;
        this._word = {text: '', age: 0};
        this._singles = this._meows = 0;
        this._missAt = this._between(...MISS_EVERY);
        this._reach = 0;
        this._chasing = false;
        this._chaseFor = this._chaseSpin = this._curl = this._windUp = 0;
        this._chaseDir = 1;
        this._moodAge = 0;
        this._grabbed = this._hauling = false;
        this._tug = this._over = this._heldTime = this._drift = 0;
        this._perch = null;
        this._perchAt = Infinity;
        this._dangle = 0;
        this._proud = 0;
        this._surprises.reset(); // clears errand, gaze and the like
    }

    /**
     * Slams, misses, frenzies and frights, or just the one swat per click.
     *
     * @param {boolean} on
     */
    setFunny(on) {
        this._funny = on;
    }

    /**
     * Moves like one long wave: sets off gently and breaks into a run early, with few, long strides.
     *
     * @param {boolean} on
     */
    setLithe(on) {
        this._lithe = on;
    }

    /**
     * Has wings, and uses them: short ways it walks, the rest it flies.
     *
     * @param {boolean} on
     */
    setWinged(on) {
        this._winged = on;
        if (!on)
            this._fly = this._glide = 0;
        this._flying = on && this._flying;
    }

    /**
     * Is a goat, and sounds like one.
     *
     * @param {boolean} on
     */
    setHoofed(on) {
        this._hoofed = on;
    }

    /** @param {string[]} kinds - what it does while something loads, in turn: tail | sip | read */
    setWaits(kinds) {
        this._waits = kinds;
        this._waitNext = this._waitNext % kinds.length;
    }

    /**
     * Whether it goes to sit on windows.
     *
     * @param {boolean} on
     */
    setClimbs(on) {
        this._climbs = on;
    }

    /** It has nothing to do, and might like to know where the window is. */
    get atRest() {
        return this._climbs && this._still > 2;
    }

    /**
     * The window in use, or null if there is none with room for a cat on top.
     *
     * @param {{x: number, y: number, width: number}|null} window - its top edge
     */
    setWindow(window) {
        if (!this._home)
            this._window = window;
    }

    /**
     * A place to go and sit whatever the pointer does, which it only follows with its eyes: on top of the
     * settings panel, or (`flat`) on the ground next to it. null = back to the pointer.
     *
     * @param {{x: number, y: number, width: number, flat: boolean}|null} home - x is where it starts, as for setWindow()
     */
    setHome(home) {
        if (!home === !this._home && (!home || home.x === this._home.x && home.y === this._home.y && home.flat === this._home.flat))
            return;
        this.release();
        if (this._perch?.up && this._home?.flat !== home?.flat) {
            this._hop = 0.001;
            this._perch = null;
        }
        this._home = home;
        this._window = home && !home.flat ? home : null;
        this._watch = null;
    }

    /**
     * Which little stories it may play, and how lively it is.
     *
     * @param {string[]} ids - from SURPRISES
     * @param {string} spirit - from SPIRITS
     */
    setSurprises(ids, spirit) {
        this._surprises.configure(ids, spirit);
        this._calm = spirit === 'calm';
    }

    /** Whether shaking the pointer makes it dizzy. */
    setGiddy(giddy) {
        this._giddy = giddy;
    }

    /** Whether it rolls along when you scroll. */
    setRolls(rolls) {
        this._rolls = rolls;
    }

    /**
     * The wheel turned.
     *
     * @param {number} notches - down is positive, and rolls it forwards
     */
    scroll(notches) {
        if (!this._rolls || !notches || this._home || this._held || this._silly || this._hauling || this._surprises.playing || this._perch || this._rush > 0.5)
            return;
        this._disturb();
        this._stretch = 0;
        // Turning back, it does not first finish the old way.
        if (this._ballDue * notches < 0)
            this._ballDue = 0;
        this._ballDue = clamp(this._ballDue + notches * TUMBLE.step, -2 * TAU, 2 * TAU);
        this._ballLeft = TUMBLE.after;
    }

    _tumble(dt) {
        if (this._held || this._silly || this._rush > 0.6)
            this._ballLeft = this._ballDue = 0;
        this._ballLeft = Math.max(0, this._ballLeft - dt);
        const rolling = this._ballLeft > 0 || Math.abs(this._ballDue) > 0.05 || Math.abs(wrap(this._ballAt)) > 0.12;
        if (rolling && !this._ballLeft && Math.abs(this._ballDue) < 0.05)
            this._ballDue = this._ballV >= 0 ? (TAU - this._ballAt % TAU) % TAU : -((TAU + this._ballAt % TAU) % TAU); // over on to its feet
        this._ball = toward(this._ball, rolling ? 1 : 0, dt * (rolling ? 9 : 5));
        if (!this._ball) {
            this._ballAt = this._ballV = this._ballDue = 0;
            return;
        }
        const want = rolling ? clamp(this._ballDue * TUMBLE.push, -TUMBLE.most, TUMBLE.most) : 0;
        this._ballV = rolling && Math.abs(want) < 2 && this._ballDue ? Math.sign(want) * 2 : ease(this._ballV, want, 14, dt);
        const by = Math.abs(this._ballV * dt) > Math.abs(this._ballDue) ? this._ballDue : this._ballV * dt;
        this._ballAt += by;
        this._ballDue -= by;
        if (!rolling)
            this._ballAt = 0;
    }

    /**
     * Play one of them now.
     *
     * @param {string|null} kind - an id from SURPRISES, or null for any it may do
     */
    surprise(kind = null) {
        this._surprises.ask(kind);
    }

    /**
     * Where the stories can take place.
     *
     * @param {{x: number, y: number, width: number, height: number}} area - of the screen the pointer is on
     */
    setArea(area) {
        this._surprises.setArea(area);
    }

    /** The pointer rests, so it may be time for a story: setArea() has to be right from here on. */
    get resting() {
        return this._still > 0.5;
    }

    /** What else is on the screen, for drawProp(), or null. */
    get prop() {
        return this._surprises.prop;
    }

    /** 0 = no; 1 = in a box with its eyes over the rim; 2 = right down in it. */
    get boxed() {
        return this._boxed;
    }

    // 1 while it drinks, 0 while it looks up to enjoy it.
    get _sipping() {
        const at = this._treatAge % SIP.every;
        return this._treat && this._treatKind === 'sip' ? smooth(SIP.from, SIP.from + 0.3, at) * (1 - smooth(SIP.to, SIP.to + 0.3, at)) : 0;
    }

    get _joking() {
        return this._funny && !this._calm;
    }

    _between(lo, hi) {
        return lo + Math.floor(this._random() * (hi - lo + 1));
    }

    _say(text, time = WORD_TIME) {
        this._wordTime = time;
        this._word = {text, age: 0.001};
    }

    /**
     * What the pointer is showing: 'resize', 'link', 'text', 'busy', 'grab' or null.
     *
     * @param {string|null} mood
     * @param {number} [angle] - of a 'resize' arrow, in radians on the screen
     */
    setMood(mood, angle = 0) {
        if (!this._grabbed)
            this._moodAngle = angle;
        if (mood === this._mood)
            return;
        if (mood === 'busy')
            this._waitNext = (this._waitNext + 1) % this._waits.length;
        this._mood = mood;
        this._moodAge = 0;
    }

    /**
     * Sit down, stop chasing for a bit and say something.
     *
     * @param {string[]} lines - one after the other
     * @param {string|null} treat - 'sip' to have a coffee with it
     * @param {boolean} show - make a scene first, see skits.js
     * @returns {boolean} false if it is no good moment
     */
    remind(lines, treat = null, show = false) {
        if (this._skit || this._home || this._held || this._hauling || this._silly || this._surprises.playing || this._strike)
            return false;
        this._strike = treat ? STRIKE : STRIKE - 4;
        this._strikeTreat = treat;
        if (show && this._joking) {
            this._strike = 0;
            this._perch = null;
            this._petLeft = this._groom = this._yawn = this._stretch = this._pats = this._swat = this._stalk = 0;
            this._act = {pose: {}, look: () => this._yaw, sit: 0, legs: 0, flat: 0};
            this._skit = SKITS[this._skits++ % SKITS.length](this, this._act, lines[0]);
            lines = lines.slice(1);
        }
        this._post = {x: this._px, y: this._py};
        this._lines = [...lines];
        this._still = 0;
        this._slept = 0;
        return true;
    }

    /** Glad to see you. */
    welcome(text) {
        this._proud = 2.4;
        this._say(text, 2);
    }

    /** Fully asleep for so long that nothing needs redrawing. */
    get dormant() {
        return this._slept > DORMANT_AFTER;
    }

    /** How often the picture is worth updating. Infinity = every display frame. */
    get fps() {
        if (this._surprises.playing || this.prop || this._strike || this._skit)
            return Infinity;
        if (this.dormant)
            return 0;
        if (this._nap > 0.98)
            return 8;
        const busy = this._walking || this._moving > 0.01 || this._still < 0.4 ||
            this._swat || this._roll || this._stretch || this._meow || this._spin || this._dizzy ||
            this._shakeOff || this._happy || this._hop || this._skid || this._crouch || this._burst || this._dust || this._lift || this._chasing || Math.abs(this._curl) > 0.02 || this._ball ||
            this._reach > 0 && this._reach < 1 || this._jump || this._tired || this._puzzled || this._angry || this._word.age || this._wobble || this._pinned ||
            this._tug || this._over || this._fly || this._dangle > 0 && this._dangle < 1;
        const swaying = this._aloft || [this._soft.lean, this._soft.bend, this._soft.squish].some(o => Math.abs(o.at) + Math.abs(o.v) / 15 > 0.02);
        return busy || swaying ? Infinity : 15;
    }

    press() {
        if (this._home)
            return;
        if (this._skit) {
            this._soft.squish.v += 3; // it has no paw free
            this._burst = 0.001;
            return;
        }
        if (!this._surprises.stubborn)
            this._surprises.stop();
        this._held = true;
        this._heldFor = this._heldTime = 0;
        this._grabbed = this._mood === 'resize';
        // A real click beats its own game: a pat that has already landed makes way for the swat.
        if (this._patting && this._swat > SWAT_HIT)
            this._swat = 0;
        this._pats = 0;
        this._patting = false;
        if (this._nap > 0.5)
            this._grumpy = GRUMPY_TIME;
        this._still = this._slept = 0;
        this._groom = this._yawn = 0;
        this._clicks = this._clicks.filter(t => this._t - t < READY_WINDOW);
        const quick = this._clicks.length && this._t - this._clicks.at(-1) < DOUBLE_CLICK;
        this._clicks.push(this._t);
        if (this._joking && !this._silly) {
            this._puzzled = 0;
            if (this._clicks.length >= FRENZY_CLICKS) {
                this._frenzy = FRENZY_LINGER;
                this._tired = 0;
                this._slamNext = false;
            } else if (quick && this._clicks.length === 2) {
                // The first swat finishes in a hurry, then both paws come down.
                this._slamNext = true;
                if (this._swat)
                    return;
            }
        }
        // The paw it holds ready is already up: just let it fall.
        if (this._lift > 0.6) {
            this._ready = this._lift = 0;
            this._swat = READY_POSE;
            return;
        }
        // A quick second click swats with the other paw.
        if (!this._swat || this._swat > 0.55) {
            this._swatSide = this._nextPaw;
            this._swat = 0.01;
            this._slamming = false;
            this._both = 0;
            // Now and then a single click goes wide.
            this._missing = this._joking && !quick && !this._mood && ++this._singles >= this._missAt;
            if (this._missing) {
                this._singles = 0;
                this._missAt = this._between(...MISS_EVERY);
            }
        }
    }

    release() {
        this._held = this._grabbed = false;
        if (this._hauling) {
            this._hauling = false;
            this._over = 0;
            this._wobble = this._dust = 0.001;
        }
        // It had the dot pinned, and the dot springs back.
        if (this._pinned) {
            this._pinned = false;
            this._wobble = 0.001;
            this._fright();
        }
    }

    _fright() {
        if (this._jump || this._silly)
            return;
        this._jump = 0.001;
        this._say('!');
    }

    meow() {
        if (this._home || this._skit)
            return;
        this._surprises.stop();
        this._disturb();
        if (this._meow)
            return;
        if (this._joking && ++this._meows % FRIGHT_EVERY === 0 && !this._nap && !this._walking) {
            this._fright();
            return;
        }
        this._meow = 0.001;
        if (this._joking && !this._nap)
            this._say(this._winged ? 'kree!' : this._hoofed ? 'meh-eh!' : this._random() < 0.5 ? 'meow' : 'mrrp?');
        this._onSound('meow');
    }

    _disturb() {
        this._still = 0;
        this._yawn = 0;
        if (this._slept > STRETCH_IF_SLEPT && !this._stretch) {
            this._stretch = 0.001;
            this._onSound('chirp');
        }
        this._slept = 0;
    }

    /**
     * Advance time.
     *
     * @param {number} dt - seconds since the last call
     * @param {number} px - dot position
     * @param {number} py - dot position
     */
    step(dt, px, py) {
        // After a stall (or a dormant spell) carry on from where we were. At rest it is drawn less often
        // than its motion can be worked out in one go.
        dt = clamp(dt, 0.001, 0.15);
        const n = Math.ceil(dt / 0.05 - 1e-6), x = this._px, y = this._py;
        for (let i = 1; i <= n; i++)
            this._advance(dt / n, x + (px - x) * i / n, y + (py - y) * i / n);
    }

    _advance(dt, px, py) {
        this._t += dt;
        if (this._home) {
            // To the rest of it, the pointer lies still in front of the place where it sits.
            if (this._watch && Math.hypot(px - this._watch.x, py - this._watch.y) > 1)
                this._still = Math.min(this._still, 3);
            this._watch = {x: px, y: py};
            px = this._home.x + this._home.width / 2;
            py = this._home.y + 60 * this._k;
        }
        if (this._strike) {
            this._strike = this._home ? 0 : Math.max(0, this._strike - dt);
            // To it the dot stays where it was.
            ({x: px, y: py} = this._post);
            if (this._lines.length && (this._strikeTreat ? this._treat : this._sit) > 0.9 && !this._word.age)
                this._say(this._lines.shift(), 3.6);
        }
        this._sensePointer(dt, px, py);
        if (this._skit) {
            this._perform(dt);
            return;
        }
        if (this._surprises.playing) {
            if (!this._home && !this._surprises.stubborn && this._surprises.strayed > 40 * this._k)
                this._surprises.stop();
            else
                this._still = Math.min(this._still, 3); // it will not fall asleep over it
        }
        this._surprises.step(dt);
        this._findPerch();
        if (this._grabbed)
            this._haul(dt);
        if (!this._hauling)
            this._walk(dt);
        this._tug = toward(this._tug, this._hauling ? 1 : 0, dt * (this._hauling ? 7 : 5));
        this._tumble(dt);
        this._turn(dt);
        this._oneShots(dt);
        this._play(dt);
        this._settle(dt);
        this._fidget(dt);
        this._soar(dt);
        this._soften(dt);
    }

    // One step of the comedy. It moves the cat; this lets the rest of the body follow.
    _perform(dt) {
        const act = this._act;
        this._still = Math.min(this._still, 3);
        this._slept = this._petLeft = 0;
        this._strokes.length = this._turns.length = 0;
        this._walking = false;
        this._vx = this._vy = 0;
        if (this._home || this._skit.next(dt).done) {
            this._skit = this._act = null;
            this._aloft = 0;
            this._strike = STRIKE - 2;
            this._post = {x: this._px, y: this._py};
            return;
        }
        this._yaw = wrap(this._yaw + clamp(wrap(act.look() - this._yaw) * (1 - Math.exp(-11 * dt)), -12 * dt, 12 * dt));
        this._stride += act.legs * dt;
        this._stride -= Math.floor(this._stride);
        for (const gait of ['_moving', '_run', '_rush', '_sneak', '_prance', '_weary', '_trot', '_bound', '_wild', '_fly'])
            this[gait] = ease(this[gait], 0, 12, dt);
        this._sit = toward(this._sit, act.sit, dt * 6);
        this._nap = toward(this._nap, 0, dt * 6);
        this._loaf = toward(this._loaf, 0, dt * 6);
        this._headYaw = ease(this._headYaw, 0, 8, dt);
        this._headPitch = ease(this._headPitch, -0.2, 8, dt);
        this._oneShots(dt);
        this._soften(dt);
        this._fidget(dt);
    }

    // Up, along and down again. It beats its wings hardest to get away, and glides when it has speed.
    _soar(dt) {
        if (!this._winged)
            return;
        const k = this._k, goal = this._perch ?? this._errand, speedU = Math.hypot(this._vx, this._vy / GROUND) / k;
        const left = goal ? Math.hypot(goal.x - this.x, goal.y - this.y) / k : Math.hypot(this._px - this.x, this._py - this.y) / k - STANDOFF_U.side;
        const able = this._walking && !this._silly && !this._hauling && !this._prowl && this._nap < 0.5;
        this._flying = able && (this._flying ? left > LAND_U || speedU > 320 : left > TAKE_OFF_U || speedU > 260);
        this._fly = toward(this._fly, this._flying ? 1 : 0, dt * (this._flying ? 5.5 : 3.4));
        const cruising = this._fly === 1 && speedU > 420 && Math.sin(this._t * 2.3) > 0;
        this._glide = ease(this._glide, cruising ? 1 : 0, 7, dt);
        this._flap += FLAP_HZ * (1 + 0.45 * (1 - this._fly)) * (1 - 0.6 * this._glide) * dt;
        this._flap -= Math.floor(this._flap);
    }

    // Flesh is slower than bones: it comes after when the cat sets off, turns or stops, and swings out.
    _soften(dt) {
        const s = this._soft, k = this._k;
        // Left in the air when a story broke off.
        if (this._aloft && !this._surprises.playing && !this._skit) {
            const fall = Math.min(this._aloft, 420 * dt);
            this._aloft -= fall;
            this.y += fall * k;
        }
        if (this._lithe || this._winged) {
            // A warp is not a push.
            const most = 900, vx = clamp((this.x - s.x) / dt / k, -most, most), vy = clamp((this.y - s.y) / dt / k / GROUND, -most, most);
            const push = (vx - s.vx) * Math.cos(this._yaw) + (vy - s.vy) * Math.sin(this._yaw);
            s.vx = vx;
            s.vy = vy;
            s.lean.at -= clamp(push / 420, -0.5, 0.5);
            s.bend.at -= wrap(this._yaw - s.yaw);
        }
        s.x = this.x;
        s.y = this.y;
        s.yaw = this._yaw;
        swing(s.lean, 13, 0.42, dt);
        swing(s.bend, 11, 0.5, dt);
        for (const [o, most] of [[s.lean, 1], [s.bend, 1]]) {
            if (Math.abs(o.at) > most) {
                o.at = clamp(o.at, -most, most);
                o.v = 0;
            }
        }
        // Long in the air, flat for a moment when it comes down.
        const flying = !!(this._hop || this._jump || this._over || this._aloft);
        if (flying !== s.flying)
            s.squish.v += flying ? -1.6 : 3.4;
        s.flying = flying;
        swing(s.squish, 19, 0.3, dt);
    }

    _sensePointer(dt, px, py) {
        const dx = px - this._px, dy = py - this._py;
        this._dx = dx;
        this._dy = dy;
        this._px = px;
        this._py = py;
        // A pointer that warps across the screen has no meaningful speed; cap it.
        const v = Math.hypot(dx, dy) / dt, cap = Math.min(1, MAX_POINTER_SPEED / (v || 1));
        this._pvx = ease(this._pvx, dx / dt * cap, 14, dt);
        this._pvy = ease(this._pvy, dy / dt * cap, 14, dt);
        // Measured from where it last rested, so a very slow drift counts too.
        if (Math.hypot(px - this._restX, py - this._restY) > 1) {
            this._restX = px;
            this._restY = py;
            this._disturb();
        } else {
            this._still += dt;
        }

        this._senseStrokes(px);

        // Shaking the dot from side to side makes it run in circles until it falls over.
        if ((px - this._extremeX) * this._shakeDir >= 0) {
            this._extremeX = px;
        } else if (Math.abs(px - this._extremeX) > SHAKE_MIN_PX) {
            this._extremeX = px;
            this._shakeDir *= -1;
            this._turns.push(this._t);
        }
        while (this._turns.length && this._t - this._turns[0] > SHAKE_WINDOW)
            this._turns.shift();
        if (this._silly || this._shakeOff)
            this._lastShake = this._t;
        if (this._hauling)
            this._turns.length = this._strokes.length = 0;
        if (this._giddy && this._turns.length >= SHAKE_TURNS && this._t - this._lastShake > SHAKE_COOLDOWN) {
            this._turns.length = this._strokes.length = 0;
            this._petLeft = this._stalk = this._hop = this._groom = 0;
            this._spin = 0.001;
            // Two rounds, ending with its face to you.
            const end = Math.PI / 2 + (Math.cos(this._yaw) > 0 ? -0.8 : 0.8);
            this._spinFrom = this._yaw;
            this._spinBy = 2 * TAU + wrap(end - this._yaw);
            if (this._spinBy > 2 * TAU)
                this._spinBy -= TAU;
        }
    }

    // Slow strokes back and forth beside it are petting.
    _senseStrokes(px) {
        const k = this._k;
        if ((px - this._strokeX) * this._strokeDir >= 0) {
            this._strokeX = px;
        } else if (Math.abs(px - this._strokeX) > STROKE_MIN_U * k) {
            this._strokes.push({t: this._t, x: this._strokeX});
            this._strokeX = px;
            this._strokeDir *= -1;
        }
        while (this._strokes.length && this._t - this._strokes[0].t > STROKE_WINDOW)
            this._strokes.shift();

        const [ux, uy] = this._inStandoffs(px - this.x, this._py - this.y);
        const near = Math.hypot(ux, uy) < 1.9;
        const last = this._strokes.slice(-STROKES), xs = last.map(s => s.x);
        const gentle = last.length === STROKES &&
            last[STROKES - 1].t - last[0].t > STROKE_MIN_SECS &&
            Math.max(...xs) - Math.min(...xs) < STROKE_MAX_U * k;
        if (!near)
            this._petLeft = 0;
        else if (gentle && !this._held && !this._silly && !this._stretch && this._t - last[STROKES - 1].t < 0.1)
            this._petLeft = PET_LINGER;
    }

    /** Running in circles or lying on its back: not in control of its legs. */
    get _silly() {
        return this._spin > 0 || this._roll > 0;
    }

    /**
     * The dot relative to the cat, in standoff ellipses: length 1 = just right.
     *
     * @param {number} dx - pixels
     * @param {number} dy - pixels
     */
    _inStandoffs(dx, dy) {
        const {side, toward: near, away} = STANDOFF_U;
        return [dx / (side * this._k), dy / ((dy > 0 ? near : away) * this._k)];
    }

    // Resizing: it holds on to the dot and pulls the way you do, walking backwards. When you change
    // your mind it jumps over the dot and pulls from there.
    _haul(dt) {
        this._heldTime += dt;
        const k = this._k, nx = Math.cos(this._moodAngle), ny = Math.sin(this._moodAngle);
        if (!this._hauling) {
            if (this._heldTime < GRAB_AFTER || this._silly || this._nap > 0.5)
                return;
            this._hauling = true;
            this._walking = this._pinned = false;
            this._hop = this._skid = this._stretch = this._petLeft = this._stalk = this._over = 0;
            this._perch = null;
            this._drift = this._hauled = 0;
            this._haulX = this._px > this.x ? -1 : 1;
            this._haulSide = (this.x - this._px) * nx + (this.y - this._py) * ny < 0 ? -1 : 1;
            this._haulFrom = this._haulTo = this._haulPlace(this._haulSide, nx, ny);
        }
        this._still = Math.min(this._still, 0.5);
        const along = this._dx * nx + this._dy * ny;
        this._drift = this._drift * Math.exp(-1.2 * dt) + along;
        const before = this._hauled;
        this._hauled += Math.abs(along);
        if (this._joking && before < 90 * k && this._hauled >= 90 * k) {
            this._say(HAUL_WORDS[this._between(0, HAUL_WORDS.length - 1)]);
            this._onSound('chirp');
        }
        if (!this._over && this._drift * this._haulSide < -OVER_AFTER_U * k) {
            this._haulSide = -this._haulSide;
            this._haulFrom = this._haulTo;
            this._haulTo = this._haulPlace(this._haulSide, nx, ny);
            this._over = 0.001;
            this._drift = 0;
        }
        if (this._over && (this._over += dt / OVER_TIME) >= 1) {
            this._over = 0;
            this._dust = 0.001;
        }
        const p = this._over ? smooth(0, 1, this._over) : 1, from = this._haulFrom, to = this._haulTo;
        const tx = this._px + (from.x + (to.x - from.x) * p) * k, ty = this._py + (from.y + (to.y - from.y) * p) * k;
        // It turns with its face to you, not its back.
        let turn = wrap(to.yaw - from.yaw);
        if (Math.abs(turn) > 2 && Math.sin(from.yaw + turn / 2) < 0)
            turn -= Math.sign(turn) * TAU;
        this._haulYaw = from.yaw + turn * p;
        // Comes up to it quickly; once it has its paws on the dot they stay there.
        const grip = 1 - Math.exp(-dt * (14 + 600 * this._tug ** 4)), x = this.x, y = this.y;
        this._shift((tx - this.x) * grip, (ty - this.y) * grip, dt);
        this._vx = ease(this._vx, (this.x - x) / dt, 14, dt);
        this._vy = ease(this._vy, (this.y - y) / dt, 14, dt);

        const groundU = Math.hypot(this._vx, this._vy / GROUND) / k;
        const heading = Math.cos(this._yaw) * this._vx + Math.sin(this._yaw) * this._vy / GROUND;
        // Pulled along the other way it digs its heels in.
        this._moving = ease(this._moving, heading < 0 && !this._over ? smooth(4, 40, groundU) : 0, 14, dt);
        this._rush = ease(this._rush, 0, 9, dt);
        this._run = ease(this._run, 0, 9, dt);
        this._chooseGait(dt, 0);
        this._stride -= Math.min(groundU / 46, 3.4) * dt;
        this._stride -= Math.floor(this._stride);
    }

    // Goes along with something, but never in one jump across the screen.
    _shift(dx, dy, dt) {
        const part = Math.min(1, MAX_SPEED * dt / (Math.hypot(dx, dy) || 1));
        this.x += dx * part;
        this.y += dy * part;
    }

    // Where it stands to pull, in cat units from the dot. Never straight in front of or behind it,
    // where you would see little of the effort.
    _haulPlace(side, nx, ny) {
        let x = side * nx, y = side * ny / GROUND;
        const l = Math.hypot(x, y);
        x /= l;
        y /= l;
        if (Math.abs(x) < 0.6) {
            x = 0.6 * (Math.abs(nx) > 0.3 ? Math.sign(x) : this._haulX);
            y = 0.8 * Math.sign(y);
        }
        return {x: x * HAUL_U, y: y * HAUL_U * GROUND, yaw: Math.atan2(-y, -x)};
    }

    // Up on the window, once the dot has been still for a while; back as soon as it is not.
    _findPerch() {
        const k = this._k, home = this._home;
        if (home) {
            if (this._surprises.playing && !this._perch)
                return;
            this._perch ??= {up: false, speed: 1000, flat: home.flat};
            this._perch.x = home.x + home.width / 2;
            this._perch.y = home.y;
            return;
        }
        const window = this._climbs ? this._window : null;
        if (this._still < 0.05) {
            if (this._perch?.up)
                this._hop = 0.001;
            this._perch = null;
            this._perchAt = this._random() < PERCH_ODDS ? PERCH_AFTER[0] + this._random() * (PERCH_AFTER[1] - PERCH_AFTER[0]) : Infinity;
            return;
        }
        const room = 62 * k; // from the corners
        if (this._perch) {
            if (!window || window.width < 2 * room) {
                // The window is gone from under it.
                if (this._perch.up)
                    this._fright();
                this._perch = null;
                this._perchAt = Infinity;
                return;
            }
            this._perch.x = clamp(window.x + this._perch.from, window.x + room, window.x + window.width - room);
            this._perch.y = window.y;
            return;
        }
        if (!window || this._surprises.playing || this._still < this._perchAt || this._still > NAP_AFTER - 2 || window.width < 2 * room ||
            this._walking || this._held || this._silly || this._swat || this._groom || this._petLeft || this._mood === 'busy')
            return;
        let x = clamp(this.x, window.x + room, window.x + window.width - room);
        // Not on top of what you are pointing at.
        const near = this._py > window.y - 130 * k && this._py < window.y + 50 * k;
        if (near && Math.abs(x - this._px) < 80 * k) {
            const left = this._px - 80 * k, right = this._px + 80 * k;
            x = left >= window.x + room ? left : right;
            if (x > window.x + window.width - room)
                return;
        }
        if (Math.hypot(x - this.x, window.y - this.y) > PERCH_REACH_U * k)
            return;
        this._perch = {x, y: window.y, from: x - window.x, up: false};
        this._pats = 0;
    }

    _walk(dt) {
        const k = this._k;
        let [ux, uy] = this._inStandoffs(this._px - this.x, this._py - this.y);
        const gap = Math.hypot(ux, uy);

        // Stay behind a moving dot; face a resting one from wherever we are.
        const speed = Math.hypot(this._pvx, this._pvy);
        const follow = smooth(150, 700, speed);
        const [wx, wy] = this._inStandoffs(this._pvx, this._pvy);
        const ul = gap || 1, wl = Math.hypot(wx, wy) || 1;
        ux = ux / ul * (1 - follow) + wx / wl * follow;
        uy = uy / ul * (1 - follow) + wy / wl * follow;
        this._strollRound(dt, speed);
        if (this._stroll !== null) {
            ux = Math.cos(this._stroll);
            uy = Math.sin(this._stroll);
        }
        const l = Math.hypot(ux, uy);
        if (l < 1e-3) {
            ux = 1;
            uy = 0;
        } else {
            ux /= l;
            uy /= l;
        }

        const near = this._lithe ? LITHE.side : 1;
        const goalX = this._perch ? this._perch.x : this._errand ? this._errand.x : this._px - ux * STANDOFF_U.side * near * k;
        const goalY = this._perch ? this._perch.y : this._errand ? this._errand.y : this._py - uy * (uy > 0 ? STANDOFF_U.toward : STANDOFF_U.away) * near * k;
        const ex = goalX - this.x, ey = goalY - this.y;
        const left = Math.hypot(ex, ey);

        // It stands still to be petted, and small moves near its paws only turn
        // the cat's head; it need not shuffle.
        if (this._perch) {
            const was = this._walking;
            this._walking = !this._perch.up;
            // The last bit is a jump, up on to the edge.
            if (was && !this._hop && !this._perch.leapt && left < 85 * k) {
                this._hop = 0.001;
                this._perch.leapt = true;
            }
            if (left < 2.5 * k && !this._hop)
                this._perch.up = true;
        } else if (this._errand)
            this._walking = left > this._errand.near * k;
        else if (this._petLeft)
            this._walking = false;
        else if (!this._walking && (gap < 0.8 * near || gap > 1.3 * near || this._stroll !== null))
            this._walking = true;
        else if (this._walking && left < 1.5 * k && speed < 40 && this._stroll === null)
            this._walking = false;

        // It has to get up first, and it does not walk on its back.
        const free = (1 - smooth(0, 0.8, this._nap)) * (1 - 0.8 * this._sit) *
            (this._silly ? 0 : 1) * (1 - 0.9 * this._ball) * (this._stretch && gap < 2 ? 0 : 1);
        let vx = 0, vy = 0;
        if (this._walking && left > 0) {
            const v = Math.min(this._perch ? (this._perch.speed ?? PERCH_SPEED_U) * k : this._errand ? this._errand.speed * k : MAX_SPEED, left * (this._lithe && !this._perch && !this._errand ? LITHE.follow : FOLLOW_RATE)) * free;
            vx = ex / left * v;
            vy = ey / left * v;
        }
        // Speeds up like an animal but brakes at once, or it would overrun the dot.
        const grip = Math.hypot(vx, vy) > Math.hypot(this._vx, this._vy) ? this._lithe ? LITHE.off : this._winged ? 7.5 : 12 : this._lithe ? 30 : 50;
        this._vx = ease(this._vx, vx, grip, dt);
        this._vy = ease(this._vy, vy, grip, dt);
        this.x += this._vx * dt;
        this.y += this._vy * dt;

        // Up there it goes where the window goes.
        if (this._perch?.up) {
            this._shift(this._perch.x - this.x, this._perch.y - this.y, dt);
            this._vx = this._vy = 0;
        }

        const groundU = Math.hypot(this._vx, this._vy / GROUND) / k;
        // The last stretch of a gallop is a leap.
        this._sinceHop += dt;
        if (!this._hop && !this._skid && this._walking && this._rush > 0.6 && !this._errand && !this._lithe && this._sinceHop > HOP_COOLDOWN && left > 50 * k && left < 170 * k) {
            // Every other time it brakes instead, a little too late. Wings always brake.
            if (this._skidNext || this._winged)
                this._skid = this._dust = 0.001;
            else
                this._hop = 0.001;
            this._skidNext = !this._skidNext;
            this._sinceHop = 0;
        }
        // Circling and treading happily on the spot move the legs as well.
        const [step, pep] = this._spin ? [1, 2.6] : this._petLeft ? [0.45, 1.4] : this._chasing ? [0.15 + 0.85 * Math.abs(this._chaseSpin) / CHASE.speed, 2.9 * Math.abs(this._chaseSpin) / CHASE.speed] : [0, 0];
        this._moving = ease(this._moving, Math.max(step, smooth(6, 60, groundU)), 14, dt);
        // `rush` is how much of a hurry it is in, `run` how much of a run it looks like.
        this._rush = ease(this._rush, this._spin ? 0.5 : smooth(260, 620, groundU), 9, dt);
        this._run = this._lithe ? ease(this._run, this._spin ? 0.5 : smooth(120, 320, groundU), 6, dt) : this._rush;
        this._chooseGait(dt, groundU);
        // Feet match the ground covered, up to the pace where legs would only blur.
        const strideU = (this._lithe ? 80 : 60) + (this._lithe ? 75 : 90) * this._run + 30 * this._bound * this._run + (22 * this._sneak - 12 * this._weary) * (1 - this._run);
        const heading = Math.cos(this._yaw) * this._vx + Math.sin(this._yaw) * this._vy / GROUND;
        const pace = Math.min(groundU / strideU, this._lithe ? 2.7 : 2.6 + 1.2 * this._run);
        this._stride += (Math.sign(heading) * pace + pep) * dt;
        this._stride -= Math.floor(this._stride);
    }

    // It comes to a halt behind the dot, then walks round the far side of it to sit on the other hand,
    // where it looks back at the way it came. `_stroll` is the direction from the cat to the dot.
    _strollRound(dt, speed) {
        if (!this._lithe || this._perch || this._errand || this._mood || this._held || this._swat || this._silly || this._still < 0.05) {
            this._stroll = null;
            if (this._lithe && this._rush > 0.6 && speed > 400)
                this._mayStroll = true;
            return;
        }
        if (this._stroll === null) {
            if (!this._mayStroll || this._still < LITHE.strollAfter || this._walking && speed > 40)
                return;
            this._mayStroll = false;
            const [ux, uy] = this._inStandoffs(this._px - this.x, this._py - this.y);
            this._stroll = Math.atan2(uy, ux);
            this._strollTo = ux > 0 ? Math.PI - 0.35 : 0.35;
        }
        this._stroll = toward(this._stroll, this._strollTo, LITHE.stroll * dt);
        if (this._stroll === this._strollTo && Math.hypot(this._vx, this._vy) < 60 * this._k)
            this._stroll = null;
    }

    _chooseGait(dt, groundU) {
        this._sincePetted = this._happy ? 0 : this._sincePetted + dt;
        this._sinceWoken = this._nap > 0.5 ? 0 : this._sinceWoken + dt;
        if (!this._walking) {
            this._restedFor += dt;
        } else {
            // There is a reason for most of them; without one, it is a matter of mood.
            if (this._restedFor > NEW_GAIT_AFTER) {
                this._walkStyle = this._sinceWoken < WEARY_FOR ? 'weary'
                    : this._sincePetted < PROUD_FOR ? 'prance'
                        : WALKS[this._between(0, WALKS.length - 1)];
            }
            this._restedFor = 0;
        }
        if (this._walkStyle === 'weary' && this._sinceWoken > WEARY_FOR)
            this._walkStyle = 'plain';

        if (this._rush > 0.5) {
            if (!this._runFor)
                this._runStyle = RUNS[this._between(0, RUNS.length - 1)];
            this._runFor += dt;
            // A long chase goes to its head.
            if (this._runFor > WILD_AFTER)
                this._runStyle = 'wild';
            this._walkStyle = 'plain';
        } else if (this._rush < 0.2) {
            this._runFor = 0;
        }

        const level = (now, on, rate = 5) => ease(now, on ? 1 : 0, rate, dt);
        this._sneak = level(this._sneak, this._walkStyle === 'sneak' && groundU < 230);
        this._prance = level(this._prance, this._walkStyle === 'prance');
        this._weary = level(this._weary, this._walkStyle === 'weary');
        this._trot = ease(this._trot, smooth(130, 240, groundU), 6, dt);
        this._bound = level(this._bound, this._runStyle === 'bound', 8);
        this._wild = level(this._wild, this._runStyle === 'wild' && this._rush > 0.5, 6);
        this._skid = this._silly ? 0 : this._skid && this._skid + dt / SKID_TIME < 1 ? this._skid + dt / SKID_TIME : 0;
    }

    // Its tail is always just out of reach.
    _chaseTail(dt) {
        if (!this._chasing) {
            this._chaseFor = this._chaseSpin = 0;
            this._windUp = ease(this._windUp, 0, 10, dt);
            this._curl = ease(this._curl, 0, 6, dt);
            return;
        }
        if (!this._chaseFor && Math.abs(this._curl) < 0.1)
            this._chaseDir = Math.cos(this._yaw) > 0 ? 1 : -1; // round by the front, where you see its face
        this._chaseFor += dt;
        if (this._chaseFor > CHASE.end) {
            this._chaseFor -= CHASE.end;
            this._chaseDir = -this._chaseDir;
        }
        const t = this._chaseFor, d = this._chaseDir, whirling = t > CHASE.wind && t < CHASE.whirl;
        // It goes in bursts, with a snap at the tail in each.
        const want = whirling ? d * CHASE.speed * (0.8 + 0.2 * Math.sin((t - CHASE.wind) * 11)) : t < CHASE.wind ? -0.9 * d : 0;
        this._chaseSpin = ease(this._chaseSpin, want, whirling ? 5 : 4.5, dt);
        this._windUp = ease(this._windUp, t < CHASE.wind ? 1 : 0, 9, dt);
        this._curl = ease(this._curl, t < CHASE.whirl + 0.35 ? d : 0.35 * d, 7, dt);
    }

    _turn(dt) {
        this._chaseTail(dt);
        const speedU = Math.hypot(this._vx, this._vy / GROUND) / this._k;
        const {x: gx, y: gy} = this._gaze ?? this._watch ?? {x: this._px, y: this._py};
        const dx = gx - this.x, dy = (gy - this.y) / GROUND;
        const look = Math.atan2(dy, dx);
        let want = look;
        if (speedU > 1) {
            // Mix as vectors so opposite directions do not average to a side view.
            const w = smooth(80, 320, speedU), n = Math.hypot(dx, dy) || 1;
            const v = Math.hypot(this._vx, this._vy / GROUND);
            const mx = dx / n * (1 - w) + this._vx / v * w;
            const my = dy / n * (1 - w) + this._vy / GROUND / v * w;
            if (Math.hypot(mx, my) > 0.05)
                want = Math.atan2(my, mx);
        }
        // Being petted it shows you its face.
        if (this._petLeft)
            want = Math.PI / 2 + (Math.cos(look) > 0 ? -0.75 : 0.75);
        // With a drink or a book it sits so that you can see it.
        if (this._treating)
            want = Math.PI / 2 + (Math.cos(this._yaw) > 0 ? -0.62 : 0.62);
        const up = this._perch?.up;
        if (up && !this._gaze)
            want = Math.PI / 2 + (Math.cos(look) > 0 ? -0.7 : 0.7);
        if (this._chasing)
            this._yaw = wrap(this._yaw + this._chaseSpin * dt);
        const off = wrap(want - this._yaw);
        const settled = this._sit > 0.5 && !this._walking && !this._gaze;
        const asleep = this._nap > 0.2 || this._silly || this._stretch || this._chasing || this._hauling;
        // Sitting, it turns its head first and its body only when it must.
        if (!asleep && (!settled || Math.abs(off) > (up ? 0.3 : this._treating ? 0.08 : 0.75)))
            this._turning = true;
        else if (asleep || Math.abs(off) < 0.05)
            this._turning = false;
        if (this._turning) {
            if (this._lithe) {
                // It winds into a turn and out of it.
                const w = settled ? 8 : 15;
                this._yawV = clamp(this._yawV + (w * w * off - 1.9 * w * this._yawV) * Math.min(dt, 0.03), -12, 12);
                this._yaw += this._yawV * dt;
            } else {
                this._yaw += clamp(off * (1 - Math.exp(-(settled ? 5 : 11) * dt)), -13 * dt, 13 * dt);
            }
            this._yaw = wrap(this._yaw);
        } else {
            this._yawV = 0;
        }

        if (this._hauling)
            this._yaw = wrap(this._yaw + clamp(wrap(this._haulYaw - this._yaw) * (1 - Math.exp(-(this._over ? 40 : 16) * dt)), -14 * dt, 14 * dt));

        if (this._spin) {
            // Gets going, keeps going, and lets go at the end.
            const p = this._spin, ramp = 0.15;
            const done = (p < ramp ? p * p / (2 * ramp) : p > 1 - ramp ? 1 - ramp - (1 - p) ** 2 / (2 * ramp) : p - ramp / 2) / (1 - ramp);
            this._yaw = wrap(this._spinFrom + this._spinBy * done);
        }

        const awake = 1 - this._nap, busy = this._groom || this._yawn || this._petLeft || this._roll;
        const turn = this._chasing ? this._curl : this._spin ? 0.9
            : this._shakeOff ? Math.sin(this._shakeOff * TAU * 3.5) * (1 - this._shakeOff)
            : busy || this._treating ? 0
            : clamp(wrap(look - this._yaw) / 0.87 + this._glance, -1, 1) * awake;
        this._headYaw = ease(this._headYaw, turn, this._shakeOff ? 30 : 9, dt);
        const down = this._treating ? this._treatKind === 'read' ? 0.95 : 0.1 + 0.8 * this._sipping : this._tired ? 0.8 : this._yawn || this._petLeft ? -0.5 : (this._sit > 0.5 ? 0.55 : 0.25) * (1 - this._run) * awake;
        this._headPitch = ease(this._headPitch, -down, 6, dt);
    }

    _oneShots(dt) {
        const advance = (v, time) => {
            if (!v)
                return 0;
            v += dt / time;
            return v >= 1 ? 0 : v;
        };
        this._burst = advance(this._burst, BURST_TIME);
        this._dust = advance(this._dust, DUST_TIME);
        // Asleep it has to surface first; the swat waits at its first frame.
        if (this._swat && this._nap < 0.4) {
            const before = this._swat;
            this._swat = advance(this._swat, this._slamming ? SLAM_TIME : this._frenzy ? FRENZY_SWAT_TIME
                : this._slamNext ? SWAT_TIME / 2.2 : this._lithe || this._winged ? BIG_SWAT_TIME : SWAT_TIME);
            // Its whole weight comes down with the paw.
            if (this._lithe && before <= SWAT_HIT && this._swat > SWAT_HIT && !this._patting)
                this._soft.squish.v += 2;
            if (before <= SWAT_HIT && this._swat > SWAT_HIT && !this._patting && !this._walking && !this._silly && this._clicks.length)
                this._onSound('pat');
            if (before <= SWAT_HIT && this._swat > SWAT_HIT && !this._hauling && !this._walking && !this._silly && (this._clicks.length || this._patting)) {
                if (this._patting) {
                    this._wobble = 0.3; // only a nudge
                    this._nudge = 0.001;
                } else if (this._missing) {
                    this._puzzled = PUZZLED_TIME;
                    this._say('?');
                } else {
                    this._burst = this._wobble = 0.001;
                }
                if (this._slamming) {
                    this._dust = 0.001;
                    this._say(SLAM_WORDS[this._between(0, SLAM_WORDS.length - 1)]);
                }
            }
            if (this._held && !this._grabbed && !this._slamNext && !this._frenzy && !this._walking && before <= SWAT_HIT && this._swat > SWAT_HIT)
                this._swat = SWAT_HIT;
            if (!this._swat) {
                this._slamming = this._missing = this._patting = false;
                if (this._frenzy && !this._walking && !this._silly) {
                    this._swatSide = this._nextPaw;
                    this._swat = 0.01;
                } else if (this._slamNext && !this._walking && !this._silly) {
                    this._slamming = true;
                    this._swat = 0.01;
                }
                this._slamNext = false;
            }
            // You keep clicking? Then the other paw waits in the air for the next one.
            this._clicks = this._clicks.filter(t => this._t - t < READY_WINDOW);
            if (!this._swat && this._clicks.length >= READY_CLICKS && !this._walking && !this._silly && !this._tired) {
                this._swatSide = this._nextPaw;
                this._ready = READY_TIME;
            }
        }
        this._joke(dt, advance);
        const settled = !this._walking && !this._silly && !this._petLeft && this._nap === 0;
        // Over a link the paw offers to press it.
        const offer = this._mood === 'link' && this._moodAge > MOOD_DELAY && this._still < OFFER_TIME && settled && !this._swat && !this._perch && !this._surprises.playing;
        this._ready = settled ? Math.max(0, this._ready - dt) : 0;
        this._lift = toward(this._lift, offer || this._ready ? 1 : 0, dt * 7);
        // On a window's edge it stretches towards it, as if it did the pulling.
        const pull = this._mood === 'resize' && this._moodAge > MOOD_DELAY && this._still < REACH_TIME && settled && !this._hauling && !this._perch && !this._surprises.playing;
        this._reach = toward(this._reach, pull ? 1 : 0, dt * (pull ? 3.5 : 6));

        const hopping = this._hop;
        this._hop = this._silly ? 0 : advance(this._hop, HOP_TIME);
        if (hopping && !this._hop && !this._silly)
            this._dust = 0.001;

        if (this._spin) {
            this._spin = advance(this._spin, SPIN_TIME);
            if (!this._spin) {
                this._roll = 0.001;
                this._dizzyLeft = DIZZY_TIME;
            }
        }
        const rolling = this._roll;
        this._roll = advance(this._roll, ROLL_TIME);
        if (this._dizzyLeft && this._roll >= 0.5) {
            this._roll = 0.5;
            this._dizzyLeft = Math.max(0, this._dizzyLeft - dt);
        }
        if (rolling && !this._roll)
            this._shakeOff = 0.001;
        this._shakeOff = advance(this._shakeOff, SHAKE_OFF_TIME);
        const reeling = this._spin > 0.5 || this._roll;
        this._dizzy = toward(this._dizzy, reeling ? 1 : 0, dt * (reeling ? 5 : 2.2));

        this._meow = advance(this._meow, MEOW_TIME);
        // If the dot runs off, cut the stretch short and give chase.
        this._stretch = this._nap > 0.3 ? this._stretch
            : advance(this._stretch, this._walking ? STRETCH_TIME / 3 : STRETCH_TIME);
    }

    // What the clicks have set going besides the swat itself.
    _joke(dt, advance) {
        this._word.age = advance(this._word.age, this._wordTime);
        this._wobble = advance(this._wobble, WOBBLE_TIME);
        this._nudge = advance(this._nudge, NUDGE_TIME);
        const jumping = this._jump;
        this._jump = this._silly ? 0 : advance(this._jump, JUMP_TIME);
        if (jumping && !this._jump && !this._silly)
            this._dust = 0.001;

        // Clicking like mad is contagious, and tiring.
        if (this._frenzy) {
            this._frenzied += dt;
            this._frenzy = this._walking || this._silly ? 0 : Math.max(0, this._frenzy - dt);
            if (!this._frenzy) {
                if (this._frenzied > TIRED_AFTER && !this._walking && !this._silly) {
                    this._tired = TIRED_TIME;
                    this._ready = 0;
                }
                this._frenzied = 0;
            }
        }
        this._tired = this._walking || this._silly ? 0 : Math.max(0, this._tired - dt);

        // Hold the button and it holds the dot, with both paws and a wiggle.
        this._heldFor = this._held && !this._walking && !this._silly && this._swat === SWAT_HIT ? this._heldFor + dt : 0;
        this._pinned = this._joking && this._heldFor > PIN_AFTER;

        this._puzzled = this._walking || this._silly ? 0 : Math.max(0, this._puzzled - dt);
        this._grumpy = Math.max(0, this._grumpy - dt);
        const angry = this._frenzy || this._grumpy || this._slamming;
        this._angry = toward(this._angry, angry ? 1 : 0, dt * (angry ? 9 : 4));
        this._tilt = toward(this._tilt, this._puzzled ? 1 : 0, dt * 6);
        // Never while a single paw is on its way, or the other would pop into place.
        if (this._slamming || !this._swat)
            this._both = this._slamming ? 1 : 0;
        else
            this._both = toward(this._both, this._pinned ? 1 : 0, dt * 7);
        this._miss = this._missing ? 1 : 0;
    }

    /** What it does of its own accord: enjoy, stalk, wash and yawn. */
    _play(dt) {
        // While something loads, it chases its tail for a bit, or has a drink, or reads.
        this._moodAge += dt;
        const doing = this._waits[this._waitNext];
        const waiting = !this._surprises.playing && this._mood === 'busy' && this._moodAge > CHASE_DELAY &&
            !this._walking && !this._silly && !this._petLeft && !this._stretch && !this._held && !this._nap && !this._ball;
        this._chasing = this._ownTail || waiting && doing === 'tail' && this._moodAge < CHASE_DELAY + CHASE_TIME;
        const strike = this._strike > 0.8 && this._strikeTreat && !this._walking && !this._perch;
        this._treating = strike || waiting && doing !== 'tail' && this._moodAge < TREAT_TIME && !this._perch && !this._swat;
        if (this._treating && !this._treat) {
            this._treatKind = strike ? 'sip' : doing;
            this._treatAge = 0;
        }
        const out = this._treating && this._treatKind === (strike ? 'sip' : doing) && this._sit > 0.8;
        this._treat = toward(this._treat, out ? 1 : 0, dt * (out ? 3.5 : 6));
        this._treatAge += dt;

        if (this._petLeft) {
            if (this._happy === 0)
                this._onSound('purr');
            this._petLeft = Math.max(0, this._petLeft - dt);
        }
        this._proud = Math.max(0, this._proud - dt);
        const happy = this._petLeft || this._proud;
        this._happy = toward(this._happy, happy ? 1 : 0, dt * (happy ? 5 : 3));

        // A dot that keeps twitching just out of reach is prey.
        const free = !this._walking && !this._silly && !this._petLeft && !this._stretch && !this._held && !this._nap;
        this._fuss = free && this._still < 0.25 ? this._fuss + dt : 0;
        this._sinceStalk += dt;
        if (this._fuss > STALK_AFTER && this._sinceStalk > STALK_COOLDOWN && !this._swat && !this._lift && !this._mood && !this._surprises.playing) {
            this._stalk = STALK_TIME;
            this._sinceStalk = 0;
        }
        if (this._stalk) {
            this._stalk = free ? Math.max(0, this._stalk - dt) : 0;
            if (free && !this._stalk && !this._swat)
                this._swat = 0.01;
        }
        this._crouch = toward(this._crouch, this._stalk || this._pinned || this._prowl ? 1 : 0, dt * (this._stalk || this._pinned || this._prowl ? 4 : 6));

        // Left alone, it washes its face, and yawns before it lies down.
        const idle = this._sit === 1 && !this._nap && free && !this._surprises.playing && !this._treating;
        if (!idle || this._still < SIT_AFTER) {
            this._groom = this._yawn = this._pats = 0;
            this._nextGroom = Math.max(2.4, this._still + 2) + this._random() * 1.2;
            this._toy = this._random() < PLAY_ODDS;
        } else {
            // It toys with the dot first, if it is in the mood and you are not writing.
            if (this._toy && !this._mood && !this._perch && this._still > this._nextGroom && this._still < LOAF_AFTER - 2) {
                this._toy = false;
                this._pats = this._between(...PATS);
                this._patWait = 0;
                this._nextGroom = this._still + this._pats * (SWAT_TIME + PAT_GAP) + 0.3;
            }
            if (this._pats && !this._swat && (this._patWait -= dt) <= 0) {
                this._pats--;
                this._patWait = PAT_GAP;
                this._swatSide = this._nextPaw;
                this._swat = 0.01;
                this._patting = true;
            }
            if (this._groom) {
                this._groom = Math.min(1, this._groom + dt / GROOM_TIME) % 1;
            } else if (this._still > this._nextGroom && this._still < NAP_AFTER - GROOM_TIME - YAWN_TIME) {
                this._groom = 0.001;
                this._nextGroom = Infinity;
                this._swatSide = this._random() < 0.5 ? 1 : -1;
            }
            const yawnFrom = NAP_AFTER - YAWN_TIME;
            this._yawn = this._still > yawnFrom && this._still < NAP_AFTER ? (this._still - yawnFrom) / YAWN_TIME : 0;
        }
    }

    _settle(dt) {
        const acting = this._silly || this._ball || this._stretch || this._petLeft || this._stalk || this._chasing || this._reach || this._pinned || this._hauling || this._alert;
        const rest = !this._walking && !acting;
        const sit = rest && (this._tired > 0 || this._treating) || rest && this._still > (this._mood === 'text' ? SIT_AFTER / 2 : SIT_AFTER) && !this._shakeOff || this._sit > 0.5 && rest;
        const nap = sit && this._still > NAP_AFTER && !this._held && !this._treating;
        const loaf = this._nap > 0 || sit && this._sit === 1 && this._still > LOAF_AFTER && !this._groom && !this._held && !this._treating;
        this._loaf = toward(this._loaf, loaf ? 1 : 0, dt * (loaf ? 1.6 : 6));
        this._sit = toward(this._sit, sit || this._nap > 0.3 ? 1 : 0, dt * (sit ? 2.4 : 6.5));
        this._dangle = toward(this._dangle, this._perch?.up && !this._perch.flat && this._sit > 0.5 ? 1 : 0, dt * (this._perch ? 2.5 : 7));
        const before = this._nap;
        if (!nap || this._sit === 1)
            this._nap = toward(this._nap, nap ? 1 : 0, dt * (nap ? 0.85 : 6));
        if (before < 0.6 && this._nap >= 0.6)
            this._onSound('purr');
        if (this._nap === 1)
            this._slept += dt;
        this._snoring = toward(this._snoring, this._slept > 0 ? 1 : 0, dt * (this._slept > 0 ? 1 : 5));
    }

    _fidget(dt) {
        this._nextBlink -= dt;
        if (this._nextBlink < -BLINK_TIME)
            this._nextBlink = 1.6 + this._random() * 4;
        const blink = this._nextBlink < 0 ? Math.sin(Math.PI * -this._nextBlink / BLINK_TIME) : 0;
        this._blink = Math.max(clamp(blink, 0, 1), smooth(0, 0.55, this._nap), smooth(0.2, 0.45, this._yawn) * (1 - smooth(0.75, 1, this._yawn)));

        const idle = this._sit === 1 && !this._nap && !this._groom && !this._yawn;
        this._nextGlance -= dt;
        if (this._nextGlance < 0) {
            this._glance = idle && this._random() < 0.5 ? this._random() * 1.6 - 0.8 : 0;
            this._nextGlance = this._glance ? 0.7 + this._random() : 2 + this._random() * 3;
        } else if (!idle) {
            this._glance = 0;
        }

        const ears = this._silly || this._jump || this._angry || this._tired || this._swat || this._yawn ? -0.5 : this._stalk ? 1 : this._run > 0.5 ? -0.6 : this._walking || this._lift || this._reach ? 0.6 : 0.2;
        this._ears = ease(this._ears, ears * (1 - this._nap), 10, dt);
        this._tail = ease(this._tail, this._glance ? 0.8 : this._swat ? 1 : this._stalk ? Math.sin(this._t * 6) : 0, 5, dt);
    }

    /** The pose tools/RIG_CONTRACT.md describes. */
    get pose() {
        return {
            yaw: this._yaw,
            t: this._t,
            stride: this._stride,
            moving: this._moving,
            run: this._run,
            sit: this._sit,
            nap: this._nap,
            loaf: this._loaf,
            swat: this._nap < 0.4 ? this._swat || this._readyPaw : 0,
            swatSide: this._swatSide,
            roll: this._roll,
            stretch: this._nap < 0.3 ? this._stretch || REACH_POSE * this._reach : 0,
            reach: this._reach,
            sneak: this._sneak,
            prance: this._prance,
            weary: this._weary,
            trot: this._trot,
            bound: this._bound,
            wild: this._wild,
            skid: this._skid,
            both: this._both,
            miss: this._miss,
            jump: this._jump,
            angry: this._angry,
            tilt: this._tilt,
            hop: this._hop || this._over,
            tug: smooth(0, 1, this._tug),
            dangle: smooth(0, 1, this._dangle),
            crouch: Math.max(this._crouch, 0.8 * this._windUp, this._winged ? this._ball : 0),
            groom: this._groom,
            happy: this._happy,
            dizzy: this._dizzy,
            mouth: Math.max(this._meow ? Math.sin(Math.PI * Math.sqrt(this._meow)) : 0,
                this._yawn ? Math.sin(Math.PI * this._yawn) : 0,
                this.tired * (0.45 + 0.35 * Math.sin(this._t * 15))),
            blink: Math.max(this._blink, 0.85 * this._sipping, this._treatKind === 'read' ? 0.32 * this._treat : 0),
            ears: this._ears,
            headYaw: this._headYaw,
            headPitch: this._headPitch,
            tail: this._tail,
            lean: clamp(this._soft.lean.at, -1, 1),
            bend: clamp(this._soft.bend.at, -1, 1),
            curl: this._curl,
            sip: this._treatKind === 'sip' ? this._treat : 0,
            read: this._treatKind === 'read' ? this._treat : 0,
            treatAge: this._treatAge,
            ball: this._ball,
            over: this._ballAt,
            squish: clamp(this._soft.squish.at, -0.25, 0.25),
            aloft: this._aloft,
            fly: this._fly,
            flap: this._flap,
            glide: this._glide,
            ...this._act?.pose,
        };
    }

    // The other one each time. Half turned, a supple cat takes the one you can see when it is up.
    get _nextPaw() {
        const seen = -Math.sin(this._yaw) * Math.cos(this._yaw);
        return this._lithe && Math.abs(seen) > 0.3 ? Math.sign(seen) : -this._swatSide;
    }

    /** The raised paw: up quickly, held, and down again if no click comes. */
    get _readyPaw() {
        return READY_POSE * smooth(0, 1, this._lift);
    }

    /** 0..1 progress of the lines round the dot when a paw lands on it; 0 = none. */
    get burst() {
        return this._burst;
    }

    /** 0..1, how out of breath it is. */
    get tired() {
        return smooth(0, 0.4, this._tired) * smooth(0, 0.3, TIRED_TIME - this._tired);
    }

    /** What it "says": {text, age}, with age 0 when there is nothing. */
    get word() {
        return this._word;
    }

    /** How flat the dot is, from being hit or held: 0 = round, negative = stretched upwards. */
    get squash() {
        const w = this._wobble;
        return (w ? 0.42 * (1 - w) ** 2 * Math.cos(w * 21) : 0) + 0.3 * (this._pinned || this._act?.flat ? 1 : 0);
    }

    /** 0..1 progress of the little lines round a dot it has patted, 0 = none. */
    get nudge() {
        return this._nudge;
    }

    /** 0..1 progress of the dust from landing a leap; 0 = none. */
    get dust() {
        return this._dust;
    }

    /** 0..1, how visible the floating Zs are. */
    get snoring() {
        return this._snoring;
    }
}
