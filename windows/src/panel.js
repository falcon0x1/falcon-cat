// The panel that opens from the cat icon by the clock. It keeps nothing itself: main.js sends the
// settings, and gets told what was pressed. The cat on top of the panel is the real one.
import {Context} from './cairo.js';
import {COATS, EYES, OUTLINES, coatById, dress} from './cat/coats.js';
import {DOTS, dotStyle, drawDot} from './cat/dot.js';
import {drawZs} from './cat/effects.js';
import {POINTERS, drawPointer} from './cat/pointers.js';
import {drawProp} from './cat/props.js';
import {drawCat} from './cat/rig.js';
import {SPIRITS, SURPRISES} from './cat/surprises.js';

const {core: {invoke}, event: {listen, emit}} = window.__TAURI__;
const $ = id => document.getElementById(id);
const change = changes => emit('panel-change', changes);

const REST = {
    yaw: 1.1, t: .6, stride: 0, moving: 0, run: 0, sit: 0, loaf: 0, nap: 0, swat: 0, swatSide: 1, roll: 0, stretch: 0, reach: 0,
    sneak: 0, prance: 0, weary: 0, trot: 0, bound: 0, wild: 0, skid: 0, both: 0, tug: 0, dangle: 0, miss: 0, jump: 0, angry: 0,
    tilt: 0, hop: 0, crouch: 0, groom: 0, happy: 0, dizzy: 0, mouth: 0, blink: 0, ears: 0, headYaw: 0, headPitch: 0, tail: 0,
};
const css = rgb => `rgb(${rgb.map(v => Math.round(v * 255)).join(' ')})`;

function element(tag, properties = {}, ...children) {
    const e = Object.assign(document.createElement(tag), properties);
    e.append(...children);
    return e;
}

/** Draw in a box of w by h, `scale` pixels to a cat unit, with the origin at x, y. */
function paint(canvas, w, h, scale, x, y, draw) {
    const width = Math.round(w * devicePixelRatio), height = Math.round(h * devicePixelRatio), ctx = canvas.getContext('2d');
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    draw(new Context(ctx));
}

const cat = (cr, coat, pose, x = 0, y = 0) => {
    cr.save();
    cr.translate(x, y);
    drawCat(cr, {...REST, ...pose}, coat);
    cr.restore();
};

// Short enough for the space there is.
const SHORT = {box: 'A box', cup: 'A cup', tail: 'Its own tail', midnight: 'Midnight run', calm: 'No surprises', playful: 'Now and then', crazy: 'Every minute'};

// The pictures are alive: each is a short scene that starts over, drawn for the time `t` in seconds.
const {sin, cos, abs, max, min, PI} = Math;
const part = (t, from, to) => max(0, min(1, (t - from) / (to - from)));
const soft = u => u * u * (3 - 2 * u);
const between = (t, a, b, c, d) => soft(part(t, a, b)) * (1 - soft(part(t, c, d)));
const swing = (t, speed, fade) => t < 0 ? 0 : sin(t * speed) * Math.exp(-t * fade);
const blink = t => t % 3.7 < .16 ? sin(PI * (t % 3.7) / .16) : 0;

