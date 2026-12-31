// The panel under the cat icon in the top bar: everything to choose, as living pictures. It only
// changes settings; extension.js passes those on, and the cat on top of the panel is the real one.

import Atk from 'gi://Atk';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

import {BREAKS} from './breaks.js';
import {BEDTIMES, FOCUS} from './care.js';
import {COATS, EYES, OUTLINES, coatById, dress} from './coats.js';
import {DOTS} from './dot.js';
import {MOOD_PICTURES, Portrait, SHORT, SIZE_PICTURES, SURPRISE_PICTURES, dotPicture, pointerPicture} from './pictures.js';
import {POINTERS} from './pointers.js';
import {SPIRITS, SURPRISES} from './surprises.js';

const MIN_SIZE = 48, MAX_SIZE = 200;
const HEADROOM = 1.15;       // what the cat needs above the panel, in cat sizes
const PICTURE_TIME = 0.031;  // s: none of them is drawn more often than this
const BUDGET = 0.004;        // s of drawing per frame. This is the compositor: the desktop comes first
const RESET_NOT = ['paused']; // the cat should not vanish or appear by it

const rgb = s => [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
const css = colour => `rgb(${colour.map(v => Math.round(v * 255)).join(',')})`;
const INK = rgb('17161c'), WHITE = [1, 1, 1];
// For what is drawn here; stylesheet.css has the same colours for the rest.
const PALETTES = {
    dark: {ground: rgb('1c2134'), edge: rgb('7a85a6'), wall: rgb('8b97b8')},
    light: {ground: rgb('e6eaf4'), edge: rgb('7d87a3'), wall: rgb('bcc6de')},
};

const now = () => GLib.get_monotonic_time() / 1e6;

function roundedPath(cr, x, y, w, h, r) {
    cr.newSubPath();
    cr.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    cr.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    cr.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    cr.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    cr.closePath();
}

/** Shows a drawing of w by h, stretched to the size it has on the screen. */
const Sketch = GObject.registerClass(
class FalconCatSketch extends St.DrawingArea {
    _init(w, h, paint, width = w) {
        super._init({
            reactive: false, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER,
            style: `width: ${width}px; height: ${Math.round(h * width / w)}px;`,
        });
        this._box = [w, h];
        this._paint = paint;
        this.cost = 0;  // s, lately
        this.drawn = 0; // when
    }

    vfunc_repaint() {
        const began = now(), cr = this.get_context();
        try {
            const [width, height] = this.get_surface_size(), [w, h] = this._box;
            cr.scale(width / w, height / h);
            this._paint(cr);
        } finally {
            cr.$dispose();
        }
        this.cost += (now() - began - this.cost) * (this.cost ? 0.2 : 1);
    }
});

const line = (properties, ...children) => {
    const box = new St.BoxLayout(properties);
    children.forEach(c => box.add_child(c));
    return box;
};
const stack = (properties, ...children) => line({orientation: Clutter.Orientation.VERTICAL, ...properties}, ...children);
const text = (words, style_class = '', properties = {}) =>
    new St.Label({text: words, style_class, y_align: Clutter.ActorAlign.CENTER, ...properties});
const heading = words => text(words, 'falcon-cat-heading');

export class SettingsPanel {
    /**
     * @param {PopupMenu} menu - to fill
     * @param {Gio.Settings} settings
     * @param {Function} getOverlay - the cat on the screen, or null while there is none
     */
    constructor(menu, settings, getOverlay) {
        this._menu = menu;
        this._settings = settings;
        this._getOverlay = getOverlay;
        this._radios = []; // {button, key, id}
        this._portraits = [];
        this._flips = [];  // {button, key, inverted}
        this._alive = [];  // the pictures that move: {sketch, look}
        this._palette = PALETTES.dark;
        this._wear();

        this._ledge = new St.Widget(); // where the cat sits
        this._title = text('', 'falcon-cat-title', {x_expand: true});
        this._back = this._quiet('‹', () => this._turnTo(false));
        this._back.accessible_name = 'Back';
        this._back.add_style_class_name('falcon-cat-back');
        this._show = this._flip('paused', 'Show the cat', true);
        this._home = this._page(this._buildHome());
        this._more = this._page(this._buildMore(), true);
        this._pages = new St.Widget({layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true});
        this._pages.add_child(this._home);
        this._pages.add_child(this._more);
        this._footer = line({style_class: 'falcon-cat-footer'},
            this._flip('sounds', 'Sounds', false, true),
            new St.Widget({x_expand: true}),
            this._quiet('More settings', () => this._turnTo(true)));
        // Reactive, so that a click between two pictures does not go to what is behind the panel.
        this._card = stack({style_class: 'falcon-cat-card', reactive: true, y_expand: true},
            line({style_class: 'falcon-cat-header'}, this._back, this._title, this._show),
            this._pages, this._footer);
        menu.box.add_style_class_name('falcon-cat-menu');
        menu.box.add_child(this._ledge);
        menu.box.add_child(this._card);

        this._timeline = new Clutter.Timeline({actor: this._card, duration: 1000, repeat_count: -1});
        this._timeline.connect('new-frame', () => this._tick());
        this._card.connect('notify::allocation', () => this.seat());
        menu.connectObject('open-state-changed', (_, open) => this._setOpen(open), this);
        settings.connectObject('changed', () => this.sync(), this);
        St.Settings.get().connectObject('notify::enable-animations', () => this._animate(), this);
        this._turnTo(false);
        this.sync(true);
    }

    destroy() {
        this._timeline.stop();
        this._menu.disconnectObject(this);
        this._settings.disconnectObject(this);
        St.Settings.get().disconnectObject(this);
    }

    // ---- what is on it

    _page(content, long = false) {
        return new St.ScrollView({
            child: content, overlay_scrollbars: !long, x_expand: true, y_expand: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC,
        });
    }

    _buildHome() {
        const cats = COATS.map(({id, name, eye}, i) => {
            const portrait = new Portrait(id, i);
            this._portraits.push(portrait);
            const sketch = new Sketch(portrait.w, portrait.h, cr => {
                cr.arc(20, 20, 20, 0, 2 * Math.PI);
                cr.setSourceRGB(...eye);
                cr.fillPreserve();
                cr.clip();
                portrait.paint(cr, this._looks);
            }, 26);
            this._alive.push({sketch, look: (t, dt) => portrait.look(t, dt, this._pointerFrom(sketch))});
            return this._radio('coat', id, name, sketch, 'falcon-cat-round');
        });
        this._cats = stack({}, ...Array.from({length: Math.ceil(cats.length / 10)}, (_, i) => line({}, ...cats.slice(i * 10, i * 10 + 10))));

        const [small, big] = ['small', 'big'].map(id => this._moving(SIZE_PICTURES[id]));
        small.y_align = big.y_align = Clutter.ActorAlign.END;
        this._slider = new Slider(0);
        this._slider.accessible_name = 'Size';
        this._slider.y_align = Clutter.ActorAlign.CENTER;
        // The panel must not move away under the hand that drags; it makes room afterwards.
        this._slider.connect('drag-begin', () => { this._dragging = true; });
        this._slider.connect('drag-end', () => {
            this._dragging = false;
            this._makeRoom();
        });
        this._slider.connect('notify::value', () => {
            const size = this._chosenSize;
            if (size !== this._settings.get_int('size'))
                this._settings.set_int('size', size);
        });
        this._size = line({style_class: 'falcon-cat-size'}, small, this._slider, big);

        this._moods = line({style_class: 'falcon-cat-moods'}, ...SPIRITS.map(({id, name}) => {
            const {w, h, paint} = MOOD_PICTURES[id], sketch = new Sketch(w, h, cr => {
                roundedPath(cr, 0, 0, w, h, 10);
                cr.setSourceRGB(...this._settings.get_string('spirit') === id ? this._coat.eye : this._palette.wall);
                cr.fillPreserve();
                cr.clip();
                paint(cr, this._coat, this._time);
            }, 102);
            this._alive.push({sketch});
            return stack({}, this._radio('spirit', id, name, sketch, 'falcon-cat-mood'),
                text(name, 'falcon-cat-mood-name'), text(SHORT[id], 'falcon-cat-small falcon-cat-mood-about'));
        }));

        this._hint = text('', 'falcon-cat-small');
        this._stickers = new Map(SURPRISES.map(({id, name, about}) => {
            const play = new St.Button({style_class: 'falcon-cat-sticker', can_focus: true, child: this._moving(SURPRISE_PICTURES[id]), accessible_name: `Show: ${name}. ${about}`});
            play.connect('clicked', () => this._getOverlay()?.surprise(id));
            const tick = new Sketch(16, 16, cr => this._paintTick(cr, own.checked));
            const own = new St.Button({
                style_class: 'falcon-cat-tick', toggle_mode: true, can_focus: true, accessible_name: name, accessible_role: Atk.Role.CHECK_BOX,
                x_align: Clutter.ActorAlign.START, child: line({style: 'spacing: 6px;'}, tick, text(SHORT[id] ?? name)),
            });
            own.connect('clicked', () => {
                const wanted = this._settings.get_strv('surprises');
                this._settings.set_strv('surprises', SURPRISES.map(s => s.id).filter(s => s === id ? own.checked : wanted.includes(s)));
            });
            own.connect('notify::checked', () => tick.queue_repaint());
            return [id, {play, own}];
        }));
        const stickers = [...this._stickers.values()].map(({play, own}) => stack({}, play, own));
        this._surprises = stack({}, ...[0, 3].map(i => line({style: 'spacing: 8px;'}, ...stickers.slice(i, i + 3))));

        return stack({style_class: 'falcon-cat-page'}, this._cats, this._size, heading('Mood'), this._moods, heading('Surprises'), this._hint, this._surprises);
    }

    _buildMore() {
        const words = (key, label, list) => this._options(label, list.map(({id, name}) =>
            this._radio(key, id, name, text(name === 'Match the cat' ? 'Its own' : name), 'falcon-cat-word')));
        const pictures = (key, label, list, picture, width, style, round) => this._options(label, list.map(({id, name}) => {
            const {w, h, paint} = picture(id), sketch = new Sketch(w, h, cr => {
                if (round) {
                    roundedPath(cr, 0, 0, w, h, round);
                    cr.setSourceRGB(...this._settings.get_string(key) === id ? this._coat.eye : this._palette.wall);
                    cr.fill();
                }
                paint(cr, this._coat);
            }, width);
            return this._radio(key, id, name, sketch, style);
        }));
        const reset = this._quiet('Reset everything', () => {
            for (const key of this._settings.settings_schema.list_keys()) {
                if (!RESET_NOT.includes(key))
                    this._settings.reset(key);
            }
        });
        reset.x_align = Clutter.ActorAlign.START;
        this._funny = this._flip('funny-clicks', 'Funny clicks', false, false, 'Slams, misses and frights');
        this._dots = this._row('Its colour', pictures('dot', 'Colour of the dot', DOTS, dotPicture, 24, 'falcon-cat-dot'));
        this._pointers = stack({}, text('Over links and edges', 'falcon-cat-above'), pictures('pointer', 'Over links and edges', POINTERS, pointerPicture, 32, 'falcon-cat-pointer', 6));
        return stack({style_class: 'falcon-cat-page'},
            heading('The cat'),
            this._row('Eyes', words('eyes', 'Eyes', EYES)),
            this._row('Light edge', words('outline', 'Light edge', OUTLINES)),
            this._flip('sit-on-windows', 'Sits on windows', false, false, 'When you leave the mouse alone'),
            this._funny,
            this._flip('dizzy', 'Gets dizzy', false, false, 'When you shake the mouse'),
            this._flip('roll-on-scroll', 'Rolls when you scroll', false, false, 'Over apps too, after ./install.sh --wheel'),
            heading('Looks after you'),
            this._row('Focus time', words('focus', 'Focus time', FOCUS)),
            this._row('Break after', words('break-after', 'Break after', BREAKS)),
            this._row('Bedtime', words('bedtime', 'Bedtime', BEDTIMES)),
            this._flip('rest-eyes', 'Rests your eyes', false, false, 'Look far away, every 20 minutes'),
            this._flip('drink-water', 'Reminds you to drink', false, false, 'Every hour'),
            this._flip('low-battery', 'Low battery', false, false, 'It gets hungry with your laptop'),
            heading('The pointer'),
            this._flip('keep-pointer', 'A dot instead of the arrow', true, false, ''),
            this._dots, this._pointers,
            reset);
    }

    _row(title, control) {
        return line({style_class: 'falcon-cat-row'}, text(title, '', {x_expand: true}), control);
    }

    _options(label, buttons) {
        return line({style: 'spacing: 5px;', accessible_name: label, y_align: Clutter.ActorAlign.CENTER}, ...buttons);
    }

    _quiet(label, onClicked) {
        const button = new St.Button({style_class: 'falcon-cat-quiet', label, can_focus: true, y_align: Clutter.ActorAlign.CENTER});
        button.connect('clicked', onClicked);
        return button;
    }

    _radio(key, id, name, child, style_class) {
        const button = new St.Button({style_class, child, can_focus: true, accessible_name: name, accessible_role: Atk.Role.RADIO_BUTTON,
            x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.CENTER});
        button.connect('clicked', () => this._settings.set_string(key, id));
        this._radios.push({button, key, id, sketch: child instanceof Sketch ? child : null});
        return button;
    }

    /**
     * A switch: an eye, open or shut, that says what it is for.
     *
     * @param {string} key
     * @param {string} label
     * @param {boolean} inverted - on means that the setting is off
     * @param {boolean} first - the eye goes before the words
     * @param {string} [about] - makes it a whole row of the second page
     */
    _flip(key, label, inverted, first = false, about = undefined) {
        const row = about !== undefined;
        const eye = new Sketch(38, 22, cr => this._paintEye(cr, button.checked));
        const words = stack({x_expand: row, y_align: Clutter.ActorAlign.CENTER}, text(label), ...about ? [text(about, 'falcon-cat-small')] : []);
        const button = new St.Button({
            style_class: row ? 'falcon-cat-row' : 'falcon-cat-flip', toggle_mode: true, can_focus: true, x_expand: row,
            accessible_name: label, accessible_role: Atk.Role.CHECK_BOX,
            child: line({style: 'spacing: 9px;', x_expand: true}, ...first ? [eye, words] : [words, eye]),
        });
        button.connect('clicked', () => this._settings.set_boolean(key, button.checked !== inverted));
        button.connect('notify::checked', () => eye.queue_repaint());
        this._flips.push({button, key, inverted, eye});
        return button;
    }

    _moving({w, h, paint}) {
        const sketch = new Sketch(w, h, cr => paint(cr, this._coat, this._time));
        this._alive.push({sketch});
        return sketch;
    }

    _paintEye(cr, open) {
        const {ground, edge} = this._palette;
        roundedPath(cr, 0.75, 0.75, 36.5, 20.5, 10.25);
        cr.setSourceRGB(...open ? this._coat.eye : edge);
        if (open)
            cr.fillPreserve();
        cr.setLineWidth(1.5);
        cr.stroke();
        cr.arc(open ? 26.5 : 12.5, 11, 8, 0, 2 * Math.PI);
        cr.setSourceRGB(...open ? WHITE : edge);
        cr.fill();
        if (open) {
            cr.save();
            cr.translate(26.5, 11);
            cr.scale(2.4, 6);
            cr.arc(0, 0, 1, 0, 2 * Math.PI);
            cr.restore();
            cr.setSourceRGB(...INK);
        } else {
            cr.rectangle(8, 10, 9, 2);
            cr.setSourceRGB(...ground);
        }
        cr.fill();
    }

    _paintTick(cr, on) {
        roundedPath(cr, 1, 1, 14, 14, 3);
        cr.setSourceRGB(...on ? this._coat.eye : this._palette.edge);
        if (on)
            cr.fillPreserve();
        cr.setLineWidth(1.5);
        cr.stroke();
        if (!on)
            return;
        cr.moveTo(4.2, 8.3);
        cr.lineTo(7, 11);
        cr.lineTo(11.8, 5);
        cr.setSourceRGB(...INK);
        cr.setLineWidth(2);
        cr.stroke();
    }

    // ---- what is chosen

    _wear() {
        const [coat, eyes, outline] = ['coat', 'eyes', 'outline'].map(key => this._settings.get_string(key));
        this._looks = {eyes, outline};
        this._coat = dress(coat, eyes, outline);
    }

    get _chosenSize() {
        return Math.round(MIN_SIZE + this._slider.value * (MAX_SIZE - MIN_SIZE));
    }

    /**
     * Show the settings as they are now.
     *
     * @param {boolean} [always] - also while nobody can see it
     */
    sync(always = false) {
        if (!this._menu.isOpen && !always)
            return;
        const settings = this._settings, variant = Main.getStyleVariant() === 'light' ? 'light' : 'dark';
        this._wear();
        this._palette = PALETTES[variant];
        if (variant === 'light')
            this._card.add_style_class_name('light');
        else
            this._card.remove_style_class_name('light');
        this._name();

        const eye = css(this._coat.eye);
        for (const {button, key, id, sketch} of this._radios) {
            const chosen = settings.get_string(key) === id;
            button.checked = chosen;
            if (button.style_class === 'falcon-cat-word')
                button.style = chosen ? `background-color: ${eye}; border-color: ${eye}; color: ${css(INK)};` : null;
            sketch?.queue_repaint();
        }
        for (const {button, key, inverted, eye: drawing} of this._flips) {
            button.checked = settings.get_boolean(key) !== inverted;
            drawing.queue_repaint();
        }
        const wanted = settings.get_strv('surprises');
        for (const [id, {own}] of this._stickers) {
            own.checked = wanted.includes(id);
            own.child.get_first_child().queue_repaint();
        }
        this._slider.style = `-barlevel-height: 6px; -barlevel-background-color: ${css(this._palette.edge)}; -barlevel-active-background-color: ${eye}; -slider-handle-radius: 9px;`;
        if (this._chosenSize !== settings.get_int('size'))
            this._slider.value = (settings.get_int('size') - MIN_SIZE) / (MAX_SIZE - MIN_SIZE);

        // What would do nothing is faded and cannot be pressed.
        const on = !!this._getOverlay(), lively = settings.get_string('spirit') !== 'calm', dot = !settings.get_boolean('keep-pointer');
        for (const part of [this._cats, this._size, this._moods, this._surprises])
            this._usable(part, on);
        for (const {own} of this._stickers.values())
            this._usable(own, on && lively);
        this._usable(this._stickers.get('cup').play, on && this._ledge.height > 0);
        this._usable(this._funny, lively);
        this._usable(this._dots, dot);
        this._usable(this._pointers, dot);
        this._hint.text = lively ? 'Press one to see it. Ticked ones come by themselves too.' : 'Press one to see it. A calm cat does none by itself.';

        if (!this._dragging)
            this._makeRoom();
        this.seat();
        this._redraw();
        this._animate();
    }

    _usable(actor, yes) {
        actor.opacity = yes ? 255 : 100;
        const visit = a => {
            if (a instanceof St.Button || a instanceof Slider)
                a.reactive = a.can_focus = yes;
            a.get_children().forEach(visit);
        };
        visit(actor);
    }

    _name() {
        this._title.text = this._more.visible ? 'More settings' : coatById(this._settings.get_string('coat')).name;
    }

    _turnTo(more) {
        // The second page is shorter. The panel keeps its size, or the cat would have to move.
        this._card.set_height(more ? this._card.height : -1);
        this._home.visible = this._footer.visible = this._show.visible = !more;
        this._more.visible = this._back.visible = more;
        this._more.vadjustment.value = 0;
        this._name();
        this._animate();
    }

    // ---- the cat on top

    _setOpen(open) {
        this._dragging = false;
        if (open) {
            this._turnTo(false);
            this.sync();
        } else {
            this._timeline.stop();
            this._getOverlay()?.setPanel(null);
        }
    }

    // Under the top bar there is no room for a cat, so the panel hangs a little lower. On a
    // small screen it does not, and the cat sits beside it.
    _makeRoom() {
        const area = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryIndex);
        const [, natural] = this._card.get_preferred_height(-1), room = Math.ceil(this._settings.get_int('size') * HEADROOM);
        const height = this._getOverlay() && natural + room + 24 < area.height ? room : 0;
        if (this._ledge.height === height)
            return;
        this._ledge.set_height(height);
        this._usable(this._stickers.get('cup').play, !!this._getOverlay() && height > 0);
    }

    /** Tell the cat where the panel is. */
    seat() {
        const overlay = this._getOverlay();
        if (!overlay || !this._menu.isOpen || !this._card.has_allocation())
            return;
        // Where it will be: it still slides in when it opens.
        let x = 0, y = 0;
        for (let actor = this._card; actor; actor = actor.get_parent()) {
            const {x1, y1} = actor.get_allocation_box();
            x += x1;
            y += y1;
        }
        const {width, height} = this._card;
        overlay.setPanel({x, y, width, height, high: this._ledge.height > 0});
    }

    // ---- the living pictures

    _pointerFrom(sketch) {
        const [px, py] = global.get_pointer(), [x, y] = sketch.get_transformed_position(), {width} = sketch;
        const dx = px - x - width / 2, dy = py - y - width / 2;
        // Before it is laid out for the first time it is nowhere.
        return Number.isFinite(dx + dy) ? {dx, dy, over: Math.hypot(dx, dy) < width / 2} : null;
    }

    get _time() {
        return now() % 86400;
    }

    _redraw() {
        this._alive.forEach(({sketch}) => sketch.queue_repaint());
    }

    // None move while nobody can see them.
    _animate() {
        const run = this._menu.isOpen && this._home.visible && !!this._getOverlay() && St.Settings.get().enable_animations;
        if (run && !this._timeline.is_playing())
            this._timeline.start();
        else if (!run)
            this._timeline.stop();
    }

    // As many as fit in the time there is, those that waited longest first. On a slow computer
    // they move less smoothly, and the pointer still does.
    _tick() {
        const t = now();
        let left = BUDGET;
        for (const {sketch, look} of [...this._alive].sort((a, b) => a.sketch.drawn - b.sketch.drawn)) {
            const since = t - sketch.drawn;
            if (since < PICTURE_TIME - 0.002 || left <= 0)
                break;
            sketch.drawn = t;
            if (look && !look(this._time, Math.min(0.1, since)))
                continue;
            sketch.queue_repaint();
            left -= sketch.cost;
        }
    }
}
