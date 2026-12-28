// Falcon Cat for Windows: settings, tray menu and sounds.
import {COATS, EYES, OUTLINES} from './cat/coats.js';
import {DOTS} from './cat/dot.js';
import {POINTERS} from './cat/pointers.js';
import {soundFile} from './cat/sounds.js';
import {Overlay} from './overlay.js';

const {core: {invoke}, event: {listen}, menu: {Menu}, tray: {TrayIcon}} = window.__TAURI__;

const SIZES = [['Tiny', 48], ['Small', 64], ['Normal', 84], ['Big', 110], ['Huge', 150], ['Giant', 200]];
const DEFAULTS = {
    paused: false, coat: 'midnight', eyes: 'match', outline: 'match', dot: 'match', pointer: 'paws', size: 84,
    funny: true, climbs: true, keepPointer: false, sounds: false,
};

const load = () => {
    try {
        return {...DEFAULTS, ...JSON.parse(localStorage.getItem('settings'))};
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
    pictures.clear();
    restoring = true;
    send();
}

// Pictures go over as plain bytes: four numbers, then the pixels.
function setCursor(id, size, hotspot, pixels) {
    const message = new Uint8Array(16 + pixels.length);
    new Uint32Array(message.buffer, 0, 4).set([id, size, size, hotspot]);
    message.set(pixels, 16);
    pictures.set(id, message);
    send();
}

const overlay = new Overlay(document.getElementById('cat'), {
    readPointer: () => invoke('read_pointer'),
    sleep: () => invoke('sleep').catch(console.error),
    restoreCursors,
    setCursor,
}, settings, play);

function change(changes) {
    settings = {...settings, ...changes};
    localStorage.setItem('settings', JSON.stringify(settings));
    overlay.configure(settings);
    showMenu().catch(console.error);
}

const line = {item: 'Separator'};
const toggle = (text, key, after = () => {}) => ({
    text, checked: settings[key], action: () => {
        change({[key]: !settings[key]});
        after();
    },
});
const choice = (label, key, options) => ({
    text: `${label}: ${options.find(([, id]) => id === settings[key])?.[0] ?? settings[key]}`,
    items: options.map(([text, id]) => ({text, checked: id === settings[key], action: () => change({[key]: id})})),
});
const named = list => list.map(({name, id}) => [name, id]);

let menu = null;
async function showMenu() {
    const autostart = await invoke('plugin:autostart|is_enabled').catch(() => false);
    const next = await Menu.new({
        items: [
            toggle('Pause the cat', 'paused'),
            line,
            choice('Coat', 'coat', named(COATS)),
            choice('Eyes', 'eyes', named(EYES)),
            choice('Outline', 'outline', named(OUTLINES)),
            choice('Size', 'size', SIZES),
            choice('Dot', 'dot', named(DOTS)),
            choice('Resize, link and text', 'pointer', named(POINTERS)),
            line,
            toggle('Funny clicks', 'funny'),
            toggle('Sits on windows', 'climbs'),
            toggle('Keep the normal pointer', 'keepPointer'),
            toggle('Sounds', 'sounds', () => play('meow')),
            {
                text: 'Start with Windows', checked: autostart, action: async () => {
                    await invoke(`plugin:autostart|${autostart ? 'disable' : 'enable'}`).catch(console.error);
                    await showMenu();
                },
            },
            line,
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
overlay.setOrigin(...await invoke('desktop_origin'));
await showMenu();