const MOOD_SCENES = {
    calm: [(cr, coat, t) => {
        cat(cr, coat, {t, yaw: .7, sit: 1, loaf: 1, nap: 1, blink: 1});
        cr.save();
        cr.translate(34, -44);
        drawZs(cr, t, 1, coat.line, coat.outline);
        cr.restore();
    }, .6, 47],
    playful: [(cr, coat, t) => {
        const at = t % 2.3, paw = at < 1.3 ? at / .65 % 1 : 0;
        cat(cr, coat, {t, yaw: .75 + .12 * sin(t * 2), both: 1, swat: paw, swatSide: at < .65 ? 1 : -1, tail: sin(t * 5), hop: at > 1.5 && at < 2 ? (at - 1.5) * 2 : 0, blink: blink(t)});
    }, .43, 51],
    crazy: [(cr, coat, t) => cat(cr, coat, {t, yaw: .3 + .15 * sin(t * 1.7), moving: 1, run: 1, wild: 1, stride: t * 2.3 % 1, ears: -1}), .5, 52],
};
const prop = (cr, kind, more, coat = null, front = true) => {
    cr.save();
    drawProp(cr, {kind, t: 0, alpha: 1, word: null, behind: false, dir: 1, ...more}, front, coat);
    cr.restore();
};
// A drawing, its scale, and where its feet are in a box of 108 by 54.
const STICKERS = {
    mouse: [(cr, coat, t) => {
        // Runs, stops to sniff, runs on.
        const at = t % 3.2, run = at < 1.9 ? 1 : 0;
        cr.translate(run ? 4 * sin(t * 4) : 4 * sin((t - at + 1.9) * 4), 0);
        prop(cr, 'mouse', {t, run});
    }, 1.3, 60, 42],
    present: [(cr, coat, t) => {
        const at = t % 2.6, hop = abs(sin(PI * part(at, 0, .5))) * 13 + abs(sin(PI * part(at, .5, .8))) * 4;
        cr.save();
        cr.translate(22 + 4 * sin(t * 2.4), -2);
        prop(cr, 'gift', {what: 'yarn', held: 0, t});
        cr.restore();
        cr.translate(-14, 2 - hop);
        cr.rotate(.35 * sin(PI * 2 * part(at, 0, .8)));
        prop(cr, 'gift', {what: 'fish', held: 0, t});
    }, 1.1, 48, 42],
    box: [(cr, coat, t) => {
        // Up, a look round, down again with a rattle.
        const at = t % 4.4, up = between(at, .5, .8, 3, 3.2) + .12 * swing(at - .8, 16, 5), jolt = swing(at - .55, 19, 4) + swing(at - 3.15, 19, 4);
        const box = {tilt: .07 * jolt, flap: .5 * jolt, squash: .05 * jolt, paw: 0, pawAngle: 0};
        prop(cr, 'box', box, coat, false);
        cr.save();
        for (const [i, [x, y]] of [[-60, -200], [60, -200], [60, -46], [43, -46], [43, 0], [-43, 0], [-43, -46], [-60, -46]].entries())
            i ? cr.lineTo(x, y) : cr.moveTo(x, y);
        cr.closePath();
        cr.clip();
        cat(cr, coat, {t, yaw: 1.5, sit: 1, headYaw: .8 * sin(part(at, 1.1, 2.8) * PI * 2), blink: blink(t)}, 0, 40 - 34 * up);
        cr.restore();
        prop(cr, 'box', box, coat);
    }, .45, 54, 48],
    cup: [(cr, coat, t) => {
        const at = t % 2.8;
        cr.translate(0, -1);
        prop(cr, 'cup', {tilt: .42 * between(at, .2, .7, 1, 1.15) + .3 * swing(at - 1.15, 13, 3), broken: 0});
    }, 1.25, 50, 42],
    tail: [(cr, coat, t) => {
        // Round and round, then out of breath.
        const at = t % 3.4, turn = soft(part(at, .3, 2.3)), busy = between(at, .3, .5, 2.1, 2.5);
        cat(cr, coat, {t, yaw: 2.3 + turn * PI * 6, moving: .9 * busy, stride: t * 2.6 % 1, headYaw: 1 - .6 * part(at, 2.3, 2.6), tail: busy, ears: -.5, bend: -.6 * busy});
    }, .4, 54, 48],
    midnight: [(cr, coat, t) => {
        cr.setSourceRGB(.96, .8, .36);
        cr.newPath();
        cr.arc(-92, -78, 19, .6, 3.9);
        cr.curveTo(-101, -84, -92, -66, -76.3, -67.3);
        cr.closePath();
        cr.fill();
        cat(cr, coat, {t, yaw: .15, moving: 1, run: 1, wild: 1, bound: 1, stride: (t * 2 + .1) % 1}, 14, 0);
    }, .42, 54, 46],
};

const radio = (key, id, properties, ...children) => {
    const b = element('button', {...properties, role: 'radio', onclick: () => change({[key]: id})}, ...children);
    b.dataset.key = key;
    b.dataset.id = id;
    return b;
};

