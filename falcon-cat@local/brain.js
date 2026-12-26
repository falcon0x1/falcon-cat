// The cat's behaviour. Pure logic: it knows where the laser dot is and what was
// clicked, and answers with a position and a pose. Nothing here touches the shell,
// so tools/test-brain.js can run it on its own.
//
// Distances are stage pixels unless a name ends in U ("cat units": 100 = its height).

const TAU = Math.PI * 2;
const GROUND = 0.55; // how much the camera foreshortens depth on the ground

// Where the cat likes to stand relative to the dot, so that it never covers what
// you are pointing at. Walking away from you its whole body is above its feet on
// screen, so it needs the most room there.
export const STANDOFF_U = {side: 78, toward: 44, away: 122};

const SIT_AFTER = 1.1;       // seconds without moving
const NAP_AFTER = 9;
const DORMANT_AFTER = 45;    // seconds asleep before the picture freezes, to save power
const STRETCH_IF_SLEPT = 5;
const FOLLOW_RATE = 8.5;     // 1/s, how eagerly it closes the gap
const MAX_SPEED = 5600;      // px/s
const MAX_POINTER_SPEED = 3000;
const SWAT_TIME = 0.36, ROLL_TIME = 1.7, STRETCH_TIME = 1.4, MEOW_TIME = 0.55, BLINK_TIME = 0.17;
const SWAT_HIT = 0.4;        // the paw is on the ground here; it stays while the button is held
const SHAKE_TURNS = 5, SHAKE_WINDOW = 1.0, SHAKE_MIN_PX = 30, SHAKE_COOLDOWN = 4;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (lo, hi, v) => {
    const x = clamp((v - lo) / (hi - lo), 0, 1);
    return x * x * (3 - 2 * x);
};
const wrap = a => a - TAU * Math.round(a / TAU);
const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
const toward = (from, to, step) => from < to ? Math.min(to, from + step) : Math.max(to, from - step);

export class CatBrain {
    /**
     * @param {object} params
     * @param {number} params.size - standing height in pixels
     * @param {Function} [params.onSound] - called with 'meow', 'purr' or 'chirp'
     * @param {Function} [params.random] - replaceable for tests
     */
    constructor({size, onSound = () => {}, random = Math.random}) {
        this._onSound = onSound;
        this._random = random;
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
        this._sit = this._nap = this._moving = this._run = 0;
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
    }

    /** Fully asleep for so long that nothing needs redrawing. */
    get dormant() {
        return this._slept > DORMANT_AFTER;
    }

    /** How often the picture is worth updating. Infinity = every display frame. */
    get fps() {
        if (this.dormant)
            return 0;
        if (this._nap > 0.98)
            return 15;
        const busy = this._walking || this._moving > 0.01 || this._still < 0.4 ||
            this._swat || this._roll || this._stretch || this._meow;
        return busy ? Infinity : 30;
    }

    press() {
        this._held = true;
        this._still = this._slept = 0;
        // A quick second click swats with the other paw.
        if (!this._swat || this._swat > 0.55) {
            this._swatSide = -this._swatSide;
            this._swat = 0.01;
        }
    }

    release() {
        this._held = false;
    }

    meow() {
        this._disturb();
        if (this._meow)
            return;
        this._meow = 0.001;
        this._onSound('meow');
    }

    _disturb() {
        this._still = 0;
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
        // After a stall (or a dormant spell) carry on from where we were.
        dt = clamp(dt, 0.001, 0.05);
        this._t += dt;
        this._sensePointer(dt, px, py);
        this._walk(dt);
        this._turn(dt);
        this._oneShots(dt);
        this._settle(dt);
        this._fidget(dt);
    }

    _sensePointer(dt, px, py) {
        const dx = px - this._px, dy = py - this._py;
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

        // Shaking the dot from side to side drives the cat silly: it rolls over.
        if ((px - this._extremeX) * this._shakeDir >= 0) {
            this._extremeX = px;
        } else if (Math.abs(px - this._extremeX) > SHAKE_MIN_PX) {
            this._extremeX = px;
            this._shakeDir *= -1;
            this._turns.push(this._t);
        }
        while (this._turns.length && this._t - this._turns[0] > SHAKE_WINDOW)
            this._turns.shift();
        if (this._turns.length >= SHAKE_TURNS && this._t - this._lastShake > SHAKE_COOLDOWN) {
            this._lastShake = this._t;
            this._turns.length = 0;
            this._roll = 0.001;
        }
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
        const l = Math.hypot(ux, uy);
        if (l < 1e-3) {
            ux = 1;
            uy = 0;
        } else {
            ux /= l;
            uy /= l;
        }

        const goalX = this._px - ux * STANDOFF_U.side * k;
        const goalY = this._py - uy * (uy > 0 ? STANDOFF_U.toward : STANDOFF_U.away) * k;
        const ex = goalX - this.x, ey = goalY - this.y;
        const left = Math.hypot(ex, ey);

        // Small moves near its paws only turn the cat's head; it need not shuffle.
        if (!this._walking && (gap < 0.8 || gap > 1.3))
            this._walking = true;
        else if (this._walking && left < 1.5 * k && speed < 40)
            this._walking = false;

        // It has to get up first, and it does not walk on its back.
        const free = (1 - smooth(0, 0.8, this._nap)) * (1 - 0.8 * this._sit) *
            (this._roll ? 0 : 1) * (this._stretch && gap < 2 ? 0 : 1);
        let vx = 0, vy = 0;
        if (this._walking && left > 0) {
            const v = Math.min(MAX_SPEED, left * FOLLOW_RATE) * free;
            vx = ex / left * v;
            vy = ey / left * v;
        }
        // Speeds up like an animal but brakes at once, or it would overrun the dot.
        const grip = Math.hypot(vx, vy) > Math.hypot(this._vx, this._vy) ? 12 : 50;
        this._vx = ease(this._vx, vx, grip, dt);
        this._vy = ease(this._vy, vy, grip, dt);
        this.x += this._vx * dt;
        this.y += this._vy * dt;

        const groundU = Math.hypot(this._vx, this._vy / GROUND) / k;
        this._moving = ease(this._moving, smooth(6, 60, groundU), 14, dt);
        this._run = ease(this._run, smooth(260, 620, groundU), 9, dt);
        // Feet match the ground covered, up to the pace where legs would only blur.
        const strideU = 60 + 90 * this._run;
        const heading = Math.cos(this._yaw) * this._vx + Math.sin(this._yaw) * this._vy / GROUND;
        const pace = Math.min(groundU / strideU, 2.6 + 1.2 * this._run);
        this._stride += Math.sign(heading) * pace * dt;
        this._stride -= Math.floor(this._stride);
    }

