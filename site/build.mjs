// Puts the website together in dist/: the files in src/ plus the animals themselves,
// shared with the apps, so that what visitors play with is the real thing.
import {cpSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..'), dist = join(here, 'dist');
const SHARED = ['animals.js', 'brain.js', 'coats.js', 'dot.js', 'effects.js', 'falcon.js', 'pixel.js', 'pointers.js', 'props.js', 'rig.js', 'scene.js', 'surprises.js'];

rmSync(dist, {recursive: true, force: true});
mkdirSync(join(dist, 'cat'), {recursive: true});
cpSync(join(here, 'src'), dist, {recursive: true});
cpSync(join(root, 'windows', 'src', 'cairo.js'), join(dist, 'cairo.js'));
for (const file of SHARED)
    writeFileSync(join(dist, 'cat', file), readFileSync(join(root, 'falcon-cat@local', file), 'utf8').replace(/from 'cairo'/, "from '../cairo.js'"));
