// rig.js - "spline" cat rig.
//
// A 3-D skeleton (spine curve, four IK legs, tail curve, head frame) is posed in
// body space (f forward, s to the cat's right, z up), turned by yaw and projected
// with the contract camera.  Every soft part is a chain of round cones.  The
// chains are written into a small 2-D distance field with a smooth union, so the
// silhouette grows real fillets where limbs meet the body; its 0 contour is the
// fur, its +4 contour the sticker edge.  Parts are then painted back to front, and
// contour lines appear only where a part really lies in front of another one.
//
// Pure: the module-level typed arrays are scratch space, rewritten on every call.
import Cairo from 'cairo';

export const EXTENT = {left: 120, right: 120, up: 140, down: 60};

const {PI, sin, cos, sqrt, abs, min, max, floor, ceil, hypot, atan2} = Math;
const TAU = PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const sat = x => clamp(x, 0, 1);
const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const frac = x => x - floor(x);
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const lum = c => c[0] * .3 + c[1] * .59 + c[2] * .11;

// ---- camera ---------------------------------------------------------------
const GY = .55, UZ = .82;        // body: ground depth and height on screen
const HGY = .27, HUZ = .963;     // the head is seen from a little lower, so faces read

const EDGE = 4;                  // sticker edge width
const LINE = 1.7;                // contour line width

// ---- chains ---------------------------------------------------------------
const chain = n => ({
    n: 0, f: new Float64Array(n), s: new Float64Array(n), z: new Float64Array(n), r: new Float64Array(n), k: new Float64Array(n),
    x: new Float64Array(n), y: new Float64Array(n), d: new Float64Array(n),
    // cone from sample i to i+1, in screen space
    ux: new Float64Array(n), uy: new Float64Array(n), len: new Float64Array(n), lean: new Float64Array(n),
    x0: 0, y0: 0, x1: 0, y1: 0,
    nl: 0, ls: new Int32Array(16), le: new Int32Array(16),       // contour loops
    px: new Float64Array(600), py: new Float64Array(600), pw: new Float64Array(600),
});
const NB = 13, NT = 12, NL = 9;
const body = chain(NB), tail = chain(NT);
const legs = [chain(NL), chain(NL), chain(NL), chain(NL)];      // front R, front L, hind R, hind L
const LEG_S = [1, -1, 1, -1], LEG_FRONT = [true, true, false, false];
const dorF = new Float64Array(NB), dorS = new Float64Array(NB), dorZ = new Float64Array(NB);

// ---- key poses ------------------------------------------------------------
// Spine: rump, loin, mid, shoulder, neck, head base: f, s, z, radius, dorsal vector.
const SPINE = {
    stand: [
        -29, 0, 45, 15.4, -.35, 0, .94,
        -15, 0, 45.5, 14.6, 0, 0, 1,
        0, 0, 44, 14.6, 0, 0, 1,
        14, 0, 46, 14.6, -.3, 0, .95,
        21, 0, 57, 12.4, -.8, 0, .6,
        25, 0, 69, 11.5, -.95, 0, .3],
    run: [
        -34, 0, 42, 14.8, -.35, 0, .94,
        -18, 0, 43.5, 13.6, 0, 0, 1,
        0, 0, 42, 13.6, 0, 0, 1,
        18, 0, 43, 14.2, -.3, 0, .95,
        27, 0, 51, 12.2, -.75, 0, .65,
        33, 0, 60, 11.5, -.9, 0, .4],
    sit: [
        -15, 0, 16.5, 17, -.9, 0, .1,
        -14.5, 0, 29, 17.6, -.95, 0, .3,
        -8.5, 0, 42, 15.6, -.9, 0, .43,
        -1, 0, 54, 13.4, -.9, 0, .43,
        3, 0, 64, 11.6, -.95, 0, .3,
        6, 0, 73, 11.2, -.95, 0, .3],
    stretch: [
        -27, 0, 52, 15.2, -.45, 0, .9,
        -15, 0, 46, 14.4, .2, 0, .98,
        -1, 0, 34, 14, .55, 0, .83,
        14, 0, 24, 13.4, .3, 0, .95,
        24, 0, 27, 11.8, -.4, 0, .9,
        30, 0, 34, 11.2, -.7, 0, .7],
    roll: [
        -31, 0, 16, 15.4, -.3, 0, .95,
        -17, 0, 16, 15, 0, 0, 1,
        -2, 0, 16, 15, 0, 0, 1,
        13, 0, 16, 14.4, 0, 0, 1,
        24, 0, 16.5, 12.6, 0, 0, 1,
        33, 0, 18, 12, 0, 0, 1],
    nap: [],
};
const ROLL_Z = 16;
{
    const R = 18.5, cf = -5, z = [14.5, 15.5, 16, 15, 13, 14], r = [15.6, 16.6, 17, 16, 13.5, 12], a = [56, 110, 166, 220, 266, 300];
    for (let i = 0; i < 6; i++) {
        const t = a[i] * PI / 180;
        SPINE.nap.push(cf + R * cos(t), R * sin(t), z[i], r[i], .55 * cos(t), .55 * sin(t), .83);
    }
}
// Head centre f, s, z, then yaw, pitch, tilt (radians).
const HEAD = {
    stand: [29, 0, 80, 0, .06, 0], run: [39, 0, 68, 0, .02, 0], sit: [9, 0, 85, 0, .06, 0],
    stretch: [36, 0, 43, 0, .16, 0], roll: [39, 0, 20, 0, .1, 0], nap: [18, -4, 21, .1, -.12, .16],
};
// Tail: six points f, s, z.
const TAIL = {
    stand: [-38, 0, 50, -50, 2, 52, -60, 7, 59, -65, 14, 70, -63, 21, 81, -56, 25, 90],
    run: [-42, 0, 46, -54, 0, 51, -65, 1, 54, -75, 2, 54, -84, 3, 56, -91, 4, 62],
    sit: [-26, 0, 9, -35, 9, 6, -31, 23, 5, -16, 30, 4.8, 1, 30, 4.8, 14, 24, 4.8],
    stretch: [-37, 0, 58, -46, 1, 66, -52, 4, 78, -53, 9, 90, -48, 14, 100, -41, 17, 105],
    roll: [-42, 0, 15, -53, 1, 11, -63, 5, 7, -72, 12, 5, -76, 21, 5, -74, 30, 5],
    nap: [1, 25, 11, 14, 31, 7, 29, 25, 5.5, 38, 11, 5, 39, -5, 5, 32, -18, 5],
};

