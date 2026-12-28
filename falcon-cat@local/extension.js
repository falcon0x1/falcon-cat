// Falcon Cat: panel menu and sounds. The drawing lives in overlay.js, the settings window in prefs.js.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';

import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

import {COATS, coatById} from './coats.js';
import {Overlay} from './overlay.js';
import {soundFile} from './sounds.js';
import {SPIRITS, spiritById} from './surprises.js';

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
                this._syncMenu();
            },
            'changed::eyes', () => this._overlay?.setEyes(this._settings.get_string('eyes')),
            'changed::outline', () => this._overlay?.setOutline(this._settings.get_string('outline')),
            'changed::dot', () => this._overlay?.setDot(this._settings.get_string('dot')),
            'changed::pointer', () => this._overlay?.setPointer(this._settings.get_string('pointer')),
            'changed::spirit', () => this._syncSurprises(),
            'changed::surprises', () => this._syncSurprises(),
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
        this._coatMenu = this._spiritMenu = this._surpriseItem = this._whenOn = null;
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
                surprises: this._settings.get_strv('surprises'),
                spirit: this._settings.get_string('spirit'),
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
        this._syncMenu();
    }

    _syncSurprises() {
        this._overlay?.setSurprises(this._settings.get_strv('surprises'), this._settings.get_string('spirit'));
        this._syncMenu();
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

        // What you reach for often is here; everything else is in the settings window.
        menu.addMenuItem(this._switch('Show the cat', 'paused', true));
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._coatMenu = this._choice('Cat', 'coat', COATS, coat => {
            const second = coat.pattern === 'solid' ? coat.base : coat.pattern === 'tuxedo' ? coat.belly : coat.mark;
            return new St.Widget({
                x_expand: true,
                x_align: Clutter.ActorAlign.END,
                y_align: Clutter.ActorAlign.CENTER,
                style: `width: 26px; height: 14px; border-radius: 7px; border: 1px solid ${css(coat.line)};` +
                    `background-gradient-direction: horizontal; background-gradient-start: ${css(coat.base)};` +
                    `background-gradient-end: ${css(second)};`,
            });
        });
        this._spiritMenu = this._choice('Mood', 'spirit', SPIRITS, ({about}) =>
            new St.Label({text: about, x_expand: true, x_align: Clutter.ActorAlign.END, opacity: 160, style: 'padding-left: 18px;'}));
        const size = this._sizeItem(), sounds = this._switch('Sounds', 'sounds', false, on => on && this._play('meow'));
        this._surpriseItem = new PopupMenu.PopupMenuItem('Surprise me');
        this._surpriseItem.connect('activate', () => this._overlay?.surprise());
        this._whenOn = [this._coatMenu, this._spiritMenu, size, sounds, this._surpriseItem];
        for (const item of [this._coatMenu, this._spiritMenu, size, sounds])
            menu.addMenuItem(item);
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        menu.addMenuItem(this._surpriseItem);
        menu.addAction('Settings…', () => this.openPreferences());

        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    // A submenu with one line per option, each with something that shows what it is.
    _choice(label, key, options, sample) {
        const choice = new PopupMenu.PopupSubMenuMenuItem('', false);
        choice.title = label;
        choice.options = new Map();
        for (const option of options) {
            const item = new PopupMenu.PopupMenuItem(option.name);
            item.add_child(sample(option));
            item.connect('activate', () => this._settings.set_string(key, option.id));
            choice.options.set(option.id, item);
            choice.menu.addMenuItem(item);
        }
        return choice;
    }

    _syncMenu() {
        for (const [choice, {id, name}] of [
            [this._coatMenu, coatById(this._settings.get_string('coat'))],
            [this._spiritMenu, spiritById(this._settings.get_string('spirit'))],
        ]) {
            choice.label.text = `${choice.title}: ${name}`;
            for (const [optionId, item] of choice.options)
                item.setOrnament(optionId === id ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
        }
        // Nothing to set on a cat that is not there.
        for (const item of this._whenOn)
            item.setSensitive(!!this._overlay);
        this._surpriseItem.setSensitive(!!this._overlay && this._settings.get_strv('surprises').length > 0);
    }

    // `inverted`: on means that the setting is off.
    _switch(label, key, inverted = false, onToggled = () => {}) {
        const state = () => this._settings.get_boolean(key) !== inverted;
        const item = new PopupMenu.PopupSwitchMenuItem(label, state());
        item.connect('toggled', (_, on) => {
            this._settings.set_boolean(key, on !== inverted);
            onToggled(on);
        });
        this._settings.connectObject(`changed::${key}`,
            () => item.setToggleState(state()), item);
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
}