    _turn(dt) {
        const speedU = Math.hypot(this._vx, this._vy / GROUND) / this._k;
        const dx = this._px - this.x, dy = (this._py - this.y) / GROUND;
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
        const off = wrap(want - this._yaw);
        const settled = this._sit > 0.5 && !this._walking;
        const asleep = this._nap > 0.2 || this._roll || this._stretch;
        // Sitting, it turns its head first and its body only when it must.
        if (!asleep && (!settled || Math.abs(off) > 0.75))
            this._turning = true;
        else if (asleep || Math.abs(off) < 0.05)
            this._turning = false;
        if (this._turning) {
            const rate = settled ? 5 : 11;
            this._yaw += clamp(off * (1 - Math.exp(-rate * dt)), -13 * dt, 13 * dt);
            this._yaw = wrap(this._yaw);
        }

        const awake = 1 - this._nap;
        const turn = clamp(wrap(look - this._yaw) / 0.87 + this._glance, -1, 1) * awake;
        this._headYaw = ease(this._headYaw, turn * (this._roll ? 0 : 1), 9, dt);
        const down = (this._sit > 0.5 ? 0.55 : 0.25) * (1 - this._run) * awake;
        this._headPitch = ease(this._headPitch, -down, 6, dt);
    }

    _oneShots(dt) {
        const advance = (v, time) => {
            if (!v)
                return 0;
            v += dt / time;
            return v >= 1 ? 0 : v;
        };
        // Asleep it has to surface first; the swat waits at its first frame.
        if (this._swat && this._nap < 0.4) {
            const before = this._swat;
            this._swat = advance(this._swat, SWAT_TIME);
            if (this._held && !this._walking && before <= SWAT_HIT && this._swat > SWAT_HIT)
                this._swat = SWAT_HIT;
        }
        this._roll = advance(this._roll, ROLL_TIME);
        this._meow = advance(this._meow, MEOW_TIME);
        // If the dot runs off, cut the stretch short and give chase.
        this._stretch = this._nap > 0.3 ? this._stretch
            : advance(this._stretch, this._walking ? STRETCH_TIME / 3 : STRETCH_TIME);
    }

    _settle(dt) {
        const acting = this._roll || this._stretch;
        const rest = !this._walking && !acting;
        const sit = rest && this._still > SIT_AFTER || this._sit > 0.5 && rest;
        const nap = sit && this._still > NAP_AFTER && !this._held;
        this._sit = toward(this._sit, sit || this._nap > 0.3 ? 1 : 0, dt * (sit ? 2.4 : 6.5));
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
        this._blink = Math.max(clamp(blink, 0, 1), smooth(0, 0.55, this._nap));

        const idle = this._sit === 1 && !this._nap;
        this._nextGlance -= dt;
        if (this._nextGlance < 0) {
            this._glance = idle && this._random() < 0.5 ? this._random() * 1.6 - 0.8 : 0;
            this._nextGlance = this._glance ? 0.7 + this._random() : 2 + this._random() * 3;
        } else if (!idle) {
            this._glance = 0;
        }

        const ears = this._roll || this._swat ? -0.5 : this._run > 0.5 ? -0.6 : this._walking ? 0.6 : 0.2;
        this._ears = ease(this._ears, ears * (1 - this._nap), 10, dt);
        this._tail = ease(this._tail, this._glance ? 0.8 : this._swat ? 1 : 0, 5, dt);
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
            swat: this._nap < 0.4 ? this._swat : 0,
            swatSide: this._swatSide,
            roll: this._roll,
            stretch: this._nap < 0.3 ? this._stretch : 0,
            mouth: this._meow ? Math.sin(Math.PI * Math.sqrt(this._meow)) : 0,
            blink: this._blink,
            ears: this._ears,
            headYaw: this._headYaw,
            headPitch: this._headPitch,
            tail: this._tail,
        };
    }

    /** 0..1, how visible the floating Zs are. */
    get snoring() {
        return this._snoring;
    }
}
