// The falcon: a round body on two yellow feet, wings that fold along it, and a hood. It takes the same pose
// as the cat (tools/RIG_CONTRACT.md) and makes its own thing of it: it flies where the cat runs, spreads its
// wings to brake, and strikes with its claws. Same camera, same units, same sticker look as rig.js.
import Cairo from 'cairo';
import {bump, clamp, ell, foot, lerp, lerpN, mix, sc, smooth, spline, surface, wrap} from './rig.js';

const {PI, abs, acos, atan2, cos, hypot, max, min, sin, sqrt} = Math;
const TAU = PI * 2, CE = .829, SE = .559, EDGE = 5.2, LW = 1.5, AXIS = 26;
const WHITE = [1, 1, 1], BLACK = [.06, .055, .08];

/**
 * How it holds itself: where its middle is, how steeply it stands (radians), and where its head is
 * beyond that; h = height above the ground.
 */
const STAND = {f: -3, h: 37, lean: 1, head: [13, 32], open: 0, fan: .1};
const PERCH = {f: -4, h: 34, lean: 1.16, head: [10, 33], open: 0, fan: .05};
const LOW = {f: -3, h: 25, lean: .9, head: [14, 28], open: 0, fan: .15};     // down on its feet, a ball of feathers
const SLEEP = {f: -3, h: 25, lean: .95, head: [13, 21], open: 0, fan: .15};
const FLY = {f: -4, h: 50, lean: .12, head: [32, 11], open: 1, fan: .45};
const FLARE = {f: -8, h: 48, lean: 1.02, head: [17, 31], open: 1, fan: 1};   // brakes with everything it has
const STOOP = {f: -4, h: 29, lean: .42, head: [27, 20], open: 0, fan: .35};  // about to pounce
const HOLD = {f: -8, h: 36, lean: 1.2, head: [10, 35], open: .8, fan: .8};   // hauling at something
const BACK = {f: -2, h: 24, lean: .1, head: [33, 5], open: .35, fan: .3};    // lying on its back
const TUCK = {f: -3, h: 27, lean: .95, head: [13, 12], open: 0, fan: .1};       // rolled up
const REACH = {f: 2, h: 33, lean: .3, head: [32, 11], open: .95, fan: .9};
const between = (a, b, k) => k <= 0 ? a : k >= 1 ? b : {
    f: lerp(a.f, b.f, k), h: lerp(a.h, b.h, k), lean: lerp(a.lean, b.lean, k), head: lerpN(a.head, b.head, k), open: lerp(a.open, b.open, k), fan: lerp(a.fan, b.fan, k),
};

// The outline of a wing, from the shoulder round the tip and back: spread [out, along the body], and folded
// [along, out, towards the back]. From the tip on, these are the ends of feathers.
const SPREAD = [[8, 16], [30, 27], [57, 19], [74, -5], [66, -16], [60, -22], [45, -25], [29, -27], [12, -24]];
const FOLDED = [[19, 15, 4], [14, 24, -6], [-12, 23, -5], [-50, 5, 9], [-37, 5, 14], [-24, 6, 18], [-9, 8, 21], [6, 9, 20], [16, 10, 14]];
const WRIST = 31, TIP = 3, GROWN = 1.1; // a falcon this size next to a cat

const palettes = new WeakMap();
function palette(coat) {
    let p = palettes.get(coat);
    if (!p) {
        const {base, mark, belly, nose, line} = coat;
        p = {
            under: mix(belly, base, .3), far: mix(base, line, .25), quill: mix(base, mark, .75), covert: mix(base, WHITE, .16),
            foot: nose, shin: mix(nose, mark, .16), claw: mix(mark, BLACK, .6), beak: mix(mark, [.56, .62, .72], .62), tip: mix(mark, BLACK, .5), hood: mix(mark, base, .16), brow: mix(mark, BLACK, .35), crown: mix(mark, base, .5), blush: [.95, .6, .55], mouth: [.72, .3, .32],
            lid: mix(line, WHITE, .3), ring: mix(mark, BLACK, .5),
        };
        palettes.set(coat, p);
    }
    return p;
}

