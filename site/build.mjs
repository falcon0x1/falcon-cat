// Puts the website together in dist/: the files in src/, the animals themselves and the settings
// panel of the Windows app, so that what visitors play with is the real thing.
import {createHash} from 'node:crypto';
import {cpSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..'), dist = join(here, 'dist'), app = join(root, 'windows', 'src');
const SHARED = ['animals.js', 'brain.js', 'breaks.js', 'care.js', 'coats.js', 'dot.js', 'effects.js', 'falcon.js', 'pictures.js', 'pixel.js', 'pointers.js', 'props.js', 'rig.js', 'scene.js', 'skits.js', 'sounds.js', 'surprises.js'];
const read = (...path) => readFileSync(join(...path), 'utf8');

rmSync(dist, {recursive: true, force: true});
mkdirSync(join(dist, 'cat'), {recursive: true});
for (const file of ['main.js', 'pet.js', 'style.css', 'card.png', 'icon.svg', 'gabarito.woff2', 'gabarito-license.txt'])
    cpSync(join(here, 'src', file), join(dist, file));
cpSync(join(app, 'cairo.js'), join(dist, 'cairo.js'));
cpSync(join(root, 'falcon-cat@local', 'sounds'), join(dist, 'sounds'), {recursive: true});
for (const file of SHARED)
    writeFileSync(join(dist, 'cat', file), read(root, 'falcon-cat@local', file).replace(/from 'cairo'/, "from '../cairo.js'"));

// The panel is a page of its own in the app. Here it is a box on this page.
const must = (text, from, to) => {
    if (!text.includes(from))
        throw new Error(`the panel has changed: no ${from}`);
    return text.replaceAll(from, to);
};
const panel = read(app, 'panel.html').match(/<body>([^]*)<\/body>/)[1].replace(/<(\/?)main/g, '<$1section').replace(/<(\/?)h1/g, '<$1h3');
writeFileSync(join(dist, 'index.html'), must(read(here, 'src', 'index.html'), '<!-- the panel of the app -->', panel));
writeFileSync(join(dist, 'panel.js'), must(must(read(app, 'panel.js'), "addEventListener('contextmenu', e => e.preventDefault());\n", ''), 'await listen(', 'listen('));
let css = read(app, 'panel.css');
css = must(css, 'html, body { margin: 0; height: 100%; overflow: hidden; }\n', '');
for (const [from, to] of [[':root {', '& {'], ['\nbody {', '\n& {'], ['\nh1 {', '\nh3 {'], ['\nmain {', '\nsection {'], ['    --eye: #f4b63f;\n', ''], ['    color-scheme: light dark;\n', '    color-scheme: dark;\n']])
    css = must(css, from, to);
writeFileSync(join(dist, 'panel.css'), `.panel {\n${css}\n}\n`);

// Browsers keep files for a while, and an old one next to a new one is a broken page. So everything but the page itself
// lives in a folder named after what is in it.
const files = readdirSync(dist, {recursive: true}).filter(f => statSync(join(dist, f)).isFile()).sort(), sum = createHash('sha256');
for (const file of files)
    sum.update(file).update(readFileSync(join(dist, file)));
const folder = sum.digest('hex').slice(0, 10), STAY = ['index.html', 'card.png', 'icon.svg'];
mkdirSync(join(dist, folder));
for (const name of readdirSync(dist))
    if (!STAY.includes(name) && name !== folder)
        renameSync(join(dist, name), join(dist, folder, name));
writeFileSync(join(dist, 'index.html'), read(dist, 'index.html').replace(/(src|href)="(main\.js|style\.css|panel\.css)"/g, `$1="${folder}/$2"`).replace('href="icon.svg"', `href="icon.svg?${folder}"`));
