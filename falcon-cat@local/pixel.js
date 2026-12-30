// A cat made of squares. rig.js works out where everything is, as for the other cats; here it lands
// on a coarse grid, and gets a hat.
const {abs, min, max, round, floor, ceil, cos, sin, hypot} = Math;

/** The side of one square, in cat units. */
export const CELL = 4;
const W = 56, H = 54, X0 = 28, Y0 = 41;            // the grid, and the square the cat's origin is in
const BLACK = [.02, .02, .03], WHITE = [1, 1, 1], GREY = [.78, .78, .8], TONGUE = [.91, .45, .5];
const NONE = 0, LINE = 1, BASE = 2, FAR = 3, EYE = 4, SHINE = 5, BAND = 6, MOUTH = 7, COVER = 8, PAGE = 9, PAGE_DARK = 10, RIM = 11;

// What is not a circle, drawn in squares: a dot is left alone.
const RINGS = {
    5: ['.###.', '#   #', '#   #', '#   #', '.###.'],
    4: ['.##.', '#  #', '#  #', '#  #', '.##.'],
    3: ['.#.', '# #', '# #', '# #', '.#.'],
};
const HAT = ['.kkkkkk.', '.kbbbbk.', '.kbbbbk.', '.kbbbbk.', '.kooook.', 'kkkkkkkk'];
const HAT_KEY = {k: LINE, b: BASE, o: BAND};

const near = (v, step) => round(v / step) * step;

/** Few directions and few steps, like a sheet of sprites. */
export function snap(pose) {
    const out = {...pose, yaw: near(pose.yaw, Math.PI / 8), headYaw: near(pose.headYaw, .3), stride: near(pose.stride, 1 / 8), t: near(pose.t, 1 / 8)};
    if (pose.over)
        out.over = near(pose.over, Math.PI / 8);
    return out;
}

const grid = new Uint8Array(W * H), layer = new Uint8Array(W * H);

function stamp(rows, x, y, key) {
    rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
            const c = key[row[i]], gx = x + i, gy = y + j;
            if (c !== undefined && gx >= 0 && gx < W && gy >= 0 && gy < H)
                grid[gy * W + gx] = c;
        }
    });
}

// Circles [x, y, r] in squares; a chain of them gets another one between each two.
function circles(list) {
    const one = (x, y, r) => {
        for (let j = max(1, floor(y - r)); j <= min(H - 2, ceil(y + r)); j++) {
            for (let i = max(1, floor(x - r)); i <= min(W - 2, ceil(x + r)); i++) {
                if (hypot(i - x, j - y) <= r)
                    layer[j * W + i] = 1;
            }
        }
    };
    list.forEach(([x, y, r], n) => {
        one(x, y, r);
        if (n) {
            const [a, b, c] = list[n - 1];
            one((x + a) / 2, (y + b) / 2, (r + c) / 2);
        }
    });
}

// Put the layer on the grid, with a line round it where it lies over something.
function settle(colour, lined) {
    if (lined) {
        for (let k = W; k < W * H - W; k++) {
            if (!layer[k] && grid[k] && (layer[k - 1] || layer[k + 1] || layer[k - W] || layer[k + W]))
                grid[k] = LINE;
        }
    }
    for (let k = 0; k < W * H; k++) {
        if (layer[k])
            grid[k] = colour;
    }
    layer.fill(0);
}

function surround(colour, corners) {
    const add = [];
    for (let k = W + 1; k < W * H - W - 1; k++) {
        if (!grid[k] && (grid[k - 1] || grid[k + 1] || grid[k - W] || grid[k + W] || corners && (grid[k - W - 1] || grid[k - W + 1] || grid[k + W - 1] || grid[k + W + 1])))
            add.push(k);
    }
    for (const k of add)
        grid[k] = colour;
}

/**
 * @param {Cairo.Context} cr - origin on the ground under it, in cat units
 * @param {object} parts - on the screen, in cat units
 * @param {number[][]} parts.body - [x, y, r] from the rump to the shoulders
 * @param {number[][]} parts.tail - [x, y, r] from the root
 * @param {number[][][]} parts.far - legs behind the body
 * @param {number[][][]} parts.near - legs in front of it
 * @param {number[][][]} parts.over - legs in front of the face
 * @param {number[][]} parts.tailOver - the stretch of the tail in front of the body
 * @param {object} parts.head - {x, y, roll, forward, side, facing}: its middle, how far it leans, where it looks
 *     (forward: to the right of the screen, facing: at you) and how wide its two sides lie apart
 * @param {object} parts.face - {blink, happy, angry, wide, dizzy, mouth, weary}
 * @param {boolean} parts.book - lies on a book
 * @param {object} coat - from coats.js
 */
