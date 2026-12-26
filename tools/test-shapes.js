// gjs -m tools/test-shapes.js : every picture of the installed Yaru and Adwaita cursors, at every
// size, must be recognised as what it is, or at worst not at all; never as something else.
import GLib from 'gi://GLib';
import System from 'system';
import {ShapeLibrary, fingerprint} from '../falcon-cat@local/shapes.js';

const EXPECT = {'default': 'arrow', 'ew-resize': 0, 'e-resize': 0, 'w-resize': 0, 'col-resize': 0, 'ns-resize': 90, 'n-resize': 90, 's-resize': 90, 'row-resize': 90,
    'nwse-resize': 45, 'nw-resize': 45, 'se-resize': 45, 'nesw-resize': -45, 'ne-resize': -45, 'sw-resize': -45, 'pointer': 'link', 'text': 'text', 'wait': 'busy',
    'progress': 'busy', 'grab': 'grab', 'grabbing': 'grab', 'not-allowed': null, 'crosshair': null, 'zoom-in': null, 'help': null, 'cell': null, 'all-scroll': null};
const library = new ShapeLibrary();
const t0 = GLib.get_monotonic_time();
await library.load('Yaru');
print(`loaded ${library._known.length} pictures in ${((GLib.get_monotonic_time() - t0) / 1000).toFixed(0)} ms`);
let wrong = 0, missed = 0, total = 0, spent = 0;
for (const theme of ['Yaru', 'Adwaita']) {
    for (const [name, want] of Object.entries(EXPECT)) {
        const [, b] = GLib.file_get_contents(`/usr/share/icons/${theme}/cursors/${name}`);
        const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u = a => v.getUint32(a, true);
        for (let i = 0, e = u(4); i < u(12); i++, e += 12) {
            if (u(e) !== 0xfffd0002)
                continue;
            const at = u(e + 8), w = u(at + 16), h = u(at + 20), t = GLib.get_monotonic_time();
            const got = library.identify(fingerprint(w, h, u(at + 24), u(at + 28), b, at + 36, w * 4, true));
            spent += GLib.get_monotonic_time() - t;
            total++;
            const is = got === null ? 'nothing' : got.kind === 'resize' ? Math.round(got.angle * 180 / Math.PI) : got.kind;
            if (is === 'nothing' && want !== null) {
                missed++;
                print(`missed ${theme} ${name} ${u(e + 4)}`);
            } else if (is !== 'nothing' && is !== want) {
                wrong++;
                print(`FAIL ${theme} ${name} ${u(e + 4)} taken for ${is}`);
            }
        }
    }
}
print(`${total} pictures, ${missed} missed, ${wrong} wrong, ${(spent / total / 1000).toFixed(2)} ms each`);
System.exit(wrong || missed > total * 0.02 ? 1 : 0);
