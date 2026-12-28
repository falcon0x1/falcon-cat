// Falcon Cat: settings, panel menu and sounds. The drawing lives in overlay.js.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';

import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

import {COATS, EYES, OUTLINES, coatById, eyesById, outlineById} from './coats.js';
import {DOTS, dotById, dotStyle} from './dot.js';
import {Overlay} from './overlay.js';
import {POINTERS, pointerById} from './pointers.js';
import {soundFile} from './sounds.js';

const MIN_SIZE = 48, MAX_SIZE = 200;

const css = rgb => `rgb(${rgb.map(v => Math.round(v * 255)).join(',')})`;

export default class FalconCatExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._buildMenu();

        this._settings.connectObject(
            'changed::paused', () => this._sync(),
            'changed::coat', () => {
                this._overlay?.setCoat(this._settings.get_string('coat'));
                this._syncCoatMenu();
            },
            'changed::eyes', () => {
                this._overlay?.setEyes(this._settings.get_string('eyes'));
                this._syncEyesMenu();
            },
            'changed::outline', () => {
                this._overlay?.setOutline(this._settings.get_string('outline'));
                this._syncOutlineMenu();
            },
            'changed::dot', () => {
                this._overlay?.setDot(this._settings.get_string('dot'));
                this._syncDotMenu();
            },
            'changed::pointer', () => {
                this._overlay?.setPointer(this._settings.get_string('pointer'));
                this._syncPointerMenu();
            },
            'changed::sit-on-windows', () => this._overlay?.setClimbs(this._settings.get_boolean('sit-on-windows')),
            'changed::funny-clicks', () => this._overlay?.setFunny(this._settings.get_boolean('funny-clicks')),
            'changed::size', () => this._overlay?.setSize(this._settings.get_int('size')),
            'changed::keep-pointer', () => this._overlay?.setKeepPointer(this._settings.get_boolean('keep-pointer')),
            this);
        // The screen magnifier draws its own pointer, so the cat steps aside.
        St.Settings.get().connectObject('notify::magnifier-active', () => this._sync(), this);

        // Opening the screenshot tool photographs the screen: leave the cat out.
        this._injections = new InjectionManager();
        const ext = this;
        this._injections.overrideMethod(Main.screenshotUI, 'open', open => async function (...args) {
            ext._overlay?.setHidden('screenshot', true);
            try {
                return await open.apply(this, args);
            } finally {
                ext._overlay?.setHidden('screenshot', false);
            }
        });

        this._sync();
    }

    disable() {
        this._injections.clear();
        this._injections = null;
        St.Settings.get().disconnectObject(this);
        this._settings.disconnectObject(this);
        this._overlay?.destroy();
        this._overlay = null;
        this._indicator.destroy();
        this._indicator = null;
        this._coatMenu = this._coatItems = this._eyesMenu = this._eyesItems = null;
        this._outlineMenu = this._outlineItems = this._dotMenu = this._dotItems = null;
        this._pointerMenu = this._pointerItems = null;
        this._settings = null;
    }

    _sync() {
        const active = !this._settings.get_boolean('paused') && !St.Settings.get().magnifier_active;
        if (active && !this._overlay) {
            this._overlay = new Overlay({
                coat: this._settings.get_string('coat'),
                eyes: this._settings.get_string('eyes'),
                outline: this._settings.get_string('outline'),
                dot: this._settings.get_string('dot'),
                pointer: this._settings.get_string('pointer'),
                funny: this._settings.get_boolean('funny-clicks'),
                climbs: this._settings.get_boolean('sit-on-windows'),
                size: this._settings.get_int('size'),
                keepPointer: this._settings.get_boolean('keep-pointer'),
                onSound: name => this._play(name),
            });
        } else if (!active && this._overlay) {
            this._overlay.destroy();
            this._overlay = null;
        }
        this._icon.opacity = active ? 255 : 110;
    }

    _play(name) {
        if (!this._settings.get_boolean('sounds'))
            return;
        const file = this.dir.get_child('sounds').get_child(`${soundFile(name)}.wav`);
        global.display.get_sound_player().play_from_file(file, 'Falcon Cat', null);
    }

    _buildMenu() {
        this._indicator = new PanelMenu.Button(0.5, this.metadata.name);
        this._icon = new St.Icon({
            gicon: Gio.icon_new_for_string(`${this.path}/icons/falcon-cat-symbolic.svg`),
            style_class: 'system-status-icon',
        });
        this._indicator.add_child(this._icon);
        const {menu} = this._indicator;

        menu.addMenuItem(this._switch('Pause the cat', 'paused'));
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._coatMenu = new PopupMenu.PopupSubMenuMenuItem('', false);
        this._coatItems = new Map();
        for (const coat of COATS) {
            const item = new PopupMenu.PopupMenuItem(coat.name);
            const second = coat.pattern === 'solid' ? coat.base : coat.pattern === 'tuxedo' ? coat.belly : coat.mark;
            item.add_child(new St.Widget({
                x_expand: true,
                x_align: Clutter.ActorAlign.END,
                y_align: Clutter.ActorAlign.CENTER,
                style: `width: 26px; height: 14px; border-radius: 7px; border: 1px solid ${css(coat.line)};` +
                    `background-gradient-direction: horizontal; background-gradient-start: ${css(coat.base)};` +
                    `background-gradient-end: ${css(second)};`,
            }));
            item.connect('activate', () => this._settings.set_string('coat', coat.id));
            this._coatItems.set(coat.id, item);
            this._coatMenu.menu.addMenuItem(item);
        }
        menu.addMenuItem(this._coatMenu);

        this._eyesMenu = new PopupMenu.PopupSubMenuMenuItem('', false);
        this._eyesItems = new Map();
        for (const {id, name} of EYES) {
            const item = new PopupMenu.PopupMenuItem(name);
            item.connect('activate', () => this._settings.set_string('eyes', id));
            this._eyesItems.set(id, item);
            this._eyesMenu.menu.addMenuItem(item);
        }
        menu.addMenuItem(this._eyesMenu);
        this._syncEyesMenu();

        this._outlineMenu = new PopupMenu.PopupSubMenuMenuItem('', false);
        this._outlineItems = new Map();
        for (const {id, name} of OUTLINES) {
            const item = new PopupMenu.PopupMenuItem(name);
            item.connect('activate', () => this._settings.set_string('outline', id));
            this._outlineItems.set(id, item);
            this._outlineMenu.menu.addMenuItem(item);
        }
        menu.addMenuItem(this._outlineMenu);
        this._syncOutlineMenu();
        menu.addMenuItem(this._sizeItem());

        this._dotMenu = new PopupMenu.PopupSubMenuMenuItem('', false);
        this._dotItems = new Map();
        for (const dot of DOTS) {
            const item = new PopupMenu.PopupMenuItem(dot.name);
            item.add_child(new St.Bin({x_expand: true}));
            const swatch = new St.Widget({y_align: Clutter.ActorAlign.CENTER});
            item.add_child(swatch);
            item.connect('activate', () => this._settings.set_string('dot', dot.id));
            this._dotItems.set(dot.id, {item, swatch});
            this._dotMenu.menu.addMenuItem(item);
        }
        menu.addMenuItem(this._dotMenu);

        this._pointerMenu = new PopupMenu.PopupSubMenuMenuItem('', false);
        this._pointerItems = new Map();
        for (const {id, name} of POINTERS) {
            const item = new PopupMenu.PopupMenuItem(name);
            item.connect('activate', () => this._settings.set_string('pointer', id));
            this._pointerItems.set(id, item);
            this._pointerMenu.menu.addMenuItem(item);
        }
        menu.addMenuItem(this._pointerMenu);
        this._syncPointerMenu();
        this._syncCoatMenu();

        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        menu.addMenuItem(this._switch('Funny clicks', 'funny-clicks'));
        menu.addMenuItem(this._switch('Sits on windows', 'sit-on-windows'));
        menu.addMenuItem(this._switch('Keep the normal pointer', 'keep-pointer'));
        menu.addMenuItem(this._switch('Sounds', 'sounds', on => on && this._play('meow')));

        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    _switch(label, key, onToggled = () => {}) {
        const item = new PopupMenu.PopupSwitchMenuItem(label, this._settings.get_boolean(key));
        item.connect('toggled', (_, on) => {
            this._settings.set_boolean(key, on);
            onToggled(on);
        });
        this._settings.connectObject(`changed::${key}`,
            () => item.setToggleState(this._settings.get_boolean(key)), item);
        return item;
    }

    _sizeItem() {
        const item = new PopupMenu.PopupBaseMenuItem({activate: false});
        const slider = new Slider(0);
        const show = () => {
            slider.value = (this._settings.get_int('size') - MIN_SIZE) / (MAX_SIZE - MIN_SIZE);
        };
        show();
        slider.accessible_name = 'Cat size';
        slider.connect('notify::value', () => {
            const size = Math.round(MIN_SIZE + slider.value * (MAX_SIZE - MIN_SIZE));
            if (size !== this._settings.get_int('size'))
                this._settings.set_int('size', size);
        });
        this._settings.connectObject('changed::size', () => {
            const size = Math.round(MIN_SIZE + slider.value * (MAX_SIZE - MIN_SIZE));
            if (size !== this._settings.get_int('size'))
                show();
        }, item);
        item.add_child(new St.Label({text: 'Size'}));
        item.add_child(slider);
        return item;
    }

    _syncEyesMenu() {
        const {id, name} = eyesById(this._settings.get_string('eyes'));
        this._eyesMenu.label.text = `Eyes: ${name}`;
        for (const [eyesId, item] of this._eyesItems)
            item.setOrnament(eyesId === id ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
    }

    _syncOutlineMenu() {
        const {id, name} = outlineById(this._settings.get_string('outline'));
        this._outlineMenu.label.text = `Outline: ${name}`;
        for (const [outlineId, item] of this._outlineItems)
            item.setOrnament(outlineId === id ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
    }

    _syncCoatMenu() {
        const {id, name} = coatById(this._settings.get_string('coat'));
        this._coatMenu.label.text = `Coat: ${name}`;
        for (const [coatId, item] of this._coatItems)
            item.setOrnament(coatId === id ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
        this._syncDotMenu(); // "Same as the cat" shows the cat's colours
    }

    _syncPointerMenu() {
        const {id, name} = pointerById(this._settings.get_string('pointer'));
        this._pointerMenu.label.text = `Resize, link and text: ${name}`;
        for (const [pointerId, item] of this._pointerItems)
            item.setOrnament(pointerId === id ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
    }

    _syncDotMenu() {
        const {id, name} = dotById(this._settings.get_string('dot'));
        const coat = coatById(this._settings.get_string('coat'));
        this._dotMenu.label.text = `Dot: ${name}`;
        for (const [dotId, {item, swatch}] of this._dotItems) {
            const {fill, edge} = dotStyle(dotId, coat);
            swatch.style = `width: 12px; height: 12px; border-radius: 8px; border: 2px solid ${css(edge)};` +
                `background-color: ${css(fill)};`;
            item.setOrnament(dotId === id ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
        }
    }
}