const sp = new Float64Array(42), hd = new Float64Array(6), tl = new Float64Array(18);
const blend = (dst, src, w) => { if (w > 0) for (let i = 0; i < dst.length; i++) dst[i] += (src[i] - dst[i]) * w; };

// head frame images on screen: forward, side, up -> x, y, depth
const HF = [0, 0, 0], HS = [0, 0, 0], HU = [0, 0, 0];
let hx = 0, hy = 0, hdp = 0, headY = 0;

const catmull = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** Sample `m` control points of `stride` numbers (component `o`) at u in 0..m-1. */
function along(src, stride, m, o, u) {
    const i = min(floor(u), m - 2), t = u - i;
    const b = src[i * stride + o], c = src[(i + 1) * stride + o];
    const a = i > 0 ? src[(i - 1) * stride + o] : 2 * b - c, d = i < m - 2 ? src[(i + 2) * stride + o] : 2 * c - b;
    return catmull(a, b, c, d, t);
}

// ---- pose -> chains -------------------------------------------------------
const foot = [0, 0, 0];
const WALK_OFF = [.75, .25, .5, 0], RUN_OFF = [.5, .58, 0, .09];

function solve(p) {
    const mv = sat(p.moving) * (1 - p.sit), run = p.run * mv;
    const sit = smooth(0, 1, p.sit), nap = smooth(0, 1, p.nap) * sit;
    const str = p.stretch > 0 && p.stretch < 1 ? smooth(0, .34, p.stretch) * (1 - smooth(.68, 1, p.stretch)) : 0;
    const rr = p.roll > 0 && p.roll < 1 ? p.roll : 0;
    const lie = rr ? smooth(0, .2, rr) * (1 - smooth(.8, 1, rr)) : 0;
    const phi = rr ? PI * smooth(.05, .42, rr) + PI * smooth(.6, .95, rr) : 0;
    const airy = smooth(.14 * PI, .5 * PI, phi) * (1 - smooth(1.5 * PI, 1.84 * PI, phi));
    const swat = p.swat > 0 && p.swat < 1 ? p.swat : 0;
    const wind = swat ? smooth(0, .2, swat) * (1 - smooth(.24, .4, swat)) : 0;
    const hit = swat ? smooth(.22, .4, swat) * (1 - smooth(.54, .95, swat)) : 0;
    const st = frac(p.stride), breath = sin(p.t * 2.1);
    const upright = (1 - nap) * (1 - lie);

    // --- spine
    const flex = cos(TAU * (st - .95)), rock = sin(TAU * (st - .95));
    blend(sp, SPINE.stand, 1); blend(sp, SPINE.run, run);
    if (run > 0) {
        sp[0] += 7 * flex * run; sp[7] += 5 * flex * run; sp[21] -= 3 * flex * run; sp[28] -= 3 * flex * run; sp[35] -= 2 * flex * run;
        sp[2] += (1 * flex - 3 * rock) * run; sp[9] += 6 * flex * run; sp[16] += 6 * flex * run; sp[23] += 3 * rock * run;
        sp[30] += 3 * rock * run; sp[37] += 2.5 * rock * run;
    }
    blend(sp, SPINE.sit, sit); blend(sp, SPINE.nap, nap); blend(sp, SPINE.stretch, str); blend(sp, SPINE.roll, lie);
    blend(hd, HEAD.stand, 1); blend(hd, HEAD.run, run);
    if (run > 0) { hd[0] -= 2 * flex * run; hd[2] += 2 * rock * run; }
    blend(hd, HEAD.sit, sit); blend(hd, HEAD.nap, nap); blend(hd, HEAD.stretch, str); blend(hd, HEAD.roll, lie);
    // walking bob, breathing, leaning into a swat
    const bob = mv * (1 - run) * -1.4 * cos(TAU * 2 * (st - .06)) + run * 4 * sin(TAU * (st - .18));
    const lean = hit * upright;
    for (let i = 0; i < 6; i++) {
        const w = i / 5;
        sp[i * 7 + 2] += bob - lean * w * (sit > .5 ? 12 : 9) - wind * upright * 1.5 * w;
        sp[i * 7] += lean * w * (4 + 7 * sit) - wind * upright * 3 * w;
        sp[i * 7 + 1] += (hit - wind) * upright * -p.swatSide * 2 * w;
        sp[i * 7 + 3] += breath * (i < 4 ? .28 + .35 * nap : 0);
    }
    hd[2] += bob * .8 - lean * 11 + breath * .35 * (1 - nap) - wind * upright * 1.5;
    hd[0] += lean * (5 + 7 * sit) - wind * upright * 3;
    hd[4] -= lean * .16;

    body.n = NB;
    for (let i = 0; i < NB; i++) {
        const u = i / (NB - 1) * 5;
        body.f[i] = along(sp, 7, 6, 0, u); body.s[i] = along(sp, 7, 6, 1, u); body.z[i] = along(sp, 7, 6, 2, u); body.r[i] = along(sp, 7, 6, 3, u);
        dorF[i] = along(sp, 7, 6, 4, u); dorS[i] = along(sp, 7, 6, 5, u); dorZ[i] = along(sp, 7, 6, 6, u);
        body.k[i] = 0;
    }

    // --- legs
    for (let l = 0; l < 4; l++) {
        const front = LEG_FRONT[l], sd = LEG_S[l], c = legs[l];
        const j = front ? 21 : 0;
        // the joint rides on the spine frame
        let tf = front ? sp[28] - sp[14] : sp[7] - sp[0], ts = front ? sp[29] - sp[15] : sp[8] - sp[1], tz = front ? sp[30] - sp[16] : sp[9] - sp[2];
        const tn = 1 / hypot(tf, ts, tz); tf *= tn; ts *= tn; tz *= tn;
        const df = sp[j + 4], ds = sp[j + 5], dz = sp[j + 6];
        let rf = ts * dz - tz * ds, rs = tz * df - tf * dz, rz = tf * ds - ts * df;        // tangent x dorsal = cat's left
        const rn = -1 / (hypot(rf, rs, rz) || 1); rf *= rn; rs *= rn; rz *= rn;
        const off = front ? 7.2 - 1 * sit : lerp(9.5, 9, sit), drop = front ? 5 : lerp(2, 0, sit);
        const h0 = sp[j] + rf * off * sd - df * drop * (1 - sit), h1 = sp[j + 1] + rs * off * sd - ds * drop, h2 = sp[j + 2] + rz * off * sd - dz * drop;

        // gait
        let ff = 0, fz = 0, droop = 0;
        if (mv > 0) {
            const wu = frac(st + WALK_OFF[l]), wb = .62, gu = frac(st + RUN_OFF[l]), gb = .36;
            let a, b, w = 0;
            if (wu < wb) { a = 12 * (1 - 2 * wu / wb); b = 0; } else { w = (wu - wb) / (1 - wb); a = lerp(-12, 12, w * w * (3 - 2 * w)); b = 9 * sin(PI * w) * (front ? 1 : .8); }
            let da = b / 9 * (1 - w);
            ff = a; fz = b; droop = da;
            if (run > 0) {
                w = 0;
                const A = front ? 23 : 22, B = front ? 25 : 24;
                if (gu < gb) { a = lerp(A, -B, gu / gb); b = 0; } else { w = (gu - gb) / (1 - gb); a = lerp(-B, A, w * w * (3 - 2 * w)); b = 14 * sin(PI * w); }
                ff = lerp(ff, a, run); fz = lerp(fz, b, run); droop = lerp(droop, b / 14 * (1 - w), run);
            }
            ff *= mv; fz *= mv; droop *= mv;
        }
        foot[0] = (front ? lerp(17, 22, run) : lerp(-27, -29, run)) + ff;
        foot[1] = sd * (front ? lerp(7.6, 6.5, mv) : lerp(8.8, 7.5, mv));
        foot[2] = fz;
        let flat = 0, len1 = front ? 17 : 19, len2 = front ? 19 : 18;
        const to = (f, s, z, w) => { foot[0] += (f - foot[0]) * w; foot[1] += (s - foot[1]) * w; foot[2] += (z - foot[2]) * w; };
        if (front) {
            to(11, sd * 6.4, 0, sit); to(sd > 0 ? 30 : 24, sd > 0 ? 5 : -15, 0, nap); to(44, sd * 8.5, 0, str);
        } else {
            to(7, sd * 15.5, 0, sit); to(sd > 0 ? 14 : -2, sd > 0 ? 17 : 4, 0, nap); to(-26, sd * 9.5, 0, str);
            flat = sit;
        }
        if (lie > 0) {
            const wig = sin(rr * TAU * 5 + l * 1.9) * 3 * airy;
            if (front) to(lerp(23, 17, airy) + wig, sd * lerp(9, 8, airy), lerp(0, ROLL_Z - 31, airy) + wig * .6, lie);
            else to(lerp(-16, -24, airy) - wig, sd * lerp(14, 11, airy), lerp(0, ROLL_Z - 32, airy) + wig * .6, lie);
            flat = lerp(flat, 1 - airy, lie);
        }
        let toe = 1 - droop * .8;
        if (front && swat && sd * p.swatSide > 0) {
            // wind up beside the cheek, slam down in front, drag back
            to(foot[0] + 17, sd * 13, sit > .5 ? 44 : 40, wind * upright);
            to(foot[0] + lerp(23, 25, sit), sd * 4, 0, hit * upright);
            const back = smooth(.54, .72, swat) * (1 - smooth(.72, .98, swat));
            foot[2] += 6 * back * upright;
            toe = lerp(toe, .2, wind);
        }
        // paw and ankle
        const pf = foot[0], ps = foot[1], pz = foot[2];
        const af = front ? pf - 1.2 - droop * 2 : pf + lerp(-7.5, -13, flat), az = front ? pz + 9 : pz + lerp(13, 5.6, flat);
        // two-bone reach; bones give a little instead of letting go of the paw
        const vx = af - h0, vy = ps - h1, vz = az - h2, D = max(hypot(vx, vy, vz), .01);
        const sc = max(1, D / (len1 + len2 - .4)), a1 = len1 * sc, a2 = len2 * sc;
        const q = clamp((a1 * a1 - a2 * a2 + D * D) / (2 * D), -a1, a1), hh = sqrt(max(0, a1 * a1 - q * q));
        let bf = front ? -1 : 1, bs = sd * (front ? .15 : .25), bz = front ? -.1 : lerp(.15, .8, flat);
        const dt = (bf * vx + bs * vy + bz * vz) / (D * D); bf -= vx * dt; bs -= vy * dt; bz -= vz * dt;
        const bn = hh / (hypot(bf, bs, bz) || 1);
        const kf = h0 + vx * q / D + bf * bn, ks = h1 + vy * q / D + bs * bn, kz = h2 + vz * q / D + bz * bn;
        const toeF = 5 * toe, toeZ = lerp(1.5, 5, toe);
        const L = legPts;
        const put = (i, f, s, z, r) => { const o = i * 4; L[o] = f; L[o + 1] = s; L[o + 2] = z; L[o + 3] = r; };
        if (front) {
            put(0, h0, h1, h2, 10.5); put(1, kf, ks, kz, 7.6); put(2, af, ps, az, 5.3); put(3, pf + toeF * .7, ps, pz + toeZ + .4, 6);
        } else {
            put(0, h0, h1, h2, lerp(13.6, 14.5, sit)); put(1, kf, ks, kz, lerp(9.2, 11, sit)); put(2, af, ps, az, 5.2); put(3, pf + toeF * .8, ps, pz + toeZ + .3, 5.9);
        }
        c.n = NL;
        for (let i = 0; i < NL; i++) {
            const u = i / (NL - 1) * 3;
            c.f[i] = along(L, 4, 4, 0, u); c.s[i] = along(L, 4, 4, 1, u); c.z[i] = along(L, 4, 4, 2, u); c.r[i] = along(L, 4, 4, 3, u);
            c.k[i] = max(0, 9 - 2.2 * i);
        }
    }

    // --- tail
    blend(tl, TAIL.stand, 1); blend(tl, TAIL.run, run); blend(tl, TAIL.sit, sit); blend(tl, TAIL.nap, nap); blend(tl, TAIL.stretch, str); blend(tl, TAIL.roll, lie);
    if (run > 0) for (let i = 0; i < 6; i++) { tl[i * 3 + 2] += run * (i * 1.6 * sin(TAU * (st - .1 * i)) + bob); if (i < 2) tl[i * 3] += 5 * flex * run; }
    const sway = sin(p.t * 1.5) * (1 - .6 * mv), swing = p.tail * (1 - .75 * nap) + sway * .2 * (1 - .8 * nap) + mv * (1 - run) * .22 * sin(TAU * st);
    tail.n = NT;
    for (let i = 0; i < 6; i++) {
        const w = i / 5, g = w * sqrt(w), o = i * 3;
        tl[o + 1] += swing * 24 * g * (1 - .55 * sit);
        tl[o] += swing * 16 * g * sit * (1 - nap);
        tl[o + 2] += abs(p.tail) * 5 * g * sit * (1 - nap) + sin(p.t * 1.5 - w * 2.4) * 1.6 * w * upright * (1 - sit);
    }
    // the tail root stays glued to the rump, whatever the spine does
    for (let i = 0; i < NT; i++) {
        const u = i / (NT - 1) * 5, w = i / (NT - 1);
        tail.f[i] = along(tl, 3, 6, 0, u); tail.s[i] = along(tl, 3, 6, 1, u); tail.z[i] = along(tl, 3, 6, 2, u);
        tail.r[i] = 5 + 3.2 * (1 - smooth(0, .16, w)) - .6 * smooth(.2, .9, w);
        tail.k[i] = max(0, 9 - 3 * i);
    }

    // --- roll about the long axis, turn by yaw, project
    const cp = cos(phi), sq = sin(phi), cw = cos(p.yaw), sw = sin(p.yaw);
    const project = (c, spin) => {
        for (let i = 0; i < c.n; i++) {
            let s = c.s[i], z = c.z[i];
            if (phi) {
                const w = spin ? 1 : i === 0 ? 1 : i < 4 ? 1 - i / 4 : 0;
                const s2 = s * cp - (z - ROLL_Z) * sq, z2 = ROLL_Z + s * sq + (z - ROLL_Z) * cp;
                s = lerp(s, s2, w); z = lerp(z, z2, w);
                c.s[i] = s; c.z[i] = z;
            }
            const X = c.f[i] * cw - s * sw, Y = c.f[i] * sw + s * cw;
            c.x[i] = X; c.y[i] = Y * GY - z * UZ; c.d[i] = Y * UZ + z * GY;
        }
        cones(c);
    };
    project(body, true); for (const c of legs) project(c, true); project(tail, false);
    if (phi) for (let i = 0; i < NB; i++) { const s = dorS[i], z = dorZ[i]; dorS[i] = s * cp - z * sq; dorZ[i] = s * sq + z * cp; }

    // --- head frame
    const bias = .44 * cw * upright * (1 - .35 * run) * (1 - .3 * str);
    const yw = hd[3] + p.headYaw * .87 * (1 - .8 * nap) * (1 - lie) + bias, pt = hd[4] + p.headPitch * .44 * (1 - .8 * nap) * (1 - lie), ti = hd[5] + (p.headYaw * .1 + mv * (1 - run) * .03 * sin(TAU * st)) * upright;
    const cy = cos(yw), sy = sin(yw), cq = cos(pt), sp_ = sin(pt), ct = cos(ti), sn = sin(ti);
    // columns: forward, side, up; tilt about forward, pitch, then yaw
    const vec = (out, f, s, u) => {
        const s1 = s * ct - u * sn, u1 = s * sn + u * ct;
        const f2 = f * cq - u1 * sp_, u2 = f * sp_ + u1 * cq;
        const f3 = f2 * cy - s1 * sy, s3 = f2 * sy + s1 * cy;
        const s4 = s3 * cp - u2 * sq, u4 = s3 * sq + u2 * cp;
        const X = f3 * cw - s4 * sw, Y = f3 * sw + s4 * cw;
        out[0] = X; out[1] = Y * HGY - u4 * HUZ; out[2] = Y * HUZ + u4 * HGY;
    };
    vec(HF, 1, 0, 0); vec(HS, 0, 1, 0); vec(HU, 0, 0, 1);
    const hs = hd[1] * cp - (hd[2] - ROLL_Z) * sq, hz = phi ? ROLL_Z + hd[1] * sq + (hd[2] - ROLL_Z) * cp : hd[2], hs2 = phi ? hs : hd[1];
    const X = hd[0] * cw - hs2 * sw, Y = hd[0] * sw + hs2 * cw;
    hx = X; hy = Y * GY - hz * UZ; hdp = Y * UZ + hz * GY; headY = Y;
}
const legPts = new Float64Array(16);

