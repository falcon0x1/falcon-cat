// Plush cat: a handful of 3D spheres, ellipsoids and tapered tubes projected analytically.
// Local axes: f = forward along the heading, s = the cat's right side, u = up.
// Screen axes: x right, y down, d = towards the viewer. The projection is orthonormal, so a
// sphere stays a circle of the same radius and an ellipsoid projects to an exact ellipse.
// Nothing is ever stroked round the body: an outline is the same shape inflated and filled underneath,
// which is exact for circles, cones and ellipsoids, and several times cheaper than a wide stroke.
import Cairo from 'cairo';
import {drawPixels, snap} from './pixel.js';

export const EXTENT = {left: 104, right: 104, up: 158, down: 50};

const {PI, sin, cos, abs, min, max, sqrt, hypot, atan2, acos, floor} = Math;
const TAU = PI * 2, HALF = PI / 2;
let CE = .829, SE = .559;                                          // camera elevation ~34 degrees; a build may have its own
const EDGE = 5.2, LW = 1.5;                                        // sticker edge, contour line

export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };   // also falls, if b < a
export const bump = (a, b, c, d, x) => smooth(a, b, x) * (1 - smooth(c, d, x));
export const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
export const wrap = a => a - TAU * Math.round(a / TAU);
export const lerpN = (a, b, k) => k <= 0 ? a : k >= 1 ? b : a.map((v, i) => v + (b[i] - v) * k);
export const lum = c => .3 * c[0] + .59 * c[1] + .11 * c[2];
export const sc = (v, k) => [v[0] * k, v[1] * k, v[2] * k];

// ---------- palette (a pure function of the coat, cached) ----------
const palettes = new WeakMap();
function palette(coat) {
    let p = palettes.get(coat);
    if (p) return p;
    const {base, mark, belly, line, nose, eye, pattern} = coat, black = [.05, .045, .07], white = [1, 1, 1];
    const face = pattern === 'siamese' ? mark : base;
    const dark = lum(base) < .3, darkFace = lum(face) < .3, pied = pattern === 'calico';
    p = {
        dark, darkFace,
        far: coat.plain ? base : mix(base, line, dark ? .2 : .3),
        ring: coat.build === 'goat' || coat.build === 'ibex' ? black : darkFace ? mix(face, black, .6) : mix(line, black, .72),
        lid: coat.plain ? mix(line, white, .2) : darkFace ? mix(line, white, .45) : mix(line, black, .6),
        pupil: black, white,
        glow: mix(eye, white, .42),
        mouthIn: mix(nose, [.35, .05, .1], .72),
        tongue: mix(nose, [1, .55, .58], .55),
        inner: coat.build === 'goat' || coat.build === 'ibex' ? mix(mark, base, .5) : mix(nose, base, .2),
        muzzle: pied ? dark ? mix(base, belly, .6) : mix(base, white, .6) : pattern === 'siamese' ? mix(mark, base, .1) : belly,
        mouth: lum(pied || pattern !== 'siamese' ? (pied ? base : belly) : mark) < .3 ? mix(line, white, .45) : mix(nose, black, .62),
        bib: pattern === 'siamese' ? mix(base, belly, .8) : pied ? dark ? mix(base, belly, .5) : mix(base, white, .5) : belly,
        paw: pattern === 'tabby' || pattern === 'tuxedo' ? belly : pattern === 'siamese' ? mark : base,
    };
    palettes.set(coat, p);
    return p;
}

// ---------- projection state, rebuilt on every call ----------
// local (f, s, u) -> body roll about the f axis at height AXIS -> yaw -> screen
const AXIS = 22;
let cr, cy, sy, cp, sp, tc = 1, ts = 0, air = 0;           // air = height of a leap; the shadow stays behind
const MID = 27;                            // the middle of a rolled up cat; it goes head over heels round it
const place = (f, s, u) => {
    if (ts || tc < 1) { const h = u - MID; u = MID - f * ts + h * tc; f = f * tc + h * ts; }
    const v = u - AXIS, S = s * cp - v * sp, U = AXIS + s * sp + v * cp + air, Y = f * sy + S * cy;
    return [f * cy - S * sy, Y * SE - U * CE, Y * CE + U * SE];
};
const dir = (f, s, u) => {
    if (ts || tc < 1) { const h = u; u = h * tc - f * ts; f = f * tc + h * ts; }
    const S = s * cp - u * sp, U = s * sp + u * cp, Y = f * sy + S * cy;
    return [f * cy - S * sy, Y * SE - U * CE, Y * CE + U * SE];
};

// ---------- paths; every subpath winds the same way so a union fills solid. e = inflate ----------
const N = 44, CN = [], SN = [];
for (let i = 0; i < N; i++) { CN.push(cos(i / N * TAU)); SN.push(sin(i / N * TAU)); }

const at = (P, x) => { const i = min(P.length - 2, floor(x)), e = x - i; return e <= 0 ? P[i] : lerpN(P[i], P[i + 1], e); };
const atR = (R, x) => { const i = min(R.length - 2, floor(x)); return lerp(R[i], R[i + 1], x - i); };
const sweep = (c, a, d) => {           // arc of d >= 0 radians from angle a, both ends included
    const n = max(1, Math.ceil(d / .25));
    for (let i = 0; i <= n; i++) cr.lineTo(c[0] + c[2] * cos(a + d * i / n), c[1] + c[2] * sin(a + d * i / n));
};
// Tapered tube: the union of the convex hulls of neighbouring circles, as one closed outline.
// P samples, R radii, e = inflate, between two fractional indices a..b
function tube(P, R, e = 0, a = 0, b = P.length - 1) {
    if (b - a < 1e-3) return;
    const C = [];
    const add = x => {
        const p = at(P, x), q = [p[0], p[1], atR(R, x) + e];
        while (C.length) {             // drop circles swallowed by a neighbour (tube pointing at the camera)
            const o = C[C.length - 1], L = hypot(q[0] - o[0], q[1] - o[1]);
            if (L > abs(q[2] - o[2]) + .01) break;
            if (q[2] <= o[2]) return;
            C.pop();
        }
        C.push(q);
    };
    add(a);
    for (let i = floor(a) + 1; i < b; i++) add(i);
    add(b);
    cr.newSubPath();
    const n = C.length - 1;
    if (!n) { sweep(C[0], 0, TAU); cr.closePath(); return; }
    const A = [], B = [];           // tangent angles on either side, unwrapped along the chain
    for (let i = 0, last = 0; i < n; i++) {
        const p = C[i], q = C[i + 1], dx = q[0] - p[0], dy = q[1] - p[1], t = last + wrap(atan2(dy, dx) - last), k = acos(clamp((p[2] - q[2]) / hypot(dx, dy), -1, 1));
        last = t; A.push(t + k); B.push(t - k);
    }
    const joint = (c, u, v) => {       // outer side of a bend gets an arc, a sharp inner side goes through the centre
        const d = v - u;
        if (d > 0) { sweep(c, u, d); return; }
        cr.lineTo(c[0] + c[2] * cos(u), c[1] + c[2] * sin(u));
        if (d < -.2) cr.lineTo(c[0], c[1]);
        cr.lineTo(c[0] + c[2] * cos(v), c[1] + c[2] * sin(v));
    };
    sweep(C[0], A[0], TAU + B[0] - A[0]);
    for (let i = 1; i < n; i++) joint(C[i], B[i - 1], B[i]);
    sweep(C[n], B[n - 1], A[n - 1] - B[n - 1]);
    for (let i = n - 1; i > 0; i--) joint(C[i], A[i], A[i - 1]);
    cr.closePath();
}

export const ell = (c, A, B, C) => [c[0], c[1], A[0] * A[0] + B[0] * B[0] + C[0] * C[0], A[1] * A[1] + B[1] * B[1] + C[1] * C[1], A[0] * A[1] + B[0] * B[1] + C[0] * C[1]];
// smallest convex outline round some projected ellipsoids, from their support functions
function blob(list, e = 0, step = 1, ox = 0, oy = 0) {
    for (let i = 0; i < N; i += step) {
        const nx = CN[i], ny = SN[i];
        let best = -1e9, X = 0, Y = 0;
        for (let j = 0; j < list.length; j++) {
            const E = list[j], gx = E[2] * nx + E[4] * ny, gy = E[4] * nx + E[3] * ny, h = sqrt(gx * nx + gy * ny) || 1, q = E[0] * nx + E[1] * ny + h;
            if (q > best) { best = q; X = E[0] + gx / h; Y = E[1] + gy / h; }
        }
        X += e * nx + ox; Y += e * ny + oy;
        i ? cr.lineTo(X, Y) : cr.moveTo(X, Y);
    }
    cr.closePath();
}
// convex outline round small circles [x, y, _, r, height]; the inflation can grow with the height
function wrapPoints(P, e = 0, grow = false) {
    let lx = 1e9, ly = 1e9, first = true;
    for (let i = 0; i < N; i++) {
        const nx = CN[i], ny = SN[i];
        let best = -1e9, X = 0, Y = 0;
        for (let j = 0; j < P.length; j++) { const p = P[j], r = p[3] + (grow ? e * p[4] : e), q = p[0] * nx + p[1] * ny + r; if (q > best) { best = q; X = p[0] + r * nx; Y = p[1] + r * ny; } }
        if (abs(X - lx) + abs(Y - ly) < .02) continue;
        first ? cr.moveTo(X, Y) : cr.lineTo(X, Y); first = false; lx = X; ly = Y;
    }
    cr.closePath();
}
function trace(P) { for (let i = 0; i < P.length; i++) i ? cr.lineTo(P[i][0], P[i][1]) : cr.moveTo(P[i][0], P[i][1]); }
function poly(P) { if (P.length > 2) { trace(P); cr.closePath(); } }

const ink = (c, a = 1) => cr.setSourceRGBA(c[0], c[1], c[2], a);
const fill = (c, a = 1) => { ink(c, a); cr.fill(); };
const stroke = (c, w, a = 1) => { ink(c, a); cr.setLineWidth(w); cr.stroke(); };
// Catmull-Rom through control rows
export function spline(K, n, closed = false) {
    const out = [], m = closed ? K.length : K.length - 1, L = K.length;
    const g = closed ? i => K[(i + L) % L] : i => K[clamp(i, 0, L - 1)];
    for (let i = 0; i < n + (closed ? 0 : 1); i++) {
        const x = i / n * m, j = min(m - 1, floor(x)), t = x - j, a = g(j - 1), b = g(j), c = g(j + 1), d = g(j + 2), o = [];
        for (let q = 0; q < b.length; q++) o.push(.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t));
        out.push(o);
    }
    return out;
}

