// The panel that opens from the cat icon by the clock. It keeps nothing itself: main.js sends the
// settings, and gets told what was pressed. The cat on top of the panel is the real one.
import {BREAKS} from './cat/breaks.js';
import {BEDTIMES, FOCUS} from './cat/care.js';
import {Context} from './cairo.js';
import {COATS, EYES, OUTLINES, coatById, dress} from './cat/coats.js';
import {DOTS} from './cat/dot.js';
import {MOOD_PICTURES, Portrait, SHORT, SIZE_PICTURES, SURPRISE_PICTURES, dotPicture, pointerPicture} from './cat/pictures.js';
import {POINTERS} from './cat/pointers.js';
import {SPIRITS, SURPRISES} from './cat/surprises.js';

const {core: {invoke}, event: {listen, emit}} = window.__TAURI__;
const $ = id => document.getElementById(id);
const change = changes => emit('panel-change', changes);

const css = rgb => `rgb(${rgb.map(v => Math.round(v * 255)).join(' ')})`;

function element(tag, properties = {}, ...children) {
    const e = Object.assign(document.createElement(tag), properties);
    e.append(...children);
    return e;
}

/** Draw one of the pictures from pictures.js, in its own size. */
function paint(canvas, picture, wearing, t) {
    const {w, h} = picture, width = Math.round(w * devicePixelRatio), height = Math.round(h * devicePixelRatio), ctx = canvas.getContext('2d');
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    picture.paint(new Context(ctx), wearing, t);
}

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
    row('giddy', 'Gets dizzy', 'When you shake the mouse', flip('giddy')),
    row('rolls', 'Rolls when you scroll', '', flip('rolls')),
    element('h2', {textContent: 'Looks after you'}),
    several('focus', 'Focus time', 'No surprises until it is over', options('focus', 'Focus time', FOCUS)),
    several('breaks', 'Break after', 'Reading counts, being away does not', options('breaks', 'Break after', BREAKS)),
    several('bedtime', 'Bedtime', '', options('bedtime', 'Bedtime', BEDTIMES)),
    row('restEyes', 'Rests your eyes', 'Look far away, every 20 minutes', flip('restEyes')),
    row('water', 'Reminds you to drink', 'Every hour', flip('water')),
    row('battery', 'Low battery', 'It gets hungry with your laptop', flip('battery')),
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
    if (more)
        drawOptions();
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
let state = null, drawn = '', faces = '', dressed = '', coat = null;

// ---- the living pictures
const mouse = {x: 0, y: 0, here: false};
addEventListener('pointermove', e => Object.assign(mouse, {x: e.clientX, y: e.clientY, here: true}));
document.documentElement.addEventListener('pointerleave', () => { mouse.here = false; });

const heads = [...document.querySelectorAll('.cat')].map((button, i) => ({button, portrait: new Portrait(button.dataset.id, i), drawn: ''}));

const scenes = [
    ...['small', 'big'].map(id => [$(id), SIZE_PICTURES[id]]),
    ...[...document.querySelectorAll('.mood')].map(b => [b.firstChild, MOOD_PICTURES[b.dataset.id]]),
    ...[...document.querySelectorAll('.sticker')].map(s => [s.querySelector('canvas'), SURPRISE_PICTURES[s.dataset.id]]),
];
let turn = 0;

function drawScenes(t, dt, all = false) {
    for (const head of heads) {
        const {left, top, width} = head.button.getBoundingClientRect(), dx = mouse.x - left - width / 2, dy = mouse.y - top - width / 2;
        if (head.portrait.look(t, dt, mouse.here ? {dx, dy, over: Math.hypot(dx, dy) < width / 2} : null) || head.drawn !== faces) {
            head.drawn = faces;
            paint(head.button.firstChild, head.portrait, state);
        }
    }
    // A third of the others at a time, so that no moment has to do it all.
    turn = (turn + 1) % 3;
    scenes.forEach(([canvas, picture], i) => {
        if (all || i % 3 === turn)
            paint(canvas, picture, coat, t);
    });
}

// Every picture some 20 times a second, and none at all while nobody can see them.
const still = matchMedia('(prefers-reduced-motion: reduce)');
let open = true, last = 0, ticking = false;
function tick(now) {
    ticking = open && !!state && !state.paused && !still.matches && !$('home').hidden;
    if (!ticking)
        return;
    requestAnimationFrame(tick);
    if (now - last < 15)
        return;
    drawScenes(now / 1000, Math.min(.1, (now - last) / 1000));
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
    // The heads do not change with the cat you choose, and the other pictures only with its looks.
    faces = JSON.stringify([state.eyes, state.outline, devicePixelRatio]);
    const looks = JSON.stringify([state.coat, state.eyes, state.outline, devicePixelRatio]);
    if (looks === drawn)
        return;
    drawn = looks;
    if (!ticking || first)
        drawScenes(1, 0, true);
    if (!$('more').hidden)
        drawOptions();
}

/** The pictures under More settings, once somebody looks at them. */
function drawOptions() {
    if (dressed === drawn)
        return;
    dressed = drawn;
    for (const b of document.querySelectorAll('.option.dot'))
        paint(b.firstChild, dotPicture(b.dataset.id), coat);
    for (const b of document.querySelectorAll('.option.picture'))
        paint(b.firstChild, pointerPicture(b.dataset.id), coat);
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
