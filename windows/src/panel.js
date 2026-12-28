// The panel that opens from the cat icon by the clock. It keeps nothing itself: main.js sends the
// settings, and gets told what was pressed. The cat on top of the panel is the real one.
import {Context} from './cairo.js';
import {COATS, EYES, OUTLINES, coatById, dress} from './cat/coats.js';
import {DOTS, dotStyle, drawDot} from './cat/dot.js';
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
    canvas.width = Math.round(w * devicePixelRatio);
    canvas.height = Math.round(h * devicePixelRatio);
    const ctx = canvas.getContext('2d');
    ctx.scale(devicePixelRatio, devicePixelRatio);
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

const MOOD_POSES = {
    calm: {yaw: .7, sit: 1, loaf: 1, nap: 1, blink: 1},
    playful: {yaw: .75, both: 1, swat: .2},
    crazy: {yaw: .3, moving: 1, run: 1, wild: 1, stride: .55, ears: -1},
};
const prop = (kind, more) => cr => drawProp(cr, {kind, t: .4, alpha: 1, word: null, behind: false, dir: 1, ...more}, true, null);
// What each sticker shows: a drawing, its scale, and where its feet are in a box of 104 by 58.
const STICKERS = {
    mouse: [prop('mouse', {run: 1}), 1.3, 60, 42],
    present: [cr => {
        for (const [what, x, y] of [['yarn', 22, -2], ['fish', -14, 2]]) {
            cr.save();
            cr.translate(x, y);
            prop('gift', {what, held: 0})(cr);
            cr.restore();
        }
    }, 1.1, 48, 42],
    box: [(cr, coat) => {
        const box = {kind: 'box', t: 0, alpha: 1, word: null, squash: 0, paw: 0, pawAngle: 0};
        drawProp(cr, box, false, coat);
        cr.save();
        cr.moveTo(-60, -200);
        cr.lineTo(60, -200);
        cr.lineTo(60, 0);
        cr.lineTo(-60, 0);
        cr.closePath();
        cr.clip();
        cat(cr, coat, {yaw: 1.5, sit: 1}, 0, 6);
        cr.restore();
        drawProp(cr, box, true, coat);
    }, .45, 54, 48],
    cup: [prop('cup', {tilt: .35, broken: 0}), 1.25, 50, 43],
    tail: [(cr, coat) => cat(cr, coat, {yaw: 2.3, moving: .9, stride: .3, headYaw: 1, tail: 1, ears: -.5}), .4, 54, 48],
    midnight: [(cr, coat) => {
        cr.setSourceRGB(.96, .8, .36);
        cr.newPath();
        cr.arc(-92, -78, 19, .6, 3.9);
        cr.curveTo(-101, -84, -92, -66, -76.3, -67.3);
        cr.closePath();
        cr.fill();
        cat(cr, coat, {yaw: .15, moving: 1, run: 1, wild: 1, stride: .1}, 14, 0);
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
    const look = curious => () => state && portrait(button, curious);
    button.addEventListener('pointerenter', look(true));
    button.addEventListener('pointerleave', look(false));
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
let state = null, drawn = '';

function portrait(button, curious) {
    const coat = dress(button.dataset.id, state.eyes, state.outline);
    paint(button.firstChild, 40, 40, .52, 20, 63, cr => cat(cr, coat, {yaw: 1.35, sit: 1, ears: curious ? 1 : 0, headPitch: curious ? -.7 : 0}));
}

function show(next) {
    const first = !state;
    state = next;
    const on = !state.paused, coat = dress(state.coat, state.eyes, state.outline), lively = state.spirit !== 'calm';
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

    // The pictures only change with the looks of the cat.
    const looks = JSON.stringify([state.coat, state.eyes, state.outline, devicePixelRatio]);
    if (looks === drawn)
        return;
    drawn = looks;
    document.querySelectorAll('.cat').forEach(b => portrait(b, false));
    for (const [id, w, h, scale] of [['small', 26, 26, .22], ['big', 44, 40, .31]]) {
        $(id).style.cssText = `width: ${w}px; height: ${h}px`;
        paint($(id), w, h, scale, w / 2, h - 4, cr => cat(cr, {...coat, edge: true}, {sit: 1}));
    }
    for (const b of document.querySelectorAll('.mood')) {
        paint(b.firstChild, 108, 60, {calm: .6, playful: .43, crazy: .5}[b.dataset.id], 53, {calm: 47, playful: 51, crazy: 52}[b.dataset.id],
            cr => cat(cr, coat, MOOD_POSES[b.dataset.id]));
    }
    for (const s of document.querySelectorAll('.sticker')) {
        const [draw, scale, x, y] = STICKERS[s.dataset.id];
        paint(s.querySelector('canvas'), 108, 54, scale, x, y, cr => draw(cr, {...coat, edge: true}));
    }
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
// Opened again: from the start.
await listen('panel', ({payload}) => payload && state && turnTo(false));
emit('panel-hello');
