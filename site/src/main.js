// A day at a desk, told by scrolling: the clock, the light, the camera and what is on the screen follow
// how far you are. The cat is not a film of it. It is the real one, and decides for itself what to do about it.
import {soundFile} from './cat/sounds.js';
import {SURPRISES} from './cat/surprises.js';
import {Pet} from './pet.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k;
const soft = x => (x = clamp(x), x * x * (3 - 2 * x)), part = (x, a, b) => clamp((x - a) / (b - a));
const W = 1600, H = 1000, still = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = () => size.w < 760;
const cropped = () => size.w / size.h < 1.5; // the desk does not fit: a phone, or a tablet

// Writing a style costs, even the same one: the browser works out the page again. So write only what is new.
const wrote = new Map();
const put = (e, name, value) => {
    const all = wrote.get(e) ?? wrote.set(e, {}).get(e);
    if (all[name] !== value) {
        all[name] = value;
        e.style.setProperty(name, value);
    }
};
const track = $('.track'), stage = $('.stage'), desk = $('.desk'), hero = $('.hero'), plate = $('.plate'), panel = $('#panel'), film = $('.film'), page = $('.page');
const bar = $('.load'), picture = $('.pic svg'), title = $('.page b');
const clocks = $$('.clock'), words = $$('.words article'), todo = $$('.notes li'), tray = $('.tray');

// How big everything is, measured when that changes and not while you scroll.
const size = {};
const measure = () => Object.assign(size, {w: stage.clientWidth, h: stage.clientHeight, long: track.offsetHeight, top: track.offsetTop, hero: hero.offsetHeight, plate: plate.offsetWidth, words: words.map(w => w.offsetHeight)});
const watch = new ResizeObserver(measure);
for (const e of [stage, track, hero, plate, ...words])
    watch.observe(e);
measure();

// ---------- the app: its panel talks to it as on Windows
const heard = {};
let settings = {
    paused: false, coat: 'midnight', eyes: 'match', outline: 'match', dot: 'match', pointer: 'paws', size: 100, spirit: 'playful',
    surprises: SURPRISES.map(s => s.id), funny: true, climbs: true, giddy: true, rolls: true, breaks: '50', focus: 'off', bedtime: 'off', restEyes: false, water: false, battery: true, keepPointer: false, sounds: false, volume: 60,
    discreet: false, autostart: true, high: true,
};
const START = settings, tell = (name, payload) => heard[name]?.({payload});
let mine = false; // you chose something yourself, so the page leaves it alone
const pet = new Pet($('.pets'), name => {
    if (settings.sounds)
        Object.assign(new Audio(`sounds/${soundFile(name)}.wav`), {volume: settings.volume / 100}).play().catch(() => {});
});
const change = changes => {
    settings = {...settings, ...changes};
    pet.wear(settings, 1.2);
    tell('settings', settings);
};
window.__TAURI__ = {
    core: {invoke: async () => {}},
    event: {
        listen: async (name, f) => { heard[name] = f; },
        emit: async (name, what) => {
            if (name === 'panel-hello') {
                change({});
                tell('panel', null);
            } else if (name === 'panel-change') {
                mine = true;
                change(what);
            } else if (name === 'panel-reset') {
                change(START);
            } else if (name === 'panel-surprise') {
                pet.brain.surprise(what);
            } else if (name === 'panel-meow') {
                pet.brain.meow();
            }
        },
    },
};
change({});
import('./panel.js');

// ---------- the camera. It does not travel: a desk that slides sideways and zooms while you scroll down makes people
// sick. It moves up once with your scrolling, and then stands still; the story happens on the screen. A phone or a tablet shows only a
// part of the desk (slim: what it looks at), and goes from one to the next by fading.
const SHOTS = [
    {time: 535, frame: true},
    {time: 550, slim: 470},
    {time: 640, slim: 1130},
    {time: 735, slim: 1396},
    {time: 920, slim: 760},
    {time: 965, slim: 620},
    {time: 1110, slim: 1100},
    {time: 1260, slim: 800},
    {time: 1420, slim: 1000},
];
const LAST = SHOTS.length - 1;
const LONG = 3; // the panel has the most to show, so its scene takes twice the scrolling
const scenes = x => (x *= LAST + 1, x < LONG ? x : x < LONG + 2 ? LONG + (x - LONG) / 2 : x - 1);

