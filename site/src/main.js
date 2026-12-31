// Seven scenes, and in each a real animal: the brain and the drawing of the app, only larger. Scrolling is left to the
// browser. An animal is worked out and painted only while its scene can be seen.
import {soundFile} from './cat/sounds.js';
import {SURPRISES} from './cat/surprises.js';
import {Pet} from './pet.js';

const $ = s => document.querySelector(s);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k;
const soft = x => (x = clamp(x), x * x * (3 - 2 * x));
const still = matchMedia('(prefers-reduced-motion: reduce)');

const START = {
    paused: false, coat: 'siamese', eyes: 'match', outline: 'match', dot: 'match', pointer: 'paws', size: 100, spirit: 'playful',
    surprises: SURPRISES.map(s => s.id), funny: true, climbs: true, giddy: false, rolls: true, breaks: '50', focus: 'off', bedtime: 'off', restEyes: false, water: false, battery: true, keepPointer: false, sounds: false, volume: 60,
    discreet: false, autostart: true, high: true,
};
let settings = START;

/** The hand on the mouse, where nobody holds it: [seconds, x, y, pressed?] over and over, in parts of the scene. */
function along(points, t) {
    const at = t % points.at(-1)[0], i = Math.max(1, points.findIndex(p => p[0] > at)), [a, b] = [points[i - 1], points[i]], k = soft((at - a[0]) / (b[0] - a[0]));
    return [lerp(a[1], b[1], k), lerp(a[2], b[2], k), !!a[3]];
}
const HUNT = [[0, .5, .86], [2.2, .8, .8], [3.4, .8, .8], [3.5, .8, .8, 1], [3.65, .8, .8], [5.4, .8, .8], [8, .42, .88], [9.4, .42, .88], [9.5, .42, .88, 1], [9.65, .42, .88], [9.8, .42, .88, 1], [9.95, .42, .88], [13, .42, .88], [15.4, .66, .9], [18, .66, .9], [20, .5, .86]];
const NARROW = [[0, .55, .88], [2.4, .85, .84], [4, .85, .84, 1], [4.15, .85, .84], [6, .85, .84], [8.6, .5, .9], [10, .5, .9, 1], [10.15, .5, .9], [13, .5, .9], [15, .55, .88]];

// How large (of the width, at most), who, and what it does all day.
const ACTS = {
    chase: {coat: 'midnight', big: 300, at: (t, s) => along(s.narrow ? NARROW : HUNT, t)},
    wait: {
        coat: 'calico', big: 340,
        start: s => s.pet.brain.setWaits(['sip']),
        at: (t, s) => [s.narrow ? .72 : .84, s.line],
        step: s => { s.pet.kind = s.own ? null : 'busy'; s.pet.brain.setMood(s.pet.kind); },
    },
    panel: {coat: 'siamese', big: 170, at: (t, s) => [(s.home.x + 180) / s.w, (s.home.y + 260) / s.h]},
    story: {
        coat: 'marmalade', big: 290, at: (t, s) => [s.narrow ? .7 : .72, .86],
        step: (s, t) => {
            if (t > s.next && !s.pet.brain.prop && !s.own) {
                s.pet.brain.surprise(['box', 'mouse', 'present'][s.count++ % 3]);
                s.next = t + 5;
            }
        },
    },
    break: {
        coat: 'tuxedo', big: 320, at: (t, s) => [(s.narrow ? .6 : .74) + (s.pet.brain.word.age || s.pet.brain._act?.flat ? (s.narrow ? .12 : .1) * Math.sin(t * 1.5) : 0), .86],
        step: (s, t) => {
            if (t > s.next && s.pet.brain.remind(['50 min!', 'Break?'], 'sip', true))
                s.next = t + 24;
        },
    },
    seat: {coat: 'midnight', big: 230, at: (t, s) => [(s.home.x + s.home.width / 2 + 200 * Math.sin(t / 3)) / s.w, (s.home.y + 200) / s.h]},
    sleep: {coat: 'midnight', big: 260, at: (t, s) => [s.narrow ? .8 : .7, s.line], start: s => { for (let i = 0; i < 1500; i++) s.pet.step(1 / 30, s.x, s.y); }},
};

