// Falcon Cat for Windows: settings, tray menu and sounds.
import {COATS, EYES, OUTLINES} from './cat/coats.js';
import {DOTS} from './cat/dot.js';
import {POINTERS} from './cat/pointers.js';
import {soundFile} from './cat/sounds.js';
import {SPIRITS, SURPRISES} from './cat/surprises.js';
import {Overlay} from './overlay.js';

const {core: {invoke}, event: {listen}, menu: {Menu}, tray: {TrayIcon}} = window.__TAURI__;

const SIZES = [['Tiny', 48], ['Small', 64], ['Normal', 84], ['Big', 110], ['Huge', 150], ['Giant', 200]];
const DEFAULTS = {
    paused: false, coat: 'midnight', eyes: 'match', outline: 'match', dot: 'match', pointer: 'paws', size: 84,
    spirit: 'playful', surprises: SURPRISES.map(s => s.id), funny: true, climbs: true, keepPointer: false, sounds: false,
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

const overlay = new Overlay(['behind', 'cat', 'front'].map(id => document.getElementById(id)), {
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
const toggle = (text, key, {enabled = true, inverted = false, after = () => {}} = {}) => ({
    text, enabled, checked: settings[key] !== inverted, action: () => {
        change({[key]: !settings[key]});
        after();
    },
});
const choice = (label, key, options, enabled = true) => ({
    text: `${label}: ${options.find(([, id]) => id === settings[key])?.[0] ?? settings[key]}`, enabled,
    items: options.map(([text, id]) => ({text, checked: id === settings[key], action: () => change({[key]: id})})),
});
const named = list => list.map(({name, id}) => [name, id]);
const surprise = ({id, name}) => {
    const {surprises} = settings, on = surprises.includes(id);
    return {text: name, checked: on, action: () => change({surprises: on ? surprises.filter(s => s !== id) : [...surprises, id]})};
};

let menu = null;
async function showMenu() {
    const autostart = await invoke('plugin:autostart|is_enabled').catch(() => false);
    // What cannot do anything right now is greyed out.
    const on = !settings.paused, lively = settings.spirit !== 'calm';
    const next = await Menu.new({
        items: [
            toggle('Show the cat', 'paused', {inverted: true}),
            line,
            choice('Cat', 'coat', named(COATS), on),
            choice('Mood', 'spirit', SPIRITS.map(({name, id, about}) => [`${name} (${about[0].toLowerCase()}${about.slice(1)})`, id]), on),
            choice('Size', 'size', SIZES, on),
            toggle('Sounds', 'sounds', {enabled: on, after: () => play('meow')}),
            line,
            {text: 'Surprise me', enabled: on && settings.surprises.length > 0, action: () => overlay.surprise()},
            {
                text: 'Settings', items: [
                    choice('Eyes', 'eyes', named(EYES)),
                    choice('Outline', 'outline', named(OUTLINES)),
                    line,
                    toggle('A dot instead of the arrow', 'keepPointer', {inverted: true}),
                    choice('Colour of the dot', 'dot', named(DOTS), !settings.keepPointer),
                    choice('Resize, link and text', 'pointer', named(POINTERS), !settings.keepPointer),
                    line,
                    toggle('Funny clicks', 'funny', {enabled: lively}),
                    toggle('Sits on windows', 'climbs'),
                    {text: 'Surprises', enabled: lively, items: SURPRISES.map(surprise)},
                    line,
                    {
                        text: 'Start with Windows', checked: autostart, action: async () => {
                            await invoke(`plugin:autostart|${autostart ? 'disable' : 'enable'}`).catch(console.error);
                            await showMenu();
                        },
                    },
                    {text: 'Reset everything', action: () => change({...DEFAULTS, paused: settings.paused})},
                ],
            },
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
