// Which drawing belongs to which coat.
import {drawFalcon} from './falcon.js';
import {drawCat} from './rig.js';

/**
 * @param {Cairo.Context} cr - origin on the ground under it, in cat units
 * @param {object} pose - see tools/RIG_CONTRACT.md
 * @param {object} coat - from coats.js
 */
export const drawAnimal = (cr, pose, coat) => (coat.build === 'falcon' ? drawFalcon : drawCat)(cr, pose, coat);