function shot({slim: on, frame}) {
    const {w: vw, h: vh} = size, slim = narrow();
    if (frame) {
        const pad = Math.max(20, vw * .06);
        const s = Math.max(slim ? 820 : 0, Math.min(vw - 2 * pad, 1500)) / W;
        return [s, slim ? 34 : (vw - W * s) / 2, size.hero + (slim ? 40 : 52)];
    }
    const s = Math.max(vw / W, vh / H);
    return [s, clamp(vw / 2 - (cropped() ? on : W / 2) * s, vw - W * s, 0), vh - H * s];
}

// ---------- the light of the day: sky, sun, three rows of hills, and the wall behind the screen
const LIGHT = [
    [535, 'bfe0ee', 'fff3cf', '9cc4ce', '6aa0a8', '39707a', 'e6f0f4'],
    [735, '8fd0ee', 'fffbe6', '8fc3b9', '5f9f90', '2f6f66', 'dcecf2'],
    [990, 'f7d79a', 'fff1c9', 'dba56f', 'b97a55', '7c4a44', 'f3e6cf'],
    [1110, 'f2a071', 'ffd9a0', 'd2705a', '9a4a58', '56304a', 'e9b795'],
    [1230, '2a2f52', 'ffd9a0', '2c3054', '232743', '181b31', '1a1f36'],
    [1440, '1c2134', 'ffd9a0', '2f3857', '232a44', '161b2e', '12162a'],
].map(([t, ...colours]) => [t, colours.map(c => [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)))]);
const PAINT = [['.sky', 'background-color'], ['.sun', 'background-color'], ['.far', 'fill'], ['.mid', 'fill'], ['.near', 'fill'], ['.stage', 'background-color']].map(([s, name]) => [$(s), name]);
const sun = $('.sun'), moon = $('.moon'), stars = $('.stars'), shade = $('.shade');

function light(minute) {
    let time = minute;
    time = Math.round(time / 8) * 8; // the hills are painted anew for it, so not at every turn of the wheel
    const i = clamp(LIGHT.findIndex(l => l[0] > time) - 1, 0, LIGHT.length - 2), [a, b] = [LIGHT[i], LIGHT[i + 1]], k = part(time, a[0], b[0]);
    PAINT.forEach(([e, name], n) => put(e, name, `rgb(${a[1][n].map((v, c) => Math.round(lerp(v, b[1][n][c], k))).join(' ')})`));
    put(shade, 'opacity', .45 * part(time, 1130, 1400));
    put(stars, 'opacity', part(time, 1180, 1280));
    const day = part(minute, 480, 1190), night = part(minute, 1200, 1440);
    put(sun, 'transform', `translate(${lerp(180, 1450, day)}px, ${760 - 620 * Math.sin(Math.PI * day)}px)`);
    put(moon, 'transform', `translate(${lerp(1500, 1290, night)}px, ${lerp(620, 190, soft(night))}px)`);
}

// ---------- the hand on the mouse, in pixels of the desktop: [seconds, x, y, pressed?] over and over
function along(points, t) {
    const all = points.at(-1)[0], at = t % all, i = Math.max(1, points.findIndex(p => p[0] > at)), [a, b] = [points[i - 1], points[i]], k = soft(part(at, a[0], b[0]));
    return [lerp(a[1], b[1], k), lerp(a[2], b[2], k), !!a[3]];
}
const LOOPS = {
    0: [[0, 420, 420], [1.3, 1150, 300], [1.7, 1150, 300], [2.8, 760, 560], [3.6, 560, 250], [4.8, 1240, 520], [5.2, 1240, 520, 1], [5.4, 1240, 520], [6.6, 820, 330], [13, 820, 330], [14.4, 420, 420]],
    1: [[0, 262, 353], [.5, 262, 353, 1], [.65, 262, 353], [1.6, 262, 407], [2, 262, 407, 1], [2.15, 262, 407], [3.2, 262, 462], [3.6, 262, 462, 1], [3.75, 262, 462], [4.6, 760, 520], [5.5, 860, 700], [6.6, 1080, 740], [7.4, 700, 600], [8.6, 262, 353]],
    5: [[0, 800, 700], [1.8, 1100, 660], [3.4, 940, 760], [5.2, 800, 700]],
};
const TICKS = [.5, 2, 3.6];
const PICKS = [[.24, 'pixel'], [.34, 'billy'], [.44, 'siamese'], [.54, 'calico']]; // how far into its scene each gets pressed