// ---- the first page
for (const {id, name, eye} of COATS) {
    const button = radio('coat', id, {className: 'cat', title: name, ariaLabel: name}, element('canvas'));
    button.style.setProperty('--own', css(eye));
    $('cats').append(button);
}
for (const {id, name} of SPIRITS)
    $('moods').append(radio('spirit', id, {className: 'mood'}, element('canvas'), element('b', {textContent: name}), element('span', {textContent: SHORT[id]})));
for (const {id, name, about} of SURPRISES) {
    const own = element('input', {type: 'checkbox', onchange: () => {
        const {surprises} = state;
        change({surprises: own.checked ? [...surprises, id] : surprises.filter(s => s !== id)});
    }});
    const play = element('button', {title: about, ariaLabel: `Show: ${name}`, onclick: () => emit('panel-surprise', id)}, element('canvas'));
    const sticker = element('div', {className: 'sticker'}, play, element('label', {}, own, SHORT[id] ?? name));
    sticker.dataset.id = id;
    $('surprises').append(sticker);
}

// ---- the second page
const row = (key, title, about, control) => {
    const r = element('label', {className: 'row'}, element('span', {}, title, ...about ? [element('small', {textContent: about})] : []), control);
    r.dataset.row = key;
    return r;
};
const flip = (key, inverted = false) => {
    const box = element('input', {type: 'checkbox', onchange: () => change({[key]: box.checked !== inverted})});
    box.setAttribute('role', 'switch');
    box.dataset.flip = key;
    box.dataset.inverted = inverted ? 1 : '';
    return box;
};
const options = (key, label, list, className = '') => {
    const group = element('div', {className: 'options'}, ...list.map(({id, name}) =>
        radio(key, id, {className: `option ${className}`, title: name, ariaLabel: name}, ...className ? [element('canvas')] : [name === 'Match the cat' ? 'Its own' : name])));
    group.setAttribute('role', 'radiogroup');
    group.ariaLabel = label;
    return group;
};
// A label would press the first of several buttons.
const several = (...args) => {
    const r = row(...args), div = element('div', {className: 'row'}, ...r.childNodes);
    div.dataset.row = args[0];
    return div;
};
$('more').append(
    element('h2', {textContent: 'The cat'}),
    several('eyes', 'Eyes', '', options('eyes', 'Eyes', EYES)),
    several('outline', 'Light edge', '', options('outline', 'Light edge', OUTLINES)),
    row('climbs', 'Sits on windows', 'When you leave the mouse alone', flip('climbs')),
    row('funny', 'Funny clicks', 'Slams, misses and frights', flip('funny')),
    element('h2', {textContent: 'The pointer'}),
    row('keepPointer', 'A dot instead of the arrow', '', flip('keepPointer', true)),
    several('dot', 'Its colour', '', options('dot', 'Colour of the dot', DOTS, 'dot')),
    several('pointer', 'Over links and edges', '', options('pointer', 'Over links and edges', POINTERS, 'picture')),
    element('h2', {textContent: 'Falcon Cat'}),
    row('discreet', 'Hide from screen sharing', 'And from screenshots. You still see it', flip('discreet')),
    several('hotkey', 'Show or hide the cat', 'From anywhere, for a meeting', element('kbd', {textContent: 'Ctrl + Alt + K'})),
    row('autostart', 'Start with Windows', '', flip('autostart')),
    element('div', {id: 'ends'},
        element('button', {className: 'quiet', textContent: 'Reset everything', onclick: () => emit('panel-reset')}),
        element('button', {className: 'quiet', textContent: 'Quit Falcon Cat', onclick: () => invoke('quit')})),
);

function turnTo(more) {
    $('more').hidden = $('back').hidden = !more;
    $('home').hidden = $('footer').hidden = $('show').parentNode.hidden = more;
    $('more').scrollTop = 0;
    $('title').textContent = more ? 'More settings' : coatById(state.coat).name;
    animate();
}
$('open-more').onclick = () => turnTo(true);
$('back').onclick = () => turnTo(false);

