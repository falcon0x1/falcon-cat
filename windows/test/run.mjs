// Runs the real page in Chromium with a pretend Windows behind it: `node test/run.mjs [pictures dir]`.
// Needs Playwright; everything Windows itself has to do is not covered here.
import {execFileSync} from 'node:child_process';
import {createReadStream, mkdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {dirname, extname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';

const {chromium} = createRequire(import.meta.url)('playwright');
const here = dirname(fileURLToPath(import.meta.url)), dist = join(here, '..', 'dist'), out = process.argv[2];
if (out)
    mkdirSync(out, {recursive: true});
execFileSync('node', [join(here, '..', 'build.mjs')]);

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wav': 'audio/wav'};
const server = createServer((req, res) => {
    const file = join(dist, normalize(req.url === '/' ? '/index.html' : req.url));
    res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
    createReadStream(file).on('error', () => res.writeHead(404).end()).pipe(res);
}).listen(0);
await new Promise(done => server.on('listening', done));

let failed = 0;
const ok = (good, what) => {
    console.log(`${good ? 'ok  ' : 'FAIL'} ${what}`);
    failed += !good;
};
const sleep = ms => new Promise(done => setTimeout(done, ms));

const browser = await chromium.launch();
const SCALE = 1.5;
const context = await browser.newContext({viewport: {width: 1000, height: 640}, deviceScaleFactor: SCALE});
const page = await context.newPage(), panel = await context.newPage();
await panel.setViewportSize({width: 376, height: 592});
for (const p of [page, panel]) {
    p.on('pageerror', e => ok(false, `page error: ${e.message}`));
    p.on('console', m => m.type() === 'error' && ok(false, `console: ${m.text()}`));
}
// Events reach both windows, as Tauri's do.
const tell = (name, payload) => Promise.all([page, panel].map(p => p.evaluate(([n, payload]) => { window.fake?.listeners[n]?.({payload}); }, [name, payload])));
await context.exposeFunction('bridge', (name, payload) => { tell(name, payload).catch(() => {}); });

// The pretend Windows: a second monitor to the left puts the page's corner at -300, -60.
await context.addInitScript(() => {
    const {random} = Math;
    Math.random = () => window.lucky ?? random(); // the cat takes this one when it is born
    const fake = window.fake = {
        pointer: {x: 300, y: 390, primary: false, secondary: false, presses: 0, meows: 0, wheel: 0, shape: 32512, screen: {x: -300, y: -60, width: 1500, height: 900}},
        cursors: new Map(), sent: 0, restored: 0, asleep: false, reads: 0, quit: false, listeners: {}, menu: null, autostart: false,
        // As the Rust side does: any change ends the page's sleep.
        set(changes) {
            Object.assign(fake.pointer, changes);
            if (fake.asleep) {
                fake.asleep = false;
                fake.listeners.wake?.({});
            }
        },
        click() {
            fake.set({primary: true, presses: fake.pointer.presses + 1});
            fake.set({primary: false});
        },
        item: text => {
            const all = items => items.flatMap(i => [i, ...all(i.items ?? [])]);
            return all(fake.menu.items).find(i => typeof text === 'string' ? i.text === text : i.text?.startsWith(text.start));
        },
    };
    const played = fake.played = [];
    HTMLMediaElement.prototype.play = async function () { played.push(this.src.split('/').pop()); };
    const commands = {
        read_pointer: () => (fake.reads++, {...fake.pointer}),
        sleep: () => { fake.asleep = true; },
        idle_seconds: () => 1,
        battery: () => null,
        desktop_origin: () => [-300, -60],
        restore_cursors: () => { fake.restored++; fake.cursors.clear(); },
        set_cursor: message => {
            const [id, w, h, hot] = new Uint32Array(message.buffer, 0, 4);
            if (message.length !== 16 + w * h * 4 || hot !== w / 2)
                throw new Error('bad picture');
            fake.sent++;
            fake.cursors.set(id, {w, h, pixels: message.slice(16)});
        },
        quit: () => { fake.quit = true; },
        open_panel: () => { fake.opened = true; },
        panel_ready: () => { fake.ready = true; },
        hide_in_pictures: ({hidden}) => { fake.discreet = hidden; },
        hide_panel: () => { fake.hidden = true; },
        'plugin:autostart|is_enabled': () => fake.autostart,
        'plugin:autostart|enable': () => { fake.autostart = true; },
        'plugin:autostart|disable': () => { fake.autostart = false; },
    };
    window.__TAURI__ = {
        core: {invoke: async (name, args) => {
            // Messages may overtake each other on the way, as they do on the real thing.
            const delay = {restore_cursors: 40, set_cursor: Math.random() * 8}[name];
            if (delay)
                await new Promise(done => setTimeout(done, delay));
            return commands[name](args);
        }},
        event: {listen: async (name, f) => { fake.listeners[name] = f; }, emit: async (name, payload) => { window.bridge(name, payload); }},
        menu: {Menu: {new: async options => ({...options, close: async () => {}})}},
        tray: {TrayIcon: {getById: async () => ({setMenu: async menu => { fake.menu = menu; }})}},
    };
});
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForFunction(() => window.fake.menu);
await page.addStyleTag({content: 'body { background: #dfe6ee !important; }'}); // only to see the pictures

const shot = name => out && page.screenshot({path: join(out, `${name}.png`)});
const cat = () => page.evaluate(() => {
    const c = document.getElementById('cat'), m = new DOMMatrix(getComputedStyle(c).transform);
    const {data} = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    let inked = 0, sum = 0;
    for (let i = 3; i < data.length; i += 4) {
        inked += data[i] > 200;
        sum = (sum * 31 + data[i - 1] + data[i]) >>> 0;
    }
    return {x: m.e + c.clientWidth / 2, y: m.f + c.clientHeight * 158 / 208, inked, sum, shown: getComputedStyle(c).visibility === 'visible', w: c.width, css: c.clientWidth};
});
const cursor = id => page.evaluate(id => {
    const c = window.fake.cursors.get(id);
    if (!c)
        return null;
    const at = (x, y) => [...c.pixels.slice(4 * (y * c.w + x), 4 * (y * c.w + x) + 4)];
    let sum = 0;
    for (const v of c.pixels)
        sum = (sum * 31 + v) >>> 0;
    return {w: c.w, middle: at(c.w / 2, c.h / 2), corner: at(0, 0), sum};
}, id);
const set = changes => page.evaluate(c => window.fake.set(c), changes);
const pick = text => page.evaluate(t => window.fake.item(t).action(), text);
await panel.goto(`http://localhost:${server.address().port}/panel.html`);
await panel.waitForFunction(() => window.fake.ready);
const settle = () => sleep(150);
// Choose something in the panel, with a real click.
const more = async yes => { if (await panel.locator('#more').isVisible() !== yes) await panel.click(yes ? '#open-more' : '#back'); };
const choose = async (key, id) => {
    await more(!['coat', 'spirit'].includes(key));
    await panel.click(`[data-key=${key}][data-id=${id}]`);
    await settle();
};
const flip = async key => { await more(true); await panel.click(`[data-flip=${key}]`); await settle(); };
const chosen = (key, id) => panel.evaluate(([k, i]) => document.querySelector(`[data-key=${k}][data-id=${i}]`).ariaChecked === 'true', [key, id]);
const faded = selector => panel.evaluate(s => document.querySelector(s).inert, selector);
const size = async px => { await more(false); await panel.locator('#range').fill(String(px)); await settle(); };
const panelShot = name => out && panel.screenshot({path: join(out, `${name}.png`)});

await sleep(400);
let c = await cat();
ok(c.shown && c.inked > 3000, 'the cat is drawn');
ok(c.w === Math.round(c.css * SCALE), 'sharp at 150% scaling');
ok((await page.evaluate(() => window.fake.cursors.size)) === 9, 'nine pointers replaced');
const dot = await cursor(32512);
ok(dot.w === 108 && dot.middle[3] === 255 && dot.middle[0] < 60 && dot.corner[3] === 0, 'the arrow is a dark dot with its hotspot in the middle');
await shot('1-start');

// Desktop 1050, 600 is 900, 440 on the page: (1050 + 300) / 1.5, (600 + 60) / 1.5.
await set({x: 1050, y: 600});
await sleep(300);
await shot('2-run');
await sleep(1300);
c = await cat();
const gap = Math.hypot(c.x - 900, c.y - 440);
ok(gap > 25 && gap < 130, `it runs to the dot, over monitors and scaling (${Math.round(gap)} px away)`);

const sent = await page.evaluate(() => window.fake.sent);
await page.evaluate(() => window.fake.click());
await sleep(180);
const hit = await cursor(32512);
await shot('3-click');
await sleep(1500);
ok(hit.sum !== dot.sum, 'a click between two frames still counts: the dot is hit');
ok((await cursor(32512)).sum === dot.sum, '  and ends up as it was');
ok((await page.evaluate(() => window.fake.sent)) - sent < 60, '  without flooding Windows with pictures');

await page.evaluate(async () => { for (let i = 0; i < 2; i++) { window.fake.click(); await new Promise(r => setTimeout(r, 140)); } });
await sleep(330);
await shot('4-double');

await set({shape: 32649});
await sleep(500);
const paw = await cursor(32649);
ok(paw.sum !== dot.sum, 'links get a paw');
await set({shape: 32650});
await sleep(300);
const busy = await cursor(32650);
await sleep(300);
ok((await cursor(32650)).sum !== busy.sum, 'the busy pointer moves');
await set({shape: 0});
await sleep(300);
ok(!(await cat()).shown, 'hides together with the pointer');
await set({shape: 32512});
await sleep(300);
ok((await cat()).shown, '  and comes back');

await panelShot('p1-midnight');
const picture = selector => panel.evaluate(s => document.querySelector(s + ' canvas').toDataURL(), selector);
const alive = async () => {
    const all = ['.cat', '.mood[data-id=calm]', '.mood[data-id=playful]', '.mood[data-id=crazy]', ...['mouse', 'present', 'box', 'cup', 'tail', 'midnight'].map(id => `.sticker[data-id=${id}]`)];
    const seen = all.map(() => new Set());
    for (let i = 0; i < 8; i++) {
        for (const [j, s] of all.entries())
            seen[j].add(await picture(s));
        await panel.mouse.move(60 + 30 * i, 120);
        await sleep(150);
    }
    return seen.filter(s => s.size > 1).length;
};
const moving = await alive();
ok(moving === 10, `the pictures in the panel move (${moving} of 10)`);
await panel.emulateMedia({reducedMotion: 'reduce'});
await sleep(200);
ok(await alive() === 0, '  but not for who asked Windows for less motion');
await panel.emulateMedia({reducedMotion: 'no-preference'});
await sleep(200);
ok(await alive() > 8, '  and they start again');
await choose('coat', 'shadow');
await sleep(300);
await shot('5-shadow');
await panelShot('p2-shadow');
await choose('coat', 'horus');
await shot('5-falcon');
await panelShot('p2-falcon');
ok(await panel.innerText('#title') === 'Horus' && await page.evaluate(() => true), 'there is a falcon as well');
await choose('coat', 'shadow');
ok(await chosen('coat', 'shadow') && !await chosen('coat', 'midnight') && await panel.innerText('#title') === 'Shadow', 'the panel switches the coat');
// How many bright pixels: the outline is the only thing about Shadow that has them.
const bright = () => page.evaluate(() => {
    const c = document.getElementById('cat'), {data} = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    let n = 0;
    for (let i = 0; i < data.length; i += 4)
        n += data[i + 3] > 200 && data[i] > 200 && data[i + 2] > 200;
    return n;
});
ok(await bright() > 300, `  Shadow has a white outline (${await bright()} bright pixels)`);
await choose('outline', 'off');
await sleep(300);
ok(await bright() < 5, `  unless you want none (${await bright()})`);
await choose('outline', 'match');
await size(200);
await sleep(300);
ok((await cat()).css > 400, '  and the size');
await size(84);
await choose('pointer', 'system');
await sleep(100);
ok(await page.evaluate(() => window.fake.cursors.size === 1 && window.fake.cursors.has(32512)), '  "System" leaves all but the arrow alone');
await choose('pointer', 'paws');
await panelShot('p3-more');
await flip('discreet');
ok(await page.evaluate(() => window.fake.discreet), '  "Hide from screen sharing"');
await flip('discreet');
await flip('keepPointer');
await sleep(100);
ok(await page.evaluate(() => window.fake.cursors.size === 0) && await faded('[data-row=dot]'), '  without the dot they are all given back, and its colour is faded');
await flip('keepPointer');
await flip('autostart');
ok(await page.evaluate(() => window.fake.autostart) && await panel.isChecked('[data-flip=autostart]'), '  "Start with Windows"');

// The edge of a window at 750..1500, 390 on the desktop is 700..1200, 300 on the page.
await set({shape: 32644});
await sleep(400);
await set({primary: true, presses: await page.evaluate(() => window.fake.pointer.presses + 1)});
await sleep(400);
for (let i = 1; i <= 40; i++) {
    await set({x: 1050 - 6 * i});
    await sleep(16);
}
await sleep(100);
await shot('6-haul');
c = await cat();
ok(c.x < (1050 - 240 + 300) / 1.5 - 20, `pulls a window's edge with you (${Math.round((1050 - 240 + 300) / 1.5 - c.x)} px ahead)`);
await set({primary: false, shape: 32512});
await sleep(300);
await more(false);
await panel.click('#sounds');
await sleep(200);
ok(await panel.locator('#volume').isVisible(), 'the volume shows with the sounds');
await panelShot('p7-sounds');
ok(/^meow(-\d)?\.wav$/.test(await page.evaluate(() => window.fake.played[0])), 'sounds');
await panel.click('#sounds');
// The wheel rolls it up in a ball, which is lower than a cat.
const top = () => page.evaluate(() => {
    const c = document.getElementById('cat'), {data} = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 200)
            return Math.floor(i / 4 / c.width) / c.height;
    }
    return 1;
});
const wheel = async () => {
    for (let i = 0; i < 6; i++) {
        await set({wheel: await page.evaluate(() => window.fake.pointer.wheel - 120)});
        await sleep(80);
    }
};
await set({x: 700, y: 500});
await sleep(1800);
const upright = await top();
await wheel();
const rolled = await top();
ok(rolled > upright + 0.08, `the wheel rolls it up (${upright.toFixed(2)}, ${rolled.toFixed(2)})`);
await shot('6-roll');
await sleep(1800);
await flip('rolls');
await more(false);
await wheel();
ok(Math.abs(await top() - upright) < 0.08, `  unless that is switched off (${(await top()).toFixed(2)})`);
await page.evaluate(() => { window.lucky = 0.1; });
await set({x: 1000, y: 700, window: {x: 750, y: 390, width: 750, room: 300}});
// Washing its face may come first, so it gets more than one rest.
for (let i = 0; i < 240 && Math.abs((await cat()).y - 300) > 3; i++) {
    if (i % 90 === 89 && (await cat()).y > 480)
        await set({x: 1000 + i / 9});
    await sleep(100);
}
await sleep(900);
await shot('7-perch');
c = await cat();
ok(Math.abs(c.y - 300) < 3 && c.x > 700 && c.x < 1200, `sits on the window (${Math.round(c.x)}, ${Math.round(c.y)})`);
await set({window: null});
await page.evaluate(() => { window.lucky = null; });
await sleep(1200);
ok((await cat()).y > 380, '  and comes back when it closes');