const middle = e => {
    const r = e.getBoundingClientRect(), d = desk.getBoundingClientRect();
    return [(r.left + r.width / 2 - d.left) / view[0], (r.top + r.height / 2 - d.top) / view[0]];
};

/** Where the pointer goes by itself. */
function hand(scene, u, t) {
    if (LOOPS[scene])
        return along(LOOPS[scene], t);
    if (scene === 2)
        return [1010, 700];
    if (scene === 3) {
        if (u < .16)
            return [1464, 972, u > .04 && u < .08];
        const i = Math.max(0, PICKS.findLastIndex(p => u > p[0] - .07)), head = panel.querySelector(`[data-id=${PICKS[i][1]}]`);
        return head ? [...middle(head), Math.abs(u - PICKS[i][0]) < .015] : [1464, 972];
    }
    return scene === 6 ? [1010, 720] : scene === 8 ? [1000, 700] : [930, 720];
}

// ---------- you take the mouse, for as long as you move it
const you = {x: 0, y: 0, until: 0, held: false};
stage.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse')
        Object.assign(you, {x: e.clientX, y: e.clientY, until: performance.now() + 2600});
});
stage.addEventListener('pointerdown', e => {
    Object.assign(you, {x: e.clientX, y: e.clientY, until: performance.now() + 2600, held: true});
});
for (const up of ['pointerup', 'pointercancel'])
    addEventListener(up, () => { you.held = false; });

// ---------- what each scene is made of
let view = [1, 0, 0], open = false, told = -1, next = 0, since = 0, scene = -1, at = null, before = 0;
const STORIES = ['mouse', 'box', 'present'];
let story = 0;

function set(p) {
    const now = clamp(Math.round(p - .15), 0, LAST), i = Math.min(LAST - 1, Math.floor(p)), u = p - i, slim = narrow();
    if (now < 2 && p < 1) {
        const a = shot(SHOTS[0]), b = shot(SHOTS[1]), k = still.matches ? Math.round(p) : part(p, 0, .9);
        view = a.map((v, n) => lerp(v, b[n], k));
    } else {
        view = shot(SHOTS[Math.max(1, now)]);
    }
    put(desk, 'opacity', cropped() && p > 1 ? soft(part(Math.abs(p - .65 - Math.round(p - .65)), .01, .12)) : 1);
    put(desk, 'will-change', p > 0 && p < .9 ? 'transform' : 'auto'); // it grows: stretch the picture, do not paint it again
    put(desk, 'transform', `translate(${view[1]}px, ${view[2]}px) scale(${view[0]})`);
    put(hero, 'opacity', 1 - part(p, .5, .72));
    put(hero, 'visibility', p > .72 ? 'hidden' : 'visible');

    const time = Math.round(lerp(SHOTS[i].time, SHOTS[i + 1].time, u)), text = `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(time % 60).padStart(2, '0')}`;
    for (const c of clocks)
        if (c.textContent !== text)
            c.textContent = text;
    light(time);

    // The words stay in one corner, so that your eyes can, too.
    const edge = Math.max(24, size.w * .035), up = soft(part(p, .5, .9));
    put(plate, 'visibility', up ? 'visible' : 'hidden');
    put(plate, 'transform', `translate(${slim ? (size.w - size.plate) / 2 : edge}px, ${(1 - up) * 130}%)`);
    words.forEach((w, n) => w.classList.toggle('now', n === now - 1));
    put(words[0].parentNode, 'height', `${size.words[Math.max(0, now - 1)]}px`);
    plate.classList.toggle('late', now === 3 || p > 6.4);

    put(bar, 'transform', `scaleX(${part(p, 1.6, 2.55) * (p < 2.75 ? 1 : 0)})`);
    put(picture, 'opacity', part(p, 2.5, 2.6));
    const name = p < 2.55 ? 'One moment' : 'Weekend trip';
    if (title.textContent !== name)
        title.textContent = name;

    const wants = p > 3.05 && p < 3.72;
    tray.classList.toggle('on', p > 3.05 && p < 3.72);
    if (wants !== open) {
        open = wants;
        tell('panel', open ? {} : null);
        panel.style.visibility = 'visible';
        panel.inert = !open;
        panel.animate(open
            ? [{transform: 'scale(.2)', opacity: 0}, {transform: 'scale(1.04)', opacity: 1, offset: .65}, {transform: 'none', opacity: 1}]
            : [{transform: 'none', opacity: 1}, {transform: 'scale(.3)', opacity: 0}], {duration: still.matches ? 1 : open ? 380 : 180, easing: 'ease-out'}).onfinish = () => {
            panel.style.visibility = open ? 'visible' : 'hidden';
        };
        pet.brain.setHome(open ? {x: 1208, y: 338, width: 316, flat: false} : null);
    }
    if (!mine) {
        const coat = p < 3 ? 'midnight' : PICKS.findLast(q => p - 3 > q[0])?.[1] ?? 'midnight';
        if (coat !== settings.coat)
            change({coat});
    }

    const dark = soft(part(p, 6.62, 6.85)) * (1 - soft(part(p, 7.45, 7.62)));
    put(film, 'visibility', dark ? 'visible' : 'hidden');
    put(film, 'opacity', dark);
    return {now, u: p - now, dark};
}