// ---------- the surface of an ellipsoid, addressed by unit-sphere directions ----------
export function surface(c, F, S, U, rf, rs, ru) {
    let vx = F[2] / rf, vy = S[2] / rs, vz = U[2] / ru;
    const l = hypot(vx, vy, vz); vx /= l; vy /= l; vz /= l;
    const put = (f, s, u, m = 1) => { f *= rf * m; s *= rs * m; u *= ru * m; return [c[0] + F[0] * f + S[0] * s + U[0] * u, c[1] + F[1] * f + S[1] * s + U[1] * u]; };
    // a direction on screen; anything round the back is pulled to the rim
    const on = (f, s, u) => {
        let q = hypot(f, s, u); f /= q; s /= q; u /= q;
        const z = f * vx + s * vy + u * vz;
        if (z < 0) { f -= z * vx; s -= z * vy; u -= z * vz; q = hypot(f, s, u) || 1; f /= q; s /= q; u /= q; }
        return put(f, s, u);
    };
    const facing = (f, s, u) => (f * vx + s * vy + u * vz) / hypot(f, s, u);
    // tangent frame at azimuth az (towards s) and elevation el
    const frame = (az, el) => {
        const q = [cos(el) * cos(az), cos(el) * sin(az), sin(el)], a = [-sin(az), cos(az), 0], b = [-sin(el) * cos(az), -sin(el) * sin(az), cos(el)];
        return {facing: facing(...q), at: (x, y) => on(q[0] + a[0] * x + b[0] * y, q[1] + a[1] * x + b[1] * y, q[2] + a[2] * x + b[2] * y)};
    };
    // the visible part of a closed patch of any size: cut at the rim, then follow the rim back
    const patch = Q => {
        const out = [], n = Q.length; let exit = null, enter0 = null;
        const D = Q.map(q => { const l_ = hypot(...q); return [q[0] / l_, q[1] / l_, q[2] / l_]; }), Z = D.map(q => q[0] * vx + q[1] * vy + q[2] * vz);
        if (max(...Z) < .13) return out; // only its edge peeps round the rim, maybe on two sides at once
        const cross = (a, b) => { const k = Z[a] / (Z[a] - Z[b]), q = [0, 1, 2].map(j => lerp(D[a][j], D[b][j], k)), l_ = hypot(...q) || 1; return sc(q, 1 / l_); };
        const arc = (a, b) => { for (let i = 0; i <= 6; i++) { const q = [0, 1, 2].map(j => lerp(a[j], b[j], i / 6)), l_ = hypot(...q) || 1; out.push(put(q[0] / l_, q[1] / l_, q[2] / l_, 1.3)); } };
        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            if (Z[i] >= 0) out.push(put(...D[i]));
            if (Z[i] >= 0 && Z[j] < 0) { exit = cross(i, j); out.push(put(...exit)); if (enter0) { arc(exit, enter0); enter0 = null; exit = null; } }
            else if (Z[i] < 0 && Z[j] >= 0) { const q = cross(i, j); if (exit) { arc(exit, q); exit = null; } else enter0 = q; out.push(put(...q)); }
        }
        return out;
    };
    return {on, facing, frame, patch};
}

// ---------- key poses, all [f, s, u, r] ----------
const STAND = {
    body: [[-28, 0, 41, 21.5], [-10, 0, 39, 21], [9, 0, 41, 20.5], [21, 0, 52, 16]], head: [30, 0, 72],
    fhip: [13, 10, 33], hhip: [-27, 10, 34], fpaw: [15, 10.5, 0], hpaw: [-28, 11.5, 0],
    tail: [[-38, 0, 48, 9], [-50, 0, 55, 7.8], [-57, 2, 69, 7.6], [-54, 8, 84, 7.4], [-44, 15, 93, 6.6]],
};
const RUN = {
    body: [[-31, 0, 37, 20], [-10, 0, 36, 19.5], [12, 0, 37, 20], [25, 0, 45, 16]], head: [38, 0, 60],
    fhip: [18, 9, 29], hhip: [-29, 10, 30], fpaw: [20, 9, 0], hpaw: [-26, 10, 0],
    tail: [[-43, 0, 43, 9], [-56, 0, 46, 7.8], [-67, 0, 52, 7.6], [-73, 0, 63, 7.4], [-70, 0, 76, 6.6]],
};
const SIT = {
    body: [[-15, 0, 24, 25], [-9, 0, 36, 23], [-1, 0, 49, 19.5], [5, 0, 58, 16]], head: [10, 0, 77],
    fhip: [7, 8.5, 42], hhip: [-11, 12, 19], fpaw: [15, 7.5, 0], hpaw: [8, 18.5, 0],
    tail: [[-31, 4, 12, 9], [-34, 18, 7.5, 7.8], [-21, 30, 7, 7.6], [0, 32.5, 7, 7.4], [18, 27, 7, 6.6]],
};
const NAP = {
    body: [[6, 20, 17, 17.5], [-14, 14, 19, 20], [-14, -12, 19, 20], [6, -18, 17, 17]], head: [20, -6, 25],
    fhip: [10, -12, 14], hhip: [4, 22, 14], fpaw: [30, -14, 0], hpaw: [20, 20, 0],
    tail: [[0, 36, 9, 9], [17, 35, 7, 7.8], [34, 23, 7, 7.6], [42, 5, 7, 7.4], [41, -13, 7, 6.6]],
};
// lying along the roll axis; the paws are where they go when it is belly up
const ROLL = {
    body: [[-22, 0, 22, 20.5], [-6, 0, 22, 21.5], [11, 0, 22, 20], [20, 0, 23, 16.5]], head: [31, 0, 25],
    fhip: [12, 9, 12], hhip: [-20, 11, 12], fpaw: [20, 9, -14], hpaw: [-28, 13, -13],
    tail: [[-35, 0, 18, 9], [-48, 0, 14, 7.8], [-59, 5, 10, 7.6], [-65, 15, 8, 7.4], [-63, 27, 7, 6.6]],
};
const STRETCH = {
    body: [[-25, 0, 47, 21.5], [-9, 0, 38, 20], [9, 0, 26, 19], [22, 0, 25, 15.5]], head: [35, 0, 40],
    fhip: [15, 10, 20], hhip: [-26, 10, 37], fpaw: [47, 11, 0], hpaw: [-28, 11.5, 0],
    tail: [[-36, 0, 54, 9], [-49, 0, 61, 7.8], [-56, 3, 75, 7.6], [-52, 8, 90, 7.4], [-42, 13, 96, 6.6]],
};
// low to the ground with the rump up, about to pounce
const CROUCH = {
    body: [[-26, 0, 36, 21], [-10, 0, 29, 20.5], [9, 0, 24, 19.5], [22, 0, 27, 15.5]], head: [33, 0, 43],
    fhip: [15, 11, 20], hhip: [-25, 11, 28], fpaw: [25, 11.5, 0], hpaw: [-25, 13, 0],
    tail: [[-39, 0, 36, 9], [-51, 0, 27, 7.8], [-63, 0, 20, 7.6], [-74, 0, 18, 7.4], [-83, 0, 23, 6.6]],
};
// in the air: reaching forward, hind legs trailing
const LEAP = {
    body: [[-31, 0, 35, 19.5], [-10, 0, 38, 19], [13, 0, 43, 19.5], [26, 0, 51, 16]], head: [39, 0, 65],
    fhip: [20, 9, 33], hhip: [-30, 10, 28], fpaw: [44, 9, 17], hpaw: [-50, 10, 5],
    tail: [[-43, 0, 40, 9], [-55, 0, 41, 7.8], [-66, 0, 46, 7.6], [-73, 0, 56, 7.4], [-74, 0, 69, 6.6]],
};
// a tail held like a flag
const FLAG = {tail: [[-35, 0, 53, 9], [-41, 0, 69, 7.8], [-43, 0, 85, 7.6], [-42, 1, 100, 7.4], [-36, 3, 112, 6.6]]};
// braking hard: rump down, front legs stiff in front
const SKID = {
    body: [[-25, 0, 27, 21], [-11, 0, 32, 20.5], [6, 0, 40, 20], [15, 0, 50, 16]], head: [21, 0, 71],
    fhip: [13, 10, 33], hhip: [-21, 11, 24], fpaw: [38, 12, 0], hpaw: [-4, 15, 0],
    tail: [[-36, 0, 29, 9], [-48, 0, 36, 7.8], [-56, 0, 48, 7.6], [-59, 0, 62, 7.4], [-57, 0, 76, 6.6]],
};
// hauling at something: both paws on it, hind legs braced, leaning away
const HAUL = {
    body: [[-31, 0, 25, 21.5], [-16, 0, 30, 20.5], [1, 0, 36, 19.5], [12, 0, 43, 16]], head: [15, 0, 62],
    fhip: [15, 9, 33], hhip: [-28, 11, 23], fpaw: [51, 5.5, 8], hpaw: [-10, 14, 0],
    tail: [[-43, 0, 25, 9], [-55, 0, 27, 7.8], [-65, 0, 36, 7.6], [-70, 0, 50, 7.4], [-67, 0, 64, 6.6]],
};
// a loaf of bread: down on its belly, paws tucked under, tail wrapped round
const LOAF = {
    body: [[-19, 0, 21, 22], [-6, 0, 23, 22], [8, 0, 26, 19.5], [15, 0, 36, 15.5]], head: [19, 0, 55],
    fhip: [12, 9, 17], hhip: [-12, 13, 16], fpaw: [21, 7, 0], hpaw: [4, 19, 0],
    tail: [[-36, 8, 10, 9], [-36, 23, 7.5, 7.8], [-20, 31, 7, 7.6], [1, 33, 7, 7.4], [19, 27, 7, 6.6]],
};

