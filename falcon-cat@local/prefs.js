// The settings window: everything that is not needed often enough for the panel menu.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {COATS, EYES, OUTLINES} from './coats.js';
import {DOTS} from './dot.js';
import {POINTERS} from './pointers.js';
import {SPIRITS, SURPRISES, spiritById} from './surprises.js';

const RESET_NOT = ['paused']; // the cat should not vanish or appear by it

export default class FalconCatPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this._settings = this.getSettings();
        window.set_default_size(620, 760);

        const look = new Adw.PreferencesPage({title: 'Look', icon_name: 'applications-graphics-symbolic'});
        const cat = this._group(look, 'The cat');
        cat.add(this._choice('Cat', '', 'coat', COATS));
        cat.add(this._choice('Eyes', 'They match the cat unless you pick some', 'eyes', EYES));
        cat.add(this._choice('Outline', 'A light edge that keeps it visible on dark windows', 'outline', OUTLINES));
        const size = new Adw.SpinRow({
            title: 'Size', subtitle: 'Its height in pixels',
            adjustment: new Gtk.Adjustment({lower: 48, upper: 200, step_increment: 4, page_increment: 20}),
        });
        settings.bind('size', size, 'value', Gio.SettingsBindFlags.DEFAULT);
        cat.add(size);

        const pointer = this._group(look, 'The pointer');
        const dot = this._switch('A dot instead of the arrow', 'Off: the cat follows your normal pointer', 'keep-pointer', true);
        pointer.add(dot);
        const rows = [
            this._choice('Colour of the dot', '', 'dot', DOTS),
            this._choice('Resize, link and text', 'What the dot turns into there', 'pointer', POINTERS),
        ];
        for (const row of rows) {
            pointer.add(row);
            this._follow(row, 'keep-pointer', () => !settings.get_boolean('keep-pointer'));
        }
        window.add(look);

        const life = new Adw.PreferencesPage({title: 'Behaviour', icon_name: 'face-smile-symbolic'});
        const mood = this._group(life);
        const spirit = this._choice('Mood', '', 'spirit', SPIRITS);
        mood.add(spirit);
        const about = () => { spirit.subtitle = spiritById(settings.get_string('spirit')).about; };
        settings.connect('changed::spirit', about);
        about();
        const lively = () => settings.get_string('spirit') !== 'calm';

        const habits = this._group(life, 'Habits');
        const funny = this._switch('Funny clicks', 'Slams, misses, frenzies and frights', 'funny-clicks');
        this._follow(funny, 'spirit', lively);
        habits.add(funny);
        habits.add(this._switch('Sits on windows', 'On top of the one in use, when you leave the mouse alone', 'sit-on-windows'));
        habits.add(this._switch('Sounds', 'Meows, purrs, and the noise of what it is up to', 'sounds'));

        const surprises = this._group(life, 'Surprises',
            'Now and then, when the pointer rests. Never while you type or something fills the screen.');
        this._follow(surprises, 'spirit', lively);
        for (const surprise of SURPRISES)
            surprises.add(this._surprise(surprise));

        const reset = new Adw.ButtonRow({title: 'Reset everything'});
        reset.add_css_class('destructive-action');
        reset.connect('activated', () => {
            for (const key of settings.settings_schema.list_keys()) {
                if (!RESET_NOT.includes(key))
                    settings.reset(key);
            }
        });
        this._group(life).add(reset);
        window.add(life);
    }

    _group(page, title = '', description = '') {
        const group = new Adw.PreferencesGroup({title, description});
        page.add(group);
        return group;
    }

    _follow(widget, key, on) {
        const sync = () => { widget.sensitive = on(); };
        this._settings.connect(`changed::${key}`, sync);
        sync();
    }

    _switch(title, subtitle, key, inverted = false) {
        const row = new Adw.SwitchRow({title, subtitle});
        this._settings.bind(key, row, 'active', inverted ? Gio.SettingsBindFlags.INVERT_BOOLEAN : Gio.SettingsBindFlags.DEFAULT);
        return row;
    }

    _choice(title, subtitle, key, options) {
        const row = new Adw.ComboRow({title, subtitle, model: Gtk.StringList.new(options.map(o => o.name))});
        const sync = () => {
            row.selected = Math.max(0, options.findIndex(o => o.id === this._settings.get_string(key)));
        };
        sync();
        row.connect('notify::selected', () => {
            const {id} = options[row.selected];
            if (id !== this._settings.get_string(key))
                this._settings.set_string(key, id);
        });
        this._settings.connect(`changed::${key}`, sync);
        return row;
    }

    _surprise({id, name, about}) {
        const row = new Adw.SwitchRow({title: name, subtitle: about});
        const wanted = () => this._settings.get_strv('surprises');
        const sync = () => { row.active = wanted().includes(id); };
        sync();
        row.connect('notify::active', () => {
            if (row.active !== wanted().includes(id))
                this._settings.set_strv('surprises', SURPRISES.map(s => s.id).filter(s => s === id ? row.active : wanted().includes(s)));
        });
        this._settings.connect('changed::surprises', sync);
        return row;
    }
}
