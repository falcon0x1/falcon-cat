// Test driver: moves a virtual mouse inside the throwaway shell and checks what Falcon Cat does.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const UUID = 'falcon-cat@local';
const OUT = GLib.getenv('TEST_OUT');
const SCENARIO = GLib.getenv('TEST_SCENARIO');
const lines = [];
const say = s => {
    lines.push(s);
    GLib.file_set_contents(`${OUT}/report.txt`, `${lines.join('\n')}\n`);
};
const ok = (cond, what) => say(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
const sleep = ms => new Promise(resolve => {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    });
});
const now = () => GLib.get_monotonic_time();
const client = () => {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(`${OUT}/client.txt`)[1]).trim().split('\n');
    } catch {
        return [];
    }
};
const count = word => client().filter(l => l === word).length;

async function shot(name) {
    const stream = Gio.File.new_for_path(`${OUT}/${name}.png`).replace(null, false, 0, null);
    await new Promise(resolve => {
        new Shell.Screenshot().screenshot(false, stream, (o, res) => {
            try {
                o.screenshot_finish(res);
            } catch (e) {
                say(`FAIL screenshot ${name}: ${e}`);
            }
            resolve();
        });
    });
    stream.close(null);
}

export default class Driver extends Extension {
    enable() {
        // The shell re-enables extensions while cycling others; run only once.
        if (this._started)
            return;
        this._started = true;
        this._run()
            .catch(e => say(`FAIL driver threw ${e}\n${e.stack}`))
            .finally(() => global.context.terminate());
    }

    disable() {}

