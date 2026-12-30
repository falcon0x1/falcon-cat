import {Context} from './cairo.js';
import {COATS, flies} from './cat/coats.js';
import {dotStyle, drawDot} from './cat/dot.js';
import {POINTER_SIZE, drawPointer} from './cat/pointers.js';
import {Pet, portrait} from './pet.js';

const $ = id => document.getElementById(id), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const small = () => innerWidth < 760;

// ---------- the title, a letter at a time ----------
const spell = title => ['Falcon', 'Cat'].flatMap(word => {
    const w = title.appendChild(document.createElement('span'));
    w.className = 'w';
    w.ariaHidden = 'true';
    return [...word].map(c => {
        const l = w.appendChild(document.createElement('span'));
        l.className = 'l';
        l.textContent = c;
        return l;
    });
});
const letters = spell(document.querySelector('h1')), end = spell(document.querySelector('.end .word'));
// Where each letter stands before anything has pushed it.
const where = list => list.map(l => {
    let x = 0, y = 0;
    for (let e = l; e && !e.classList.contains('stage'); e = e.offsetParent) {
        x += e.offsetLeft;
        y += e.offsetTop;
    }
    return {x: x + l.offsetWidth / 2, y: y + l.offsetHeight * .13, w: l.offsetWidth};
});
let places = [], landed = [];
const measure = () => {
    places = where(letters);
    landed = where(end);
};
const PUSH = i => 0.12 + 0.055 * i; // how far you have scrolled when it reaches letter i
const lerp = (a, b, k) => a + (b - a) * k;