$('show').onchange = () => change({paused: !$('show').checked});
$('sounds').onchange = () => change({sounds: $('sounds').checked});
$('range').oninput = () => {
    fill($('range'));
    change({size: Number($('range').value)});
};
$('volume').oninput = () => {
    fill($('volume'));
    change({volume: Number($('volume').value)});
};
$('volume').onchange = () => emit('panel-meow'); // hear what you chose
const fill = range => range.style.setProperty('--at', `${(range.value - range.min) / (range.max - range.min) * 100}%`);

// Arrow keys move within a group, as they do for any radio buttons.
addEventListener('keydown', e => {
    if (e.key === 'Escape')
        invoke('hide_panel');
    const group = e.target.closest?.('[role=radiogroup]'), step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key];
    if (group && step) {
        const all = [...group.querySelectorAll('[role=radio]')], next = all.at((all.indexOf(e.target) + step) % all.length);
        next.focus();
        next.click();
        e.preventDefault();
    }
});
addEventListener('contextmenu', e => e.preventDefault());

// ---- what is chosen
let state = null, drawn = '', coat = null;

// ---- the living pictures
const mouse = {x: 0, y: 0, here: false};
addEventListener('pointermove', e => Object.assign(mouse, {x: e.clientX, y: e.clientY, here: true}));
document.documentElement.addEventListener('pointerleave', () => { mouse.here = false; });

const heads = [...document.querySelectorAll('.cat')].map((button, i) => ({button, i, yaw: 0, pitch: 0, ears: 0, seen: ''}));

// Every cat in its window follows the pointer with its eyes, and blinks in its own time.
function portrait(head, t, dt) {
    const {button, i} = head, {left, top, width} = button.getBoundingClientRect(), follow = 1 - Math.exp(-dt * 9);
    const dx = mouse.x - left - width / 2, dy = mouse.y - top - width / 2, over = mouse.here && Math.hypot(dx, dy) < width / 2;
    head.yaw += ((mouse.here && !over ? -max(-1, min(1, dx / 130)) : 0) - head.yaw) * follow;
    head.pitch += ((mouse.here ? over ? .5 : -max(-.9, min(.5, dy / 160)) : 0) - head.pitch) * follow;
    head.ears += ((over ? 1 : 0) - head.ears) * follow;
    // Most of the time most of them sit still.
    const shut = blink(t + i * 1.31), seen = [head.yaw, head.pitch, head.ears, shut].map(v => v.toFixed(2)).join() + drawn;
    if (seen === head.seen)
        return;
    head.seen = seen;
    paint(button.firstChild, 40, 40, .52, 20, 63 - 3 * head.ears, cr =>
        cat(cr, dress(button.dataset.id, state.eyes, state.outline), {yaw: 1.35, sit: 1, headYaw: head.yaw, headPitch: head.pitch, ears: head.ears, blink: shut}));
}

function drawScenes(t, dt) {
    for (const head of heads)
        portrait(head, t, dt);
    const edged = {...coat, edge: true};
    for (const [id, w, h, scale] of [['small', 26, 26, .22], ['big', 44, 40, .31]])
        paint($(id), w, h, scale, w / 2, h - 4, cr => cat(cr, edged, {t, sit: 1, blink: blink(t + 2), tail: sin(t * 1.4)}));
    for (const b of document.querySelectorAll('.mood')) {
        const [draw, scale, y] = MOOD_SCENES[b.dataset.id];
        paint(b.firstChild, 108, 60, scale, 53, y, cr => draw(cr, coat, t));
    }
    [...document.querySelectorAll('.sticker')].forEach((s, i) => {
        const [draw, scale, x, y] = STICKERS[s.dataset.id];
        paint(s.querySelector('canvas'), 108, 54, scale, x, y, cr => draw(cr, edged, t + i * .7));
    });
}

// 30 pictures a second, and none at all while nobody can see them.
const still = matchMedia('(prefers-reduced-motion: reduce)');
let open = true, last = 0, ticking = false;
function tick(now) {
    ticking = open && !!state && !state.paused && !still.matches && !$('home').hidden;
    if (!ticking)
        return;
    requestAnimationFrame(tick);
    if (now - last < 31)
        return;
    drawScenes(now / 1000, min(.1, (now - last) / 1000));
    last = now;
}
const animate = () => {
    if (!ticking)
        requestAnimationFrame(tick);
};
still.addEventListener('change', animate);

