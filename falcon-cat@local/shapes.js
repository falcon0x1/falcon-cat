// Which shape is the pointer showing? The shell only hands out its picture, so this
// compares that picture with the ones in the cursor theme. No shell imports here:
// tools/test-shapes.js runs it on its own.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.File.prototype, 'load_contents_async');

const GRID = 16;             // pictures are compared as GRID x GRID cells of opacity and brightness
const CELLS = GRID * GRID;
const MAX_DIFFERENCE = 0.035; // mean over the values; other shapes are well above it
const SIZES = [24, 48];      // reference sizes; anything between or beyond is close to one

// What the paws can say: resize along an angle, link, text, busy, grab. Shapes with
// kind null are here to be recognised as "leave this one alone".
const resize = angle => ({kind: 'resize', angle});
const ARROW = {kind: 'arrow'}, OTHER = {kind: null};
const NAMES = new Map([
    ...['default', 'left_ptr'].map(n => [n, ARROW]),
    ...['e-resize', 'w-resize', 'ew-resize', 'col-resize'].map(n => [n, resize(0)]),
    ...['nw-resize', 'se-resize', 'nwse-resize'].map(n => [n, resize(Math.PI / 4)]),
    ...['n-resize', 's-resize', 'ns-resize', 'row-resize'].map(n => [n, resize(Math.PI / 2)]),
    ...['ne-resize', 'sw-resize', 'nesw-resize'].map(n => [n, resize(-Math.PI / 4)]),
    ['pointer', {kind: 'link'}],
    ['text', {kind: 'text'}],
    ['wait', {kind: 'busy'}],
    ['progress', {kind: 'busy', arrow: true}],
    ['grab', {kind: 'grab'}],
    ['grabbing', {kind: 'grab', closed: true}],
    ...['help', 'context-menu', 'copy', 'alias', 'move', 'no-drop', 'not-allowed', 'crosshair',
        'cell', 'all-scroll', 'vertical-text', 'zoom-in', 'zoom-out'].map(n => [n, OTHER]),
]);

/**
 * A small fingerprint of a cursor picture: opacity and brightness over a grid, then the hotspot.
 *
 * @param {number} width - pixels
 * @param {number} height - pixels
 * @param {number} hotX - pixels
 * @param {number} hotY - pixels
 * @param {Uint8Array} data - 4 bytes per pixel, the last one opacity
 * @param {number} start - where the first pixel is
 * @param {number} stride - bytes per row
 * @param {boolean} premultiplied - whether the colours already include the opacity
 */
export function fingerprint(width, height, hotX, hotY, data, start, stride, premultiplied) {
    const cells = new Float32Array(2 * CELLS);
    // Sample finely enough that every cell gets the same number of samples.
    const per = Math.max(3, Math.ceil(Math.max(width, height) / GRID)), side = GRID * per;
    const unit = 1 / (per * per * 255);
    for (let j = 0; j < side; j++) {
        const line = start + Math.floor((j + 0.5) * height / side) * stride, row = Math.floor(j / per) * GRID;
        for (let i = 0; i < side; i++) {
            const at = line + Math.floor((i + 0.5) * width / side) * 4, cell = row + Math.floor(i / per);
            const alpha = data[at + 3];
            if (!alpha)
                continue;
            // The mean of red, green and blue, so their order does not matter.
            const light = (data[at] + data[at + 1] + data[at + 2]) / 3;
            cells[cell] += alpha * unit;
            cells[CELLS + cell] += (premultiplied ? light : light * alpha / 255) * unit;
        }
    }
    return {cells, hotX: hotX / width, hotY: hotY / height};
}

// Mean difference, or Infinity as soon as it is sure to be `limit` or more.
const difference = (a, b, limit) => {
    if (Math.abs(a.hotX - b.hotX) > 0.09 || Math.abs(a.hotY - b.hotY) > 0.09)
        return Infinity;
    const p = a.cells, q = b.cells, enough = limit * p.length;
    let d = 0;
    for (let i = 0; i < p.length; i++) {
        d += Math.abs(p[i] - q[i]);
        if (d >= enough)
            return Infinity;
    }
    return d / p.length;
};

/**
 * Fingerprints of the pictures in an Xcursor file: at the sizes nearest SIZES. Of an
 * animation every third frame will do: the ones between look much the same.
 *
 * @param {Uint8Array} bytes - the whole file
 */
export function readXcursor(bytes) {
    const IMAGE = 0xfffd0002, view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u32 = at => view.getUint32(at, true);
    if (bytes.length < 16 || u32(0) !== 0x72756358) // "Xcur"
        return [];
    const images = [];
    for (let i = 0, at = u32(4); i < u32(12); i++, at += 12) {
        if (u32(at) === IMAGE)
            images.push({size: u32(at + 4), at: u32(at + 8)});
    }
    const available = [...new Set(images.map(i => i.size))];
    const wanted = new Set(SIZES.map(s => available.reduce((a, b) => Math.abs(b - s) < Math.abs(a - s) ? b : a, available[0])));
    const seen = new Map();
    return images.filter(({size}) => {
        const n = seen.get(size) ?? 0;
        seen.set(size, n + 1);
        return wanted.has(size) && n % 3 === 0;
    }).map(({at}) => {
        const width = u32(at + 16), height = u32(at + 20), pixels = at + 36;
        return fingerprint(width, height, u32(at + 24), u32(at + 28), bytes, pixels, width * 4, true);
    });
}

export class ShapeLibrary {
    constructor() {
        this._known = [];
        this._cancellable = null;
    }

    get ready() {
        return this._known.length > 0;
    }

    /**
     * Learn the shapes of a theme. Sandboxed apps bring the stock themes, so learn those too.
     *
     * @param {string} theme - name of the cursor theme
     */
    async load(theme) {
        this.cancel();
        const cancellable = this._cancellable = new Gio.Cancellable();
        const roots = [`${GLib.get_home_dir()}/.icons`, `${GLib.get_user_data_dir()}/icons`,
            ...GLib.get_system_data_dirs().map(d => `${d}/icons`), '/usr/share/icons'];
        const known = [];
        for (const name of new Set([theme, 'Yaru', 'Adwaita'])) {
            await Promise.all([...NAMES].map(async ([shape, meaning]) => {
                for (const root of new Set(roots)) {
                    try {
                        const file = Gio.File.new_for_path(`${root}/${name}/cursors/${shape}`);
                        const [bytes] = await file.load_contents_async(cancellable);
                        for (const print of readXcursor(bytes)) {
                            if (!known.some(k => k.meaning === meaning && difference(print, k.print, 0.008) < 0.008))
                                known.push({print, meaning});
                        }
                        return;
                    } catch {
                        // Not in this folder, or not a cursor: try the next one.
                    }
                }
            }));
            if (cancellable.is_cancelled())
                return;
        }
        this._known = known;
    }

    cancel() {
        this._cancellable?.cancel();
        this._cancellable = null;
    }

    /**
     * @param {object} print - from fingerprint()
     * @returns {object|null} {kind, angle, ...}, or null for a picture no theme has
     */
    identify(print) {
        let best = null, least = MAX_DIFFERENCE;
        for (const k of this._known) {
            const d = difference(print, k.print, least);
            if (d < least) {
                least = d;
                best = k;
            }
        }
        return best?.meaning ?? null;
    }
}
