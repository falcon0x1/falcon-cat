// Every colour is [r, g, b] in 0..1. `pattern` tells the rig which markings to
// draw on top of `base`: solid | tabby | tuxedo | siamese | calico.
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
    build: c.build ?? 'plush', // proportions: plush | sleek
    plain: !!c.plain,        // a silhouette: no nose, resting mouth or inner ears
    eyes: c.eyes ?? 'bright', // the eyes it has unless you choose others
});

export const COATS = Object.freeze([
    coat('midnight', 'Midnight', 'solid', {base: '17161c', mark: '2b2933', belly: '2b2933', line: '4a4756', eye: 'f4b63f', nose: '6d5560', outline: 'fbfaf5'}),
    coat('shadow', 'Shadow', 'solid', {base: '050505', mark: '050505', belly: '050505', line: '47474a', eye: 'e9b43a', nose: '5a4550', outline: 'f8f8f4', edge: false, build: 'sleek', plain: true, eyes: 'rings'}),
    coat('marmalade', 'Marmalade', 'tabby', {base: 'e8944a', mark: 'c26a27', belly: 'fbe6cb', line: 'a4541b', eye: '4d8f5b', nose: 'd9706a', outline: 'fffaf2'}),
    coat('tuxedo', 'Tuxedo', 'tuxedo', {base: '1d1c22', mark: '2f2d37', belly: 'f6f3ec', line: '504d5c', eye: '9ccf5a', nose: 'dd8f92', outline: 'fbfaf5'}),
    coat('ash', 'Ash', 'tabby', {base: '8b919c', mark: '5f6572', belly: 'dfe2e6', line: '4c515d', eye: 'e7c24a', nose: 'c98a8c', outline: 'fbfbfa'}),
    coat('siamese', 'Siamese', 'siamese', {base: 'efe2cf', mark: '5a4136', belly: 'fbf4e8', line: 'b79f86', eye: '4a9be0', nose: '7a5348', outline: 'ffffff'}),
    coat('calico', 'Calico', 'calico', {base: 'f7f2ea', mark: 'df8a42', belly: '2a262b', line: 'b9ab9a', eye: '6aa35a', nose: 'e0908e', outline: 'ffffff'}),
    coat('snow', 'Snow', 'solid', {base: 'f4f3f0', mark: 'dedbd5', belly: 'ffffff', line: 'b3aea6', eye: '58a7d8', nose: 'e9a3a3', outline: '3a3842'}),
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
