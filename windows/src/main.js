// Falcon Cat for Windows and macOS: settings, tray menu and sounds. What you see of the settings is panel.js.
import {soundFile} from './cat/sounds.js';
import {SURPRISES} from './cat/surprises.js';
import {Overlay} from './overlay.js';

const {core: {invoke}, event: {listen, emit}, menu: {Menu}, tray: {TrayIcon}} = window.__TAURI__;

const MAC = /Mac/.test(navigator.userAgent);
const DEFAULTS = {
    paused: false, coat: 'midnight', eyes: 'match', outline: 'match', dot: 'match', pointer: 'paws', size: 84,
    spirit: 'playful', surprises: SURPRISES.map(s => s.id), funny: true, climbs: true, giddy: true, rolls: true, breaks: '50', focus: 'off', bedtime: 'off', restEyes: false, water: false, battery: true, keepPointer: false, sounds: false, volume: 60, discreet: false,
};

const load = () => {
    try {
        return {...DEFAULTS, ...JSON.parse(localStorage.getItem('settings')), focus: 'off'};
    } catch {
        return {...DEFAULTS};
    }
};
let settings = load();

const sounds = {};
function play(name) {
    if (!settings.sounds)
        return;
    const file = soundFile(name);
    sounds[file] ??= new Audio(`sounds/${file}.wav`);
    sounds[file].volume = settings.volume / 100;
    sounds[file].currentTime = 0;
    sounds[file].play().catch(console.error);
}

// Messages to Windows can overtake each other, and a late "restore" would wipe out the new
// pointers. So they go one at a time; of each pointer only the newest picture matters.
const pictures = new Map();
let restoring = false, sending = false;

async function send() {
    if (sending)
        return;
    sending = true;
    while (restoring || pictures.size) {
        if (restoring) {
            restoring = false;
            await invoke('restore_cursors').catch(console.error);
        } else {
            const [id, picture] = pictures.entries().next().value;
            pictures.delete(id);
            await invoke('set_cursor', picture).catch(console.error);
        }
    }
    sending = false;
}

function restoreCursors() {
    if (MAC) {
        drawn.clear();
        invoke('draw_pointers', {on: false}).catch(console.error);
        return;
    }
    pictures.clear();
    restoring = true;
    send();
}

// Pictures go over as plain bytes: four numbers, then the pixels.
function setCursor(id, size, hotspot, pixels) {
    if (MAC) {
        if (!drawn.size)
            invoke('draw_pointers', {on: true}).catch(console.error);
        drawn.set(id, new ImageData(pixels, size, size));
        showing = null;
        return;
    }
    const message = new Uint8Array(16 + pixels.length);
    new Uint32Array(message.buffer, 0, 4).set([id, size, size, hotspot]);
    message.set(pixels, 16);
    pictures.set(id, message);
    send();
}

// macOS keeps its own pointers, so there the page draws ours where the hidden one is.
const drawn = new Map(), pointer = document.getElementById('pointer');
let showing = null;
function movePointer(id, x, y) {
    const picture = drawn.get(id);
    pointer.style.visibility = picture ? 'visible' : 'hidden';
    if (!picture)
        return;
    if (showing !== picture) {
        showing = picture;
        const side = `${picture.width / devicePixelRatio}px`;
        if (pointer.width !== picture.width) {
            pointer.width = pointer.height = picture.width;
            pointer.style.width = pointer.style.height = side;
        }
        pointer.getContext('2d').putImageData(picture, 0, 0);
    }
    const half = picture.width / devicePixelRatio / 2;
    pointer.style.transform = `translate(${x - half}px, ${y - half}px)`;
}

const overlay = new Overlay(['behind', 'cat', 'front'].map(id => document.getElementById(id)), {
    readPointer: () => invoke('read_pointer'),
    readIdle: () => invoke('idle_seconds'),
    readBattery: () => invoke('battery'),
    endFocus: () => change({focus: 'off'}),
    sleep: () => invoke('sleep').catch(console.error),
    restoreCursors,
    setCursor,
    movePointer: MAC ? movePointer : () => {},
}, settings, play);

function change(changes) {
    const old = settings;
    settings = {...settings, ...changes};
    localStorage.setItem('settings', JSON.stringify(settings));
    overlay.configure(settings);
    if (settings.discreet !== old.discreet)
        invoke('hide_in_pictures', {hidden: settings.discreet}).catch(console.error);
    if (settings.sounds && !old.sounds)
        play('meow');
    tell();
    if (settings.paused !== old.paused || !settings.surprises.length !== !old.surprises.length)
        showMenu().catch(console.error);
}

// Everything the panel shows.
let autostart = false;
const tell = () => emit('settings', {...settings, autostart, high: overlay.high});

async function setAutostart(on) {
    await invoke(`plugin:autostart|${on ? 'enable' : 'disable'}`).catch(console.error);
    autostart = await invoke('plugin:autostart|is_enabled').catch(() => false);
    tell();
}

// The right button's menu: only what you would not open the panel for.
let menu = null;
async function showMenu() {
    const on = !settings.paused;
    const next = await Menu.new({
        items: [
            {text: 'Show the cat', checked: on, action: () => change({paused: !settings.paused})},
            {text: 'Surprise me', enabled: on && settings.surprises.length > 0, action: () => overlay.surprise()},
            {text: 'Settings', action: () => invoke('open_panel')},
            {item: 'Separator'},
            {text: 'Quit', action: () => invoke('quit')},
        ],
    });
    const tray = await TrayIcon.getById('main');
    await tray.setMenu(next);
    await menu?.close();
    menu = next;
}

await listen('wake', () => overlay.wake());
await listen('desktop', ({payload: [x, y]}) => overlay.setOrigin(x, y));
await listen('panel', ({payload}) => {
    overlay.setPanel(payload);
    tell();
});
await listen('panel-hello', async () => {
    autostart = await invoke('plugin:autostart|is_enabled').catch(() => false);
    tell();
});
await listen('panel-change', ({payload: {autostart: start, ...changes}}) => {
    if (start !== undefined)
        setAutostart(start);
    if (Object.keys(changes).length)
        change(changes);
});
await listen('panel-surprise', ({payload}) => overlay.surprise(payload));
await listen('panel-meow', () => play('meow'));
await listen('hotkey', () => change({paused: !settings.paused}));
await listen('panel-reset', () => change({...DEFAULTS, paused: settings.paused}));
overlay.setOrigin(...await invoke('desktop_origin'));
if (settings.discreet)
    invoke('hide_in_pictures', {hidden: true}).catch(console.error);
await showMenu();