const you = {x: 0, y: 0, until: 0, held: false};
class Scene {
    constructor(band) {
        this.band = band;
        this.act = ACTS[band.dataset.act];
        this.pet = new Pet(band.appendChild(Object.assign(document.createElement('div'), {className: 'pets', ariaHidden: true})), name => this.seen && this.play(name));
        this.next = 1.4;
        this.count = this.t = 0;
        this.measure();
        this.place();
    }

    play(name) {
        if (settings.sounds)
            Object.assign(new Audio(new URL(`sounds/${soundFile(name)}.wav`, import.meta.url)), {volume: settings.volume / 100}).play().catch(() => {});
    }

    measure() {
        const {band, act, pet} = this, box = band.getBoundingClientRect(), of = e => e && (r => ({x: r.left - box.left, y: r.top - box.top, width: r.width, height: r.height}))(e.getBoundingClientRect());
        this.w = band.clientWidth;
        this.h = band.clientHeight;
        this.narrow = innerWidth <= 860;
        const size = Math.min(act.big, this.narrow ? act.big * .62 : this.w * act.big / 1300);
        const {brain} = pet, panel = act === ACTS.panel;
        pet.wear({...START, ...panel ? settings : {}, coat: panel ? settings.coat : act.coat, size: 100}, size / 100);
        brain.setArea({x: 0, y: this.h * .4, width: this.w, height: this.h * .58});
        const ledge = panel ? of($('#panel')) : act === ACTS.seat ? of(band.querySelector('.w3')) : null;
        this.home = ledge && {x: panel ? ledge.x : ledge.x + ledge.width * .25, y: ledge.y, width: panel ? ledge.width : ledge.width * .5, flat: false};
        brain.setHome(this.home);
        const bar = of(band.querySelector('.bar'));
        this.line = bar ? bar.y / this.h : (of(band.querySelector('ul'))?.y - (this.narrow ? 34 : 46)) / this.h;
    }

    place() {
        const [x, y] = this.act.at(this.t, this);
        this.x = x * this.w;
        this.y = y * this.h;
        this.pet.brain.place(this.x, this.y);
        for (let i = 0; i < 60; i++) // it was here before you came
            this.pet.step(1 / 60, this.x, this.y);
        this.act.start?.(this);
    }

    step(dt, paint = true) {
        const {act, pet, band} = this;
        this.t += dt;
        const own = you.band === band && act !== ACTS.sleep && (you.until > performance.now() || you.held);
        if (own !== this.own) {
            this.own = own;
            band.classList.toggle('own', own && !this.home);
        }
        let [x, y, held] = act.at(this.t, this);
        x *= this.w;
        y *= this.h;
        if (own) {
            const box = band.getBoundingClientRect();
            [x, y, held] = [you.x - box.left, you.y - box.top, you.held];
        }
        const quick = own ? 1 : 1 - Math.exp(-dt * 7);
        this.x = lerp(this.x, x, quick);
        this.y = lerp(this.y, y, quick);
        act.step?.(this, this.t);
        pet.press(!!held && !this.home);
        pet.step(dt, this.x, this.y);
        // What moves slowly need not be painted sixty times a second.
        this.due = (this.due ?? 0) + dt;
        const {fps} = pet.brain;
        if (paint && (fps === Infinity || this.due > 1 / Math.max(6, fps))) {
            this.due = 0;
            pet.draw(true);
            if (this.home || act === ACTS.sleep)
                pet.hideDot();
        }
    }
}
const scenes = [...document.querySelectorAll('.band[data-act]')].map(band => new Scene(band)), panelScene = scenes.find(s => s.act === ACTS.panel);