export function drawPixels(cr, {body, tail, far, near: close, over, tailOver, head, face, book}, coat) {
    const put = list => list.map(([x, y, r]) => [x / CELL + X0, y / CELL + Y0, r / CELL]);
    grid.fill(NONE);
    layer.fill(0);

    const paintBody = () => {
    circles(put(tail));
    settle(BASE, false);
    for (const leg of far)
        circles(put(leg));
    settle(FAR, false);
    circles(put(body));
    settle(BASE, true);
    for (const leg of close) {
        circles(put(leg));
        settle(BASE, false);
    }
    };
    const paintHead = () => {
    // The head keeps its shape while it moves, so it goes from square to square as a whole.
    const hx = round(head.x / CELL) + X0, hy = round(head.y / CELL) + Y0, c = cos(head.roll), s = sin(head.roll);
    const turned = abs(head.forward), wide = 8.6 - .9 * turned, high = 5.4;
    const ears = [1, -1].map(side => side * (6.6 - 1.2 * turned) - head.forward * .6);
    for (let j = max(1, hy - 13); j <= min(H - 2, hy + 11); j++) {
        for (let i = max(1, hx - 13); i <= min(W - 2, hx + 13); i++) {
            const x = (i - hx) * c + (j - hy) * s, y = (j - hy) * c - (i - hx) * s;
            const skull = abs(x / wide) ** 3 + abs(y / high) ** 3 <= 1;
            const ear = ears.some(e => y < 0 && y >= -9.6 && abs(x - e - .16 * (y + 4) * (e > 0 ? -1 : 1)) <= .55 + .42 * (y + 9.6));
            if (skull || ear)
                layer[j * W + i] = 1;
        }
    }
    settle(BASE, true);

    const at = (x, y) => [round(hx + x * c - y * s), round(hy + x * s + y * c)];
    if (head.facing > -.05) {
        for (const side of [1, -1]) {
            // They slide round with the face, and the far one gets narrow.
            const x = head.side * side * 4 + head.forward * 5.2, room = wide - abs(x);
            if (room < 1.2)
                continue;
            const w = room > 3 ? 5 : room > 2 ? 4 : 3, [ex, ey] = at(x, .6), left = ex - floor(w / 2), top = ey - 2, inner = x > head.forward * 5.2 ? -1 : 1;
            const bar = '#'.repeat(w), gap = `#${' '.repeat(w - 2)}#`, key = {'#': EYE, ' ': coat.eyes === 'bright' ? LINE : BASE, 'w': SHINE};
            const slope = [0, 1, 2].map(k => { const row = Array(w).fill('.'); for (let i = 0; i < w; i++) { if (floor(i * 3 / w) === (inner > 0 ? k : 2 - k)) row[i] = '#'; } return row.join(''); });
            if (face.dizzy)
                stamp(w > 3 ? ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'].map(r => w === 5 ? r : r.slice(0, 2) + r.slice(3)) : ['#.#', '#.#', '.#.', '#.#', '#.#'], left, top, key);
            else if (face.happy)
                stamp([bar.replace(/^#|#$/g, '.'), gap.replace(/ /g, '.')], left, top + 2, key);
            else if (face.blink > .75)
                stamp([gap.replace(/ /g, '.'), bar.replace(/^#|#$/g, '.')], left, top + 2, key);
            else if (face.angry)
                stamp(slope, left, top + 1, key);
            else if (face.blink > .3 || face.weary)
                stamp([bar, gap, bar.replace(/^#|#$/g, '.')], left, top + 2, key);
            else {
                stamp(RINGS[w], left, top, key);
                if (face.wide || coat.eyes === 'bright')
                    stamp(w > 3 ? ['ww', 'w.'] : ['w'], left + 1, top + 1, key);
            }
        }
        if (face.mouth > .25 && head.facing > 0) {
            const [mx, my] = at(head.forward * 6, 4.2);
            stamp(face.mouth > .6 ? ['###', '###'] : ['##'], mx - 1, my - 1, {'#': MOUTH});
        }
    }
    {
        // It leans with the head, one square a row.
        const [tx, ty] = at(-head.forward * .8, -7.2);
        if (abs(head.roll) < 1.2) {
            HAT.forEach((row, j) => stamp([row], tx - 4 + round((HAT.length - 1 - j) * head.roll * .9), ty - HAT.length + 1 + j, HAT_KEY));
        }
    }
    };
    if (head.behind) {
        paintHead();
        paintBody();
    } else {
        paintBody();
        paintHead();
    }
    for (const leg of over) {
        circles(put(leg));
        settle(BASE, true);
    }
    if (tailOver.length) {
        circles(put(tailOver));
        settle(BASE, true);
    }
    surround(LINE, false);
    if (book) {
        const w = 34, x = X0 - w / 2, y = Y0 + 1;
        stamp(['#'.repeat(w), 'k' + 'c'.repeat(w - 2) + 'k', 'kc' + 'p'.repeat(w - 3) + 'k', 'kc' + 'pppppd'.repeat(6).slice(0, w - 3) + 'k', 'k' + 'c'.repeat(w - 2) + 'k', 'k'.repeat(w)], x, y, {'#': LINE, k: LINE, c: COVER, p: PAGE, d: PAGE_DARK});
    }
    if (coat.edge)
        surround(RIM, true);

    // One path for each colour, a rectangle for each run; what is under a colour has its colour's line.
    const paint = (colour, take) => {
        cr.setSourceRGB(...colour);
        for (let j = 0; j < H; j++) {
            for (let i = 0; i < W; i++) {
                if (!take(grid[j * W + i]))
                    continue;
                const from = i;
                while (i < W && take(grid[j * W + i]))
                    i++;
                cr.rectangle((from - X0 - .5) * CELL, (j - Y0 - .5) * CELL, (i - from) * CELL, CELL);
            }
        }
        cr.fill();
    };
    const shade = coat.base.map(v => v * .72);
    if (coat.edge)
        paint(coat.outline, v => v > 0);
    paint(BLACK, v => v > 0 && v !== RIM);
    paint(coat.base, v => v === BASE || v === EYE || v === SHINE);
    for (const [id, colour] of [[FAR, shade], [EYE, coat.eye], [SHINE, WHITE], [BAND, coat.eye], [MOUTH, TONGUE], [COVER, coat.nose], [PAGE, WHITE], [PAGE_DARK, GREY]])
        paint(colour, v => v === id);
}

const COFFEE = [.42, .26, .16], MILK = [.89, .72, .5], RED = [.89, .33, .36], GLASS = [.9, .94, .97];

/**
 * The drink or the book of the cat made of squares; as drawTreat() in props.js.
 *
 * @param {Cairo.Context} cr - origin on the ground under it, in cat units
 * @param {object} pose
 */
export function drawPixelTreat(cr, pose) {
    const {yaw, sip, read, treatAge} = pose, side = cos(yaw) >= 0 ? 1 : -1, out = sip || read;
    const x0 = side * (sip ? 10 : 9), y0 = 5, step = floor(treatAge * 4);
    const rows = [], key = {k: BLACK, g: GLASS, c: COFFEE, m: MILK, w: WHITE, r: RED, s: GREY, e: [1, 1, 1]};
    if (sip) {
        const empty = min(4, floor(treatAge % 22 / 4.4));
        rows.push('.rr......', '..rr.....', '...rr....', '....rr...', '.....r...', '.....r...', 'kkkkkkkkk');
        for (let i = 0; i < 6; i++)
            rows.push('k' + (i < empty ? 'ggggggg' : i === empty ? 'mmwwmmm' : i === empty + 1 ? 'cmcwwmc' : 'cwccccc') + 'k');
        rows.push('.kkkkkkk.');
    } else {
        const turn = step % 13, up = turn === 10 ? '........www.......' : turn === 11 ? '.......ww.........' : turn === 12 ? '.....www..........' : '..................';
        rows.push(up, '.kkkkkkk..kkkkkkk.', 'kwwwwwwwkkwwwwwwwk', 'kwsssswwkkwsssswwk', 'kwwwwwwwkkwwwwwwwk', 'kwssswwwkkwsssswwk', 'krrrrrrrkkrrrrrrrk', '.kkkkkkkkkkkkkkkk.');
    }
    const h = rows.length, w = rows[0].length, shown = ceil(h * min(1, out));
    const paint = (colour, take) => {
        cr.setSourceRGB(...colour);
        for (let j = -1; j <= shown; j++) {
            for (let i = -1; i <= w; i++) {
                if (take(i, j))
                    cr.rectangle((x0 - floor(w / 2) + (side < 0 && sip ? w - 1 - i : i) - .5) * CELL, (y0 - shown + j + .5) * CELL, CELL, CELL);
            }
        }
        cr.fill();
    };
    const at = (i, j) => j >= 0 && j < shown && i >= 0 && i < w && rows[j][i] !== '.' ? rows[j][i] : null;
    const by = (i, j) => [-1, 0, 1].some(a => [-1, 0, 1].some(b => at(i + a, j + b)));
    paint(WHITE, (i, j) => by(i, j));
    paint(BLACK, (i, j) => at(i, j));
    for (const c in key)
        paint(key[c], (i, j) => at(i, j) === c);
}