function cones(c) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < c.n; i++) {
        const x = c.x[i], y = c.y[i], r = c.r[i];
        x0 = min(x0, x - r); x1 = max(x1, x + r); y0 = min(y0, y - r); y1 = max(y1, y + r);
        if (i < c.n - 1) {
            const dx = c.x[i + 1] - x, dy = c.y[i + 1] - y, L = hypot(dx, dy), dr = c.r[i + 1] - r;
            if (L <= abs(dr) + .02) { c.len[i] = 0; c.lean[i] = dr > 0 ? 1 : 0; c.ux[i] = c.uy[i] = 0; } else {
                const s = dr / L;
                c.len[i] = L; c.ux[i] = dx / L; c.uy[i] = dy / L; c.lean[i] = s / sqrt(1 - s * s);
            }
        }
    }
    c.x0 = x0; c.y0 = y0; c.x1 = x1; c.y1 = y1;
}

// Signed distance from a chain at one point; also leaves the depth of its axis and
// of its visible surface there.
let axisD = 0, surfD = 0, atT = 0;
function probe(c, qx, qy) {
    let best = 1e9;
    surfD = -1e9;
    for (let i = 0; i < c.n - 1; i++) {
        const ax = qx - c.x[i], ay = qy - c.y[i];
        let t;
        if (c.len[i] === 0) t = c.lean[i]; else {
            const u = ax * c.ux[i] + ay * c.uy[i], h = abs(ax * c.uy[i] - ay * c.ux[i]);
            t = clamp((u + h * c.lean[i]) / c.len[i], 0, 1);
        }
        const dx = ax - (c.x[i + 1] - c.x[i]) * t, dy = ay - (c.y[i + 1] - c.y[i]) * t, r = c.r[i] + (c.r[i + 1] - c.r[i]) * t;
        const m = dx * dx + dy * dy, d = sqrt(m) - r, dc = c.d[i] + (c.d[i + 1] - c.d[i]) * t;
        if (d < best) { best = d; axisD = dc; atT = i + t; }
        if (d < 0) surfD = max(surfD, dc + sqrt(r * r - m));
    }
    return best;
}

