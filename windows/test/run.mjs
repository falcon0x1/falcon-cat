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
const page = await browser.newPage({viewport: {width: 1000, height: 640}, deviceScaleFactor: SCALE});
page.on('pageerror', e => ok(false, `page error: ${e.message}`));
page.on('console', m => m.type() === 'error' && ok(false, `console: ${m.text()}`));

// The pretend Windows: a second monitor to the left puts the page's corner at -300, -60.
await page.addInitScript(() => {
    const fake = window.fake = {
        pointer: {x: 300, y: 390, primary: false, secondary: false, presses: 0, meows: 0, shape: 32512, screen: {x: -300, y: -60, width: 1500, height: 900}},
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
        event: {listen: async (name, f) => { fake.listeners[name] = f; }},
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

await pick('Shadow');
await sleep(400);
await shot('5-shadow');
ok((await page.evaluate(() => window.fake.item('Shadow').checked)), 'the menu switches the coat');
// How many bright pixels: the outline is the only thing about Shadow that has them.
const bright = () => page.evaluate(() => {
    const c = document.getElementById('cat'), {data} = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    let n = 0;
    for (let i = 0; i < data.length; i += 4)
        n += data[i + 3] > 200 && data[i] > 200 && data[i + 2] > 200;
    return n;
});
const outline = which => page.evaluate(i => window.fake.item({start: 'Outline'}).items[i].action(), which);
ok(await bright() < 5, `  Shadow has no outline (${await bright()} bright pixels)`);
await outline(1);
await sleep(300);
ok(await bright() > 300, `  unless you want one (${await bright()})`);
await outline(0);
await pick('Giant');
await sleep(300);
ok((await cat()).css > 400, '  and the size');
await pick('Normal');
await pick('System');
await sleep(100);
ok(await page.evaluate(() => window.fake.cursors.size === 1 && window.fake.cursors.has(32512)), '  "System" leaves all but the arrow alone');
await pick('Paws');
await pick('A dot instead of the arrow');
await sleep(100);
ok(await page.evaluate(() => window.fake.cursors.size === 0 && !window.fake.item({start: 'Colour of the dot'}).enabled), '  without the dot they are all given back, and its colour is greyed out');
await pick('A dot instead of the arrow');
await pick('Start with Windows');
await sleep(100);
ok(await page.evaluate(() => window.fake.autostart && window.fake.item('Start with Windows').checked), '  "Start with Windows"');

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
await pick('Sounds');
await sleep(100);
ok(/^meow(-\d)?\.wav$/.test(await page.evaluate(() => window.fake.played[0])), 'sounds');
await pick('Sounds');
const lucky = await page.evaluateHandle(() => { const {random} = Math; Math.random = () => 0.1; return random; });
await set({x: 1000, y: 700, window: {x: 750, y: 390, width: 750, room: 300}});
for (let i = 0; i < 90 && Math.abs((await cat()).y - 300) > 3; i++)
    await sleep(100);
await sleep(900);
await shot('7-perch');
c = await cat();
ok(Math.abs(c.y - 300) < 3 && c.x > 700 && c.x < 1200, `sits on the window (${Math.round(c.x)}, ${Math.round(c.y)})`);
await set({window: null});
await page.evaluate(random => { Math.random = random; }, lucky);
await sleep(1200);
ok((await cat()).y > 380, '  and comes back when it closes');

// The box: drawn behind and in front of the cat, on the screen, and gone at the end.
for (const name of ['A mouse', 'Presents', 'Pushes a cup', 'Fights its tail', 'Midnight madness'])
    await pick(name);
ok(await page.evaluate(() => window.fake.item('A cardboard box').checked && !window.fake.item('A mouse').checked), 'surprises can be picked one by one');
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
await pick('Calm (no jokes and no surprises)');
ok(await page.evaluate(() => !window.fake.item('Surprises').enabled && !window.fake.item('Funny clicks').enabled), 'a calm cat has them greyed out');
await pick('Reset everything');
await sleep(100);
ok(await page.evaluate(() => window.fake.item('Midnight').checked && window.fake.item('A mouse').checked && window.fake.item('Surprises').enabled), 'everything can be reset');
await pick('Shadow');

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
await pick('Show the cat');
await sleep(300);
ok((await cat()).shown, '  and it comes back');

await page.reload();
await page.waitForFunction(() => window.fake.menu);
ok(await page.evaluate(() => window.fake.item('Shadow').checked), 'remembers the settings');
await pick('Quit');
ok(await page.evaluate(() => window.fake.quit), 'quits');

await browser.close();
server.close();
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
