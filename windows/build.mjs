// Puts the page together in dist/: the files in src/ plus the cat itself, which is
// shared with the GNOME extension and never copied into the repository.
import {cpSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const cat = join(here, '..', 'falcon-cat@local'), dist = join(here, 'dist');
const SHARED = ['animals.js', 'brain.js', 'breaks.js', 'care.js', 'coats.js', 'dot.js', 'effects.js', 'falcon.js', 'pictures.js', 'pixel.js', 'pointers.js', 'props.js', 'rig.js', 'scene.js', 'skits.js', 'sounds.js', 'surprises.js'];

rmSync(dist, {recursive: true, force: true});
mkdirSync(join(dist, 'cat'), {recursive: true});
cpSync(join(here, 'src'), dist, {recursive: true});
cpSync(join(cat, 'sounds'), join(dist, 'sounds'), {recursive: true});
for (const file of SHARED) {
    // There is no Cairo in a browser: src/cairo.js does the same on a canvas.
    const code = readFileSync(join(cat, file), 'utf8').replace(/from 'cairo'/, "from '../cairo.js'");
    if (/from '(gi:|resource:|cairo)/.test(code))
        throw new Error(`${file} needs something only GNOME has`);
    writeFileSync(join(dist, 'cat', file), code);
}
