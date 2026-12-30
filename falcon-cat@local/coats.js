// Every colour is [r, g, b] in 0..1. `pattern` tells the rig which markings to
// draw on top of `base`: solid | tabby | spotted | tuxedo | siamese | calico. A falcon has its own
// (falcon.js): `base` is its back and wings, `mark` its hood and bars, `nose` its feet and beak.
const hex = s => [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16) / 255);

const coat = (id, name, pattern, c) => Object.freeze({
    id, name, pattern,
    base: hex(c.base),       // main fur
    mark: hex(c.mark),       // stripes, patches, points
    belly: hex(c.belly),     // chest, muzzle, socks where the pattern has them
    line: hex(c.line),       // interior contour lines between body parts
    eye: hex(c.eye),         // iris
    nose: hex(c.nose),       // nose, inner ear, tongue
    outline: hex(c.outline), // sticker edge around the whole silhouette
    edge: c.edge ?? true,    // whether that edge is drawn unless you choose otherwise
    build: c.build ?? 'plush', // proportions: plush | sleek | ink | pixel; or another animal: falcon | goat | ibex
    plain: !!c.plain,        // a silhouette: no nose, resting mouth or inner ears
    eyes: c.eyes ?? 'bright', // the eyes it has unless you choose others
});

export const COATS = Object.freeze([
    coat('midnight', 'Midnight', 'solid', {base: '17161c', mark: '2b2933', belly: '2b2933', line: '4a4756', eye: 'f4b63f', nose: '6d5560', outline: 'fbfaf5'}),
    coat('shadow', 'Shadow', 'solid', {base: '050505', mark: '050505', belly: '050505', line: '47474a', eye: 'f4c62f', nose: '5a4550', outline: 'f8f8f4', build: 'ink', plain: true, eyes: 'rings'}),
    coat('pixel', 'Pixel', 'solid', {base: '3b3a3d', mark: '3b3a3d', belly: '3b3a3d', line: '6a686e', eye: 'ffae3d', nose: 'c4504a', outline: 'fbfaf5', build: 'pixel', plain: true, eyes: 'rings'}),
    coat('marmalade', 'Marmalade', 'tabby', {base: 'e8944a', mark: 'c26a27', belly: 'fbe6cb', line: 'a4541b', eye: '4d8f5b', nose: 'd9706a', outline: 'fffaf2'}),
    coat('tuxedo', 'Tuxedo', 'tuxedo', {base: '1d1c22', mark: '2f2d37', belly: 'f6f3ec', line: '504d5c', eye: '9ccf5a', nose: 'dd8f92', outline: 'fbfaf5'}),
    coat('ash', 'Ash', 'tabby', {base: '8b919c', mark: '5f6572', belly: 'dfe2e6', line: '4c515d', eye: 'e7c24a', nose: 'c98a8c', outline: 'fbfbfa'}),
    coat('siamese', 'Siamese', 'siamese', {base: 'efe2cf', mark: '5a4136', belly: 'fbf4e8', line: 'b79f86', eye: '4a9be0', nose: '7a5348', outline: 'ffffff'}),
    coat('calico', 'Calico', 'calico', {base: 'f7f2ea', mark: 'df8a42', belly: '2a262b', line: 'b9ab9a', eye: '6aa35a', nose: 'e0908e', outline: 'ffffff'}),
    coat('snow', 'Snow', 'solid', {base: 'f4f3f0', mark: 'dedbd5', belly: 'ffffff', line: 'b3aea6', eye: '58a7d8', nose: 'e9a3a3', outline: '3a3842'}),
    coat('nile', 'Nile', 'spotted', {base: 'd9b98a', mark: '5b4030', belly: 'f4e3c4', line: '8f6d49', eye: '9cc05a', nose: 'b9665a', outline: 'fffaf0', build: 'sleek'}),
    coat('nimbus', 'Nimbus', 'solid', {base: '7487a3', mark: '61738e', belly: '8b9db8', line: '4a5a73', eye: 'f0a63c', nose: '55607a', outline: 'fbfcff'}),
    coat('domino', 'Domino', 'calico', {base: 'faf8f3', mark: '26242b', belly: '26242b', line: 'a9a5a0', eye: 'e2b93f', nose: 'e59aa0', outline: 'ffffff'}),
    coat('ember', 'Ember', 'calico', {base: '3a2a26', mark: 'd9772f', belly: 'f0c48d', line: '7a5a4c', eye: 'e8a53a', nose: 'c0766c', outline: 'fdf6ec'}),
    coat('cocoa', 'Cocoa', 'tabby', {base: '8a5d42', mark: '52321f', belly: 'e6cdb0', line: '3f2618', eye: '6cc0a0', nose: 'd18878', outline: 'fff8f0'}),
    coat('horus', 'Horus', 'falcon', {base: '5d6f89', mark: '262c3a', belly: 'f7efe1', line: '2f394b', eye: 'd08a34', nose: 'f5bd2e', outline: 'fdfcf8', build: 'falcon'}),
    coat('sahara', 'Sahara', 'falcon', {base: 'b9824f', mark: '5e3a22', belly: 'fdf0d9', line: '6b4326', eye: 'd9a04a', nose: 'f2b13a', outline: 'fffaf0', build: 'falcon'}),
    coat('blizzard', 'Blizzard', 'falcon', {base: 'e9ecf1', mark: '8d97a8', belly: 'ffffff', line: '7f899b', eye: '4a86c4', nose: 'f3b84a', outline: '39404f', build: 'falcon'}),
    coat('billy', 'Billy', 'solid', {base: 'fffaf1', mark: 'e2a55a', belly: 'fffdf8', line: 'cdb594', eye: 'ffc13d', nose: 'ef8fa2', outline: 'ffffff', build: 'goat'}),
    coat('sinai', 'Sinai', 'solid', {base: 'c99b69', mark: '5e4a3b', belly: 'f0dcbc', line: '7d5838', eye: 'f0b445', nose: '6b4a40', outline: 'fffaf0', build: 'ibex'}),
]);