// ---- convex head pieces ----------------------------------------------------
const ND = 40, NX = new Float64Array(ND), NY = new Float64Array(ND);
for (let i = 0; i < ND; i++) { NX[i] = cos(i / ND * TAU); NY[i] = sin(i / ND * TAU); }
const convex = () => ({h: new Float64Array(ND), x: new Float64Array(ND), y: new Float64Array(ND), w: new Float64Array(ND), x0: 0, y0: 0, x1: 0, y1: 0, d: 0});
const skull = convex(), muzzle = convex(), ears = [convex(), convex()];

/** Hull of ellipsoids given in head space: centre f,s,u and three half-axis vectors. */
function hull(out, list) {
    out.x0 = out.y0 = 1e9; out.x1 = out.y1 = -1e9;
    out.h.fill(-1e9);
    for (const e of list) {
        const cx = hx + e[0] * HF[0] + e[1] * HS[0] + e[2] * HU[0], cy = hy + e[0] * HF[1] + e[1] * HS[1] + e[2] * HU[1];
        let a = 0, b = 0, c = 0;
        for (let k = 3; k < 12; k += 3) {
            const x = e[k] * HF[0] + e[k + 1] * HS[0] + e[k + 2] * HU[0], y = e[k] * HF[1] + e[k + 1] * HS[1] + e[k + 2] * HU[1];
            a += x * x; b += x * y; c += y * y;
        }
        for (let i = 0; i < ND; i++) {
            const gx = a * NX[i] + b * NY[i], gy = b * NX[i] + c * NY[i], g = sqrt(max(gx * NX[i] + gy * NY[i], 1e-9));
            const h = cx * NX[i] + cy * NY[i] + g;
            if (h > out.h[i]) { out.h[i] = h; out.x[i] = cx + gx / g; out.y[i] = cy + gy / g; }
        }
    }
    for (let i = 0; i < ND; i++) { out.x0 = min(out.x0, out.x[i]); out.x1 = max(out.x1, out.x[i]); out.y0 = min(out.y0, out.y[i]); out.y1 = max(out.y1, out.y[i]); }
}
function convexDist(o, x, y) { let m = -1e9; for (let i = 0; i < ND; i++) { const d = x * NX[i] + y * NY[i] - o.h[i]; if (d > m) m = d; } return m; }

