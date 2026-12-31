// Test driver: moves a virtual mouse inside the throwaway shell and checks what Falcon Cat does.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';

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

        scenarios.goat = async () => {
            settings.set_string('coat', 'billy');
            await move(300, 300, 200);
            await move(1100, 600, 500);
            await shot('g-run');
            await sleep(2000);
            await click();
            ok(pose().swat > 0.2, 'strikes with its horns');
            await shot('g-butt');
            await sleep(900);
            settings.set_string('coat', 'sinai');
            overlay()._brain.meow();
            await sleep(250);
            ok(overlay()._brain.word.text === 'meh-eh!', '  and bleats');
            await shot('g-bleat');
        };

        // wheel.js, with pipes in place of a mouse, a touchpad and a keyboard.
        scenarios.wheel = async () => {
            const {Wheel} = await import(`file://${GLib.get_user_data_dir()}/gnome-shell/extensions/falcon-cat@local/wheel.js`);
            const root = `${OUT}/devices`, sh = script => Gio.Subprocess.new(['bash', '-c', script], Gio.SubprocessFlags.NONE);
            const caps = {event0: ['0', '103', '0'], event1: ['2420 0 0 0 0 0', '0', '3'], event2: ['40000000', '103', '0']};
            for (const [name, [key, rel, abs]] of Object.entries(caps)) {
                GLib.mkdir_with_parents(`${root}/sys/${name}/device/capabilities`, 0o755);
                for (const [what, bits] of Object.entries({key, rel, abs}))
                    GLib.file_set_contents(`${root}/sys/${name}/device/capabilities/${what}`, `${bits}\n`);
            }
            sh(`mkdir -p ${root}/dev; cd ${root}/dev; mkfifo event0 event1 event2; exec 3<>event0 4<>event1 5<>event2; sleep 60`);
            await sleep(500);
            const event = (type, code, value) => {
                const b = new Uint8Array(24), v = new DataView(b.buffer);
                v.setUint16(16, type, true);
                v.setUint16(18, code, true);
                v.setInt32(20, value, true);
                return Array.from(b, x => `\\x${x.toString(16).padStart(2, '0')}`).join('');
            };
            const send = async (name, ...events) => {
                sh(`printf '${events.map(e => event(...e)).join('')}' > ${root}/dev/${name}`);
                await sleep(300);
            };
            let felt = 0;
            const wheel = new Wheel(n => { felt += n; }, {dev: `${root}/dev`, sys: `${root}/sys`});
            ok(wheel.active && wheel._open.size === 2, `opens the mouse and the touchpad, not the keyboard (${[...wheel._open.keys()].sort().join()})`);
            await send('event0', [2, 0, 5], [2, 8, -1], [0, 0, 0]);
            ok(felt === 1, `  a notch towards you is down (${felt})`);
            await send('event0', [2, 8, 2]);
            ok(felt === -1, `  away from you is up (${felt})`);
            felt = 0;
            await send('event1', [3, 1, 1000], [3, 1, 700]);
            ok(felt === 0, '  one finger is no scrolling');
            await send('event1', [1, 0x14d, 1], [3, 1, 700], [3, 1, 500], [3, 1, 300], [1, 0x14d, 0]);
            ok(felt > 1, `  two fingers up is down, as on a phone (${felt.toFixed(1)})`);
            felt = 0;
            wheel.destroy();
            await send('event0', [2, 8, -1]);
            ok(felt === 0, '  and it stops listening');

            // The cat itself, from such a mouse.
            settings.set_boolean('roll-on-scroll', false);
            ok(!overlay()._wheel, '  nothing is open when rolling is off');
            settings.set_boolean('roll-on-scroll', true);
            ok(overlay()._wheel && !overlay()._wheel.active, '  and nothing without the permission');
            await sleep(1500);
            overlay()._wheel._onScroll(3);
            await sleep(300);
            ok(pose().ball > 0.5, '  the cat rolls');
        };

        // The cat made of squares has a drawing of its own: run, sit, ball, sleep.
        scenarios.pixel = async () => {
            settings.set_string('coat', 'pixel');
            await move(300, 300, 200);
            await move(1200, 600, 500);
            ok(pose().moving > 0.5, 'runs after the pointer');
            await shot('q-run');
            await sleep(2500);
            await shot('q-sit');
            overlay()._brain.scroll(4);
            await sleep(400);
            ok(pose().ball > 0.9, '  rolls up');
            await shot('q-ball');
            for (let i = 0; i < 60 && pose().nap < 0.9; i++)
                await sleep(500);
            ok(pose().nap >= 0.9, '  and sleeps');
            await shot('q-nap');
        };

        // This once took the whole session down: its squares on whole pixels, in a box.
        scenarios.pixelbox = async () => {
            settings.set_string('coat', 'pixel');
            await move(700, 500, 300);
            let boxed = 0, drawn = 0;
            for (const size of [50, 75, 100, 125, 150, 175, 200]) {
                settings.set_int('size', size);
                Object.defineProperty(overlay()._brain, 'boxed', {get: () => { drawn++; return boxed; }, configurable: true});
                for (boxed = 0.25; boxed <= 2; boxed += 0.25)
                    await move(700 + 20 * boxed, 500, 60);
            }
            await shot('q-box');
            ok(drawn > 100, `Pixel in a box, ${drawn} looks at it, and still here`);
        };

        scenarios.scroll = async () => {
            const wheel = global.stage.get_context().get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
            const roll = async (direction, times) => {
                let over = 0;
                for (let i = 0; i < times; i++) {
                    wheel.notify_discrete_scroll(now(), direction, Clutter.ScrollSource.WHEEL);
                    for (let j = 0; j < 4; j++) {
                        await sleep(20);
                        if (Math.abs(pose().over) > Math.abs(over))
                            over = pose().over;
                    }
                    if (i === 3 && direction === Clutter.ScrollDirection.DOWN)
                        await shot('r-roll');
                }
                return over;
            };
            await move(800, 500, 200);
            await sleep(1500);
            const down = await roll(Clutter.ScrollDirection.DOWN, 8);
            ok(down > 2, `scrolling down rolls it forwards (${down.toFixed(1)})`);
            await sleep(1500);
            ok(pose().ball === 0, '  and it lands on its feet');
            const up = await roll(Clutter.ScrollDirection.UP, 8);
            ok(up < -2, `scrolling up rolls it backwards (${up.toFixed(1)})`);
            await sleep(1500);
            settings.set_boolean('roll-on-scroll', false);
            ok(await roll(Clutter.ScrollDirection.DOWN, 4) === 0, '  not when it is switched off');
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
            ok(overlay()._coat.eyes === 'rings', 'the shadow brings its own ring eyes');
            ok(overlay()._coat.edge, '  and a white outline');
            settings.set_string('outline', 'off');
            ok(!overlay()._coat.edge, '  unless you want none');
            settings.set_string('outline', 'match');
            await move(420, 330, 300);
            await sleep(1500);
            await shot('h-shadow');
            const brain = overlay()._brain;
            for (let i = 0; i < 100 && pose().sit < 1; i++) // it strolls round the dot first
                await sleep(50);
            brain._groom = 0;
            brain._still = 3;
            brain._nextGroom = 0;
            brain._toy = true;
            let nudge = 0, burst = 0;
            for (let i = 0; i < 40; i++) {
                nudge = Math.max(nudge, brain.nudge);
                burst = Math.max(burst, brain.burst);
                await sleep(20);
            }
            ok(nudge > 0 && !burst, '  pats the dot');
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
                return `hot ${tracker.get_hot()} of ${s?.get_width()}x${s?.get_height()}`;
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
                if (name === 'wait') {
                    overlay()._brain.setWaits(['sip']);
                    for (let i = 0; i < 30 && !(pose().sip === 1); i++)
                        await sleep(150);
                    ok(pose().sip === 1, '  and it has a drink while it waits');
                }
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

        // Each story once, asked for, with a picture every now and then.
        const surprise = async (kind, seconds, pictures, each = async () => {}) => {
            const brain = overlay()._brain, seen = new Set();
            settings.set_strv('surprises', [kind]);
            await move(x, y + 3, 50);
            overlay().surprise(kind);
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
                    return ok(kind === 'tail' || kind === 'midnight' ? !shown : shown, `${kind}: plays and ends (${[...seen]}, ${(t - started).toFixed(0)} s)`);
            }
            return ok(false, `${kind} does not end`);
        };
        scenarios.stories = async () => {
            await move(800, 480, 200);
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

        // The panel under the icon in the top bar, with real clicks.
        const middle = actor => {
            const [ax, ay] = actor.get_transformed_position();
            return [ax + actor.width / 2, ay + actor.height / 2];
        };
        const press1 = async actor => {
            // On the long page it may be further down.
            const bar = panel?._more.vadjustment;
            if (bar && panel._more.contains(actor)) {
                bar.value += middle(actor)[1] - middle(panel._more)[1];
                await sleep(60);
            }
            await move(...middle(actor), 120);
            await sleep(60);
            await click();
            await sleep(150);
        };
        const openPanel = async () => {
            await press1(cat._indicator);
            await sleep(500);
        };
        const {_panel: panel} = cat, {menu} = cat._indicator;
        const radio = (key, id) => panel._radios.find(r => r.key === key && r.id === id).button;
        const flip = key => panel._flips.find(f => f.key === key).button;
        const seated = async () => {
            for (let i = 0; i < 40 && !(overlay()._brain._perch?.up); i++)
                await sleep(100);
            return overlay()._brain;
        };
        const cardTop = () => panel._card.get_transformed_position()[1];
        scenarios.panel = async () => {
            await openPanel();
            ok(menu.isOpen, 'a click on the icon opens the panel');
            await move(1150, 500, 200);
            let brain = await seated();
            ok(Math.abs(brain.y - cardTop()) < 3, `the cat sits on it (${Math.round(brain.y)}, its top is ${Math.round(cardTop())})`);
            await sleep(600);
            await shot('i-panel');
            const [, , mask] = global.get_pointer();
            ok(!mask && panel._card.height < 640, `fits (${panel._card.width}x${panel._card.height})`);
            ok(panel._pages.height >= panel._home.child.height - 1, '  without scrolling');
            for (const coat of ['marmalade', 'shadow', 'snow', 'midnight']) {
                await press1(radio('coat', coat));
                ok(settings.get_string('coat') === coat && overlay()._coat.id === coat && radio('coat', coat).checked && menu.isOpen, `chooses ${coat}`);
            }
            await press1(radio('spirit', 'calm'));
            ok(settings.get_string('spirit') === 'calm' && !panel._stickers.get('box').own.reactive, 'calm: nothing to tick');
            await shot('i-calm');
            await press1(radio('spirit', 'playful'));
            await press1(panel._stickers.get('tail').own);
            ok(!settings.get_strv('surprises').includes('tail') && settings.get_strv('surprises').length === 5, 'a surprise can be left out');
            await press1(panel._stickers.get('tail').own);
            ok(settings.get_strv('surprises').length === 6, '  and put back');
            await press1(panel._stickers.get('mouse').play);
            let kind = null;
            for (let i = 0; i < 30 && !kind; i++) {
                await sleep(100);
                kind = brain._surprises._kind;
            }
            await sleep(1500);
            await shot('i-mouse');
            ok(brain.prop?.kind === 'mouse' && menu.isOpen, `a sticker shows its surprise (${brain.prop?.kind})`);
            await press1(flip('sounds'));
            ok(settings.get_boolean('sounds'), 'the sounds switch');
            settings.set_boolean('sounds', false);
            // The slider: a cat that grows while you drag, and a panel that moves only afterwards.
            const [sx, sy] = middle(panel._slider), before = cardTop();
            await move(sx, sy, 100);
            press(Clutter.BUTTON_PRIMARY, true);
            await move(sx + 40, sy, 200);
            ok(settings.get_int('size') > 120 && cardTop() === before, `the slider makes it bigger (${settings.get_int('size')})`);
            press(Clutter.BUTTON_PRIMARY, false);
            await sleep(900);
            brain = await seated();
            await sleep(500);
            ok(cardTop() > before + 20 && Math.abs(brain.y - cardTop()) < 3, '  and the panel makes room for it');
            await shot('i-big');
            settings.set_int('size', 84);
            await sleep(400);
            menu.close();
            await sleep(400);
            await move(600, 600, 300);
            await sleep(900);
            ok(Math.hypot(brain.x - 600, brain.y - 600) < 200 && !panel._timeline.is_playing(), 'closed: it comes back to the pointer, and the pictures stop');
        };
        scenarios.panel2 = async () => {
            await openPanel();
            const more = panel._footer.get_last_child(), height = panel._card.height;
            await press1(more);
            ok(panel._more.visible && panel._card.height === height, 'more settings, in the same place');
            await shot('j-more');
            for (const [key, id] of [['eyes', 'rings'], ['outline', 'off'], ['dot', 'red'], ['pointer', 'signs']]) {
                await press1(radio(key, id));
                ok(settings.get_string(key) === id && radio(key, id).checked, `chooses ${key} ${id}`);
            }
            await press1(flip('keep-pointer'));
            ok(settings.get_boolean('keep-pointer') && !radio('dot', 'red').reactive, 'no dot: no colour to choose');
            await press1(flip('keep-pointer'));
            await press1(flip('sit-on-windows'));
            await press1(flip('funny-clicks'));
            await press1(flip('dizzy'));
            await press1(flip('roll-on-scroll'));
            ok(!overlay()._brain._giddy && !overlay()._brain._rolls, 'no dizziness and no rolling');
            ok(!settings.get_boolean('sit-on-windows') && !settings.get_boolean('funny-clicks'), 'the other switches');
            await shot('j-changed');
            await press1(panel._more.child.get_last_child());
            ok(['eyes', 'outline', 'dot', 'pointer', 'sit-on-windows'].every(k => settings.get_user_value(k) === null), 'reset everything');
            await press1(panel._back);
            ok(panel._home.visible, 'and back');
            await press1(panel._show);
            ok(settings.get_boolean('paused') && !overlay() && !radio('coat', 'snow').reactive && menu.isOpen, 'a hidden cat has nothing to choose');
            await shot('j-hidden');
            await press1(panel._show);
            const brain = await seated();
            ok(overlay() && brain._perch?.up, '  and it comes back to its place');
            // With the keyboard only.
            const keys = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
            const key = async k => {
                keys.notify_keyval(now(), k, Clutter.KeyState.PRESSED);
                keys.notify_keyval(now(), k, Clutter.KeyState.RELEASED);
                await sleep(120);
            };
            menu.close();
            await sleep(300);
            menu.open();
            menu.actor.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
            for (let i = 0; i < 4; i++)
                await key(Clutter.KEY_Tab);
            const focus = global.stage.get_key_focus();
            await key(Clutter.KEY_Return);
            ok(settings.get_string('coat') !== 'midnight' && focus instanceof St.Button, `Tab and Enter choose a cat (${settings.get_string('coat')})`);
            await key(Clutter.KEY_Escape);
            ok(!menu.isOpen, 'Escape closes it');
            new Gio.Settings({schema_id: 'org.gnome.desktop.interface'}).set_string('color-scheme', 'prefer-light');
            await sleep(500);
            settings.set_string('coat', 'marmalade');
            await openPanel();
            await sleep(1200);
            await shot('j-light');
            ok(panel._card.has_style_class_name('light') === (Main.getStyleVariant() === 'light'), 'follows light and dark');
        };

        // An hour of work in a moment: it asks for a break, and is glad when you are back.
        scenarios.breaks = async () => {
            await move(700, 500, 300);
            await sleep(900);
            const o = overlay(), brain = o._brain;
            o._forgetClock(); // this scenario is the clock
            let t = o._lookedAt;
            const work = (seconds, idle) => { for (let i = 0; i < seconds; i += 5) o._lookAtClock(t += 5000, idle ?? 1); };
            work(49 * 60);
            ok(!brain._strike, 'fifty minutes are not up yet');
            work(120);
            work(5, 4);
            ok(!!brain._skit, 'asks for a break in the next lull');
            const said = new Set();
            let sip = 0, rode = Infinity;
            for (let i = 0; i < 36 && sip < 1; i++) {
                await move(700 + 300 * (i % 2), 500, 250);
                await sleep(250);
                if (brain.word.age)
                    said.add(brain.word.text);
                if (brain._act?.flat)
                    rode = Math.min(rode, Math.abs(brain.x - brain._px));
                if (i === 5)
                    await shot('b-break');
                sip = Math.max(sip, pose().sip);
            }
            ok(rode < 40 && sip === 1 && said.has('51 min!'), `rides on the dot, then sits down with a coffee (${[...said]})`);
            for (let i = 0; i < 60 && (brain._strike || brain._skit); i++)
                await sleep(300);
            o._lookAtClock(t += 5000, 400);
            ok(o._care.away && o._care.worked === 0, 'being away starts it afresh');
            o._lookAtClock(t += 5000, 0);
            ok(brain.word.age && brain.word.text === 'Hi!', '  and it says hello');
            await sleep(400);
            await shot('b-back');
            settings.set_string('break-after', 'off');
            work(3 * 3600);
            ok(!brain._strike && !brain._skit, 'never, if you say so');
        };

        // The rest of what it does for you, with the clock in our hands.
        scenarios.care = async () => {
            await move(700, 500, 300);
            await sleep(900);
            const o = overlay(), brain = o._brain, said = async () => {
                const words = new Set();
                for (let i = 0; i < 90 && (brain._strike || brain.word.age); i++) {
                    if (brain.word.age)
                        words.add(brain.word.text);
                    await sleep(120);
                }
                return [...words].join();
            };
            o._forgetClock();
            let t = o._lookedAt;
            const pass = (seconds, idle = 1) => { for (let i = 0; i < seconds && !brain._strike; i += 5) o._lookAtClock(t += 5000, idle); };
            settings.set_string('break-after', 'off');
            settings.set_boolean('rest-eyes', true);
            pass(23 * 60);
            await sleep(1500);
            await shot('c-eyes');
            const eyes = await said();
            ok(eyes === 'Look away!,20 seconds', `rests your eyes (${eyes})`);
            settings.set_boolean('rest-eyes', false);
            settings.set_string('focus', '25');
            ok(brain.word.text === 'Shh!' && brain._calm, 'focus: it goes quiet');
            await said(); // the clock is about to jump, the word is not
            pass(25 * 60);
            await sleep(1500);
            await shot('c-focus');
            const done = await said();
            ok(done === '25 min done!,Break?' && settings.get_string('focus') === 'off' && !brain._calm, `  and tells you when it is over (${done})`);
            t += 1;
            Object.defineProperty(o, '_power', {get: () => ({level: 9, charging: false})});
            pass(5);
            const hungry = await said();
            ok(hungry === 'Hungry!,9% left', `gets hungry with the battery (${hungry})`);
        };

        // The other animal: it flies, lands, strikes, and sits on things like the cat does.
        scenarios.falcon = async () => {
            settings.set_string('coat', 'horus');
            await move(300, 500, 200);
            await sleep(900);
            const flight = move(1300, 420, 700);
            await sleep(420);
            ok(pose().fly > 0.9, `flies after the pointer (${pose().fly.toFixed(2)})`);
            await shot('f-fly');
            await flight;
            for (const i of [1, 2, 3, 4]) {
                await sleep(90);
                await shot(`f-land${i}`);
            }
            await sleep(700);
            ok(pose().fly === 0, '  and lands');
            press(Clutter.BUTTON_PRIMARY, true);
            await sleep(130);
            await shot('f-strike1');
            await sleep(200);
            ok(pose().swat === 0.4, '  strikes, and holds what it has');
            await shot('f-strike2');
            press(Clutter.BUTTON_PRIMARY, false);
            await sleep(500);
            overlay()._brain.meow(); // a real click would open the menu of the desktop
            await sleep(160);
            await shot('f-cry');
            await sleep(1200);
            for (const coat of ['sahara', 'blizzard']) {
                settings.set_string('coat', coat);
                await sleep(200);
                await shot(`f-${coat}`);
            }
            await openPanel();
            await seated();
            await sleep(700);
            await shot('f-panel');
            ok(Math.abs(overlay()._brain.y - cardTop()) < 3, '  sits on the panel');
        };

        // What the panel costs the desktop while it is open.
        scenarios.panelspeed = async () => {
            St.Settings.get().uninhibit_animations(); // the shell holds them back without a graphics card
            await openPanel();
            await seated();
            const sketches = panel._alive.map(a => a.sketch);
            let spent = 0, count = 0, frames = 0;
            for (const s of sketches) {
                const {_paint} = s;
                s._paint = cr => {
                    const t = now();
                    _paint(cr);
                    spent += now() - t;
                    count++;
                };
            }
            const id = global.stage.connect('after-paint', () => frames++), t0 = now();
            await sleep(4000);
            const secs = (now() - t0) / 1e6;
            global.stage.disconnect(id);
            const cost = {spent, count};
            const looks = () => panel._portraits.map(p => p._yaw);
            await move(200, 700, 300);
            await sleep(900);
            const left = looks();
            await move(1590, 700, 300);
            await sleep(900);
            ok(looks().every((v, i) => Math.abs(v - left[i]) > 0.2), 'all the heads follow the pointer');
            ok(cost.spent / 1e6 / secs < 0.36, `the pictures take ${(cost.spent / 1e4 / secs).toFixed(0)} % of the time, ${(cost.spent / 1000 / frames).toFixed(1)} ms per frame; ${(cost.count / secs / sketches.length).toFixed(0)} a second each`);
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

        // What it costs the battery: the processor time of the whole shell in each state, drawing on the CPU here.
        scenarios.power = async () => {
            const cpu = () => {
                const [, bytes] = GLib.file_get_contents('/proc/self/stat');
                const f = new TextDecoder().decode(bytes).split(') ')[1].split(' ');
                return (Number(f[11]) + Number(f[12])) / 100;
            };
            const state = async (name, secs, during = () => sleep(secs * 1000)) => {
                const t = now(), c = cpu(), steps = countSteps();
                await during();
                const used = (cpu() - c) / ((now() - t) / 1e6) * 100;
                say(`ok   ${name.padEnd(26)} ${used.toFixed(1).padStart(5)} % of a core, ${(steps() / ((now() - t) / 1e6)).toFixed(0)} steps/s`);
                return used;
            };
            const walk = async () => {
                for (let i = 0; i < 6; i++)
                    await move(i % 2 ? 400 : 1200, 300 + 60 * i, 900);
            };
            const brain = overlay()._brain;
            brain.setSurprises([], 'calm');
            overlay().setHidden('test', true);
            await sleep(500);
            await state('no cat, pointer still', 3);
            await state('no cat, pointer moving', 0, walk);
            overlay().setHidden('test', false);
            await state('cat, pointer moving', 0, walk);
            await sleep(2500);
            brain._toy = false; // only sitting: no game with the dot now, which is drawn at full speed
            const sitting = await state('sitting', 4);
            brain._still = 12.5;
            await sleep(2500);
            await state('asleep', 4);
            brain._slept = 100;
            await sleep(400);
            const frozen = await state('fast asleep', 3);
            ok(frozen < sitting / 3, 'costs next to nothing once fast asleep');
        };

        await scenarios[SCENARIO]();
        say('DONE');
    }
}