/** A point on a line through `points`, [progress, x, y] each. */
function along(points, p) {
    let i = points.findIndex(q => q[0] > p);
    if (i < 0) i = points.length;
    if (!i) return points[0].slice(1);
    if (i === points.length) return points[i - 1].slice(1);
    const [a, b] = [points[i - 1], points[i]], k = (p - a[0]) / (b[0] - a[0]);
    return [lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

// ---------- three scenes, each with an animal that goes where your scrolling sends it ----------
const scenes = [
    {
        coat: 'tuxedo', // it walks along the title and pushes the letters off, as cats do
        at(p, w, h) {
            letters.forEach((l, i) => {
                const f = clamp((p - PUSH(i)) / 0.34), turn = (i % 2 ? 1 : -1) * (50 + 23 * i);
                l.style.transform = f ? `translate(${40 * f + 60 * f * (i % 3)}px, ${f * f * h * 1.1 - 60 * f * (1 - f)}px) rotate(${turn * f}deg)` : '';
            });
            const first = places[0], last = places.at(-1);
            return along([[0, w * .8, h * (small() ? .88 : .8)], [.02, w * .8, h * (small() ? .88 : .8)], [.1, first.x, first.y], ...places.map((q, i) => [PUSH(i), q.x + q.w * .6, q.y]), [.72, last.x + last.w, h * .7], [1, w * .5, h * .88]], p);
        },
    },
    {
        coat: 'sinai',
        at(p, w, h, stage) {
            const box = stage.getBoundingClientRect(), rocks = [...stage.querySelectorAll('.rock')].map(r => r.getBoundingClientRect());
            const stops = [[0, w * .55, h * .2]];
            rocks.forEach((r, i) => {
                const from = .1 + .22 * i, y = r.top - box.top - 2, left = i % 2;
                stops.push([from, r.left + r.width * (left ? .8 : .2), y], [from + .13, r.left + r.width * (left ? .25 : .75), y]);
            });
            return along(stops, p);
        },
    },
    {
        coat: 'calico',
        at(p, w, h) {
            const y = h - 152 * Math.max(w / 1440, h / 900) - 12; // the parapet, in a picture that fills the stage from below
            return along([[0, w * .1, y], [.35, w * .5, y], [1, w * .62, y]], p);
        },
    },
    {
        coat: 'tuxedo', // the letters land here again
        rising: true,
        at(p, w, h) {
            end.forEach((l, i) => {
                const f = 1 - clamp((p - .1 - .07 * i) / .28), turn = (i % 2 ? 1 : -1) * (50 + 23 * i);
                l.style.transform = f ? `translate(${-60 * f}px, ${-f * f * h * 1.15}px) rotate(${turn * f}deg)` : '';
            });
            return along([[0, -80, h * .9], [.45, landed[0].x, h * .93], [.6, landed[0].x, landed[0].y], [1, landed[4].x, landed[4].y]], p);
        },
    },
].map((scene, i) => {
    const el = document.querySelectorAll('.scene')[i], stage = el.firstElementChild;
    return {...scene, el, stage, pet: new Pet(stage, scene.coat, small() ? 76 : 116), placed: false};
});

// ---------- the one that follows your own pointer ----------
const home = document.body.appendChild(document.createElement('div'));
home.id = 'pet';
home.ariaHidden = 'true';
const mine = new Pet(home, 'shadow', small() ? 74 : 92), paw = home.appendChild(document.createElement('canvas'));
paw.className = 'paw';
paw.width = paw.height = POINTER_SIZE * 2;
paw.style.width = paw.style.height = `${POINTER_SIZE}px`;
let at = null, held = 0, press = 0, kind = 'arrow', awake = !still;

function point(e) {
    if (!at)
        mine.brain.place(e.clientX + 90, e.clientY + 60);
    at = [e.clientX, e.clientY];
    document.body.classList.toggle('held', fine && awake);
    kind = e.target.closest?.('a, button, summary') ? 'link' : e.target.closest?.('p, h2, h3, li') ? 'text' : 'arrow';
}
addEventListener('pointermove', e => { if (fine && e.pointerType === 'mouse' && (e.clientX || e.clientY)) point(e); });
addEventListener('pointerdown', e => {
    point(e);
    held = 1;
    mine.brain.press();
});
for (const up of ['pointerup', 'pointercancel'])
    addEventListener(up, () => {
        if (held)
            mine.brain.release();
        held = 0;
    });
addEventListener('wheel', e => mine.brain.scroll(clamp(e.deltaY / (e.deltaMode ? 3 : 100), -3, 3)), {passive: true});
document.documentElement.addEventListener('pointerleave', () => { document.body.classList.remove('held'); });

$('mine').hidden = !fine;
const own = on => {
    awake = on;
    $('mine').textContent = on ? 'Normal pointer' : 'Bring it back';
    document.body.classList.toggle('held', on && fine);
};
own(awake);
$('mine').onclick = () => own(!awake);

function drawPaw(t) {
    const ctx = paw.getContext('2d'), style = dotStyle('match', mine.coat);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, paw.width, paw.height);
    ctx.scale(2, 2);
    ctx.translate(POINTER_SIZE / 2, POINTER_SIZE / 2);
    const cr = new Context(ctx), {burst, squash} = mine.brain;
    const dot = () => drawDot(cr, style, press, burst, squash);
    if (kind === 'arrow')
        dot();
    else
        drawPointer(cr, 'paws', {kind}, style, {press, pop: 1, t, dot});
    paw.style.transform = `translate(${at[0] - POINTER_SIZE / 2}px, ${at[1] - POINTER_SIZE / 2}px)`;
}

// ---------- things to press ----------
const roof = scenes[2].pet;
for (const [id, name] of [['mouse', 'Let a mouse run by'], ['present', 'Ask for a present'], ['box', 'Leave a box out'], ['tail', 'Annoy its tail']]) {
    const b = $('ask').appendChild(document.createElement('button'));
    b.type = 'button';
    b.textContent = name;
    b.onclick = () => roof.brain.surprise(id);
}
for (const {id, name} of [...COATS].sort((a, b) => flies(a) - flies(b))) {
    const b = $('grid').appendChild(document.createElement('button')), c = b.appendChild(document.createElement('canvas'));
    b.type = 'button';
    b.append(name);
    b.ariaPressed = String(id === 'shadow');
    portrait(c, id);
    b.onclick = () => {
        for (const other of $('grid').children)
            other.ariaPressed = String(other === b);
        mine.wear(id);
    };
}

// ---------- the clock ----------
addEventListener('resize', measure);
document.fonts?.ready.then(measure);
measure();
let last = 0;
requestAnimationFrame(function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    for (const s of scenes) {
        const r = s.el.getBoundingClientRect(), w = innerWidth, h = s.stage.clientHeight;
        if (r.bottom < 0 || r.top > innerHeight)
            continue;
        const [x, y] = s.at(s.rising ? still ? 1 : clamp((innerHeight - r.top) / r.height) : still ? 0 : clamp(-r.top / Math.max(1, r.height - h)), w, h, s.stage);
        s.pet.brain.setArea({x: 0, y: 0, width: w, height: h});
        if (!s.placed) {
            s.pet.brain.place(x, y);
            s.placed = true;
        }
        s.pet.step(dt, x, y);
    }
    if (!at || !awake) {
        mine.hide();
        paw.style.visibility = 'hidden';
        return;
    }
    press = clamp(press + (held ? dt : -dt) / .12);
    mine.brain.setArea({x: 0, y: 0, width: innerWidth, height: innerHeight});
    mine.step(dt, ...at);
    paw.style.visibility = fine ? 'visible' : 'hidden';
    if (fine)
        drawPaw(now / 1000);
});