const ball = (f, s, u, a, b, c) => [f, s, u, a, 0, 0, 0, b, 0, 0, 0, c];
const SKULL = [ball(-1, 0, 2, 20, 23, 19.5), ball(2, 0, -5, 17.5, 25, 13.5)];
const MUZZLE = [ball(14.5, 0, -8.2, 9.2, 9.6, 7.2)];
// ear: root disc, belly, tip; in head space, filled per pose
const earGeo = [{b: [0, 0, 0], t: [0, 0, 0], l: [0, 0, 0], n: [0, 0, 0]}, {b: [0, 0, 0], t: [0, 0, 0], l: [0, 0, 0], n: [0, 0, 0]}];
function solveEars(e) {
    for (let i = 0; i < 2; i++) {
        const sd = i ? -1 : 1, g = earGeo[i], back = max(0, -e), up = max(0, e);
        // direction from root to tip
        let f = -.1 - back * 1.1 + up * .12, s = sd * (.3 + back * .75 - up * .1), u = 1 - back * .62;
        const n = 1 / hypot(f, s, u); f *= n; s *= n; u *= n;
        const len = 25 + up * 1.5 - back * 2;
        g.b = [-2 - back * 3, sd * (13.6 + back * 1.5), 11.5 - back * 1];
        g.t = [g.b[0] + f * len, g.b[1] + s * len, g.b[2] + u * len];
        // width axis: sideways, turned a little so the cup opens outwards
        let l = [-.34 * sd * sd, 0, 0]; l = [-.35, sd * .94, 0];
        const dt = l[0] * f + l[1] * s + l[2] * u; l = [l[0] - f * dt, l[1] - s * dt, l[2] - u * dt];
        const ln = 1 / hypot(...l); g.l = l.map(v => v * ln);
        // cup normal, pointing forwards
        g.n = [(g.l[1] * u - g.l[2] * s) * sd, (g.l[2] * f - g.l[0] * u) * sd, (g.l[0] * s - g.l[1] * f) * sd];
        if (g.n[0] < 0) g.n = g.n.map(v => -v);
        const at = (q, a, b) => {
            const c = [0, 1, 2].map(k => lerp(g.b[k], g.t[k], q));
            return [...c, ...g.l.map(v => v * a), ...g.n.map(v => v * b), 0, 0, 0];
        };
        hull(ears[i], [at(0, 11, 6.5), at(.35, 8.8, 5), at(.7, 5, 3), at(.95, 1.7, 1.5)]);
        ears[i].d = hdp + (g.b[0] + g.t[0]) / 2 * HF[2] + (g.b[1] + g.t[1]) / 2 * HS[2] + (g.b[2] + g.t[2]) / 2 * HU[2];
    }
}

// ---- distance field ---------------------------------------------------------
const CELL = 2, GW = 132, GH = 112;
const FB = new Float32Array(GW * GH), FL = new Float32Array(GW * GH), FK = new Float32Array(GW * GH), FU = new Float32Array(GW * GH), FH = new Float32Array(GW * GH);
const nxt = new Int32Array(GW * GH * 2).fill(-1), starts = new Int32Array(4000);
let gx0 = 0, gy0 = 0, gw = 0, gh = 0;
const REACH = 9;

const box = [0, 0, 0, 0];
function cells(x0, y0, x1, y1, pad) {
    box[0] = max(0, floor((x0 - pad - gx0) / CELL)); box[1] = max(0, floor((y0 - pad - gy0) / CELL));
    box[2] = min(gw - 1, ceil((x1 + pad - gx0) / CELL)); box[3] = min(gh - 1, ceil((y1 + pad - gy0) / CELL));
}
function clearField(F, v) { for (let j = box[1]; j <= box[3]; j++) F.fill(v, j * gw + box[0], j * gw + box[2] + 1); }

function writeChain(c, F, K) {
    for (let i = 0; i < c.n - 1; i++) {
        const ax = c.x[i], ay = c.y[i], bx = c.x[i + 1], by = c.y[i + 1], ra = c.r[i], rb = c.r[i + 1];
        cells(min(ax - ra, bx - rb), min(ay - ra, by - rb), max(ax + ra, bx + rb), max(ay + ra, by + rb), REACH);
        const ux = c.ux[i], uy = c.uy[i], L = c.len[i], il = L ? 1 / L : 0, lean = c.lean[i], ex = bx - ax, ey = by - ay, dr = rb - ra, ka = c.k[i], dk = c.k[i + 1] - ka;
        for (let j = box[1]; j <= box[3]; j++) {
            const qy = gy0 + j * CELL - ay;
            let o = j * gw + box[0], qx = gx0 + box[0] * CELL - ax;
            for (let q = box[0]; q <= box[2]; q++, o++, qx += CELL) {
                let t = lean;
                if (L) { const h = qx * uy - qy * ux; t = (qx * ux + qy * uy + (h < 0 ? -h : h) * lean) * il; t = t < 0 ? 0 : t > 1 ? 1 : t; }
                const dx = qx - ex * t, dy = qy - ey * t, d = sqrt(dx * dx + dy * dy) - ra - dr * t;
                if (d < F[o]) { F[o] = d; if (K) K[o] = ka + dk * t; }
            }
        }
    }
}