    async _run() {
        await sleep(1200);
        Main.overview.hide();
        await sleep(700);

        const ext = Main.extensionManager.lookup(UUID);
        if (ext?.state !== 1) {
            say(`FAIL extension state ${ext?.state}: ${ext?.error}`);
            return;
        }
        const cat = ext.stateObj;
        const settings = cat._settings;
        const overlay = () => cat._overlay;
        const pose = () => overlay()._brain.pose;
        const dotAt = () => {
            const {translation_x: dx, translation_y: dy, width, height} = overlay()._dot;
            return [dx + width / 2, dy + height / 2];
        };

        const tracker = global.backend.get_cursor_tracker();
        const seat = global.stage.get_context().get_backend().get_default_seat();
        const mouse = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        let x = 300, y = 300;
        const move = async (nx, ny, ms = 0) => {
            const n = Math.max(1, Math.round(ms / 8)), [sx, sy] = [x, y];
            for (let i = 1; i <= n; i++) {
                x = sx + (nx - sx) * i / n;
                y = sy + (ny - sy) * i / n;
                mouse.notify_absolute_motion(now(), x, y);
                if (ms)
                    await sleep(8);
            }
        };
        const press = (button, down) => mouse.notify_button(now(), button,
            down ? Clutter.ButtonState.PRESSED : Clutter.ButtonState.RELEASED);
        const click = async (button = Clutter.BUTTON_PRIMARY, hold = 70) => {
            press(button, true);
            await sleep(hold);
            press(button, false);
            await sleep(120);
        };

        // The first event of a new virtual mouse lands on the screen edge; the next ones are right.
        await move(300, 300, 100);
        await sleep(400);
        // That edge may have been the hot corner, which opens the overview.
        for (let i = 0; i < 6 && Main.overview.visible; i++) {
            Main.overview.hide();
            await sleep(600);
        }
        ok(overlay()?._cat.visible && overlay()._dot.visible, 'cat and dot are on screen');
        ok(!tracker.get_pointer_visible(), 'the real pointer is hidden');

        const countSteps = () => {
            let steps = 0;
            const brain = overlay()._brain, {step} = brain;
            brain.step = (...args) => {
                steps++;
                step.apply(brain, args);
            };
            return () => steps;
        };

        const scenarios = {};
        scenarios.input = async () => {
            const app = Gio.Subprocess.new(['gjs', '-m', `${this.path}/client.js`], 0);
            for (let i = 0; i < 40 && !global.get_window_actors().length; i++)
                await sleep(150);
            await sleep(600);
            global.get_window_actors()[0].meta_window.move_frame(true, 450, 200);
            await sleep(300);

            await move(800, 330, 500);
            await sleep(60);
            ok(Math.hypot(dotAt()[0] - 800, dotAt()[1] - 330) < 1, `the dot is exactly on the pointer (${dotAt()})`);
            await sleep(700);
            await shot('a-arrived');
            await click();
            await click();
            await click();
            ok(count('enter') >= 1 && count('clicked') >= 1, `an app under the dot gets hover and clicks (${client().join(' ')})`);

            // The cat is drawn over this spot; it must be see-through for input.
            const before = count('clicked');
            await move(overlay()._brain.x, overlay()._brain.y - 30);
            press(Clutter.BUTTON_PRIMARY, true);
            await sleep(40);
            press(Clutter.BUTTON_PRIMARY, false);
            await sleep(200);
            ok(count('clicked') === before + 1, 'clicks go through the cat');

            await move(700, 300, 200);
            await sleep(700);
            press(Clutter.BUTTON_PRIMARY, true);
            await sleep(300);
            ok(pose().swat === 0.4 && overlay()._press === 1, `keeps its paw down with the button (${pose().swat})`);
            await shot('b-swat');
            press(Clutter.BUTTON_PRIMARY, false);
            await sleep(500);
            ok(pose().swat === 0 && overlay()._press === 0, '  and lifts it on release');
            await click(Clutter.BUTTON_SECONDARY, 40);
            ok(pose().mouth > 0, 'right click: meow');
            await sleep(700);

            const running = move(1300, 420, 420);
            await sleep(260);
            await shot('c-running');
            await running;
            for (let i = 0; i < 5; i++) {
                await move(1180, 420, 90);
                await move(1300, 420, 90);
            }
            ok(overlay()._brain._spin > 0 || pose().roll > 0, 'shaking: runs in circles');
            await sleep(1900);
            ok(pose().roll === 0.5 && pose().dizzy === 1, '  and lies there dizzy');
            await shot('d-dizzy');
            await sleep(2600);
            await move(800, 330, 300);
            await sleep(500);
            await move(800, 580, 250);
            await sleep(500);
            ok(count('blank') >= 1 && !overlay()._cat.visible && !overlay()._dot.visible, 'disappears when an app hides the pointer');
            ok(tracker.get_pointer_visible(), '  and lets go of the pointer');
            await move(200, 700, 300);
            await sleep(300);
            ok(overlay()._cat.visible, '  and comes back');

            app.force_exit();
        };

        scenarios.idle = async () => {
            await move(1300, 420, 200);
            await sleep(2600);
            ok(pose().sit === 1, 'sits when the pointer rests');
            await shot('e-sit');
            ok(!overlay()._timeline.is_playing() && overlay()._timeoutId > 0, 'idles on the slow timer');
            overlay()._brain._still = 12.5; // tools/test-brain.js checks the real wait
            await sleep(2300);
            ok(pose().nap === 1, 'naps');
            await sleep(900);
            await shot('f-nap');

            overlay()._brain._slept = 100;
            await sleep(300);
            ok(!overlay()._timeline.is_playing() && !overlay()._timeoutId, 'clock fully stopped once dormant');
            const ticks = countSteps();
            await sleep(1000);
            ok(ticks() === 0, 'does no work at all while dormant');
            await click();
            ok(ticks() > 2 && pose().swat > 0, `a click alone wakes it, without any movement (${ticks()} steps)`);
        };

        scenarios.wake = async () => {
            await move(1300, 420, 200);
            await sleep(2600);
            overlay()._brain._still = 12.5;
            await sleep(2300);
            overlay()._brain._slept = 100;
            await sleep(300);
            const ticks = countSteps();
            await move(1310, 425, 100);
            await sleep(200);
            ok(ticks() > 5 && pose().stretch > 0, `a nudge wakes it with a stretch (${ticks()} steps)`);
            await sleep(300);
            await shot('g-stretch');
            await sleep(1500);

        };

        scenarios.lifecycle = async () => {
            for (const [coat, size] of [['marmalade', 200], ['siamese', 48], ['calico', 120], ['tuxedo', 84], ['snow', 84], ['ash', 84]]) {
                settings.set_string('coat', coat);
                settings.set_int('size', size);
                await sleep(250);
                await shot(`h-${coat}`);
            }
            settings.set_string('coat', 'midnight');
            settings.set_string('eyes', 'rings');
            await sleep(300);
            ok(overlay()._coat.eyes === 'rings', 'ring eyes');
            settings.set_string('coat', 'tuxedo');
            ok(overlay()._coat.eyes === 'rings' && overlay()._coat.id === 'tuxedo', '  and they stay on another cat');
            settings.set_string('coat', 'midnight');
            await shot('h-rings');
            settings.set_string('eyes', 'match');
            ok(overlay()._coat.eyes === 'bright', '  and back');
            settings.set_string('coat', 'shadow');
            ok(overlay()._coat.eyes === 'rings' && cat._coatMenu.label.text === 'Cat: Shadow', 'the shadow brings its own ring eyes');
            ok(!overlay()._coat.edge, '  and has no outline');
            settings.set_string('outline', 'on');
            ok(overlay()._coat.edge, '  unless you want one');
            settings.set_string('outline', 'match');
            await move(420, 330, 300);
            await sleep(1500);
            await shot('h-shadow');
            const brain = overlay()._brain;
            brain._groom = 0;
            brain._still = 3;
            brain._nextGroom = 0;
            brain._toy = true;
            await sleep(330);
            ok(brain.nudge > 0 && !brain.burst, '  pats the dot');
            await shot('h-play');
            await sleep(2600);
            settings.set_int('size', 84);
            brain._stretch = 0.001;
            await sleep(650);
            await shot('h-stretch');
            await sleep(1500);
            overlay()._brain._still = 9; // too late to play or wash
            await sleep(1200);
            ok(pose().loaf === 1, '  and lies down like a loaf');
            await shot('h-loaf');
            settings.set_string('coat', 'midnight');
            ok(cat._coatMenu.label.text === 'Cat: Midnight', 'the menu follows the setting');
            cat._indicator.menu.open();
            cat._coatMenu.menu.open(false);
            await sleep(500);
            await shot('i-menu');
            cat._indicator.menu.close();
            await sleep(400);

            settings.set_boolean('keep-pointer', true);
            await sleep(150);
            ok(tracker.get_pointer_visible() && overlay()._cat.visible && !overlay()._dot.visible, 'keep-pointer: normal pointer plus cat');
            settings.set_boolean('keep-pointer', false);
            await sleep(100);
            ok(!tracker.get_pointer_visible() && overlay()._dot.visible, '  and back to the dot');
            settings.set_boolean('sounds', true);
            await click(Clutter.BUTTON_SECONDARY);
            await sleep(300);
            settings.set_boolean('sounds', false);

            const opened = Main.screenshotUI.open();
            ok(!overlay()._cat.visible, 'left out of the picture the screenshot tool takes');
            await opened;
            await sleep(400);
            ok(overlay()._cat.visible, '  and back right after');
            await shot('j-screenshot-ui');
            Main.screenshotUI.close(true);
            await sleep(300);
            Main.overview.show();
            await sleep(900);
            await shot('k-overview');
            Main.overview.hide();
            await sleep(600);

            const children = global.stage.get_n_children();
            settings.set_boolean('paused', true);
            await sleep(200);
            ok(!overlay() && tracker.get_pointer_visible() && global.stage.get_n_children() === children - 4,
                'paused: normal pointer, nothing left on the stage');
            await shot('l-paused');
            settings.set_boolean('paused', false);
            await sleep(200);
            ok(overlay() && !tracker.get_pointer_visible(), 'unpaused');

            for (let i = 0; i < 25; i++) {
                Main.extensionManager.disableExtension(UUID);
                Main.extensionManager.enableExtension(UUID);
                await sleep(15);
            }
            await sleep(400);
            const {state} = Main.extensionManager.lookup(UUID);
            ok(state === 1 && global.stage.get_n_children() === children, `survives 25 off/on cycles (state ${state})`);
            Main.extensionManager.disableExtension(UUID);
            await sleep(300);
            ok(tracker.get_pointer_visible() && global.stage.get_n_children() === children - 4 && !Main.panel.statusArea[UUID],
                'disabled: pointer restored, no leftovers');
        };

        // The dot stands in for the arrow and paws for the usual shapes; the rest is the real pointer.
        scenarios.shapes = async () => {
            const app = Gio.Subprocess.new(['gjs', '-m', `${this.path}/client.js`], 0);
            for (let i = 0; i < 40 && !global.get_window_actors().length; i++)
                await sleep(150);
            await sleep(600);
            const win = global.get_window_actors()[0].meta_window;
            win.move_frame(true, 450, 200);
            await sleep(300);
            const {x: fx, y: fy, width: fw, height: fh} = win.get_frame_rect();
            const real = () => tracker.get_pointer_visible() && !overlay()._dot.visible && overlay()._cat.visible;
            const paws = (kind, degrees) => !tracker.get_pointer_visible() && overlay()._dot.visible && overlay()._shape?.kind === kind &&
                (degrees === undefined || Math.round(overlay()._shape.angle * 180 / Math.PI) === degrees);
            for (let i = 0; i < 40 && !overlay()._shapes.ready; i++)
                await sleep(100);
            ok(overlay()._shapes.ready, 'has learnt the cursor theme');
            const hot = () => {
                const s = tracker.get_sprite();
                return `hot ${tracker.get_hot()} of ${s.get_width()}x${s.get_height()}`;
            };
            for (const [name, ex, ey, degrees] of [['right', fx + fw + 3, fy + fh / 2, 0], ['bottom', fx + fw / 2, fy + fh + 3, 90],
                ['corner', fx + fw + 3, fy + fh + 3, 45], ['left', fx - 3, fy + fh / 2, 0]]) {
                await move(ex, ey, 200);
                await sleep(250);
                ok(paws('resize', degrees), `${name} edge: two paws at ${degrees} degrees (${hot()})`);
                if (name === 'corner') {
                    await sleep(700);
                    ok(pose().stretch > 0.4, '  and the cat stretches towards it');
                    await shot('n-resize');
                }
                await move(fx + 200, fy + 100, 150);
                await sleep(250);
                ok(paws('arrow'), `  and the dot is back inside (${hot()})`);
            }
            // Dragging the edge keeps the shape, and the window follows.
            await move(fx + fw + 3, fy + fh / 2, 200);
            await sleep(200);
            press(Clutter.BUTTON_PRIMARY, true);
            await sleep(100);
            await move(fx + fw + 103, fy + fh / 2, 300);
            await shot('n-haul');
            ok(pose().tug === 1 && overlay()._brain.x > dotAt()[0] + 20, `  the cat pulls with you (${Math.round(overlay()._brain.x - dotAt()[0])} px ahead)`);
            await sleep(200);
            ok(paws('resize', 0) && win.get_frame_rect().width > fw + 50, `  and stays while resizing (${win.get_frame_rect().width - fw} px wider)`);
            press(Clutter.BUTTON_PRIMARY, false);
            await sleep(200);
            await move(fx + 250, fy + 120, 200);
            await sleep(700);
            ok(pose().tug === 0, '  and lets go');
            // Left alone it goes up on the window; it has to be in the mood, so make it.
            win.activate(global.get_current_time());
            const brain = overlay()._brain;
            const top = () => win.get_frame_rect().y;
            brain._perchAt = 2.5;
            for (let i = 0; i < 80 && !(brain.y === top() && pose().dangle === 1); i++)
                await sleep(100);
            ok(brain.y === top() && pose().sit === 1 && pose().dangle === 1, `sits on the window (at ${Math.round(brain.y)}, its top is ${top()})`);
            await shot('n-perch');
            win.move_frame(true, fx + 40, fy + 30);
            await sleep(400);
            ok(brain.y === top(), '  and stays on it when it moves');
            win.move_frame(true, fx, 0);
            await sleep(1500);
            ok(brain.y > top() + 60, `  but not when there is no room above it (at ${Math.round(brain.y)})`);
            win.move_frame(true, fx, fy);
            await move(fx + 260, fy + 130, 100);
            await sleep(700);
            for (const [name, kind] of [['pointer', 'link'], ['text', 'text'], ['wait', 'busy'], ['progress', 'busy'],
                ['grab', 'grab'], ['grabbing', 'grab'], ['not-allowed', null], ['crosshair', null], ['default', 'arrow']]) {
                GLib.file_set_contents(`${OUT}/cursor.txt`, name);
                await sleep(750);
                ok(kind ? paws(kind) : real(), `${name}: ${kind ?? 'the real pointer'} (${hot()})`);
                await shot(`s-${name}`);
            }
            // The other styles, and the way back to the system's own pointer.
            for (const pointer of ['tail', 'signs', 'system', 'paws']) {
                settings.set_string('pointer', pointer);
                GLib.file_set_contents(`${OUT}/cursor.txt`, 'pointer');
                await sleep(500);
                ok(pointer === 'system' ? real() : paws('link'), `style ${pointer} over a link`);
                await shot(`t-${pointer}`);
                GLib.file_set_contents(`${OUT}/cursor.txt`, 'default');
                await sleep(200);
                ok(paws('arrow'), '  and the dot for the arrow');
            }
            app.force_exit();
        };

        scenarios.jokes = async () => {
            await move(800, 500, 200);
            await sleep(900);
            for (let i = 0; i < 2; i++) {
                press(Clutter.BUTTON_PRIMARY, true);
                await sleep(50);
                press(Clutter.BUTTON_PRIMARY, false);
                await sleep(90);
            }
            await sleep(170);
            await shot('v-slam1');
            await sleep(200);
            ok(overlay()._brain.word.text.endsWith('!'), `double click: ${overlay()._brain.word.text}`);
            await shot('v-slam2');
            await sleep(1500);
            for (let i = 0; i < 16; i++) {
                press(Clutter.BUTTON_PRIMARY, true);
                await sleep(50);
                press(Clutter.BUTTON_PRIMARY, false);
                await sleep(70);
            }
            ok(pose().angry > 0.9, 'clicking like mad: frenzy');
            await shot('w-frenzy');
            await sleep(1300);
            ok(overlay()._brain.tired > 0.5, '  then out of breath');
            await shot('w-tired');
            await sleep(2500);
            press(Clutter.BUTTON_PRIMARY, true);
            await sleep(1500);
            ok(pose().both === 1, 'holding: pinned');
            await shot('x-pin');
            press(Clutter.BUTTON_PRIMARY, false);
            await sleep(260);
            ok(pose().jump > 0, '  released: a fright');
            await shot('x-jump');
            await sleep(1500);
            settings.set_boolean('funny-clicks', false);
            press(Clutter.BUTTON_PRIMARY, true);
            await sleep(1200);
            ok(pose().both === 0, 'switched off: only the swat');
            press(Clutter.BUTTON_PRIMARY, false);
        };

        scenarios.play = async () => {
            await move(800, 500, 200);
            await sleep(900);
            for (let i = 0; i < 4; i++) {
                await move(840, 500, 330);
                await move(790, 500, 330);
            }
            ok(pose().happy > 0.9, 'slow strokes: happy');
            await shot('o-happy');
            await sleep(4600);
            await shot('p-wash');
            for (const dot of ['red', 'gold', 'white', 'match']) {
                settings.set_string('dot', dot);
                await sleep(120);
                await shot(`q-dot-${dot}`);
            }
        };

        // Each story once, from "Surprise me", with a picture every now and then.
        const surprise = async (kind, seconds, pictures, each = async () => {}) => {
            const brain = overlay()._brain, seen = new Set();
            settings.set_strv('surprises', [kind]);
            await move(x, y + 3, 50);
            cat._indicator.menu.open();
            await sleep(300);
            cat._surpriseItem.activate(null);
            let shown = false;
            for (let t = 0, started = 0; t < seconds; t += 0.1) {
                await sleep(100);
                if (!started && brain._surprises.playing)
                    started = t || 0.1;
                shown ||= overlay()._props[1].visible;
                if (brain.prop)
                    seen.add(brain.prop.kind);
                if (started && pictures.length && t - started > pictures[0])
                    await shot(`z-${kind}-${pictures.shift()}`);
                await each(t);
                if (started && !brain._surprises.playing && !brain.prop)
                    return ok(kind === 'tail' || kind === 'midnight' ? !shown : shown, `${kind}: plays from the menu and ends (${[...seen]}, ${(t - started).toFixed(0)} s)`);
            }
            return ok(false, `${kind} does not end`);
        };
        scenarios.stories = async () => {
            await move(800, 480, 200);
            ok(cat._spiritMenu.label.text === 'Mood: Playful' && overlay()._brain._surprises._spirit.id === 'playful', 'the mood is in the menu');
            overlay()._brain._surprises._catches = false;
            await surprise('mouse', 25, [2.4, 4, 5, 6]);
            await surprise('tail', 14, [2, 4]);
        };
        scenarios.stories2 = async () => {
            await move(800, 480, 200);
            settings.set_string('coat', 'marmalade');
            await surprise('box', 30, [0.6, 3.5, 5, 7]);
        };
        scenarios.stories3 = async () => {
            await move(1200, 480, 200);
            await surprise('present', 34, [4, 6, 9, 11]);
        };

        // It needs a window to sit on.
        scenarios.cup = async () => {
            const app = Gio.Subprocess.new(['gjs', '-m', `${this.path}/client.js`], 0);
            for (let i = 0; i < 60 && !global.get_window_actors().length; i++)
                await sleep(200);
            await sleep(1500);
            const f = global.get_window_actors()[0].meta_window.get_frame_rect(), brain = overlay()._brain;
            settings.set_strv('surprises', ['cup']);
            await move(f.x + f.width / 2, f.y + 220, 300);
            for (let i = 0; i < 100 && !brain._perch?.up; i++) {
                brain._perchAt = 3;
                await sleep(100);
            }
            ok(brain._perch?.up, 'sits on the window');
            overlay().surprise();
            let seen = false, broken = false;
            for (let t = 0; t < 130 && !(seen && !brain.prop); t++) {
                await sleep(100);
                seen ||= brain.prop?.kind === 'cup';
                broken ||= brain.prop?.broken === 1;
                if (t % 14 === 13)
                    await shot(`z-cup-${100 + t}`);
            }
            ok(seen && broken && !brain.prop, '  and pushes a cup off it');
            app.force_exit();
        };

        // The settings window, and what is greyed out when.
        scenarios.menus = async () => {
            settings.set_string('spirit', 'calm');
            settings.set_strv('surprises', []);
            ok(cat._spiritMenu.label.text === 'Mood: Calm' && !cat._surpriseItem.sensitive, 'no surprises to choose from: the item is greyed out');
            settings.set_strv('surprises', ['mouse', 'box']);
            ok(cat._surpriseItem.sensitive, '  and back');
            settings.set_string('spirit', 'playful');
            cat._indicator.menu.open();
            await sleep(400);
            await shot('i-top');
            cat._spiritMenu.menu.open(false);
            await sleep(400);
            await shot('i-mood');
            settings.set_boolean('paused', true);
            ok(!cat._coatMenu.sensitive && !cat._surpriseItem.sensitive, 'a hidden cat has nothing to set');
            settings.set_boolean('paused', false);
            ok(cat._coatMenu.sensitive, '  and back');
            cat._indicator.menu.close();
            cat.openPreferences();
            for (let i = 0; i < 60 && !global.get_window_actors().length; i++)
                await sleep(200);
            await sleep(2500);
            const [actor] = global.get_window_actors();
            ok(!!actor, 'the settings window opens');
            await shot('j-look');
            const f = actor.meta_window.get_frame_rect();
            await move(f.x + 535, f.y + 420, 300);
            await sleep(400);
            await click();
            await sleep(500);
            ok(settings.get_boolean('keep-pointer'), '  and its switches work');
            await click();
            await sleep(500);
            await move(f.x + f.width / 2 + 60, f.y + 24, 400);
            await sleep(500);
            await click(Clutter.BUTTON_PRIMARY, 120);
            await move(f.x - 150, f.y + 400, 200);
            await sleep(1500);
            await shot('j-behaviour');
            settings.set_string('spirit', 'calm');
            await sleep(700);
            await shot('j-calm');
        };

        scenarios.gaits = async () => {
            const brain = overlay()._brain, seen = {};
            for (const style of ['plain', 'sneak', 'prance', 'weary']) {
                await move(300, 500, 500);
                await sleep(500);
                const walk = move(700, 500, 2900);
                await sleep(200);
                brain._sinceWoken = style === 'weary' ? 0 : Infinity;
                brain._walkStyle = style;
                await sleep(1500);
                seen[style] = style === 'plain' ? pose().moving : pose()[style];
                await shot(`y-${style}`);
                await walk;
            }
            ok(Object.values(seen).every(v => v > 0.7), `every walk shows (${JSON.stringify(seen)})`);
            let skid = 0, hop = 0;
            for (const to of [1400, 200, 1400, 200]) {
                await move(to, 500, 480);
                for (let i = 0; i < 40; i++) {
                    skid = Math.max(skid, pose().skid);
                    hop = Math.max(hop, pose().hop);
                    await sleep(25);
                }
            }
            ok(skid > 0.5 && hop > 0.5, `runs end in a leap or a skid (${hop.toFixed(2)}, ${skid.toFixed(2)})`);
        };

        // Cost of the cat while the pointer never rests, as the compositor sees it.
        scenarios.speed = async () => {
            const ms = [], brainOverlay = overlay();
            const time = (name, target = brainOverlay) => {
                const original = target[name];
                target[name] = (...args) => {
                    const t = now();
                    original.apply(target, args);
                    ms.push((now() - t) / 1000);
                };
            };
            time('_paintCat');
            const start = now();
            for (let i = 0; i < 12; i++)
                await move(200 + Math.random() * global.stage.width * 0.8, 100 + Math.random() * global.stage.height * 0.8, 350);
            const secs = (now() - start) / 1e6;
            ms.sort((a, b) => a - b);
            const [mid, p95] = [0.5, 0.95].map(q => ms[Math.floor(ms.length * q)]);
            const rate = ms.length / secs;
            ok(rate < 70, `draws it at most once per frame (${rate.toFixed(0)}/s at ${global.stage.width}x${global.stage.height})`);
            // A frame lasts 16.7 ms. An idling CPU at low clock needs about twice as long as a busy one.
            ok(mid < 3 && p95 < 6, `drawing the cat takes ${mid.toFixed(2)} ms (95%: ${p95.toFixed(2)} ms)`);
            await shot('m-speed');
        };

        await scenarios[SCENARIO]();
        say('DONE');
    }
}