// ---------- builds: the same skeleton with other proportions ----------
const PLUSH = {
    poses: {STAND, RUN, SIT, NAP, ROLL, STRETCH, CROUCH, LEAP, FLAG, SKID, HAUL, LOAF},
    skull: [25, 29.5, 24], muzzle: [9.5, 11.5, 8.5], snout: [18.5, -8.5], cheek: [5, 14.5, -6], jowl: [16, 16.5, 13.5],
    eye: [.47, 0, .32, .385],               // azimuth, elevation, half width and height
    ear: {root: [15.5, 12.5, 14, 16], half: [12.5, 11.5, -7], tip: [23.5, 15.5, 37, 40], depth: 7, point: 2.6},   // pairs: from the front, from the side
    fore: [10, 8.4, 7.4], hind: [14, 10.8, 7.6], haunch: [16, 13], paw: [10, 8.8, 6.8],
    raise: [20, 27, 62, 24, 27, 64],        // where a paw goes before it strikes: standing, then sitting
    curl: 1,                                // sleeps curled up on its side
    camera: [.829, .559], face: .7,
};
// Slim, long in the leg and seen from lower down; one black shape with a soft neck.
const TAPER = [8.4, 5.6, 4.3, 3.4, 2.6];
const slim = (P, rise = 0) => {
    const o = {tail: P.tail.map(([f, s, u], i) => [f, s, u + rise, TAPER[i]])};
    if (P.body) {
        o.body = P.body.map(([f, s, u, r], i) => [f, s, u + rise, r * [.89, .92, .92, .84][i]]); o.head = [P.head[0], P.head[1], P.head[2] + rise * .5];
        for (const n of ['fhip', 'hhip']) o[n] = [P[n][0], P[n][1] * .8, P[n][2] + rise];
        for (const n of ['fpaw', 'hpaw']) o[n] = [P[n][0], P[n][1] * .75, P[n][2]];
    }
    return o;
};
const tail = (...T) => T.map((q, i) => [...q, TAPER[i]]);
const SLEEK = {
    poses: {
        // one line from the rump up to the ears, on short soft legs, and the tail a single sweep
        STAND: {
            body: [[-24, 0, 33, 20], [-9, 0, 34, 19], [8, 0, 39, 19.5], [17, 0, 53, 16.5]], head: [22, 0, 74],
            fhip: [11, 7.5, 27], hhip: [-23, 8, 26], fpaw: [13, 7, 0], hpaw: [-25, 8, 0],
            tail: tail([-36, 0, 42], [-50, 0, 49], [-57, 1, 65], [-56, 3, 82], [-50, 5, 97]),
        },
        RUN: {...slim(RUN, 0), tail: tail([-40, 0, 43], [-52, 0, 47], [-63, 0, 51], [-72, 0, 57], [-79, 0, 65])}, CROUCH: slim(CROUCH, 1), LEAP: slim(LEAP, 5), SKID: slim(SKID, 4), HAUL: slim(HAUL, 3), FLAG: slim(FLAG, 0),
        SIT: {
            body: [[-10, 0, 23, 24.5], [-6, 0, 33, 22], [-1, 0, 47, 17], [3, 0, 58, 13.5]], head: [7, 0, 79],
            fhip: [6, 6, 38], hhip: [-7, 9, 17], fpaw: [12, 5.5, 0], hpaw: [5, 12.5, 0],
            tail: tail([-24, 3, 10], [-36, 8, 6], [-48, 13, 5], [-60, 17, 5], [-71, 19, 7]),
        },
        // how it holds its tail while it plays
        PLAY: {tail: tail([-27, 3, 11], [-45, 7, 9], [-59, 10, 19], [-61, 12, 35], [-56, 13, 47])},
        LOAF: {
            body: [[-28, 0, 24, 24.5], [-10, 0, 24.5, 25], [8, 0, 23, 22], [19, 0, 31, 16]], head: [26, 0, 52],
            fhip: [17, 7, 12], hhip: [-20, 9, 15], fpaw: [23, 6, 0], hpaw: [-6, 14, 0],
            tail: tail([-46, 8, 11], [-44, 18, 7], [-28, 23, 5], [-9, 24, 4.5], [9, 22, 4.5]),
        },
        // on its belly, chin on its paws
        NAP: {
            body: [[-32, 0, 23, 23.5], [-14, 0, 24, 24.5], [6, 0, 21, 20.5], [18, 0, 21, 15]], head: [34, 0, 26],
            fhip: [18, 8, 10], hhip: [-24, 9, 15], fpaw: [41, 7, -1], hpaw: [-10, 14, 0],
            tail: tail([-49, 8, 11], [-47, 18, 7], [-31, 23, 5], [-12, 24, 4.5], [6, 22, 4.5]),
        },
        STRETCH: {...slim(STRETCH, 4), tail: tail([-34, 0, 62], [-42, 0, 74], [-44, 1, 90], [-41, 2, 105], [-46, 3, 117])},
        ROLL: (P => ({...P, body: P.body.map(([f, s, u, r]) => [f, s, u - 3.5, r]), head: [32, 0, 22]}))(slim(ROLL)),
    },
    skull: [21.5, 23.5, 22], muzzle: [8, 7.5, 7], snout: [13, -9], cheek: [3, 9, -4], jowl: [13, 13.4, 13],
    eye: [.43, -.12, .3, .35],
    ear: {root: [12, 10, 11, 12], half: [11.4, 11.4, -4.5], tip: [16.5, 12.5, 43, 45.5], depth: 7.5, point: 2.1, cheek: [0, 12.6, 0, 10.6]},
    fore: [12, 9.4, 6.2], hind: [16, 11, 6.6], haunch: [15, 10], paw: [7, 6, 4.8],
    raise: [60, 46, 96, 58, 46, 99],        // right up beside its ears: this far ahead seen from the side, this far out seen from the front
    reach: [39, 34],                        // how far ahead it hits: standing, then sitting
    swing: 2.4,                             // rears up for it, and throws its weight behind the blow
    curl: 0,
    neck: [14, 16, 19],                     // joins head and body in one line
    flow: 1.7,                                // its whole body runs, not just the legs
    camera: [.914, .406],                   // 24 degrees
    face: 1.02,                             // how far the face turns out to you
    awake: true,                            // stretches with its eyes open
};
// One soft black drop with a big head: broad ears that run straight down into the cheeks, stout legs that grow out
// of the body without a joint, wide ring eyes, and a true profile with one eye.
const INK_TAPER = [8.5, 6, 5, 4.4, 3.6];
const inkTail = (...T) => T.map((q, i) => [...q, INK_TAPER[i]]);
const INK = {
    ...SLEEK,
    poses: {
        ...SLEEK.poses,
        STAND: {
            body: [[-25, 0, 41, 20.5], [-9, 0, 42, 20], [8, 0, 45, 20.5], [17, 0, 54, 19]], head: [25, 0, 73],
            fhip: [13, 7, 32], hhip: [-24, 7.5, 32], fpaw: [15, 7.5, 0], hpaw: [-26, 8, 0],
            tail: inkTail([-39, 0, 50], [-49, 0, 62], [-55, 1, 79], [-55, 2, 97], [-49, 3, 113]),
        },
        RUN: {
            body: [[-29, 0, 37, 19], [-10, 0, 37, 17.5], [11, 0, 39, 18.5], [22, 0, 46, 18]], head: [36, 0, 57],
            fhip: [17, 7, 29], hhip: [-28, 7.5, 29], fpaw: [22, 7.5, 0], hpaw: [-27, 8, 0],
            tail: inkTail([-42, 0, 45], [-55, 0, 47], [-68, 0, 51], [-79, 0, 58], [-88, 0, 67]),
        },
        SIT: {
            body: [[-15, 0, 22.5, 23.5], [-11, 0, 33, 22], [-3, 0, 45, 18.5], [2, 0, 54, 17]], head: [7, 0, 72],
            fhip: [5, 6.5, 34], hhip: [-12, 10, 17], fpaw: [11, 7, 0], hpaw: [2, 15, 0],
            tail: inkTail([-25, 6, 11], [-33, 22, 5.5], [-31, 40, 5.5], [-24, 55, 10], [-21, 59, 23]),
        },
        // from the side the tail comes round the front
        WRAP: {tail: inkTail([-34, 6, 12], [-42, 18, 6], [-27, 29, 5], [-8, 32, 5], [9, 30, 5])},
        PLAY: {tail: inkTail([-25, 6, 11], [-33, 22, 6], [-32, 41, 8], [-25, 55, 18], [-20, 57, 32])},
        LOAF: {
            body: [[-26, 0, 24, 24], [-10, 0, 25, 24.5], [8, 0, 25, 22], [17, 0, 33, 19]], head: [23, 0, 54],
            fhip: [15, 7, 12], hhip: [-18, 9, 15], fpaw: [21, 7, 0], hpaw: [-5, 14, 0],
            tail: inkTail([-44, 8, 11], [-43, 20, 7], [-27, 27, 5], [-8, 29, 5], [10, 27, 5]),
        },
        NAP: {
            body: [[-30, 0, 24, 24], [-13, 0, 26, 25.5], [6, 0, 23, 22], [16, 0, 24, 18]], head: [30, 0, 33],
            fhip: [18, 8, 10], hhip: [-22, 9, 15], fpaw: [37, 11, -1], hpaw: [-8, 14, 0],
            tail: inkTail([-46, 10, 12], [-45, 24, 7], [-28, 33, 5], [-8, 36, 5], [12, 34, 5]),
        },
    },
    skull: [26, 32, 25], muzzle: [7, 8, 7], snout: [15, -7], cheek: [2, 7, -5], jowl: [17, 21, 17],
    eye: [.47, -.1, .27, .345],
    ear: {root: [14, 10, 9, 9], half: [18, 13, -6], tip: [18.5, 10, 48, 54], depth: 10, long: 22, ahead: 17, point: 1.8, cheek: [0, 29, 1, 3], far: [-23, -13]},
    fore: [12.5, 10.5, 8.6], hind: [17, 13, 9], haunch: [17, 12.5], paw: [9, 8.2, 7.2],
    raise: [64, 42, 84, 56, 42, 84],
    neck: [18, 19.5, 20],
    swing: 1.7,
    face: .3,
    asleep: .75,                            // but it sleeps with its face to you
    ring: .62,                              // thick rings
};
// For the cat made of squares: the big head has to stay clear of the ground, and looks at you more.
const PIXEL = {...INK, face: .75, asleep: .4};
// Two horns, ears that stick out, a beard, hooves, and a stub of a tail.
const stub = P => {
    const [f, s, u] = P.tail[0];
    return {...P, tail: [[f + 5, s * .5, u + 3, 7.5], [f, s * .6, u + 8, 7], [f - 4, s * .7, u + 15, 5.8], [f - 7, s * .8, u + 23, 3.8], [f - 6, s * .8, u + 30, 1.4]]};
};
const GOAT = {
    ...PLUSH,
    poses: Object.fromEntries(Object.entries(PLUSH.poses).map(([name, P]) => [name, stub(P)])),
    skull: [26, 28.5, 26.5], muzzle: [9.5, 12, 9.5], snout: [18, -10], cheek: [4, 12, -7], jowl: [17, 16.5, 15],
    eye: [.52, -.02, .33, .4], fore: [10, 8.6, 7.8], hind: [14, 11, 8], paw: [9.4, 8.8, 6.6],
    hoofed: true,
    // along the ear, and along the horn: [f, s, u, r]
    lug: [[-3, 24, 5, 6], [-4, 35, 6, 8.4], [-5, 46, 2, 6.6], [-6, 55, -4, 2.2]],
    horn: [[3, 11, 20, 8.6], [0, 15, 32, 8], [-8, 22, 42, 6.8], [-19, 31, 44, 4.8], [-28, 38, 38, 1.2]], ridges: 3,
    beard: [[14, 0, -20, 8], [16, 0, -29, 6.4], [14, 0, -37, 4], [9, 0, -43, 1]],
};
const IBEX = {
    ...GOAT,
    lug: [[-3, 23, 6, 5.4], [-5, 33, 9, 7], [-7, 42, 9, 5.4], [-9, 50, 6, 1.8]],
    horn: [[4, 9, 20, 9], [3, 12, 35, 8.7], [-6, 17, 50, 7.8], [-22, 23, 58, 6.4], [-39, 28, 53, 4.4], [-49, 31, 41, 1.4]], ridges: 7,
    beard: [[13, 0, -21, 7.4], [15, 0, -30, 5.6], [13, 0, -38, 3.6], [9, 0, -45, 1]],
};
const BUILDS = {plush: PLUSH, sleek: SLEEK, ink: INK, pixel: PIXEL, goat: GOAT, ibex: IBEX};
const HOOF = [.24, .23, .24];
const blendPose = (a, b, k) => {
    if (k <= 0) return a;
    if (k >= 1) return b;
    const o = {};
    for (const n in a) o[n] = Array.isArray(a[n][0]) ? a[n].map((r, i) => lerpN(r, b[n][i], k)) : lerpN(a[n], b[n], k);
    return o;
};

