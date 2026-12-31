// Knows how long you have been at it, from nothing but how long ago you last touched anything.
// It is all in memory: nothing is written down, and it cannot tell what you were doing.

export const BREAKS = Object.freeze([
    {id: 'off', name: 'Never', after: Infinity},
    {id: '30', name: '30', after: 30},
    {id: '50', name: '50', after: 50},
    {id: '90', name: '90 min', after: 90},
]);

const AWAY = 5 * 60;             // s without a touch that count as a break
const PATIENCE = [120, 270];     // s it takes you to be reading, at least and at most
const LULL = 3;                  // s: it does not break in while you are in full swing...
const OVERDUE = 5 * 60;          // ...unless you never stop
const AGAIN = 10 * 60;           // s until it asks once more
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** "50 min", "1 h 20 min" */
export const spell = minutes => minutes < 60 ? `${minutes} min` : minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} h`;

export class WorkClock {
    /** @param {string} id - from BREAKS */
    constructor(id) {
        this.set(id);
        this._reading = 45;      // s, how long you usually stop to read
        this._start();
    }

    set(id) {
        this._after = 60 * (BREAKS.find(b => b.id === id) ?? BREAKS[0]).after;
        this._asked = 0;
    }

    /** Seconds of work since your last break. */
    get worked() {
        return this._worked;
    }

    get away() {
        return this._away;
    }

    _start() {
        this._worked = this._pause = this._asked = 0;
        this._away = false;
    }

    /**
     * Look at the clock, every few seconds.
     *
     * @param {number} idle - s since you last touched the mouse or the keyboard
     * @param {number} dt - s since the last look; much more than that means that the computer slept
     * @param {boolean} [film] - something fills the screen: no moment to speak
     * @returns {string|null} 'ask': time for a break, 'back': you are back from one you had earned
     */
    look(idle, dt, film = false) {
        dt = Math.max(0, dt); // somebody may set the clock back
        if (idle >= AWAY || dt >= AWAY) {
            this._earned = this._earned || this._worked >= Math.min(this._after, 25 * 60);
            this._start();
            this._away = idle >= AWAY;
            return this._away ? null : this._back();
        }
        if (this._away) {
            this._away = false;
            return this._back();
        }
        if (idle >= dt) {
            // Reading, or gone? Only what you do next will tell.
            this._pause += dt;
            if (idle < LULL)
                return null;
        } else {
            if (this._pause <= clamp(3 * this._reading, ...PATIENCE))
                this._worked += this._pause;
            if (this._pause > 15)
                this._reading += 0.2 * (this._pause - this._reading);
            this._pause = 0;
            this._worked += dt;
        }
        const due = Math.max(this._after, this._asked ? this._asked + AGAIN : 0);
        return !film && this._worked >= due && (idle >= LULL && idle < 60 || this._worked >= due + OVERDUE) ? 'ask' : null;
    }

    /** It did ask, so not again for a while. */
    asked() {
        this._asked = this._worked;
    }

    _back() {
        const earned = this._earned;
        this._earned = false;
        return earned ? 'back' : null;
    }
}
