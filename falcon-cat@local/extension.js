// Falcon Cat: the icon in the top bar and sounds. The drawing lives in overlay.js, the settings in panel.js.

import Gio from 'gi://Gio';
import St from 'gi://St';

import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {Overlay} from './overlay.js';
import {SettingsPanel} from './panel.js';
import {soundFile} from './sounds.js';

export default class FalconCatExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._indicator = new PanelMenu.Button(0.5, this.metadata.name);
        this._icon = new St.Icon({
            gicon: Gio.icon_new_for_string(`${this.path}/icons/falcon-cat-symbolic.svg`),
            style_class: 'system-status-icon',
        });
        this._indicator.add_child(this._icon);
        this._panel = new SettingsPanel(this._indicator.menu, this._settings, () => this._overlay);
        Main.panel.addToStatusArea(this.uuid, this._indicator);

        this._settings.connectObject(
            'changed::paused', () => this._sync(),
            'changed::coat', () => this._overlay?.setCoat(this._settings.get_string('coat')),
            'changed::eyes', () => this._overlay?.setEyes(this._settings.get_string('eyes')),
            'changed::outline', () => this._overlay?.setOutline(this._settings.get_string('outline')),
            'changed::dot', () => this._overlay?.setDot(this._settings.get_string('dot')),
            'changed::pointer', () => this._overlay?.setPointer(this._settings.get_string('pointer')),
            'changed::spirit', () => this._syncSurprises(),
            'changed::surprises', () => this._syncSurprises(),
            'changed::sit-on-windows', () => this._overlay?.setClimbs(this._settings.get_boolean('sit-on-windows')),
            'changed::funny-clicks', () => this._overlay?.setFunny(this._settings.get_boolean('funny-clicks')),
            'changed::dizzy', () => this._overlay?.setGiddy(this._settings.get_boolean('dizzy')),
            ...['break-after', 'rest-eyes', 'drink-water', 'bedtime', 'low-battery'].flatMap(key => [`changed::${key}`, () => this._overlay?.setCare(this._care)]),
            'changed::focus', () => this._overlay?.setFocus(this._settings.get_string('focus')),
            'changed::roll-on-scroll', () => this._overlay?.setRolls(this._settings.get_boolean('roll-on-scroll')),
            'changed::size', () => this._overlay?.setSize(this._settings.get_int('size')),
            'changed::sounds', () => this._play('meow'),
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
        this._panel.destroy();
        this._panel = null;
        this._indicator.destroy();
        this._indicator = this._icon = null;
        this._settings = null;
    }

    _sync() {
        const active = !this._settings.get_boolean('paused') && !St.Settings.get().magnifier_active;
        if (active && !this._overlay) {
            this._settings.set_string('focus', 'off'); // the clock of an earlier one is gone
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
                giddy: this._settings.get_boolean('dizzy'),
                rolls: this._settings.get_boolean('roll-on-scroll'),
                care: this._care,
                onFocusOver: () => this._settings.set_string('focus', 'off'),
                size: this._settings.get_int('size'),
                keepPointer: this._settings.get_boolean('keep-pointer'),
                onSound: name => this._play(name),
            });
        } else if (!active && this._overlay) {
            this._overlay.destroy();
            this._overlay = null;
        }
        this._icon.opacity = active ? 255 : 110;
        this._panel.sync();
    }

    get _care() {
        const {_settings: s} = this;
        return {breaks: s.get_string('break-after'), eyes: s.get_boolean('rest-eyes'), water: s.get_boolean('drink-water'), bedtime: s.get_string('bedtime'), battery: s.get_boolean('low-battery')};
    }

    _syncSurprises() {
        this._overlay?.setSurprises(this._settings.get_strv('surprises'), this._settings.get_string('spirit'));
    }

    _play(name) {
        if (!this._settings.get_boolean('sounds'))
            return;
        const file = this.dir.get_child('sounds').get_child(`${soundFile(name)}.wav`);
        global.display.get_sound_player().play_from_file(file, 'Falcon Cat', null);
    }
}