// The box: drawn behind and in front of the cat, on the screen, and gone at the end.
const ticked = () => panel.evaluate(() => [...document.querySelectorAll('.sticker')].filter(s => s.querySelector('input').checked).map(s => s.dataset.id).join());
for (const id of ['mouse', 'present', 'cup', 'tail', 'midnight']) {
    await panel.click(`.sticker[data-id=${id}] input`);
    await settle();
}
ok(await ticked() === 'box', 'surprises can be picked one by one');
await set({x: 900, y: 560});
await pick('Surprise me');
const props = () => page.evaluate(() => ['behind', 'front'].map(id => {
    const c = document.getElementById(id), {data} = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    let inked = 0;
    for (let i = 3; i < data.length; i += 4)
        inked += data[i] > 200;
    const r = c.getBoundingClientRect();
    return getComputedStyle(c).visibility === 'visible' && r.left > -60 && r.right < 1060 && inked;
}));
await sleep(5500);
await shot('8-box');
const box = await props();
ok(box.every(n => n > 3000), `"Surprise me" brings the box (${box})`);
for (let i = 0; i < 200 && (await props()).some(Boolean); i++)
    await sleep(100);
await sleep(1200);
ok(!(await props()).some(Boolean) && (await cat()).shown, '  and it goes away again');
await choose('spirit', 'calm');
await panelShot('p4-calm');
await panel.emulateMedia({colorScheme: 'dark'});
await panelShot('p5-dark');
await more(true);
await panelShot('p6-dark-more');
await more(false);
await panel.emulateMedia({colorScheme: 'light'});
ok(await faded('.sticker label') && !await faded('.sticker[data-id=box] button') && await faded('[data-row=funny]'), 'a calm cat makes none by itself, but shows them');
await more(true);
await panel.click('text=Reset everything');
await settle();
ok(await chosen('coat', 'midnight') && await chosen('spirit', 'playful') && (await ticked()).split(',').length === 6, 'everything can be reset');
await choose('coat', 'shadow');