// one foot of the gait: [forward offset, lift] for phase p, duty = share of the cycle on the ground
export function foot(p, duty, reach, lift) {
    p -= floor(p);
    if (p < duty) return [reach * (1 - 2 * p / duty), 0];
    const q = (p - duty) / (1 - duty);
    return [reach * (2 * (q * q * (3 - 2 * q)) - 1), lift * sin(PI * q) ** .9];
}

// Where a spotted cat has them: along the back, round it, and how long and wide.
const SPOTS = [.1, .27, .44, .61, .78].flatMap((t, i) => [-2, -1, 0, 1, 2].map(n => [t + (n % 2 ? .08 : 0), n * .62 + (i % 2 ? .06 : -.06), n ? .05 : .055, n ? .19 : .14]));

export function drawCat(cr_, pose, coat) {
    cr = cr_;
    const pal = palette(coat), {base, mark, belly, line, outline, pattern} = coat;
    const squares = coat.build === 'pixel';
    if (squares) pose = snap(pose);
    const B = BUILDS[coat.build] ?? PLUSH, goat = !!B.hoofed, {STAND, RUN, SIT, NAP, ROLL, STRETCH, CROUCH, LEAP, FLAG, SKID, HAUL, LOAF, PLAY, WRAP} = B.poses;
    [CE, SE] = B.camera;
    const sit = smooth(0, 1, pose.sit), nap = smooth(0, 1, pose.nap), mv = clamp(pose.moving) * (1 - sit), run = smooth(0, 1, pose.run) * mv;
    const curl = nap * B.curl, loaf = smooth(0, 1, pose.loaf) * sit;
    const breath = sin(pose.t * 2.1), sway = sin(pose.t * 1.6), ph = pose.stride * TAU;

    // --- one-shots ---
    const rw = clamp(pose.roll), down = bump(0, .16, .84, 1, rw), onBack = bump(.3, .4, .6, .7, rw);
    const phi = PI * (smooth(.08, .4, rw) + smooth(.6, .92, rw)) + .16 * onBack * sin((rw - .34) * 44), bellyUp = (1 - cos(phi)) / 2;
    const stw = clamp(pose.stretch), st = bump(0, .36, .6, 1, stw) * (1 - nap);
    const w = clamp(pose.swat), wind = bump(0, .2, .26, .4, w), hit = smooth(.27, .4, w) ** 2 * (1 - smooth(.55, .95, w));

    const hop = clamp(pose.hop), leap = bump(0, .3, .7, 1, hop);
    const crouch = smooth(0, 1, pose.crouch) * (1 - sit), wag = crouch * 3.6 * sin(pose.t * 17);
    const gr = clamp(pose.groom), grLive = goat ? 0 : sit * (1 - nap), chew = goat ? bump(0, .1, .85, 1, gr) * sit * (1 - nap) : 0, wash = bump(0, .14, .82, 1, gr) * grLive, wipe = bump(.46, .58, .74, .86, gr) * grLive;
    const rub = sin(pose.t * 8);
    const jump = clamp(pose.jump), startled = bump(0, .12, .7, 1, jump) * (1 - nap), both = clamp(pose.both), angry = smooth(0, 1, pose.angry) * (1 - nap);
    const happy = smooth(0, 1, pose.happy) * (1 - nap), dizzy = smooth(0, 1, pose.dizzy) * (1 - nap);

    // pulling with you: steady, with a heave now and then
    const tug = clamp(pose.tug) * (1 - nap), heave = tug * (1.6 * sin(pose.t * 7) + sin(pose.t * 17));

    // Ways of going. They only show while it moves.
    const sneak = clamp(pose.sneak) * mv * (1 - run), prance = clamp(pose.prance) * mv * (1 - run), weary = clamp(pose.weary) * mv * (1 - run);
    const trot = max(clamp(pose.trot), clamp(pose.prance)) * (1 - run), bound = clamp(pose.bound) * run, wild = clamp(pose.wild) * run;
    const skid = bump(0, .22, .6, 1, clamp(pose.skid)) * (1 - sit) * (1 - nap);

    // A supple back: long when the hind legs have pushed off and the front ones reach out, short and
    // arched when all four are under it.
    const flow = (B.flow ?? 0) * run * (1 - skid) * (1 - leap) * (1 - down) * (1 - st), reachOut = flow * cos(ph - .4 * TAU);
    const longer = 1 + .15 * reachOut;
    // Soft parts, from the springs in brain.js: what is high up or far back comes later.
    const lag = pose.lean ?? 0, bend = pose.bend ?? 0, squish = pose.squish ?? 0, aloft = pose.aloft ?? 0;
    const trail = f => sin(bend * .6) * min(0, f - 6) * (1 - down) * (1 - nap);

    // After its own tail: the whole cat bends into a ring, and the tail comes round towards its nose.
    const ringed = clamp(pose.curl ?? 0, -1, 1) * (1 - down) * (1 - nap) * (1 - sit) * (1 - clamp(pose.ball ?? 0)), turnBy = ringed / 36;
    const arc = abs(ringed) < .01 ? (f, s) => [f, s] : (f, s) => { const a = f * turnBy; return [sin(a) / turnBy - s * sin(a), (1 - cos(a)) / turnBy + s * cos(a)]; };
    const placeOn = (f, s, u) => { const q = arc(f, s); return place(q[0], q[1], u); };

    // --- skeleton ---
    let K = blendPose(blendPose(STAND, RUN, run), blendPose(SIT, LOAF, loaf), sit);
    K = blendPose(blendPose(K, CROUCH, max(crouch, .8 * sneak)), LEAP, leap);
    if (weary > 0) K = {...K, tail: blendPose({tail: K.tail}, {tail: CROUCH.tail}, .75 * weary).tail};
    if (prance > 0) K = {...K, tail: blendPose({tail: K.tail}, FLAG, prance).tail};
    K = blendPose(blendPose(K, SKID, skid), HAUL, tug * (1 - .6 * leap));
    K = blendPose(blendPose(blendPose(K, NAP, nap), STRETCH, st), ROLL, down);
    // A goat strikes with its horns: up goes a hoof, then down goes the head.
    const butt = goat ? hit * (1 - nap) * (1 - down) : 0;
    if (butt) K = {...K, head: [K.head[0] + 17 * butt, K.head[1], K.head[2] - 19 * butt]};

    if (ringed) K = {...K, tail: blendPose({tail: K.tail}, {tail: CROUCH.tail.map(([f, s, u, r], i) => [f, s, u + [4, 10, 13, 14, 14][i], r])}, abs(ringed)).tail};

    const play = sit * (1 - loaf) * bump(0, .2, .75, 1, w);
    if (PLAY && play > 0) K = {...K, tail: blendPose({tail: K.tail}, PLAY, play).tail};

    const wrapped = WRAP ? sit * (1 - loaf) * (1 - play) * smooth(.72, .92, abs(cos(pose.yaw))) : 0;
    if (wrapped > 0) K = {...K, tail: blendPose({tail: K.tail}, WRAP, wrapped).tail};

    // sitting on an edge, the tail hangs down over it and swings
    const dangle = clamp(pose.dangle) * (1 - down) * smooth(-.2, .6, sin(pose.yaw));
    if (dangle > 0 && !goat) {
        const [r0, r1, r2] = K.tail[0], swing = sin(pose.t * 1.3);
        const over = [[0, 0, 0], [-7, 9, -10 - .5 * r2], [-5 + 2 * swing, 13, -24 - .6 * r2], [5 * swing, 14, -33 - .6 * r2], [4 + 9 * swing, 14, -38 - .5 * r2]];
        K = {...K, tail: K.tail.map((q, i) => lerpN(q, [r0 + over[i][0], r1 + over[i][1], r2 + over[i][2], q[3]], dangle))};
    }

    // Rolled up in a ball, head over heels.
    const ball = smooth(0, 1, pose.ball ?? 0) * (1 - down) * (1 - nap);
    if (ball > 0) {
        const T = K.tail.map(q => q[3]);
        K = blendPose(K, {
            // as big as its head, so that this disappears in the ball while it is underneath
            body: [[-7, 0, 22, .86], [-5, 0, 30, .9], [2, 0, 31, .9], [5, 0, 25, .84]].map(([f, q, u, k]) => [f, q, u, k * B.skull[1]]), head: [9, 0, 28],
            fhip: [8, 8, 18], hhip: [-7, 9, 13], fpaw: [13, 8, 7], hpaw: [5, 11, 3],
            tail: goat ? [[-20, 0, 12, 7.5], [-24, 0, 14, 7], [-27, 0, 18, 5.8], [-29, 0, 23, 3.8], [-29, 0, 28, 1.4]] : [[-19, 3, 12, T[0]], [-15, 9, 2, T[1]], [-4, 14, -4, T[2]], [9, 15, -1, T[3]], [18, 13, 7, T[4]]],
        }, ball);
    }

    // asleep it settles facing the viewer's side of the desk, so the curl and the face always read
    const yaw = pose.yaw + nap * wrap(HALF - lerp(1.2, .75, B.curl) * cos(pose.yaw) - pose.yaw);
    cy = cos(yaw); sy = sin(yaw); cp = cos(phi); sp = sin(phi);
    const over = ball > 0 ? pose.over ?? 0 : 0;
    tc = cos(over); ts = sin(over);

    air = (24 * sin(PI * hop) + (goat ? 20 : 25) * sin(PI * jump) + (B.flow ? 6 : 17) * bound * (1 - skid) * (1 - leap) * (.5 + .5 * sin(ph - 1.2)) ** 1.5) * (1 - down);
    const bob = happy * (1 - sit) * 3.4 * abs(sin(pose.t * 9)) + mv * (1 - leap) * (1 - skid) * lerp(lerp(1.6, 4.2, max(prance, .5 * trot)) * (1 - .7 * sneak) * sin(2 * ph + .6) + 2 * prance - 3 * weary, lerp(6, B.flow ? 7 : 13, bound) * (.5 + .5 * sin(ph + 1.2)), run) * (1 - down);
    const blow = B.swing ?? 1;
    const pitch = mv * run * (1 - skid) * lerp(7, 12, bound) * sin(ph) - 13 * hit * lerp(1, blow, .25) + 9 * wind * blow + both * (9 * wind - 1 * hit) + heave, lean = 12 * hit * lerp(1, blow, .4) - 8 * wind * lerp(1, blow, .5) - 1.5 * heave;
    const body = spline(K.body, 7).map(([f, s, u, r]) => {
        const e = (f + 8) / 30;
        return {f: f * longer + lean * clamp(e + .3) + lag * (u - 26) * .3, s: s + trail(f) + wag * clamp(.5 - e) + happy * 2.5 * sin(pose.t * 9) * (e - .1) + (4 * prance + 1.6 * weary) * sin(ph) * clamp(.4 - e), u: u + bob + pitch * e - 4.5 * reachOut * (1 - e * e), r: r * (1 - .05 * reachOut) * (1 + .012 * breath)};
    });
    const BR = body.map(b => b.r), BP = body.map(b => placeOn(b.f, b.s, b.u)), nb = BP.length - 1;

    // --- head frame. In side views the face turns a little out to the viewer, as an illustrator would cheat it ---
    const hw = yaw + (pose.headYaw * .87 + ringed * .5) * (1 - nap) * (1 - down * .6);
    const hyaw = hw + (B.face - .35 * nap + (B.asleep ?? 0) * nap + .15 * down) * cos(hw), facingUs = sin(hyaw);
    const hpitch = lerp(.2 + .16 * facingUs, .14, nap) * (1 - .4 * down) - .45 * down * bellyUp + pose.headPitch * .44 - .22 * lag + .2 * st - .42 * hit - .5 * butt - .55 * ball + .2 * wind * lerp(1, blow, -.4) + .1 * happy - .34 * wash - .1 * wipe + .05 * wash * rub + .3 * prance - .42 * weary - .12 * sneak + .1 * weary * sin(2 * ph);
    const hroll = nap * .16 + phi - 1.0 * bellyUp + pose.headYaw * .1 + happy * .17 * sin(pose.t * 9) + (.1 * prance + .07 * weary) * sin(ph) + (wipe * .22 + pose.tilt * .4) * (pose.swatSide >= 0 ? 1 : -1);
    const H = placeOn(K.head[0] * longer + mv * run * 2 * cos(ph) + lean + lag * 17, K.head[1] + pose.headYaw * 3 - bend * 3, K.head[2] + bob * .7 + pitch * .9 + pose.headPitch * 2 - 3 * abs(lag));
    const c1 = cos(hpitch), s1 = sin(hpitch), c2 = cos(hroll), s2 = sin(hroll), c3 = cos(hyaw), s3 = sin(hyaw);
    const wdir = (f, s, u) => {        // head-local direction to screen
        let F = f * c1 - u * s1, V = f * s1 + u * c1, S = s * c2 - V * s2, U = s * s2 + V * c2;
        if (over) {                    // along with the body: into its frame, over, and back
            const c = cos(hyaw - yaw), d = sin(hyaw - yaw), a = F * c - S * d, b = F * d + S * c, A = a * tc + U * ts;
            U = U * tc - a * ts; F = A * c + b * d; S = b * c - A * d;
        }
        const Y = F * s3 + S * c3;
        return [F * c3 - S * s3, Y * SE - U * CE, Y * CE + U * SE];
    };
    const HF = wdir(1, 0, 0), HS = wdir(0, 1, 0), HU = wdir(0, 0, 1);
    const hp = (f, s, u, r = 0) => [H[0] + HF[0] * f + HS[0] * s + HU[0] * u, H[1] + HF[1] * f + HS[1] * s + HU[1] * u, H[2] + HF[2] * f + HS[2] * s + HU[2] * u, r];
    const [RF, RS, RU] = B.skull, MR = B.muzzle, CH = B.cheek, JW = B.jowl;
    const skull = surface(H, HF, HS, HU, RF, RS, RU), mz = hp(B.snout[0], 0, B.snout[1]), snout = surface(mz, HF, HS, HU, ...MR);
    const headE = [ell(H, sc(HF, RF), sc(HS, RS), sc(HU, RU))], muzE = [ell(mz, sc(HF, MR[0]), sc(HS, MR[1]), sc(HU, MR[2]))];
    for (const s of [1, -1]) headE.push(ell(hp(CH[0], CH[1] * s, CH[2]), sc(HF, JW[0]), sc(HS, JW[1]), sc(HU, JW[2])));
    const headPath = (e = 0, ox = 0, oy = 0) => { blob(headE, e, 1, ox, oy); blob(muzE, e, 2, ox, oy); };

    // --- ears: a cone from an oval base to a rounded tip, plus the hollow on its front face ---
    const earBack = clamp(.8 * ball + clamp(-pose.ears) + nap * .15 + wind * .3), earUp = clamp(pose.ears), side = c3 * c3;
    const {root: ER, half: EH, tip: ET} = B.ear;
    const ears = goat ? [1, -1].map(s => {
        const P = B.lug.map(([f, q, u, r], i) => { const p = hp(f - 5 * i * earBack, s * (q - 2 * i * earBack), u + (4 * earUp - 5 * earBack + 1.2 * sin(pose.t * 1.6 + s) - 2.5 * lag) * i * .6, r); p[4] = 1; return p; });
        const q = (i, d, x = 0) => { const [f, a, u, r] = B.lug[i]; return lerpN(P[i], hp(f, s * (a + x), u + d * r - 1.5), 1); };
        return {s, P, I: [q(0, .1, 2), q(1, .25), q(2, .2), q(3, .2, -2), q(2, -.6), q(1, -.6), q(0, -.4, 3)], vis: smooth(-.15, .3, HF[2]), base: P[0], T: P[3], front: skull.facing(.15, s, .1) > 0};
    }) : [1, -1].map(s => {
        const a = [0, s * lerp(ER[0], ER[1], side), lerp(ER[2], ER[3], side)], b = [-2, s * lerp(EH[0], EH[1], side), EH[2]];
        const far = B.ear.far ? smooth(.45, .95, -s * c3) : 0;      // in profile the far one peeks out behind
        const tip = [(B.ear.ahead ?? 0) * side - 2 - 14 * earBack + 2 * earUp + far * (B.ear.far?.[0] ?? 0), s * (lerp(ET[0], ET[1], side) + 9 * earBack - 2 * earUp), lerp(ET[2], ET[3], side) - 15 * earBack + 3.5 * earUp + far * (B.ear.far?.[1] ?? 0)];
        const on = (k, x, z, r) => hp(lerp(a[0], tip[0], k) + b[0] * x + lerp(B.ear.depth, B.ear.long ?? B.ear.depth, side) * z, lerp(a[1], tip[1], k) + b[1] * x, lerp(a[2], tip[2], k) + b[2] * x, r);
        const P = [hp(...tip, B.ear.point)]; P[0][4] = 1;
        if (B.ear.cheek) { const [f, q, u, r] = B.ear.cheek; P.push(hp(f, s * q, u, r)); }   // its outer edge runs on into the cheek
        for (const [k, z] of [[0, 1], [.36, .86], [.7, .5]]) for (let i = 0; i < 8; i++) { const q = on(k, cos(i / 8 * TAU) * z, sin(i / 8 * TAU) * z, .6); q[4] = min(1, k * 3.6 - .6); P.push(q); }
        const v = [tip[0] - a[0], tip[1] - a[1], tip[2] - a[2]];
        const n = [v[2] * b[1] * s - v[1] * b[2] * s, v[0] * b[2] * s - v[2] * b[0] * s, v[1] * b[0] * s - v[0] * b[1] * s];
        const nd = (n[0] * HF[2] + n[1] * HS[2] + n[2] * HU[2]) / hypot(...n);
        const I = [[-.6, .24], [0, .2], [.6, .24], [.5, .48], [.1, .8], [-.1, .8], [-.5, .48]].map(([x, k]) => on(k, x, .75 * (1 - k)));
        return {s, P, I, vis: smooth(.02, .3, nd), base: hp(...a), T: P[0], front: skull.facing(-.1, s * .62, .78) > 0};
    });

    // --- legs ---
    const legs = [], still = (1 - down) * (1 - st), foldS = sit * (1 - curl) * (1 - down);
    for (const front of [1, 0]) for (const s of [1, -1]) {
        const hip = K[front ? 'fhip' : 'hhip'], paw = K[front ? 'fpaw' : 'hpaw'];
        const o = (front ? lerp(.25, .5, trot) : 0) + (s > 0 ? 0 : .5), oR = (front ? .52 : 0) + (s > 0 ? 0 : lerp(.12, 0, bound));
        const [df, up] = foot(pose.stride + lerp(o, oR, run), lerp(.6, .42, run), (lerp(11 + 3 * (B.flow ?? 0), 24, run) + 6 * flow + 3 * sneak + 2 * trot * mv - 4 * weary) * mv * still * (1 - skid) * (front ? 1 - tug : 1), (lerp(9, 12, run) + 12 * prance + 4 * sneak - 5 * weary) * mv * still * (1 - leap) * (1 - skid) * (front ? 1 - tug : 1));
        const side = lerp(s, 1, curl), L = {front, s, lift: up};
        const h = [hip[0] * longer + (front ? lean : 0) + 3 * lag, hip[1] * side + trail(hip[0]) + (front ? 0 : wag), hip[2] + bob + pitch * (hip[0] + 8) / 30];
        // on its back the paws stand up, curl over and paddle a little; going over they are tucked in
        const kick = down * bellyUp, wave = kick * 4 * sin(rw * 40 + (front ? 0 : 2) + (s > 0 ? 0 : 1.7)) + kick * dizzy * 3 * sin(pose.t * 5 + (front ? 0 : 2) + s);
        const p = [paw[0] + df + wave + startled * (front ? 7 : -6), paw[1] * side + .6 * trail(paw[0]) + startled * 5 * s, lerp(paw[2] + up, lerp(2, paw[2], bellyUp), down)];
        let raise = 0;
        const own = s === (pose.swatSide >= 0 ? 1 : -1);
        if (front && (own || both > 0) && w > 0 && w < 1) {
            const live = (1 - nap) * still * (1 - tug) * (own ? 1 : both), slam = smooth(.26, .4, w) ** 1.6, back = bump(.56, .74, .8, 1, w), out = smooth(.27, .4, w) * (1 - smooth(.58, 1, w));
            raise = smooth(0, .22, w) * (1 - slam);
            const R = [lerp(B.raise[0], B.raise[3], sit), s * lerp(B.raise[1], B.raise[4], sit), lerp(B.raise[2], B.raise[5], sit)];
            if (B.swing) {
                // Always clear of the head on the screen, or a black paw is lost on a black face.
                const turned = abs(sy), same = smooth(-.3, .3, -s * sy * clamp(cy * 4, -1, 1) + .3 * (1 - turned));
                R[0] *= lerp(1, .3, turned) * max(same, 1 - smooth(.2, .5, turned));
                R[1] *= lerp(.35, 1, smooth(.1, .6, turned));
            }
            const G = [(lerp(B.reach?.[0] ?? 53, B.reach?.[1] ?? 47, sit) - 8 * pose.miss) * (1 + abs(sy) * (.559 / SE - 1)), s * (7 + 25 * pose.miss), 0];
            for (let i = 0; i < 3; i++) p[i] += live * ((R[i] - p[i]) * raise + (G[i] - p[i]) * (goat ? 0 : out) * (1 - raise));
            p[2] += live * back * 9;
            raise *= live; L.lift += 14 * raise;
            L.over = smooth(-.35, .1, sy) * live; L.raise = raise;
        }
        // washing: the paw goes to the mouth, then over the ear and back down the cheek
        if (front && s === (pose.swatSide >= 0 ? 1 : -1) && wash > 0) {
            const R = [lerp(36 + rub, 27, wipe), s * lerp(5, 17 + 2 * rub, wipe), lerp(56 + 3 * rub, 74 + 10 * rub, wipe)];
            for (let i = 0; i < 3; i++) p[i] += wash * (R[i] - p[i]);
            raise = max(raise, wash); L.lift += 14 * wash;
            L.over = smooth(-.35, .1, sy); L.raise = raise; L.wash = coat.plain;
        }
        const a = [p[0] - (front ? 1.5 : 3.5), p[1], p[2] + 9 * (1 - 2 * kick)];
        const m = [lerp(h[0], a[0], .5) + (front ? -2 : lerp(0, 6, foldS)), lerp(h[1], a[1], .5) + (front ? 0 : 3 * foldS * s), lerp(h[2], a[2], .5) + (front ? -9 * raise : 3 * foldS)];
        const [g0, g1, r2] = front ? B.fore : B.hind, r0 = front ? g0 : lerp(g0, B.haunch[0], foldS), r1 = front ? g1 : lerp(g1, B.haunch[1], foldS);
        const pts = spline([[...h, r0], [...m, r1], [...a, r2]], 5);
        L.P = pts.map(q => placeOn(q[0], q[1], q[2])); L.R = pts.map(q => q[3]);
        L.paw = placeOn(p[0] + 3, p[1], p[2] + (B.paw[2] - .8) * (1 - 2 * kick));
        const tilt = -.5 * clamp(L.lift / 12) - 1.0 * kick + .9 * raise;
        L.pF = dir(cos(tilt), 0, sin(tilt)); L.pS = dir(0, 1, 0); L.pU = dir(-sin(tilt), 0, cos(tilt));
        L.E = [ell(L.paw, sc(L.pF, B.paw[0]), sc(L.pS, B.paw[1]), sc(L.pU, B.paw[2]))];
        // how much of the leg shows in front of the body, paw first
        const q = dir(front ? 9 : -3, s * 11, lerp(-6, -22, kick));
        L.near = smooth(-5, -1.2, q[2]) * (1 - curl);
        L.depth = place(front ? 16 : -28, s * 11, 0)[2];
        L.path = (e = 0, from = 0) => { tube(L.P, L.R, e, from); blob(L.E, e, 2); };
        legs.push(L);
    }
    legs.sort((a, b) => a.depth - b.depth);

    // --- tail ---
    const NT = 11, tw = pose.tail + sway * .28 * (1 - mv * .4) + mv * .35 * sin(ph + .8);
    // lying down, the tail comes round on the side you can see
    const near = lerp(1, clamp(cy * 5, -1, 1), max(loaf * (1 - nap), nap * (1 - B.curl), dangle, wrapped));
    const TS = spline(K.tail.map(([f, s, u, r], i) => {
        const e = (i / 4) ** 1.3 * (1 - .85 * nap) * (1 - .6 * sit);
        // it streams behind, every joint a little later than the one before
        return [f * lerp(longer, 1, i / 5) + lag * i * i * 1.5, s * near + trail(f) - bend * 26 * e + tw * 20 * e, u - abs(lag) * i * i * .7 + bob * (1 - i / 5) * (1 - sit) + (mv * run * 6 + 9 * flow) * sin(ph - i * .6) * i / 4, r];
    }), NT).map(([f, s, u, r]) => [...arc(f, s), u, r]), TR = TS.map((q, i) => q[3] * (1 + .6 * max(startled, .7 * wild) * smooth(0, 4, i)));   // a fright puffs the tail
    // the tail stays on the ground while the body rolls, so it follows the roll only at its root
    const TP = TS.map((q, i) => {
        const A = place(q[0], q[1], q[2]), e = smooth(0, .5, i / NT) * down;
        if (!e) return A;
        const c = cp, d = sp; cp = 1; sp = 0; const B = place(q[0], q[1], q[2]); cp = c; sp = d;
        return lerpN(A, B, e);
    });
    // the stretches of it that are nearer than the rump; the cuts land where the tail is clear of the body
    const runs = [];
    {
        const hub = K.body[0], hy = hub[0] * sy + hub[1] * cy, g = TS.map(q => lerp(q[0] * sy + q[1] * cy - hy - 4, 9, curl));
        let a = g[0] > 0 ? 0 : -1;
        for (let i = 1; i <= NT; i++) {
            if (g[i] > 0 && g[i - 1] <= 0) a = i - g[i] / (g[i] - g[i - 1]);
            if (g[i] <= 0 && g[i - 1] > 0) { runs.push([a, i - 1 + g[i - 1] / (g[i - 1] - g[i])]); a = -1; }
        }
        if (a >= 0) runs.push([a, NT]);
    }

    // --- horns and beard ---
    const horns = goat ? [1, -1].map(s => {
        const P = spline(B.horn, 10).map(([f, q, u, r]) => hp(f, s * q, u, r));
        return {P, R: P.map(p => p[3]), depth: P[5][2]};
    }).sort((a, b) => a.depth - b.depth) : [];
    const beard = goat ? spline(B.beard, 6).map(([f, q, u, r], i) => hp(f - lag * i * 1.5, q - bend * 9 * (i / 6) ** 2 + .3 * i * sin(pose.t * 1.6), u, r)) : [];

    // --- body surface: t = place along the spine 0..1, a = angle from the spine line, PI = belly ---
    const ring = body.map((b, i) => {
        const p = body[max(0, i - 1)], n = body[min(nb, i + 1)], T = [n.f - p.f, n.s - p.s, n.u - p.u], l = hypot(...T) || 1;
        T[0] /= l; T[1] /= l; T[2] /= l;
        const k = T[2] - .3 * T[0], U = [-.3 - k * T[0], -k * T[1], 1 - k * T[2]], m = hypot(...U); U[0] /= m; U[1] /= m; U[2] /= m;
        return {U: dir(...U), S: dir(U[1] * T[2] - U[2] * T[1], U[2] * T[0] - U[0] * T[2], U[0] * T[1] - U[1] * T[0])};
    });
    const skin = t => {                 // the cross-section at t
        t = clamp(t) * nb;
        const i = min(nb - 1, floor(t)), e = t - i, U = lerpN(ring[i].U, ring[i + 1].U, e), S = lerpN(ring[i].S, ring[i + 1].S, e), c = at(BP, t), r = atR(BR, t), mid = atan2(S[2], U[2]);
        const pt = a => { const x = cos(a) * U[0] + sin(a) * S[0], y = cos(a) * U[1] + sin(a) * S[1]; return [c[0] + x * r, c[1] + y * r]; };
        // the visible part of the arc [a - h, a + h]
        const span = (a, h) => { const q = wrap(a - mid); return [mid + clamp(q - h, -HALF, HALF), mid + clamp(q + h, -HALF, HALF)]; };
        return {pt, span};
    };

    // ================= paint =================
    cr.save();
    cr.setLineJoin(Cairo.LineJoin.ROUND); cr.setLineCap(Cairo.LineCap.ROUND);

    {   // ground shadow
        cr.save();
        const high = min(1, aloft / 46), len = lerp(lerp(46, 34, sit), 44, nap), wid = lerp(26, 38, curl) * (B.curl ? 1 : .85), cf = lerp(-3, 6, nap);
        const E = ell([0, 0], [cy * len, sy * SE * len], [-sy * wid, cy * SE * wid], [0, 0]);
        const tr = (E[2] + E[3]) / 2, de = hypot((E[2] - E[3]) / 2, E[4]);
        cr.translate(cy * cf, sy * SE * cf + 3 + aloft);
        if (aloft) cr.scale(1 - .3 * high, 1 - .3 * high);
        if (air) cr.scale(1 - air * .008, 1 - air * .008);
        cr.rotate(.5 * atan2(2 * E[4], E[2] - E[3])); cr.scale(sqrt(tr + de), sqrt(max(tr - de, 1)));
        const g = new Cairo.RadialGradient(0, 0, 0, 0, 0, 1.12);
        const dark = (1 - .75 * dangle) * (1 - high);       // there is no floor under a window
        g.addColorStopRGBA(0, 0, 0, .04, .34 * dark); g.addColorStopRGBA(.62, 0, 0, .04, .24 * dark); g.addColorStopRGBA(1, 0, 0, .04, 0);
        cr.setSource(g); cr.arc(0, 0, 1.12, 0, TAU); cr.fill();
        cr.restore();
    }

    if (squares) {
        const to = (x, y) => [x * (1 + .6 * squish), y * (1 - squish)];
        const chain = (P, R) => P.map((p, i) => [...to(p[0], p[1]), R[i]]), leg = L => [...chain(L.P, L.R), [...to(L.paw[0], L.paw[1]), B.paw[1]]];
        const up = L => L.over > 0 && L.raise > .2, middle = to(H[0], H[1]);
        const wideAwake = 1 - clamp(pose.blink), shut = max(clamp(pose.blink), smooth(.35, .9, pose.nap), .92 * wash);
        const tailR = TR.map(r => max(r, 5.4));
        const [run0, run1] = runs.length ? runs[runs.length - 1] : [0, 0];
        drawPixels(cr, {
            body: chain(BP, BR.map(r => r * .92)), tail: chain(TP, tailR),
            far: legs.filter(L => L.near < .5).map(leg), near: legs.filter(L => L.near >= .5 && !up(L)).map(leg), over: legs.filter(up).map(leg),
            tailOver: run1 - run0 > 2.6 ? chain(TP, tailR).slice(Math.ceil(run0 + (run0 ? 0 : 2)), floor(run1) + 1) : [],
            head: {x: middle[0], y: middle[1], behind: ball > .5 && H[2] < BP[3][2] - 3, roll: ball > .5 ? atan2(HU[0], -HU[1]) : clamp(HS[1] * (sin(hyaw) >= 0 ? -1 : 1) * abs(HS[0]) * .6, -.5, .5) + (down > .5 ? PI * bellyUp : 0), forward: ball > .5 ? HF[0] : cos(hyaw), side: ball > .5 ? abs(HS[0]) : abs(sin(hyaw)), facing: ball > .5 ? HF[2] : sin(hyaw)},
            face: {blink: shut, happy: happy > .5, angry: angry > .5, wide: wideAwake > .5 && max(startled, wild) > .4, dizzy: dizzy > .5, mouth: max(clamp(pose.mouth), .5 * onBack), weary: weary > .5},
            book: nap > .6 && !dangle && !aloft,
        }, coat);
        cr.restore();
        return;
    }
    // going head over heels, those horns reach a long way
    if (goat && (ball || down)) { const k = 1 - .2 * max(ball, down); cr.scale(k, k); }
    // it keeps its volume: flatter is wider
    if (squish) cr.scale(1 + .6 * squish, 1 - squish);

    // sticker edge: every part inflated. Same opaque colour, so separate fills merge, and cost half of one big union
    const neck = B.neck && [at(BP, nb - 1), lerpN(BP[nb], H, .35), H];
    if (coat.edge) {
        tube(TP, TR, EDGE); fill(outline);
        for (const L of legs) { L.path(EDGE); fill(outline); }
        tube(BP, BR, EDGE); fill(outline);
        if (neck) { tube(neck, B.neck, EDGE); fill(outline); }
        headPath(EDGE); fill(outline);
        for (const e of ears) { wrapPoints(e.P, EDGE); fill(outline); }
        for (const h of horns) { tube(h.P, h.R, EDGE); fill(outline); }
        if (goat) { tube(beard, beard.map(p => p[3]), EDGE); fill(outline); }
    }

    const tailC = pattern === 'siamese' ? mark : pattern === 'calico' ? belly : base;
    // A plain cat is one black shape: no contours, only the few soft lines drawn at the end.
    const striped = pattern === 'tabby' || pattern === 'spotted';
    const contour = (a = 1) => coat.plain ? cr.newPath() : fill(line, a);
    const paintTail = (a, b, front) => {
        const cut = front ? 1.2 : 0;
        if (!front || b - a > 2.6) tube(TP, TR, LW, a + (front && a === 0 ? 2.2 : cut), b === NT ? NT : b - cut); contour();
        tube(TP, TR, 0, a, b); fill(tailC);
        const band = (x, y, c) => { x = max(x, a); y = min(y, b); if (y > x) { tube(TP, TR, 0, x, y); fill(c); } };
        if (striped) {
            const arc = x => {             // near half of the cross-section at x
                const c = at(TP, x), p = at(TP, max(0, x - .4)), q = at(TP, min(NT, x + .4)), T = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = hypot(...T) || 1, m = hypot(T[0], T[1]) || 1e-3, r = atR(TR, x), k = T[2] / l, P = [];
                for (let i = 0; i <= 6; i++) { const u = cos(PI * i / 6) * r / m, v = -sin(PI * i / 6) * k * r / m; P.push([c[0] - T[1] * u + T[0] * v, c[1] + T[0] * u + T[1] * v]); }
                return P;
            };
            for (const i of [2.4, 4.6, 6.8]) if (i > a && i + 1 < b) poly(arc(i).concat(arc(i + 1).reverse()));
            fill(mark); band(9.4, NT, mark);
        }
        if (pattern === 'tuxedo') band(9, NT, belly);
        if (pattern === 'calico') band(5, NT, mark);
    };
    const paintLeg = (L, over, from, a = 1) => {
        const n = L.P.length - 1, c = mix(pal.far, base, over && L.raise ? 1 : smooth(0, .3, L.near));
        L.path(LW, over ? min(max(from + .4, 1.6), n - .1) : 0);
        if (over && !L.front && foldS > 0) {      // the haunch of a sitting cat: its shape slid forward leaves a tapering curve
            const d = dir(.75, 0, .65), k = foldS * LW * 1.1;
            cr.translate(d[0] * k, d[1] * k); L.path(0, from); cr.translate(-d[0] * k, -d[1] * k);
        }
        if (L.wash) fill(line, a); else contour(a);
        L.path(0, from); fill(c, a);
        if (pal.paw !== base) {
            L.path(0, max(3.2, from)); fill(mix(pal.paw, line, .22 * (1 - L.near)), a);
            // seen from behind, a folded leg hides its own sock
            const A = L.P[0], B = L.P[n], k = smooth(17, 8, hypot(A[0] - B[0], A[1] - B[1])) * smooth(4, 12, (A[1] - B[1]) * SE + (A[2] - B[2]) * CE);
            if (k > 0 && from < 1) { tube(L.P, L.R.map(r => r * k), 0, from, 3.2); fill(c, a); }
        }
        if (goat && !(sit > .5 && !L.front && sy < -.4)) { blob(L.E, 0, 2); fill(mix(HOOF, base, .12 * (1 - L.near)), a); }
        if (coat.plain) return;
        const T = surface(L.paw, L.pF, L.pS, L.pU, ...B.paw);
        for (const x of goat ? [0] : [-.34, .34]) {
            const v = T.facing(1, x, .1);
            if (v > .1) { trace([T.on(1, x, -.35), T.on(1, x, .02), T.on(.86, x, .42)]); stroke(goat ? mix(HOOF, line, .5) : line, 1.5, a * smooth(.1, .4, v)); }
        }
    };
    const paintBody = () => {
    paintTail(0, NT, false);
    headPath(LW); contour();
    for (const L of legs) if (L.near < 1) paintLeg(L, false, 0);
    tube(BP, BR, LW); contour();
    tube(BP, BR); fill(base);
    if (neck) { tube(neck, B.neck); fill(base); }

    // coat on the body
    {
        const A = [], B = [];
        for (let i = 0; i <= 10; i++) { const x = skin(i / 10), [p, q] = x.span(PI, lerp(.7, 1, i / 10) * sqrt(min(1, i / 3))); A.push(x.pt(p)); B.push(x.pt(q)); }
        poly(A.concat(B.reverse())); fill(pal.bib);
        if (pattern === 'tabby') for (const [t, wd, len] of [[.1, .032, 1.0], [.26, .038, 1.4], [.42, .038, 1.5], [.58, .038, 1.4], [.74, .032, 1.15]]) {
            const [p, q] = skin(t).span(0, len), P = [], Q = [];
            if (q - p < .05) continue;
            for (let i = 0; i <= 10; i++) { const a = lerp(p, q, i / 10), z = wrap(a) / len, h = wd * sqrt(max(0, 1 - z * z)) + .003, m = t - .06 * abs(z); P.push(skin(m - h).pt(a)); Q.push(skin(m + h).pt(a)); }
            poly(P.concat(Q.reverse())); fill(mark);
        }
        const patches = pattern === 'calico' ? [[.2, .5, .2, .8, mark], [.55, -.55, .17, .75, belly], [.84, .75, .1, .5, mark], [.06, -1.0, .1, .6, belly]] : pattern === 'spotted' ? SPOTS.map(q => [...q, mark]) : [];
        for (const [t, a, rt, ra, c] of patches) {
            const P = [], Q = [];
            for (let i = 0; i <= 10; i++) { const z = -cos(PI * i / 10), x = skin(t + rt * z), [p, q] = x.span(a + .12 * sin(3 * z + t * 9), ra * sqrt(max(0, 1 - z * z))); P.push(x.pt(p)); Q.push(x.pt(q)); }
            poly(P.concat(Q.reverse())); fill(c);
        }
    }
    for (const L of legs) if (L.near > 0) paintLeg(L, true, (1 - L.near) * (L.P.length - 1.5));

    };
    const paintHead = () => {
    // ears and head; an ear whose root faces the viewer sits on the head, the other peeks out from behind
    const paintEar = e => {
        const c = pattern === 'siamese' ? mark : pattern === 'calico' ? (e.s > 0 ? mark : belly) : base;
        wrapPoints(e.P, LW, e.front); contour();
        wrapPoints(e.P); fill(c);
        if (e.vis > 0 && !coat.plain) { poly(e.I); fill(pal.inner, e.vis); }
    };
    for (const e of ears) if (!e.front) paintEar(e);
    const paintHorn = ({P, R}) => {
        tube(P, R, LW); fill(mix(mark, [.2, .1, .05], .45)); tube(P, R); fill(mark);
        for (let i = 0; i < B.ridges; i++) {
            const x = 1.6 + i * 6.6 / B.ridges, c = at(P, x), p = at(P, x - .4), q = at(P, x + .4), dx = q[0] - p[0], dy = q[1] - p[1], l = hypot(dx, dy) || 1, r = c[3] * .86;
            cr.moveTo(c[0] - dy / l * r, c[1] + dx / l * r); cr.curveTo(c[0] + dx / l * 3, c[1] + dy / l * 3, c[0] + dx / l * 3, c[1] + dy / l * 3, c[0] + dy / l * r, c[1] - dx / l * r);
            stroke(mix(mark, [.2, .1, .05], .35), 1.6, .8);
        }
    };
    const paintBeard = () => { const r = beard.map(p => p[3]); tube(beard, r, LW); fill(mix(mark, [.2, .1, .05], .4)); tube(beard, r); fill(mix(mark, base, .06)); };
    if (goat) paintBeard();
    // the jaw line over the body: the head shape slid towards the chin, so it tapers away at the nape
    const nape = hp(-.48 * RF, 0, .67 * RU), chin = hp(.16 * RF, 0, -.83 * RU), jl = max(12, hypot(chin[0] - nape[0], chin[1] - nape[1])) / LW * 1.15;
    headPath(.2, (chin[0] - nape[0]) / jl, (chin[1] - nape[1]) / jl); contour();
    headPath(); fill(base);

    // coat on the face
    const facing = HF[2];
    if (pattern !== 'solid') {
        cr.save(); headPath(); cr.clip();
        const face = (Q, c) => { poly(skull.patch(Q)); fill(c); };
        const patch = (Q, c) => face(spline(Q, 28, true), c);
        const lens = (f0, s0, u0, f1, s1, u1, wd) => {   // tapered stroke between two directions
            const A = [], B = [], n = [u0 * s1 - s0 * u1, f0 * u1 - u0 * f1, s0 * f1 - f0 * s1], l = hypot(...n) || 1;
            for (let i = 0; i <= 8; i++) {
                const k = i / 8, h = wd * 1.6 * k ** .7 * (1 - k) ** .4 / l, q = [lerp(f0, f1, k), lerp(s0, s1, k), lerp(u0, u1, k)], z = hypot(...q);
                A.push([q[0] / z + n[0] * h, q[1] / z + n[1] * h, q[2] / z + n[2] * h]); B.push([q[0] / z - n[0] * h, q[1] / z - n[1] * h, q[2] / z - n[2] * h]);
            }
            face(A.concat(B.reverse()), mark);
        };
        if (striped) {
            lens(.8, 0, .46, -.8, 0, .7, .085);
            for (const s of [1, -1]) { lens(.78, .2 * s, .56, -.85, .5 * s, .45, .07); lens(.42, .95 * s, -.02, -.25, .95 * s, .12, .06); lens(.42, .95 * s, -.3, -.25, .95 * s, -.25, .06); }
        }
        if (pattern === 'tuxedo') patch([[1, 0, .55], [1, .1, .15], [1, .42, -.25], [.6, .62, -.6], [.2, .4, -1], [.2, -.4, -1], [.6, -.62, -.6], [1, -.42, -.25], [1, -.1, .15]], belly);
        if (pattern === 'siamese') patch([[.9, 0, .5], [.9, .45, .32], [.8, .72, -.1], [.6, .6, -.6], [.5, 0, -.85], [.6, -.6, -.6], [.8, -.72, -.1], [.9, -.45, .32]], mark);
        if (pattern === 'calico') {
            patch([[1, .06, .25], [.9, .4, -.2], [.6, .9, -.15], [.1, 1, .2], [-.2, .8, .6], [-.1, .35, 1], [.45, .1, 1], [.85, .02, .65]], mark);
            patch([[.7, -.3, .8], [.55, -.8, .45], [.1, -1, .25], [-.5, -.8, .4], [-.7, -.2, .9], [.1, -.12, 1]], belly);
        }
        cr.restore();
    }

    for (const e of ears) if (e.front) paintEar(e);
    horns.forEach(paintHorn);

    // muzzle
    if (facing > 0) { blob(muzE, 0, 2); fill(pal.muzzle, smooth(0, .2, facing)); }
    // eyes: the upper lid comes down over a fixed iris
    const blink = max(clamp(pose.blink), smooth(.35, .9, pose.nap), B.awake ? 0 : bump(.22, .42, .55, .75, stw) * (1 - nap) * (1 - clamp(pose.reach)), smooth(0, .5, happy), .92 * wash, .5 * weary);
    const arch = smooth(.4, 1, happy);        // a happy closed eye curves up, a sleepy one down
    const rim = x => sqrt(max(0, 1 - x * x)), low = x => -rim(x) * lerp(1, .5, blink), lid = x => lerp(rim(x), low(x), blink), droop = .7 * blink * (1 - blink);
    const rings = coat.eyes === 'rings', [EA, EL, EW, EV] = B.eye;
    const brow = (x, s) => (goat ? .74 + .2 * x * s : 1.15) + angry * (.75 * x * s - .75);     // a cross look: the inner ends come down
    for (const s of [1, -1]) {
        const E = skull.frame(s * EA, EL), show = smooth(.17, .28, E.facing);
        if (show <= 0) continue;
        const disc = (x0, y0, rx, ry, n, m = 1) => {
            const P = [];
            for (let i = 0; i < n; i++) { const x = x0 + rx * cos(i / n * TAU), y = y0 + ry * sin(i / n * TAU), z = clamp(x / m, -1, 1); P.push(E.at(EW * x, EV * clamp(y, m * low(z), max(m * low(z), m * min(lid(z), brow(z, s)) - droop * s * z)))); }
            poly(P);
        };
        if (blink < .97) {
            const thick = goat ? 1.16 : 1.1; disc(0, 0, thick, thick, 24, thick); fill(pal.ring, show);
            disc(0, 0, goat ? .86 : .97, goat ? .88 : .97, 24); fill(coat.eye, show);
            const wide = max(startled, wild);
            if (goat) {                       // a bar across, with the light at its outer end
                const bar = (a, b, c) => { const y = v => clamp(v, low(0), lid(0)); poly([[a, -.24], [b, -.24], [b, .24], [a, .24]].map(([x, v]) => E.at(EW * s * x, EV * y(v)))); fill(c, show * (1 - dizzy)); };
                bar(-.66 + .3 * wide, .22, pal.pupil); bar(.2, .62 - .3 * wide, pal.white);
            } else if (rings) {                      // a thin ring round the dark: a fright thickens it
                const k = (B.ring ?? .7) * (1 - .4 * wide); disc(0, -.13 * play, k, k, 24); fill(coat.plain ? base : pal.pupil, show);
            } else {
                disc(0, .03, .66 * (1 - .5 * wide), .8 * (1 - .5 * wide), 20); fill(pal.pupil, show * (1 - dizzy));
                disc(-.28, .4, .3, .28, 12); fill(pal.white, show * (1 - dizzy));
                disc(.3, -.42, .15, .14, 10); fill(pal.white, show * .85 * (1 - dizzy));
            }
            if (dizzy > 0) {                  // a spiral where the pupil was
                const P = [];
                for (let i = 0; i <= 26; i++) { const k = i / 26, a = s * (k * 2.2 * TAU - pose.t * 7), y = .82 * k * sin(a); P.push(E.at(EW * .82 * k * cos(a), EV * min(y, lid(.82 * k * cos(a))))); }
                trace(P); stroke(rings ? coat.eye : pal.pupil, 2, show * dizzy);
            }
        }
        if (angry > 0 && blink < .5 && !coat.plain) { const P = []; for (let i = 0; i <= 8; i++) { const x = i / 4 - 1; P.push(E.at(1.06 * EW * x, EV * min(rim(x), brow(x, s)))); } trace(P); stroke(pal.lid, 2.2, show * angry); }
        if (blink > 0) { const P = []; for (let i = 0; i <= 10; i++) { const x = i / 5 - 1; P.push(E.at(1.03 * EW * x, EV * lerp(max(low(x), lid(x) - droop * s * x), .75 * rim(x) - .45, arch))); } trace(P); stroke(WRAP ? coat.eye : arch > 0 ? mix(pal.lid, pal.darkFace ? coat.eye : pal.lid, arch) : pal.lid, (coat.plain ? 1.6 : 2.4) + .6 * arch, show * smooth(.55, .95, blink)); }
    }
    // nose and mouth
    if (snout.facing(1, 0, .3) > .02) {
        const open = max(clamp(pose.mouth), .5 * onBack, .35 * happy, wash * (1 - wipe) * (.25 + .2 * rub), chew * .5 * abs(sin(pose.t * 7)));
        if (open > .02) {
            const P = [], Q = [];
            for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; P.push(snout.on(1, .42 * cos(a) * (.6 + .4 * open), -.12 - .55 * open + .62 * open * sin(a))); Q.push(snout.on(1, .26 * cos(a), -.12 - .85 * open + .3 * open * sin(a))); }
            poly(P); cr.setLineWidth(1.5); ink(pal.ring); cr.strokePreserve(); fill(pal.mouthIn);
            poly(Q); fill(pal.tongue);
        }
        if (!coat.plain) {
            poly([snout.on(1, -.34, .62), snout.on(1, 0, .68), snout.on(1, .34, .62), snout.on(1, .1, .3), snout.on(1, -.1, .3)]);
            cr.setLineWidth(1.6); ink(coat.nose); cr.fillPreserve(); cr.stroke();
            trace([snout.on(1, 0, .3), snout.on(1, 0, 0)]);
            for (const s of [1, -1]) trace([snout.on(1, 0, 0), snout.on(1, s * .16, -.16), snout.on(1, s * .36, -.14), snout.on(1, s * .5, .04)]);
            stroke(pal.mouth, 1.5);
        }
    }
    };
    // Head over heels the head goes under the body and comes up again behind it.
    if (over && H[2] < BP[3][2]) { paintHead(); paintBody(); } else { paintBody(); paintHead(); }
    // the few soft lines a plain cat has
    if (coat.plain) {
        const g = cy < 0 ? -1 : 1, side = smooth(.2, .6, abs(cy)) * (1 - down) * (1 - ball), soft = (P, a) => { if (a > .02) { trace(P); stroke(line, 1.2, a); } };
        const lying = max(loaf, nap), hip = max(lying, play, WRAP ? sit : 0), h = K.hhip, P = [], Q = [];
        for (let i = 0; i <= 10; i++) { const a = lerp(1.75, -.35, i / 10); P.push(place(h[0] + 13 * cos(a), 20 * g, h[2] + 4 + 14 * sin(a))); }
        soft(P, side * hip);
        const c = BP[floor(nb * .4)], t = atan2(c[1] - H[1], c[0] - H[0]);     // where the head lies on the shoulder
        for (let i = 0; i <= 6; i++) { const a = t + lerp(-.42, .42, i / 6); Q.push([H[0] + (RF + 3) * cos(a), H[1] + (RU + 2.5) * sin(a)]); }
        soft(Q, side * max(lying, WRAP ? .9 * (1 - sit) : 0));
        const front = sit * (1 - lying) * (1 - play) * smooth(-.1, .3, sy) * (1 - wash);
        for (const s of [-1, 1]) soft([place(14, 5.5 * s - 3, 5), place(14, 5.5 * s - 2.5, 14), place(12, 5.5 * s - 1.5, 24)], front * .8);
    }
    // a raised paw comes in front of the face, paw first
    for (const L of legs) if (L.over > 0 && L.raise > .2) paintLeg(L, true, lerp(L.P.length - 2.4, 1.6, smooth(.2, .7, L.raise)), L.over);
    if (ball < .5) for (const [a, b] of runs) paintTail(a, b, true);
    else if (TP[7][2] > BP[3][2] + 6) paintTail(3, NT, true);
    cr.restore();
}
