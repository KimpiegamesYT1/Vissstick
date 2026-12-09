// Logo van Disasters: blokletters in vuurkleuren (zie pixeltekst.js), als data-URL voor <img src>.
import { pixelSvg, svgUrl } from '/disasters/js/pixeltekst.js';

const VUUR = [[0, '#fff2a8'], [0.3, '#ffd84a'], [0.65, '#ff8a2a'], [1, '#e0401c']];

export const LOGO_URL = svgUrl(pixelSvg('Disasters', { stops: VUUR, schade: 10 }));