/** Marching squares over `box`; loops go into c.px/py with c.ls/le. */
function contour(F, iso, c) {
    let ns = 0;
    const [i0, j0, i1, j1] = box;
    for (let j = j0; j < j1; j++) {
        let o = j * gw + i0, m = (F[o] < iso ? 1 : 0) | (F[o + gw] < iso ? 8 : 0);
        for (let i = i0; i < i1; i++, o++) {
            const tr = F[o + 1] < iso ? 1 : 0, br = F[o + gw + 1] < iso ? 1 : 0;
            const k = m | tr << 1 | br << 2;
            m = tr | br << 3;
            if (k === 0 || k === 15) continue;
            const T = 2 * o, L = T + 1, R = T + 3, B = 2 * (o + gw);
            let a, b;
            switch (k) {
            case 1: a = L; b = T; break; case 2: a = T; b = R; break; case 4: a = R; b = B; break; case 8: a = B; b = L; break;
            case 3: a = L; b = R; break; case 6: a = T; b = B; break; case 12: a = R; b = L; break; case 9: a = B; b = T; break;
            case 7: a = L; b = B; break; case 11: a = B; b = R; break; case 13: a = R; b = T; break; case 14: a = T; b = L; break;
            case 5: nxt[L] = T; starts[ns++] = L; a = R; b = B; break;
            default: nxt[T] = R; starts[ns++] = T; a = B; b = L; break;
            }
            nxt[a] = b; starts[ns++] = a;
        }
    }
    let n = 0; c.nl = 0;
    for (let s = 0; s < ns; s++) {
        let e = starts[s];
        if (nxt[e] < 0) continue;
        const n0 = n;
        while (e >= 0 && nxt[e] >= 0) {
            const o = e >> 1, v = e & 1, o2 = v ? o + gw : o + 1, t = clamp((iso - F[o]) / (F[o2] - F[o]), 0, 1);
            const i = o % gw, j = (o - i) / gw;
            const x = gx0 + (i + (v ? 0 : t)) * CELL, y = gy0 + (j + (v ? t : 0)) * CELL;
            // drop crowded points, they only make corners
            if (n === n0 || hypot(x - c.px[n - 1], y - c.py[n - 1]) > .7) { c.px[n] = x; c.py[n] = y; n++; }
            const q = nxt[e]; nxt[e] = -1; e = q;
        }
        if (n - n0 > 3 && c.nl < 16) { c.ls[c.nl] = n0; c.le[c.nl++] = n; } else n = n0;
    }
}

function trace(cr, c) {
    for (let l = 0; l < c.nl; l++) {
        const a = c.ls[l], b = c.le[l];
        cr.moveTo(c.px[a], c.py[a]);
        for (let i = a + 1; i < b; i++) cr.lineTo(c.px[i], c.py[i]);
        cr.closePath();
    }
}
function traceConvex(cr, o) {
    cr.moveTo(o.x[0], o.y[0]);
    for (let i = 1; i < ND; i++) cr.lineTo(o.x[i], o.y[i]);
    cr.closePath();
}
const sheet = {nl: 0, ls: new Int32Array(16), le: new Int32Array(16), px: new Float64Array(2400), py: new Float64Array(2400)};
const smin = (a, b, k) => { if (k <= 0) return min(a, b); const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };

function buildField() {
    let x0 = min(body.x0, tail.x0, skull.x0, muzzle.x0, ears[0].x0, ears[1].x0), y0 = min(body.y0, tail.y0, skull.y0, ears[0].y0, ears[1].y0);
    let x1 = max(body.x1, tail.x1, skull.x1, muzzle.x1, ears[0].x1, ears[1].x1), y1 = max(body.y1, tail.y1, skull.y1, muzzle.y1);
    for (const c of legs) { x0 = min(x0, c.x0); y0 = min(y0, c.y0); x1 = max(x1, c.x1); y1 = max(y1, c.y1); }
    const pad = EDGE + 2 * CELL;
    // the grid is anchored to whole cells so contours do not crawl
    gx0 = floor((x0 - pad) / CELL) * CELL; gy0 = floor((y0 - pad) / CELL) * CELL;
    gw = min(GW, ceil((x1 + pad - gx0) / CELL) + 1); gh = min(GH, ceil((y1 + pad - gy0) / CELL) + 1);
    const n = gw * gh;
    FB.fill(99, 0, n); FH.fill(99, 0, n);
    writeChain(body, FB, null);
    FU.set(FB.subarray(0, n));
    cells(body.x0, body.y0, body.x1, body.y1, 2 * CELL); contour(FB, 0, body);
    const limb = c => {
        cells(c.x0, c.y0, c.x1, c.y1, REACH); clearField(FL, 99);
        writeChain(c, FL, FK);
        cells(c.x0, c.y0, c.x1, c.y1, REACH);
        for (let j = box[1]; j <= box[3]; j++) for (let o = j * gw + box[0], e = j * gw + box[2]; o <= e; o++) {
            if (FL[o] < 40) { const v = smin(FB[o], FL[o], FK[o]); if (v < FU[o]) FU[o] = v; }
        }
        contour(FL, 0, c);
    };
    for (const c of legs) limb(c);
    limb(tail);
    // head: skull + ears + muzzle, then a soft neck
    const piece = (o, k) => {
        cells(o.x0, o.y0, o.x1, o.y1, REACH);
        for (let j = box[1]; j <= box[3]; j++) for (let i = box[0], q = j * gw + i; i <= box[2]; i++, q++) {
            const d = convexDist(o, gx0 + i * CELL, gy0 + j * CELL);
            FH[q] = smin(FH[q], d, k);
        }
    };
    piece(skull, 0); piece(muzzle, 3); piece(ears[0], 4); piece(ears[1], 4);
    for (let o = 0; o < n; o++) if (FH[o] < 40) { const v = smin(FB[o], FH[o], 7); if (v < FU[o]) FU[o] = v; }
}

