// The ways it looks after you: when to say what. Pure logic, and all of it in memory: it writes nothing down.
import {WorkClock, spell} from './breaks.js';

export const BEDTIMES = Object.freeze([
    {id: 'off', name: 'Never', hour: null},
    {id: '23', name: '11 pm', hour: 23},
    {id: '0', name: '12 am', hour: 24},
    {id: '1', name: '1 am', hour: 25},
]);

export const FOCUS = Object.freeze([
    {id: 'off', name: 'Off', minutes: 0},
    {id: '25', name: '25', minutes: 25},
    {id: '50', name: '50 min', minutes: 50},
]);

const MORNING = 5;                  // h: a night ends then
const EYES = 20 * 60, AWAY_FOR = 20; // s of screen, then as long as this at something far away
const WATER = 60 * 60, BED_AGAIN = 20 * 60;
const APART = 2 * 60;               // s between two different wishes
const LOW = [20, 10, 5];            // % of the battery
const LULL = 2, PATIENCE = 2 * 60;  // s: it waits for a moment when you pause, but not for ever

export class Care {
    constructor() {
        this._clock = new WorkClock('off');
        this._wants = {};
        this._eyes = this._water = this._focus = this._rest = 0;
        this._quiet = this._bed = 0;
        this._over = false;         // the focus time is, and it has not said so yet
        this._warned = 101;         // %, the last warning about the battery
    }

    /** @param {{breaks: string, eyes: boolean, water: boolean, bedtime: string, battery: boolean}} wants */
    configure(wants) {
        if (wants.breaks !== this._wants.breaks)
            this._clock.set(wants.breaks);
        if (wants.eyes !== this._wants.eyes)
            this._eyes = this._rest = 0;
        if (wants.water !== this._wants.water)
            this._water = 0;
        if (wants.bedtime !== this._wants.bedtime)
            this._bed = 0;
        this._wants = {...wants};
    }

    /** Work in peace for so many minutes: no surprises and no wishes. 0 = no longer. */
    focus(minutes) {
        this._focus = this._focusFor = 60 * minutes;
        this._over = false;
        this._rest = 0; // nor a thank you
    }

    get focusing() {
        return this._focus > 0;
    }

    get away() {
        return this._clock.away;
    }

    get worked() {
        return this._clock.worked;
    }

    /**
     * Every few seconds: is there something to say?
     *
     * @param {number} idle - s since you last touched the mouse or the keyboard
     * @param {number} dt - s since the last look
     * @param {{film: boolean, now: Date, battery: {level: number, charging: boolean}|null}} world
     * @returns {{kind: string, lines: string[], treat: string|null}|null} pass its kind to said() once it is said
     */
    look(idle, dt, {film = false, now = new Date(), battery = null} = {}) {
        dt = Math.max(0, dt);
        const wish = (kind, lines, treat = null) => ({kind, lines, treat});
        const work = this._clock.look(idle, dt, film || this.focusing);
        if (this._clock.away || dt > 300)
            this._eyes = this._rest = 0;
        else {
            this._eyes += dt;
            this._water += dt;
        }
        this._quiet = Math.max(0, this._quiet - dt);
        this._bed = Math.max(0, this._bed - dt);
        if (this._focus > 0 && (this._focus -= dt) <= 0) {
            this._focus = 0;
            this._over = true;
        }

        // The battery does not wait.
        if (!battery || battery.charging)
            this._warned = 101;
        else if (this._wants.battery && LOW.some(l => battery.level <= l && this._warned > l))
            return wish('battery', ['Hungry!', `${Math.round(battery.level)}% left`]);
        if (this._over && !film)
            return wish('focus', [`${spell(Math.round(this._focusFor / 60))} done!`, 'Break?'], 'sip');
        if (this._rest && (this._rest -= dt) <= 0) {
            this._rest = 0;
            return wish('rested', ['Thanks!']);
        }
        if (work === 'back')
            return wish('back', ['Hi!']);
        if (work === 'ask')
            return wish('break', [`${spell(Math.round(this._clock.worked / 60))}!`, 'Break?'], 'sip');
        if (film || this.focusing || this._quiet || this._clock.away)
            return null;
        const {hour} = BEDTIMES.find(b => b.id === this._wants.bedtime) ?? BEDTIMES[0], at = now.getHours() + (now.getHours() < MORNING ? 24 : 0);
        const due = (spent, after) => spent >= after && (idle >= LULL && idle < 60 || spent >= after + PATIENCE);
        if (hour && at >= hour && !this._bed)
            return wish('bed', [`${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}!`, 'Bedtime?']);
        if (this._wants.eyes && due(this._eyes, EYES))
            return wish('eyes', ['Look away!', `${AWAY_FOR} seconds`]);
        if (this._wants.water && due(this._water, WATER))
            return wish('water', ['Water?'], 'sip');
        return null;
    }

    /** It did say so. */
    said(kind, battery = null) {
        this._quiet = APART;
        if (kind === 'break' || kind === 'focus')
            this._clock.asked();
        if (kind === 'break' || kind === 'focus' || kind === 'eyes')
            this._eyes = 0;
        if (kind === 'focus')
            this._over = false;
        else if (kind === 'eyes')
            this._rest = AWAY_FOR;
        else if (kind === 'water')
            this._water = 0;
        else if (kind === 'bed')
            this._bed = BED_AGAIN;
        else if (kind === 'battery')
            this._warned = Math.min(...LOW.filter(l => battery.level <= l));
    }
}