function show(next) {
    const first = !state;
    state = next;
    const on = !state.paused, lively = state.spirit !== 'calm';
    coat = dress(state.coat, state.eyes, state.outline);
    document.documentElement.style.setProperty('--eye', css(coat.eye));
    if (first || !$('home').hidden)
        turnTo(false);

    for (const b of document.querySelectorAll('[data-key]')) {
        const chosen = state[b.dataset.key] === b.dataset.id;
        b.ariaChecked = chosen;
        b.tabIndex = chosen ? 0 : -1;
    }
    for (const box of document.querySelectorAll('[data-flip]'))
        box.checked = state[box.dataset.flip] !== !!box.dataset.inverted;
    $('show').checked = on;
    $('sounds').checked = state.sounds;
    for (const [range, value] of [[$('range'), state.size], [$('volume'), state.volume]]) {
        if (document.activeElement !== range || first)
            range.value = value;
        fill(range);
    }
    $('volume').hidden = !state.sounds;
    for (const s of document.querySelectorAll('.sticker'))
        s.querySelector('input').checked = state.surprises.includes(s.dataset.id);

    // What would do nothing is faded and cannot be pressed.
    const usable = (e, yes) => {
        e.classList.toggle('off', !yes);
        e.inert = !yes;
    };
    for (const id of ['cats', 'size', 'moods', 'surprises'])
        usable($(id), on);
    usable(document.querySelector('.sticker[data-id=cup] button'), state.high);
    document.querySelectorAll('.sticker label').forEach(l => usable(l, lively));
    $('hint').textContent = lively ? 'Press one to see it. Ticked ones come by themselves too.' : 'Press one to see it. A calm cat does none by itself.';
    const rows = {funny: lively, dot: !state.keepPointer, pointer: !state.keepPointer};
    for (const [key, yes] of Object.entries(rows))
        usable(document.querySelector(`[data-row=${key}]`), yes);

    animate();
    // The other pictures only change with the looks of the cat.
    const looks = JSON.stringify([state.coat, state.eyes, state.outline, devicePixelRatio]);
    if (looks === drawn)
        return;
    drawn = looks;
    drawScenes(1, 0);
    for (const b of document.querySelectorAll('.option.dot'))
        paint(b.firstChild, 24, 24, .8, 12, 12, cr => drawDot(cr, dotStyle(b.dataset.id, coat), 0, 0));
    for (const b of document.querySelectorAll('.option.picture')) {
        const [scale, x, y] = {paws: [1, 18, 10], tail: [.75, 13, 11], signs: [.7, 18, 19], system: [1, 18, 18]}[b.dataset.id];
        paint(b.firstChild, 36, 36, scale, x, y, cr => {
            const style = dotStyle('match', {...coat, outline: [1, 1, 1]});
            if (b.dataset.id !== 'system') {
                drawPointer(cr, b.dataset.id, {kind: 'link'}, style, {press: 0, pop: 1, t: 0, dot: () => drawDot(cr, style, 0, 0)});
                return;
            }
            const arrow = [[-6, -9], [-6, 8], [-2, 4.5], [1, 11], [4, 9.6], [1.2, 3.4], [6.5, 3]];
            arrow.forEach(([x, y], i) => i ? cr.lineTo(x, y) : cr.moveTo(x, y));
            cr.closePath();
            cr.setSourceRGB(1, 1, 1);
            cr.fillPreserve();
            cr.setSourceRGB(.1, .1, .12);
            cr.setLineWidth(1.4);
            cr.stroke();
        });
    }
}

await listen('settings', ({payload}) => {
    const first = !state;
    show(payload);
    if (first)
        invoke('panel_ready');
});
await listen('panel', ({payload}) => {
    open = !!payload;
    if (open && state)
        turnTo(false); // opened again: from the start
});
emit('panel-hello');