// The panel at 500..876, 200..760 on the page: the cat sits on it, watches, and shows what you press.
const seat = {x: 450, y: 240, width: 564, height: 840, room: 300};
await tell('panel', seat);
await set({x: 900, y: 600});
await sleep(2600);
await shot('9-panel');
c = await cat();
ok(Math.abs(c.y - 200) < 3 && Math.abs(c.x - 658) < 3, `sits on the open panel (${Math.round(c.x)}, ${Math.round(c.y)})`);
for (let i = 0; i < 30; i++) {
    await set({x: 700 + 300 * (i % 2), y: 500 + 5 * i});
    await sleep(25);
}
await page.evaluate(() => window.fake.click());
await sleep(500);
c = await cat();
ok(Math.abs(c.y - 200) < 3 && Math.abs(c.x - 658) < 3, '  and stays there while you use it');
await panel.click('.sticker[data-id=mouse] button');
let ran = 0;
for (let i = 0; i < 60 && !ran; i++) {
    await sleep(100);
    ran = (await props())[1];
    await set({x: 700 + 3 * i});
}
ok(ran > 100, `a sticker shows its surprise, although the mouse moves (${ran})`);
for (let i = 0; i < 160 && (await props()).some(Boolean); i++)
    await sleep(100);
await sleep(2500);
ok(Math.abs((await cat()).y - 200) < 3, '  and then it goes back up');
await tell('panel', {...seat, room: 60});
await sleep(2000);
c = await cat();
ok(c.x < 500 && Math.abs(c.y - 756) < 6 && await faded('.sticker[data-id=cup] button'), `without room above, it sits beside it (${Math.round(c.x)}, ${Math.round(c.y)})`);
await tell('panel', null);
await sleep(1800);
c = await cat();
const at = await page.evaluate(() => [(window.fake.pointer.x + 300) / 1.5, (window.fake.pointer.y + 60) / 1.5]);
ok(Math.hypot(c.x - at[0], c.y - at[1]) < 130, 'comes back to the pointer when it closes');
await panel.keyboard.press('Escape');
await settle();
ok(await panel.evaluate(() => ['home', 'more'].every(id => { const e = document.getElementById(id), was = e.hidden; e.hidden = false; const fits = e.scrollWidth <= e.clientWidth; e.hidden = was; return fits; })) && await panel.evaluate(() => { const e = document.getElementById('home'); return e.scrollHeight <= e.clientHeight; }), 'everything fits in the panel');
ok(await panel.evaluate(() => ['small', 'big'].every(id => document.getElementById(id).clientHeight <= 40)), '  with small pictures');
ok(await panel.evaluate(() => window.fake.hidden), 'Escape closes the panel');
await pick('Settings');
ok(await page.evaluate(() => window.fake.opened), 'the menu opens it as well');

await sleep(2600);
await page.evaluate(() => { window.fake.reads = 0; });
await sleep(1000);
const reads = await page.evaluate(() => window.fake.reads);
ok(reads <= 62, `idles slowly (${reads} looks in a second)`);

await pick('Show the cat');
await sleep(200);
await page.evaluate(() => { window.fake.reads = 0; });
await set({x: 100});
await sleep(300);
ok(!(await cat()).shown && await page.evaluate(() => window.fake.cursors.size === 0 && window.fake.reads === 0), 'pausing hides it, restores the pointers and stops all work');
await tell('hotkey');
await sleep(300);
ok((await cat()).shown, '  and it comes back');

await page.reload();
await page.waitForFunction(() => window.fake.menu);
await page.evaluate(() => window.bridge('panel-hello'));
await settle();
ok(await chosen('coat', 'shadow'), 'remembers the settings');
await pick('Quit');
ok(await page.evaluate(() => window.fake.quit), 'quits');

await browser.close();
server.close();
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
