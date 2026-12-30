// The wheel over any app. Wayland tells an extension nothing about it, so this asks the mouse itself.
// The system only allows that after `./install.sh --wheel`; without it nothing here opens.
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import GLib from 'gi://GLib';

Gio._promisify(GioUnix.InputStream.prototype, 'read_bytes_async');

const EVENT = 24;                    // struct input_event: two 64-bit times, then type, code and value
const KEY = 1, REL = 2, ABS = 3;
const WHEEL = 8, ABS_Y = 1, TWO_FINGERS = 0x14d, KEY_A = 30;
const PAUSE = 40;                    // ms between two looks: a fast mouse reports a thousand times a second
const SWIPE = 9;                     // notches in a swipe over the whole height of a touchpad

export class Wheel {
    /**
     * @param {(notches: number) => void} onScroll - down is positive
     * @param {object} [where] - other folders, for the tests
     * @param {string} [where.dev]
     * @param {string} [where.sys]
     */
    constructor(onScroll, {dev = '/dev/input', sys = '/sys/class/input'} = {}) {
        this._onScroll = onScroll;
        this._dev = dev;
        this._sys = sys;
        this._open = new Map();
        this._timers = new Set();
        this._cancellable = new Gio.Cancellable();
        this._natural = ['mouse', 'touchpad'].map(kind => new Gio.Settings({schema_id: `org.gnome.desktop.peripherals.${kind}`}));
        // A mouse can come later, and is only ours a moment after that.
        this._monitor = Gio.File.new_for_path(dev).monitor_directory(Gio.FileMonitorFlags.NONE, null);
        this._monitorId = this._monitor.connect('changed', () => {
            this._soonId ??= this._later(700, () => {
                this._soonId = null;
                this._look();
            });
        });
        this._look();
    }

    /** Whether there is a mouse or a touchpad it may listen to. */
    get active() {
        return this._open.size > 0;
    }

    destroy() {
        this._cancellable.cancel();
        this._monitor.disconnect(this._monitorId);
        this._monitor.cancel();
        this._timers.forEach(id => GLib.source_remove(id));
        this._timers.clear();
        this._open.clear();
    }

    _later(ms, then) {
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timers.delete(id);
            then();
            return GLib.SOURCE_REMOVE;
        });
        this._timers.add(id);
        return id;
    }

    _look() {
        let folder;
        try {
            folder = GLib.Dir.open(this._dev, 0);
        } catch {
            return;
        }
        for (let name = folder.read_name(); name; name = folder.read_name()) {
            if (!name.startsWith('event') || this._open.has(name))
                continue;
            const kind = this._kind(name);
            if (!kind)
                continue;
            try {
                const file = Gio.File.new_for_path(`${this._dev}/${name}`).read(null);
                this._listen(name, kind, file).catch(logError);
            } catch {
                // Not ours to read.
            }
        }
    }

    // 'mouse', 'touchpad', or null for all the rest: never a keyboard.
    _kind(name) {
        const has = (what, bit) => {
            try {
                const [, bytes] = GLib.file_get_contents(`${this._sys}/${name}/device/capabilities/${what}`);
                const words = new TextDecoder().decode(bytes).trim().split(' ').reverse();
                return (BigInt(`0x${words[bit >> 6] ?? 0}`) >> BigInt(bit & 63) & 1n) === 1n;
            } catch {
                return false;
            }
        };
        return has('key', KEY_A) ? null : has('rel', WHEEL) ? 'mouse' : has('key', TWO_FINGERS) && has('abs', ABS_Y) ? 'touchpad' : null;
    }

    async _listen(name, kind, file) {
        const stream = GioUnix.InputStream.new(file.get_fd(), false), device = {two: false, y: null, low: Infinity, high: -Infinity};
        this._open.set(name, stream);
        try {
            for (;;) {
                const bytes = await stream.read_bytes_async(EVENT * 256, GLib.PRIORITY_DEFAULT, this._cancellable);
                if (!bytes.get_size())
                    break;
                const notches = this._read(new DataView(bytes.toArray().slice().buffer), device);
                const [mouse, touchpad] = this._natural;
                if (notches)
                    this._onScroll((kind === 'mouse' ? mouse : touchpad).get_boolean('natural-scroll') ? -notches : notches);
                await new Promise(done => this._later(PAUSE, done));
            }
        } catch {
            // Unplugged, or we are done.
        }
        file.close(null);
        this._open.delete(name);
    }

    // Everything but the wheel and two fingers is skipped, and nothing is kept.
    _read(data, device) {
        let notches = 0;
        for (let at = 0; at + EVENT <= data.byteLength; at += EVENT) {
            const type = data.getUint16(at + 16, true), code = data.getUint16(at + 18, true);
            if (type === REL && code === WHEEL) {
                notches -= data.getInt32(at + 20, true);
            } else if (type === KEY && code === TWO_FINGERS) {
                device.two = data.getInt32(at + 20, true) === 1;
                device.y = null;
            } else if (type === ABS && code === ABS_Y) {
                const y = data.getInt32(at + 20, true);
                // How high the touchpad is shows as you use it.
                device.low = Math.min(device.low, y);
                device.high = Math.max(device.high, y);
                if (device.two && device.y !== null)
                    notches += (y - device.y) / Math.max(800, device.high - device.low) * SWIPE;
                device.y = y;
            }
        }
        return Math.max(-3, Math.min(3, notches));
    }
}