export const coatById = id => COATS.find(c => c.id === id) ?? COATS[0];

export const EYES = [
    {id: 'match', name: 'Match the cat'},
    {id: 'bright', name: 'Bright'},
    {id: 'rings', name: 'Rings'},
];

// The sticker edge around the whole cat.
export const OUTLINES = [
    {id: 'match', name: 'Match the cat'},
    {id: 'on', name: 'On'},
    {id: 'off', name: 'Off'},
];

/** @returns {object} the coat with that id, wearing the chosen eyes and outline */
export function dress(coatId, eyesId, outlineId) {
    const own = coatById(coatId), {id: eyes} = eyesById(eyesId), {id: outline} = outlineById(outlineId);
    return {
        ...own,
        eyes: eyes === 'match' ? own.eyes : eyes,
        edge: outline === 'match' ? own.edge : outline === 'on',
    };
}

/** @returns {{id: string, name: string}} the eyes with that id, or the first ones */
export function eyesById(id) {
    return EYES.find(eyes => eyes.id === id) ?? EYES[0];
}

/** @returns {{id: string, name: string}} the outline with that id, or the first one */
export function outlineById(id) {
    return OUTLINES.find(outline => outline.id === id) ?? OUTLINES[0];
}

/** @returns {boolean} whether it has wings and uses them */
export const flies = coat => coat.build === 'falcon';

/** Whether it moves like a cat with a soft spine; the others are stiffer. */
export const lithe = coat => ['sleek', 'ink', 'pixel'].includes(coat.build);

/** @returns {boolean} whether it is a goat */
export const hoofed = coat => coat.build === 'goat' || coat.build === 'ibex';

/** @returns {string[]} what it does while something loads, one after the other */
export const waits = coat => coat.build === 'pixel' ? ['sip', 'read'] : ['tail', 'sip', 'read'];