addEventListener('pointermove', e => {
    // A browser also says so when the page moved under a mouse that lies still. That is no invitation.
    if (e.pointerType === 'mouse' && (e.screenX !== you.sx || e.screenY !== you.sy))
        Object.assign(you, {sx: e.screenX, sy: e.screenY, x: e.clientX, y: e.clientY, until: performance.now() + 3000, band: e.target.closest?.('.band')});
}, {passive: true});
addEventListener('pointerdown', e => Object.assign(you, {x: e.clientX, y: e.clientY, until: performance.now() + (e.pointerType === 'mouse' ? 3000 : 1200), band: e.target.closest?.('.band'), held: true}), {passive: true});
// While you scroll it goes back to its own place, off the words.
addEventListener('scroll', () => { you.until = 0; }, {passive: true});
for (const up of ['pointerup', 'pointercancel'])
    addEventListener(up, () => { you.held = false; });

// ---------- the app's own panel. It talks to this page as it does to the app on Windows.
const heard = {}, tell = (name, payload) => heard[name]?.({payload});
let mine = false; // you chose one yourself, so the page leaves it alone
const change = changes => {
    settings = {...settings, ...changes};
    panelScene.pet.wear({...settings, size: 100}, panelScene.pet.size / 100);
    tell('settings', settings);
};
window.__TAURI__ = {
    core: {invoke: async () => {}},
    event: {
        listen: async (name, f) => { heard[name] = f; },
        emit: async (name, what) => {
            const {brain} = panelScene.pet;
            if (name === 'panel-hello') {
                change({});
                tell('panel', panelScene.seen ? {} : null);
            } else if (name === 'panel-change') {
                mine = true;
                change(what);
            } else if (name === 'panel-reset') {
                change(START);
            } else if (name === 'panel-surprise') {
                brain.surprise(what);
            } else if (name === 'panel-meow') {
                brain.meow();
            }
        },
    },
};
import('./panel.js');
const TURNS = ['siamese', 'pixel', 'billy', 'calico', 'horus'];
let turn = 0;
setInterval(() => {
    if (panelScene.seen && !mine && !still.matches && !panelScene.own)
        change({coat: TURNS[++turn % TURNS.length]});
}, 4000);

// ---------- only what you can see
const watch = new IntersectionObserver(list => {
    for (const {target, isIntersecting} of list) {
        const scene = scenes.find(s => s.band === target);
        scene.seen = isIntersecting;
        if (scene === panelScene)
            tell('panel', isIntersecting ? {} : null);
    }
    if (!ticking && !still.matches && scenes.some(s => s.seen))
        requestAnimationFrame(tick);
}, {rootMargin: '-40px 0px'});
let ticking = false, before = 0, frame = 0;
function tick(ms) {
    ticking = scenes.some(s => s.seen) && !still.matches;
    if (!ticking)
        return;
    requestAnimationFrame(tick);
    const dt = Math.min(.05, (ms - before) / 1000);
    before = ms;
    // Between two scenes, while you scroll, they take turns.
    const seen = scenes.filter(s => s.seen);
    frame++;
    seen.forEach((scene, i) => scene.step(dt, frame % seen.length === i));
}
/** For who wants no motion: how it looks after a while, once. */
function settle() {
    for (const scene of scenes) {
        for (let i = 0; i < 240; i++)
            scene.step(1 / 60);
        scene.pet.draw(true);
    }
}
let wide = 0;
new ResizeObserver(() => {
    if (wide === innerWidth && wide)
        return;
    const first = !wide;
    wide = innerWidth;
    if (!first) {
        for (const scene of scenes) {
            scene.measure();
            scene.place();
        }
    }
    if (still.matches)
        settle();
}).observe(document.body);
still.addEventListener('change', () => still.matches ? settle() : requestAnimationFrame(tick));
for (const scene of scenes) {
    scene.pet.draw(true);
    watch.observe(scene.band);
}
document.fonts.ready.then(() => scenes.forEach(s => { s.measure(); s.place(); }));