// ---- contour lines ------------------------------------------------------------
const others = [body, ...legs, tail];
function headSurf(x, y) {
    const d = convexDist(skull, x, y);
    if (d >= 0) return -1e9;
    const R = 21, q = R + max(d, -R);
    return hdp + sqrt(R * R - q * q);
}
/** How strongly a line shows at a point of an edge lying at depth `d`. */
function strength(self, x, y, d, lo, hi) {
    let front = self === skull ? -1e9 : headSurf(x, y);
    for (const c of others) {
        if (c === self || x < c.x0 || x > c.x1 || y < c.y0 || y > c.y1) continue;
        probe(c, x, y); if (surfD > front) front = surfD;
    }
    return front < -1e8 ? 0 : sat((d - front - lo) / (hi - lo));
}
/** Emit a loop as tapered ink. `w` = per point width factor. */
const tw = new Float64Array(700);
function ink(cr, X, Y, w, a, b, closed, width) {
    const n = b - a;
    for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < n; i++) { const p = closed ? (i + n - 1) % n : max(i - 1, 0), q = closed ? (i + 1) % n : min(i + 1, n - 1); tw[i] = (w[a + p] + 2 * w[a + i] + w[a + q]) / 4; }
        for (let i = 0; i < n; i++) w[a + i] = tw[i];
    }
    let s = 0;
    if (closed) { while (s < n && w[a + s] > .04) s++; if (s === n) s = 0; }
    let i = 0;
    const at = q => a + (closed ? (s + q) % n : q);
    const N = closed ? n : n;
    while (i < N) {
        while (i < N && w[at(i)] <= .04) i++;
        const i0 = i;
        while (i < N && w[at(i)] > .04) i++;
        if (i - i0 < 3) continue;
        for (let side = 1; side >= -1; side -= 2) for (let k = 0; k < i - i0; k++) {
            const q = side > 0 ? i0 + k : i - 1 - k, c = at(q);
            const e = at(closed ? (q + n - 1) % n : max(q - 1, 0)), g = at(closed ? (q + 1) % n : min(q + 1, n - 1));
            let tx = X[g] - X[e], ty = Y[g] - Y[e]; const l = 1 / (hypot(tx, ty) || 1); tx *= l; ty *= l;
            const h = side * width * .5 * min(1, w[c]);
            const px = X[c] - ty * h, py = Y[c] + tx * h;
            if (side > 0 && k === 0) cr.moveTo(px, py); else cr.lineTo(px, py);
        }
        cr.closePath();
    }
}
function edges(cr, c, lo, hi, scale) {
    for (let l = 0; l < c.nl; l++) {
        for (let i = c.ls[l]; i < c.le[l]; i++) { probe(c, c.px[i], c.py[i]); c.pw[i] = strength(c, c.px[i], c.py[i], axisD, lo, hi) * scale; }
        ink(cr, c.px, c.py, c.pw, c.ls[l], c.le[l], true, LINE);
    }
}

// ---- head painting ----------------------------------------------------------------
const hp = (f, s, u) => [hx + f * HF[0] + s * HS[0] + u * HU[0], hy + f * HF[1] + s * HS[1] + u * HU[1], f * HF[2] + s * HS[2] + u * HU[2]];

/** Paint head: ears, skull, face. */
function paintHead(cr, p, coat, C) {
    cr.setSourceRGB(...coat.base);
    for (const e of ears) { traceConvex(cr, e); cr.fill(); }
    traceConvex(cr, skull); cr.fill();
    traceConvex(cr, muzzle); cr.fill();
    // inner ears
    cr.setSourceRGB(...C.inner);
    for (let i = 0; i < 2; i++) {
        const g = earGeo[i], face = g.n[0] * HF[2] + g.n[1] * HS[2] + g.n[2] * HU[2];
        if (face <= .02) continue;
        const pt = (q, a, b) => hp(...[0, 1, 2].map(k => lerp(g.b[k], g.t[k], q) + g.l[k] * a + g.n[k] * b));
        const A = pt(.27, 6.2, 3.6), B = pt(.27, -6.2, 3.6), T = pt(.84, 0, 1.2), M1 = pt(.55, 5, 2.4), M2 = pt(.55, -5, 2.4), Q = pt(.2, 0, 5.2);
        cr.moveTo(A[0], A[1]); cr.curveTo(M1[0], M1[1], T[0], T[1], T[0], T[1]); cr.curveTo(T[0], T[1], M2[0], M2[1], B[0], B[1]);
        cr.curveTo(Q[0], Q[1], Q[0], Q[1], A[0], A[1]); cr.fill();
    }
    if (HF[2] > -.4) paintFace(cr, p, coat, C);
}

function paintFace(cr, p, coat, C) {
    // muzzle pad
    if (C.muzzle) {
        cr.setSourceRGB(...C.muzzle);
        disc(cr, 15.5, 0, -9, 8.4, 9.8, 6.4, 1); 
    }
    const blink = sat(max(p.blink, smooth(.35, .9, p.nap)));
    for (let i = 0; i < 2; i++) eye(cr, i ? -1 : 1, blink, p, coat, C);
    // nose and mouth
    const n = hp(23.8, 0, -5.4), nf = HF[2];
    if (nf > .02) {
        const m = p.mouth;
        const l = hp(23, 2.7, -4.3), r = hp(23, -2.7, -4.3), b = hp(24, 0, -7.4);
        if (m > .02) {
            const o = 5.2 * m, a = hp(22.6, 3.2 + m, -9.2), c = hp(22.6, -3.2 - m, -9.2), d = hp(21.5, 0, -10 - o * 1.5), a2 = hp(21.5, 3.6 + m, -9.6 - o * 1.4), c2 = hp(21.5, -3.6 - m, -9.6 - o * 1.4);
            cr.setSourceRGB(...C.gape); cr.moveTo(a[0], a[1]); cr.curveTo(a2[0], a2[1], d[0] + (a[0] - c[0]) * .25, d[1], d[0], d[1]); cr.curveTo(d[0] - (a[0] - c[0]) * .25, d[1], c2[0], c2[1], c[0], c[1]); cr.closePath(); cr.fill();
            const t = hp(22, 0, -9.4 - o * 1.05);
            cr.setSourceRGB(...coat.nose); cr.save(); cr.translate(t[0], t[1]); cr.scale(1, .7); cr.arc(0, 0, max(.1, 2.3 * m), 0, TAU); cr.restore(); cr.fill();
        }
        cr.setSourceRGB(...C.face); cr.setLineWidth(1.25); cr.setLineCap(Cairo.LineCap.ROUND);
        const w1 = hp(22.2, 4.6, -9.6), w2 = hp(22.2, -4.6, -9.6), v1 = hp(23, 2.6, -11.6), v2 = hp(23, -2.6, -11.6), c0 = hp(23.6, 0, -8.8);
        cr.moveTo(w1[0], w1[1]); cr.curveTo(v1[0], v1[1], v1[0], v1[1], c0[0], c0[1]); cr.curveTo(v2[0], v2[1], v2[0], v2[1], w2[0], w2[1]); cr.stroke();
        cr.setSourceRGB(...coat.nose);
        cr.moveTo(l[0], l[1]); cr.curveTo(n[0], n[1] - 2.2, n[0], n[1] - 2.2, r[0], r[1]); cr.curveTo(r[0], r[1] + 1.4, b[0], b[1], b[0], b[1]); cr.curveTo(b[0], b[1], l[0], l[1] + 1.4, l[0], l[1]); cr.fill();
    }
}
/** Projected ellipsoid. */
function disc(cr, f, s, u, a, b, c) {
    hull(tmpHull, [ball(f, s, u, a, b, c)]); traceConvex(cr, tmpHull); cr.fill();
}
const tmpHull = convex();