/** @param {Cairo.Context} cr, @param {object} pose, @param {object} coat - from coats.js, with build 'falcon' */
export function drawFalcon(cr, pose, coat) {
    const pal = palette(coat), {base, mark, belly, line, outline} = coat, {t} = pose;
    const ink = (c, a = 1) => cr.setSourceRGBA(c[0], c[1], c[2], a);
    const fill = (c, a = 1) => { ink(c, a); cr.fill(); };
    const stroke = (c, w, a = 1) => { ink(c, a); cr.setLineWidth(w); cr.stroke(); };
    const trace = P => P.forEach((p, i) => i ? cr.lineTo(p[0], p[1]) : cr.moveTo(p[0], p[1]));
    const poly = P => { if (P.length > 2) { trace(P); cr.closePath(); } };

    // --- what it is doing ---
    const nap = smooth(0, 1, pose.nap), sit = smooth(0, 1, pose.sit), loaf = smooth(0, 1, pose.loaf) * sit;
    const roll = clamp(pose.roll), down = bump(0, .16, .84, 1, roll), phi0 = PI * (smooth(.08, .4, roll) + smooth(.6, .92, roll)), bellyUp = (1 - cos(phi0)) / 2;
    const skid = bump(0, .22, .6, 1, clamp(pose.skid)) * (1 - sit) * (1 - nap), tug = clamp(pose.tug) * (1 - nap);
    const fly = smooth(0, 1, pose.fly ?? 0) * (1 - down) * (1 - nap), glide = pose.glide ?? 0, beat = (pose.flap ?? 0) * TAU;
    const mv = clamp(pose.moving) * (1 - sit) * (1 - fly), ph = pose.stride * TAU;
    const w = clamp(pose.swat), both = clamp(pose.both), live = (1 - nap) * (1 - down) * (1 - tug);
    // Up with a beat of its wings, then feet first on to the dot; it spreads them over what it has caught.
    const leap = bump(.2, .27, .3, .4, w) * live, strike = smooth(.27, .4, w) * (1 - smooth(.6, 1, w)) * live, cover = bump(.2, .27, .62, .95, w) * live;
    const stretch = bump(0, .36, .6, 1, clamp(pose.stretch)) * (1 - nap), crouch = smooth(0, 1, pose.crouch) * (1 - sit);
    const hop = clamp(pose.hop), jump = clamp(pose.jump), fright = bump(0, .12, .7, 1, jump) * (1 - nap), hopping = sin(PI * hop);
    const happy = smooth(0, 1, pose.happy) * (1 - nap), dizzy = smooth(0, 1, pose.dizzy) * (1 - nap), angry = smooth(0, 1, pose.angry) * (1 - nap);
    const g = clamp(pose.groom), preen = bump(0, .14, .82, 1, g) * sit * (1 - nap), side0 = pose.swatSide >= 0 ? 1 : -1, nibble = sin(t * 15);
    const prance = clamp(pose.prance) * mv, weary = clamp(pose.weary) * mv, sneak = clamp(pose.sneak) * mv;
    const lag = pose.lean ?? 0, bend = pose.bend ?? 0, squish = pose.squish ?? 0, aloft = pose.aloft ?? 0, dangle = clamp(pose.dangle);

    let K = between(between(STAND, PERCH, sit), LOW, loaf);
    K = between(between(K, STOOP, max(crouch, .8 * sneak)), SLEEP, nap);
    K = between(between(K, FLY, fly), FLARE, max(skid, .75 * hopping));
    K = between(between(between(K, REACH, stretch), HOLD, tug), BACK, down);
    K = between(K, TUCK, smooth(0, 1, pose.ball ?? 0) * (1 - down) * (1 - nap));
    const open = clamp(max(K.open, .85 * cover, .9 * fright, .22 * happy, .16 * preen)), breath = sin(t * 2.1);
    const flutter = happy * sin(t * 22) + tug * sin(t * 15) + fright * sin(t * 40);
    // Wings go down fast and come up folded a little; the body rides on every beat.
    const amp = fly * (1 - .85 * glide) * (1 - .4 * skid), arm = amp * .72 * sin(beat) + fly * glide * .16 + skid * (.35 + .4 * sin(beat)) * (1 - down) + .75 * leap - .25 * strike * cover + .75 * fright + .3 * flutter * .5 + .85 * stretch + .5 * hopping + .25 * down * sin(t * 6);
    const hand = amp * .62 * sin(beat - 1.1) - .25 * strike * cover + .1 * flutter + .3 * leap - .1 * glide * fly;
    const tuck = amp * .3 * clamp(cos(beat));

    // --- the camera, as in rig.js ---
    const yaw = pose.yaw + nap * wrap(PI / 2 - .75 * cos(pose.yaw) - pose.yaw), cy = cos(yaw), sy = sin(yaw);
    const phi = phi0 + fly * clamp(bend * .4, -.32, .32), cp = cos(phi), sp = sin(phi);
    const air = (24 * hopping + 25 * sin(PI * jump) + 27 * leap - 5 * amp * sin(beat - .5) + happy * (1 - sit) * 3.4 * abs(sin(t * 9))) * (1 - down);
    // head over heels, round its middle
    const over = pose.ball ? pose.over ?? 0 : 0, tc = cos(over), ts = sin(over);
    const place = (f, s, u) => {
        if (over) { const h = u - 28; u = 28 - f * ts + h * tc; f = f * tc + h * ts; }
        const v = u - AXIS, S = s * cp - v * sp, U = AXIS + s * sp + v * cp + air, Y = f * sy + S * cy;
        return [f * cy - S * sy, Y * SE - U * CE, Y * CE + U * SE];
    };
    const dir = (f, s, u) => {
        if (over) { const h = u; u = h * tc - f * ts; f = f * tc + h * ts; }
        const S = s * cp - u * sp, U = s * sp + u * cp, Y = f * sy + S * cy;
        return [f * cy - S * sy, Y * SE - U * CE, Y * CE + U * SE];
    };

    // --- body: an egg along `lean` ---
    const step = sin(ph), lean = K.lean + .1 * prance - .2 * weary - .3 * strike + .12 * leap - .12 * lag + (K.lean > .5 ? .03 * breath * (1 - mv) : 0);
    const cl = cos(lean), sl = sin(lean), puff = 1 + .05 * sit + .07 * loaf + .04 * nap + .12 * fright + .012 * breath;
    const Bf = K.f + 13 * strike + 5 * lag, Bs = 3.2 * step * mv + happy * 2.5 * sin(t * 9) + crouch * 3 * sin(t * 17), Bh = K.h + mv * (1.6 * abs(step) + 2 * prance - 2 * weary);
    const bp = (a, s, d) => place(Bf + a * cl - d * sl, Bs + s, Bh + a * sl + d * cl);
    const A = dir(cl, 0, sl), S = dir(0, 1, 0), D = dir(-sl, 0, cl), C = bp(0, 0, 0);
    const [ra, rs, rd] = [29, 25 * puff, 23 * puff], torso = surface(C, A, S, D, ra, rs, rd), torsoE = ell(C, sc(A, ra), sc(S, rs), sc(D, rd));

    // --- head ---
    const hw = yaw + pose.headYaw * (1 - nap) * (1 - .6 * down) + preen * side0 * .8, hyaw = hw + (.72 - .3 * nap) * cos(hw);
    const pitch = .34 - .1 * sin(hyaw) + pose.headPitch * .4 - .4 * preen + .1 * preen * nibble - .14 * nap - .35 * weary + .16 * prance - .3 * strike + .12 * leap - .18 * lag + .12 * fly * sin(beat) * (1 - glide) * .4 - .1 * crouch;
    const tilt = pose.tilt * .75 * side0 + happy * .2 * sin(t * 9) + .06 * step * mv + phi - bellyUp + nap * .12;
    const [hf, hu] = K.head, peck = mv * 3 * sin(2 * ph); // birds walk with their heads
    const H = place(Bf + hf + peck + 3 * strike + 8 * lag * (1 - fly), Bs + pose.headYaw * 2 + preen * side0 * 7 - bend * 3 * (1 - fly), Bh + hu + pose.headPitch * 2 - 5 * preen);
    const c1 = cos(pitch), s1 = sin(pitch), c2 = cos(tilt), s2 = sin(tilt), c3 = cos(hyaw), s3 = sin(hyaw);
    const wdir = (f, s, u) => {
        let F = f * c1 - u * s1, V = f * s1 + u * c1, Q = s * c2 - V * s2, U = s * s2 + V * c2;
        if (over) {
            const c = cos(hyaw - yaw), d = sin(hyaw - yaw), a = F * c - Q * d, b = F * d + Q * c, A = a * tc + U * ts;
            U = U * tc - a * ts; F = A * c + b * d; Q = b * c - A * d;
        }
        const Y = F * s3 + Q * c3;
        return [F * c3 - Q * s3, Y * SE - U * CE, Y * CE + U * SE];
    };
    const HF = wdir(1, 0, 0), HS = wdir(0, 1, 0), HU = wdir(0, 0, 1), hr = 1 + .05 * fright;
    const hp = (f, s, u, r = 0) => [H[0] + HF[0] * f + HS[0] * s + HU[0] * u, H[1] + HF[1] * f + HS[1] * s + HU[1] * u, H[2] + HF[2] * f + HS[2] * s + HU[2] * u, r];
    const skull = surface(H, HF, HS, HU, 23 * hr, 24.5 * hr, 21.5 * hr), headE = ell(H, sc(HF, 23 * hr), sc(HS, 24.5 * hr), sc(HU, 21.5 * hr));

    // --- paths ---
    // `e` makes it bigger all round: a rim is the same shape underneath, which is cheaper than a wide stroke.
    const oval = (E, e = 0) => {
        const tr = (E[2] + E[3]) / 2, de = hypot((E[2] - E[3]) / 2, E[4]);
        cr.save();
        cr.translate(E[0], E[1]);
        cr.rotate(.5 * atan2(2 * E[4], E[2] - E[3]));
        cr.scale(sqrt(tr + de) + e, sqrt(max(tr - de, .5)) + e);
        cr.newSubPath();
        cr.arc(0, 0, 1, 0, TAU);
        cr.closePath();
        cr.restore();
    };
    // Two circles and what is between them.
    const cone = (p, q, r0, r1) => {
        const dx = q[0] - p[0], dy = q[1] - p[1], l = hypot(dx, dy);
        cr.newSubPath();
        if (l <= abs(r0 - r1) + .01) {
            const [c, r] = r0 > r1 ? [p, r0] : [q, r1];
            cr.arc(c[0], c[1], r, 0, TAU);
        } else {
            const a = atan2(dy, dx), k = acos(clamp((r0 - r1) / l, -1, 1));
            cr.arc(p[0], p[1], r0, a + k, a - k + TAU);
            cr.arc(q[0], q[1], r1, a - k, a + k);
        }
        cr.closePath();
    };

    // --- wings ---
    const spread = open * open * (3 - 2 * open);
    const wings = [1, -1].map(s => {
        const own = s === side0 ? 1 : 0, k = clamp(spread + .25 * preen * own * (1 - spread));
        const at = (out, along, i) => {
            const x = out * (i < 3 ? 1 : 1 - tuck), inner = min(x, WRIST), outer = max(0, x - WRIST), a = arm, b = arm + hand;
            return [along - 6 * tuck * outer / 50, 10 + inner * cos(a) + outer * cos(b), 8 + inner * sin(a) + outer * sin(b)];
        };
        const P = SPREAD.map(([x, y], i) => lerpN([FOLDED[i][0], FOLDED[i][1] * puff, FOLDED[i][2]], at(x, y, i), k));
        const Q = P.map(([a, o, d]) => bp(a, o * s, d));
        // Between two feathers the edge goes in a little.
        const root = bp(lerp(4, 2, k), lerp(12, 8, k) * s, lerp(9, 8, k)), rim = [];
        spline(Q.slice(0, TIP + 1), 9).forEach(q => rim.push(q));
        for (let i = TIP; i < Q.length - 1; i++) {
            const m = lerpN(Q[i], Q[i + 1], .55);
            rim.push(lerpN(m, root, .1 + .06 * k), Q[i + 1]);
        }
        let area = 0;
        for (let i = 0; i < Q.length; i++) {
            const a = Q[i], b = Q[(i + 1) % Q.length];
            area += a[0] * b[1] - a[1] * b[0];
        }
        const depth = lerpN(lerpN(Q[2], Q[6], .5), Q[1], .4)[2];
        return {s, k, Q, rim, root, top: area * s > 0, depth, path: () => poly(rim)};
    });

    // --- tail: a fan of feathers behind it ---
    const fan = clamp(K.fan + .4 * strike + .5 * fright + .2 * happy), sway = (pose.tail * .22 + .06 * sin(t * 1.6) + .12 * step * mv - bend * .35) * (1 - nap);
    const lift = lerp(-.05, .06, fly) + .14 * crouch * sin(t * 17) - lag * .3 + .25 * down - .35 * dangle * (1 - loaf);
    const long = lerp(33, 37, fly), tail = [];
    for (let i = -2; i <= 2; i++) {
        const a = i * lerp(.09, .27, fan) + sway;
        tail.push([-20 - long * cos(a) * (1 - .03 * i * i), 0 + long * sin(a), 5 + long * lift, i]);
    }
    // It cannot go into the ground: standing, the tip slides along it.
    const above = q => { const u = Bh + q[0] * sl + q[2] * cl; return u < 3 && !down ? [q[0] + (3 - u) / max(sl, .3), q[1], q[2]] : q; };
    const TF = tail.map(q => bp(...(dangle > .5 ? q : above(q)))), T0 = [-1, 1].map(s => bp(-19, 8.5 * s, 6)), tailRoot = bp(-14, 0, 5);
    const tailPath = () => {
        const P = [T0[0]];
        TF.forEach((q, i) => {
            if (i) P.push(lerpN(lerpN(TF[i - 1], q, .5), tailRoot, .07 + .06 * fan));
            P.push(q);
        });
        P.push(T0[1]);
        poly(P);
    };

    // --- legs ---
    const legs = [1, -1].map(s => {
        const own = s === side0 ? 1 : both, [df, up] = foot(pose.stride + (s > 0 ? 0 : .5), .6, (9 + 3 * sneak) * mv * (1 - skid), (8 + 6 * prance) * mv);
        let p = [5 + df, 8.5 * s, up], tilt = up * .03, grip = 0;
        // Flying they are tucked up behind; braking and striking they come forward, claws first.
        const go = (q, k) => { p = lerpN(p, q, k); };
        go([-20, 7 * s, Bh - 11 + 2 * sin(beat)], fly * (1 - skid)); grip = max(grip, fly * (1 - skid));
        go([14, 9 * s, Bh - 33], skid);
        go([2, 9 * s, 4], .6 * hopping);
        const raise = own * smooth(0, .2, w) * (1 - smooth(.3, .4, w)) * live;
        go([22, 9 * s, 24 + 8 * leap], raise);
        go([49 - 8 * pose.miss, s * (7 + 22 * pose.miss), 0], own * strike);
        tilt += .7 * raise + .8 * skid;
        go([51, 6 * s, 6], tug); grip = max(grip, tug, .7 * raise);
        const kick = down * bellyUp;
        go([4 + 5 * sin(t * 6 + s), 9 * s, -8 + 3 * sin(t * 5 + 2 * s)], kick); grip = max(grip, .5 * kick);
        go([5, 8 * s, 3], loaf * (1 - nap)); go([5, 8 * s, 3], nap);
        const hip = bp(-13, 9 * s, -9), P = place(...p), knee = lerpN(hip, P, .45);
        // Three toes ahead, one behind; in the air they hang down and close.
        const toes = [[-.62, 8.5], [0, 10], [.62, 8.5], [PI, 5.5]].map(([a, l]) => {
            const f = cos(a) * l * (1 - .45 * grip), o = sin(a) * l * (1 - .4 * grip), low = kick ? -1 : 1;
            const q = place(p[0] + f * cos(tilt), p[1] + o, p[2] + 1.5 * low + f * sin(tilt) - 5 * grip * low), z = place(p[0] + (f + (f > 0 ? 3.8 : -3) * (1 - .6 * grip)) * cos(tilt), p[1] + o * 1.22, p[2] + (f * sin(tilt) - (.4 + 9 * grip) * low));
            return [q, z];
        });
        return {s, hip, knee, P, toes, tucked: fly * (1 - skid), depth: P[2] * .4 + hip[2] * .6 - 60 * fly * (1 - skid), hidden: max(loaf, nap, smooth(.7, .95, fly * (1 - skid))) * .999, struck: own * live * smooth(.02, .2, w) * (1 - smooth(.72, .96, w))};
    });
    const thighPath = (L, e = 0) => cone(L.hip, lerpN(L.hip, L.P, .62 - .2 * L.struck), 11 - 5 * L.tucked - 2 * L.struck + e, 5.2 - 1.6 * L.tucked + e);
    const shinPath = L => { cr.moveTo(L.knee[0], L.knee[1]); cr.lineTo(L.P[0], L.P[1]); };
    const toePath = L => L.toes.forEach(([q]) => { cr.moveTo(L.P[0], L.P[1]); cr.lineTo(q[0], q[1]); });

    // --- beak ---
    const gape = clamp(max(pose.mouth, .35 * happy, .5 * down * bellyUp, preen * (.2 + .2 * nibble))), beak = {
        upper: [hp(19, 0, -7), hp(25, 0, -8.5), hp(27, 0, -15)], lower: [hp(18, 0, -10 - 4 * min(1, 3 * gape)), hp(23, 0, -10 - 10 * gape)], ahead: 27 * HF[2] - 4 * HU[2] > 2, seen: HF[2] > -.62,
    };
    const beakPath = (e = 0) => { cone(beak.upper[0], beak.upper[1], 5 + e, 4.2 + e); cone(beak.upper[1], beak.upper[2], 4.2 + e, .9 + e); };
    const jawPath = (e = 0) => cone(...beak.lower, 4 + e, 2 + e);

    // ================= paint =================
    cr.save();
    cr.setLineJoin(Cairo.LineJoin.ROUND);
    cr.setLineCap(Cairo.LineCap.ROUND);
    {   // ground shadow; wide and faint when it is in the air
        const high = min(1, (aloft + (air + 26 * fly + 18 * skid * (1 - fly)) * .8) / 60), dark = (1 - .75 * dangle) * (1 - min(1, aloft / 46)) * (1 - .55 * high);
        const E = ell([0, 0], [cy * 34, sy * SE * 34], [-sy * lerp(27, 52, spread), cy * SE * lerp(27, 52, spread)], [0, 0]), tr = (E[2] + E[3]) / 2, de = hypot((E[2] - E[3]) / 2, E[4]);
        cr.save();
        cr.translate(0, 3 + aloft);
        cr.rotate(.5 * atan2(2 * E[4], E[2] - E[3]));
        cr.scale(sqrt(tr + de) * (1 - .2 * high), sqrt(max(tr - de, 1)) * (1 - .2 * high));
        const shade = new Cairo.RadialGradient(0, 0, 0, 0, 0, 1.12);
        shade.addColorStopRGBA(0, 0, 0, .04, .34 * dark); shade.addColorStopRGBA(.62, 0, 0, .04, .22 * dark); shade.addColorStopRGBA(1, 0, 0, .04, 0);
        cr.setSource(shade);
        cr.arc(0, 0, 1.12, 0, TAU);
        cr.fill();
        cr.restore();
    }
    cr.scale(GROWN * (1 + .6 * squish), GROWN * (1 - squish));

    if (coat.edge) {                       // the sticker edge: everything once, too big, underneath
        const rim = (path, more = 0) => { path(); stroke(outline, 2 * EDGE + more); };
        for (const L of legs) {
            if (L.hidden > .5) continue;
            rim(() => shinPath(L), 4.5); rim(() => toePath(L), 4.2); rim(() => L.toes.forEach(([q, z]) => trace([q, z])), 1);
            thighPath(L, EDGE); fill(outline);
        }
        rim(tailPath);
        for (const W of wings) rim(W.path);
        oval(torsoE, EDGE); fill(outline); oval(headE, EDGE); fill(outline);
        if (beak.seen) { beakPath(EDGE); fill(outline); }
        if (beak.seen && gape > .01) { jawPath(EDGE); fill(outline); }
        trace([C, H]); stroke(outline, 36 + 2 * EDGE);
    }

    const paintLeg = L => {
        if (L.hidden > .5) return;
        shinPath(L); stroke(line, 4.5 + 2 * LW); shinPath(L); stroke(pal.shin, 4.5);
        L.toes.forEach(([q, z]) => trace([q, z])); stroke(pal.claw, 2.6);
        toePath(L); stroke(line, 4.2 + 2 * LW); toePath(L); stroke(pal.foot, 4.2);
        thighPath(L, LW); fill(line); thighPath(L); fill(mix(belly, base, .08));
    };
    const paintTail = () => {
        tailPath(); stroke(line, 2 * LW); tailPath(); fill(pal.far);
        const across = (k, w_, c) => { trace(TF.map(q => lerpN(tailRoot, q, k))); stroke(c, w_); };
        cr.save();
        tailPath(); cr.clip();
        across(.98, 5, belly); across(.82, 4, mark); across(.64, 3.4, mark);
        cr.restore();
        for (const q of TF.slice(1, -1)) trace([lerpN(tailRoot, q, .5), lerpN(tailRoot, q, .93)]);
        stroke(line, 1.1, .3 + .7 * fan);
    };
    const paintWing = W => {
        const {Q, k, root, top} = W, seen = top ? base : pal.under;
        W.path(); stroke(line, 2 * LW); W.path(); fill(seen);
        cr.save();
        W.path(); cr.clip();
        // The long feathers are darker, the ends of the short ones make a line across.
        const inner = [root, ...Q.slice(TIP + 1).map((q, i) => lerpN(root, q, lerp(.72, .62, i / 4))), lerpN(root, Q[TIP], .8)];
        const cut = [Q[8], Q[7], Q[6], Q[5], Q[4], Q[3]].map((q, i) => lerpN(lerpN(root, Q[1], clamp(i / 4) * .8 * k), q, .5));
        poly([...cut, Q[3], Q[4], Q[5], Q[6], Q[7], Q[8]]); fill(top ? pal.quill : mix(pal.under, mark, .25));
        poly([...cut, Q[2], Q[1], Q[0]]); fill(top ? pal.covert : belly);
        if (!top) { trace(inner.slice(1).map((q, i) => lerpN(q, Q[1], .35 - .04 * i))); stroke(mark, 1.6, .5); }
        for (let i = TIP + 1; i < Q.length; i++) trace([lerpN(cut[clamp(8 - i, 0, 5)], Q[i], .12), Q[i]]);
        stroke(line, 1.2, .85);
        trace(cut); stroke(line, 1.2, .7);
        cr.restore();
    };
    const paintBody = () => {
        oval(torsoE, LW); fill(line); oval(torsoE); fill(base);
        cr.save();
        oval(torsoE); cr.clip();
        const ring = [];
        for (let i = 0; i < 28; i++) { const a = i / 28 * TAU, r = 1.28; ring.push([.12 + sin(r) * cos(a), sin(r) * sin(a), -cos(r)]); }
        poly(torso.patch(ring)); fill(belly);
        // little marks down its front, in rows
        for (const [a, n] of [[.28, 2], [-.02, 3], [-.32, 2], [-.6, 3]]) for (let i = 0; i < n; i++) {
            const s = (i - (n - 1) / 2) * .46, d = -sqrt(max(.05, 1 - a * a - s * s)), v = torso.facing(a, s, d);
            if (v > .15) { trace([torso.on(a + .05, s - .1, d), torso.on(a - .05, s, d), torso.on(a + .05, s + .1, d)]); stroke(mark, 2.1, smooth(.15, .4, v) * .85); }
        }
        cr.restore();
    };
    const paintBeak = () => {
        if (gape > .01) { jawPath(LW); fill(pal.ring); jawPath(); fill(pal.beak); trace([beak.lower[0], lerpN(...beak.lower, .7)]); stroke(pal.mouth, 3); }
        beakPath(LW); fill(pal.ring); beakPath(); fill(pal.beak);
        cr.save();
        beakPath(); cr.clip();
        // Yellow at the root, dark at the point.
        const m = beak.upper[2], n = lerpN(beak.upper[0], beak.upper[1], .1);
        cr.newSubPath(); cr.arc(m[0], m[1], 4, 0, TAU); fill(pal.tip);
        cr.newSubPath(); cr.arc(n[0], n[1] - 3.4, 5.4, 0, TAU); fill(pal.foot);
        cr.restore();
        if (HF[2] > .1) for (const s of [1, -1]) { const q = hp(22, 1.9 * s, -3.4); cr.newSubPath(); cr.arc(q[0], q[1], .8, 0, TAU); fill(pal.ring, .8); }
    };
    const blink = max(clamp(pose.blink), smooth(.35, .9, pose.nap), smooth(0, .5, happy), .5 * weary, .6 * preen), arch = smooth(.4, 1, happy);
    const paintHead = () => {
        if (!beak.ahead && beak.seen) paintBeak();
        oval(headE, LW); fill(line); oval(headE); fill(pal.hood);
        cr.save();
        oval(headE); cr.clip();
        const patch = (Q, c) => { poly(skull.patch(spline(Q, 30, true))); fill(c); };
        // A lighter crown with a few feathers in it.
        const crown = [];
        for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; crown.push([.02 + .62 * cos(a), .6 * sin(a), 1]); }
        patch(crown, pal.crown);
        for (const [a, b] of [[.42, 0], [.12, .3], [.12, -.3], [-.2, 0], [-.45, .32], [-.45, -.32]]) {
            const v = skull.facing(a, b, .85);
            if (v > .2) { trace([skull.on(a - .1, b - .09, .85), skull.on(a - .2, b, .85), skull.on(a - .1, b + .09, .85)]); stroke(pal.hood, 1.7, smooth(.2, .45, v)); }
        }
        // White cheeks and throat, and the dark stripe down from the eye.
        // In two halves, as a patch that goes most of the way round would come out as the rest of the head.
        for (const s of [1, -1]) patch([[1, -.02 * s, .1], [.93, .28 * s, 0], [.82, .55 * s, .14], [.5, .84 * s, .24], [.12, .96 * s, .2], [-.14, .93 * s, -.1], [-.2, .72 * s, -.65], [.1, 0, -1], [.72, -.06 * s, -.7]], belly);
        for (const s of [1, -1]) patch([[.8, .4 * s, .2], [.5, .84 * s, .2], [.54, .82 * s, -.14], [.5, .7 * s, -.62], [.62, .62 * s, -.5], [.78, .5 * s, -.2]], pal.hood);
        cr.restore();
        for (const s of [1, -1]) {
            const E = skull.frame(s * .92, -.42), show = smooth(.2, .5, E.facing);
            if (show > 0) { poly(Array.from({length: 14}, (_, i) => E.at(.17 * cos(i / 14 * TAU), .11 * sin(i / 14 * TAU)))); fill(pal.blush, show * .55); }
        }
        const rings = coat.eyes === 'rings', EW = .385, EV = .47;
        const rim = x => sqrt(max(0, 1 - x * x)), low = x => -rim(x) * lerp(1, .5, blink), lid = x => lerp(rim(x), low(x), blink);
        // Falcons always look a little stern: the inner end of the lid is lower.
        const brow = (x, s) => .99 + .1 * x * s + angry * (.62 * x * s - .55);
        for (const s of [1, -1]) {
            const E = skull.frame(s * .6, .03), show = smooth(.2, .38, E.facing);
            if (show <= 0) continue;
            const disc = (x0, y0, rx, ry, n, m = 1) => {
                const P = [];
                for (let i = 0; i < n; i++) { const x = x0 + rx * cos(i / n * TAU), y = y0 + ry * sin(i / n * TAU), z = clamp(x / m, -1, 1); P.push(E.at(EW * x, EV * clamp(y, m * low(z), max(m * low(z), m * min(lid(z), brow(z, s)))))); }
                poly(P);
            };
            if (blink < .97) {
                disc(0, 0, 1.13, 1.13, 24, 1.13); fill(pal.foot, show);
                disc(0, 0, .97, .97, 24); fill(mix(coat.eye, BLACK, .5), show);
                disc(0, -.2, .84, .72, 22); fill(coat.eye, show);
                const wide = max(fright, clamp(pose.wild) * fly * .6), r = rings ? .52 : .7 * (1 - .4 * wide);
                disc(0, 0, r, r * 1.05, 20); fill(BLACK, show * (1 - dizzy));
                disc(-.28, .3, .34, .33, 14); fill(WHITE, show * (1 - dizzy));
                disc(.32, -.38, .17, .16, 10); fill(WHITE, show * .85 * (1 - dizzy));
                if (dizzy > 0) {
                    const P = [];
                    for (let i = 0; i <= 26; i++) { const k = i / 26, a = s * (k * 2.2 * TAU - t * 7); P.push(E.at(EW * .82 * k * cos(a), EV * min(.82 * k * sin(a), lid(.82 * k * cos(a))))); }
                    trace(P); stroke(BLACK, 2, show * dizzy);
                }
            }
            if (blink < .97 && !happy) {
                // The heavy brow of a hunter.
                const P = [];
                for (let i = 0; i <= 10; i++) { const x = (i / 5 - 1) * 1.12; P.push(E.at(EW * x, EV * 1.12 * min(lid(clamp(x / 1.12, -1, 1)), brow(x, s) / 1.12))); }
                trace(P); stroke(pal.brow, 1.8, show);
            }
            if (blink > 0) {
                // Its lids are pale, so that a closed eye shows on the dark hood.
                poly(Array.from({length: 20}, (_, i) => E.at(EW * 1.1 * cos(i / 20 * TAU), EV * 1.05 * sin(i / 20 * TAU))));
                fill(belly, show * smooth(.6, .97, blink));
                const P = [];
                for (let i = 0; i <= 10; i++) { const x = i / 5 - 1; P.push(E.at(1.03 * EW * x, EV * lerp(max(low(x), lid(x)), .75 * rim(x) - .45, arch))); }
                trace(P); stroke(pal.brow, 2.6, show * smooth(.55, .95, blink));
            }
        }
        if (beak.ahead) paintBeak();
    };

    const parts = [[C[2], paintBody], [H[2] + 6, paintHead], [lerp(tailRoot[2], TF[2][2], .7), paintTail], ...wings.map(W => [lerp(C[2] + 18 * W.s * S[2] + 8 * D[2], W.depth, spread), () => paintWing(W)]), ...legs.map(L => [L.depth + 40 * smooth(.2, .7, L.struck) * smooth(-.35, .1, sy), () => paintLeg(L)])];
    parts.sort((a, b) => a[0] - b[0]);
    for (const [, paint] of parts) paint();
    cr.restore();
}