function live(dt, t, {now, dark}, p) {
    const {brain} = pet;
    if (now !== scene) {
        scene = now;
        since = t;
        next = t + 1.2;
    }
    let [x, y, held] = hand(scene, p - scene, t - (scene === 1 ? since : 0));
    const own = you.until > performance.now() || you.held;
    stage.classList.toggle('own', own);
    if (own) {
        x = (you.x - view[1]) / view[0];
        y = (you.y - view[2]) / view[0];
        held = you.held;
    }
    at ??= {x, y};
    const quick = own ? 1 : 1 - Math.exp(-dt * 14);
    at.x = lerp(at.x, x, quick);
    at.y = lerp(at.y, y, quick);

    const turn = (t - since) % 8.6;
    todo.forEach((li, i) => li.classList.toggle('done', !!(scene > 1 ? i < 3 : scene === 1 && turn > TICKS[i])));

    const busy = scene === 2 && p < 2.55 && !own;
    pet.kind = busy ? 'busy' : null;
    brain.setMood(pet.kind);
    brain.setArea({x: 0, y: 160, width: W, height: 770});
    brain.setWindow(scene === 0 ? {x: 0, y: -8, width: W} : scene === 6 ? {x: 900, y: 230, width: 610} : null);
    if (scene === 4 && t > next && !brain.prop && !own) {
        brain.surprise(STORIES[story++ % STORIES.length]);
        next = t + 9;
    }
    if (scene === 5 && t > next && told !== since) {
        if (brain.remind(['50 min!', 'Break?'], 'sip'))
            told = since;
    }
    pet.press(held);
    // It falls asleep sooner here than it would at home.
    const steps = scene === 8 && !own ? 3 : 1;
    for (let i = 0; i < steps; i++)
        pet.step(dt, at.x, at.y);
    pet.draw(dark < .4);
}

let state;
requestAnimationFrame(function tick(ms) {
    requestAnimationFrame(tick);
    const top = size.top - scrollY, {h} = size;
    if (top + size.long < 0 || !h)
        return;
    const p = scenes(clamp(-top / Math.max(1, size.long - h))), t = ms / 1000, dt = Math.min(.05, t - before);
    state = set(p);
    before = t;
    if (!still.matches) {
        live(dt, t, state, p);
    } else if (state.now !== scene || open !== live.open || settings !== live.settings) {
        // Nothing moves by itself: go straight to how each scene looks after a while.
        Object.assign(live, {open, settings});
        scene = -1;
        for (let i = 0; i < 180; i++)
            live(1 / 60, i / 60, state, p);
    }
});
