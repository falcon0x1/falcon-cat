// Which file to play for what the cat or the falcon does. Shared by GNOME and Windows.
const FILES = {
    meow: ['meow', 'meow-2', 'meow-3'],
    chirp: ['chirp', 'chirp-2'],
    purr: ['purr'],
    pat: ['pat'],
    squeak: ['squeak'],
    thump: ['thump'],
    crash: ['crash'],
    screech: ['screech', 'screech-2'],
    trill: ['trill'],
    bleat: ['bleat', 'bleat-2'],
};

/**
 * Never quite the same twice.
 *
 * @param {string} name - one of the above
 * @returns {string} a file in sounds/, without its extension
 */
export const soundFile = name => FILES[name][Math.floor(Math.random() * FILES[name].length)];