const EN = 12;
function eye(cr, sd, blink, p, coat, C) {
    // eye disc tangent to the skull
    const az = .5 * sd, el = -.02, A = 6.7, B = 7.2;
    const nf = cos(el) * cos(az), ns = cos(el) * sin(az), nu = sin(el);
    const cf = -1 + 21.2 * nf, cs = 23.4 * ns, cu = 1 + 19.5 * nu;
    const face = nf * HF[2] + ns * HS[2] + nu * HU[2];
    if (face <= .02) return;
    const c = hp(cf, cs, cu);
    // axes: r points away from the nose, v up
    const rf = -sin(az) * sd * .9, rs = cos(az) * sd, k = 1 / hypot(rf, rs), slant = .1;
    const ax = (rf * HF[0] + rs * HS[0]) * k + slant * HU[0], ay = (rf * HF[1] + rs * HS[1]) * k + slant * HU[1];
    const bx = HU[0], by = HU[1];
    const at = (x, y) => [c[0] + ax * x * A + bx * y * B, c[1] + ay * x * A + by * y * B];
    const top = .82 - .14 * max(0, -p.ears), shut = x => -.32 + .3 * x * x;
    const hi = x => lerp(top * sqrt(max(0, 1 - x * x * x * x)), shut(x), blink), lo = x => lerp(-sqrt(max(0, 1 - x * x)), shut(x), blink);
    if (blink < .93) {
        const ring = (xm, g, ym) => {
            for (let i = 0; i <= 2 * EN; i++) {
                const a = PI - i / EN * PI, x = cos(a) * xm;
                const y = i <= EN ? hi(x / xm * 1) : lo(x / xm * 1);
                const q = at(x + g, y * ym);
                if (i) cr.lineTo(q[0], q[1]); else cr.moveTo(q[0], q[1]);
            }
            cr.closePath();
        };
        cr.setSourceRGB(...C.rim); ring(1.13, 0, 1.13); cr.fill();
        cr.setSourceRGB(...coat.eye); ring(1, 0, 1); cr.fill();
        // pupil, clipped by the lids
        const gaze = clamp(p.headYaw, -1, 1) * .1 * sd - .08, pw = .56, ph = .84;
        cr.setSourceRGB(...C.pupil);
        for (let i = 0; i <= 2 * EN; i++) {
            const a = PI - i / EN * PI, x = cos(a), y = ph * sin(a), X = x * pw + gaze;
            const q = at(X, clamp(y, lo(X) * .96, hi(X) * .96));
            if (i) cr.lineTo(q[0], q[1]); else cr.moveTo(q[0], q[1]);
        }
        cr.closePath(); cr.fill();
        const open = 1 - smooth(.25, .6, blink);
        if (open > .05) {
            cr.setSourceRGBA(1, 1, 1, .95 * open);
            const sx = sqrt(abs(ax * by - ay * bx));
            const g = at(gaze, .36); cr.arc(g[0] - 1.7 * sx, g[1], 2.05 * sx, 0, TAU); cr.fill();
            const g2 = at(gaze, -.42); cr.arc(g2[0] + 1.7 * sx, g2[1], 1.05 * sx, 0, TAU); cr.fill();
        }
    }
    if (blink > .6) {
        cr.setSourceRGBA(...C.lid, smooth(.6, .93, blink)); cr.setLineWidth(1.7); cr.setLineCap(Cairo.LineCap.ROUND);
        const a = at(-.95, shut(.95)), b = at(-.4, shut(0) - .13), d = at(.4, shut(0) - .13), e = at(.95, shut(.95));
        cr.moveTo(a[0], a[1]); cr.curveTo(b[0], b[1], d[0], d[1], e[0], e[1]); cr.stroke();
    }
}

// ---- colours that follow from a coat -------------------------------------------------
const palette = new WeakMap();
function colours(coat) {
    let C = palette.get(coat);
    if (!C) {
        const dark = lum(coat.base) < .3;
        C = {
            dark,
            inner: dark ? mix(coat.nose, coat.base, .25) : mix(coat.nose, coat.base, .25),
            muzzle: dark && coat.pattern === 'solid' ? coat.belly : coat.pattern === 'solid' ? null : coat.belly,
            face: dark ? mix(coat.line, coat.outline, .25) : mix(coat.line, [.15, .1, .1], .45),
            lid: dark ? mix(coat.line, coat.outline, .5) : mix(coat.line, [.15, .1, .1], .6),
            rim: dark ? mix(coat.base, [0, 0, 0], .5) : mix(coat.line, [.1, .07, .08], .72),
            pupil: [.06, .05, .08], gape: [.42, .14, .18],
        };
        palette.set(coat, C);
    }
    return C;
}

export function drawCat(cr, pose, coat) {
    const p = pose, C = colours(coat);
    solve(p);
    hull(skull, SKULL); hull(muzzle, MUZZLE); solveEars(clamp(p.ears - .55 * p.run * p.moving - .5 * p.nap * 0, -1, 1));
    buildField();
    cr.save();
    cr.setAntialias(Cairo.Antialias.GOOD);

    // sticker
    cells(gx0, gy0, gx0 + gw * CELL, gy0 + gh * CELL, 0);
    contour(FU, EDGE, sheet); cr.setSourceRGB(...coat.outline); trace(cr, sheet); cr.fill();
    contour(FU, 0, sheet); cr.setSourceRGB(...coat.base); trace(cr, sheet); cr.fill();

    paintHead(cr, p, coat, C);

    // contour lines
    cr.setSourceRGB(...coat.line);
    edges(cr, body, 2, 9, 1);
    for (let l = 0; l < 4; l++) edges(cr, legs[l], -1, 7, 1);
    edges(cr, tail, 0, 6, 1);
    for (let i = 0; i < ND; i++) skull.w[i] = strength(skull, skull.x[i], skull.y[i], hdp, 0, 9);
    ink(cr, skull.x, skull.y, skull.w, 0, ND, true, LINE);
    cr.fill();
    cr.restore();
}
