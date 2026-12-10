// De kaart waarop de Disasters-tests draaien. Bewust een vaste kaart en niet de eerste uit de mapmap:
// anders verandert een nieuwe kaart stilzwijgend de wereld waarop alle tests draaien (en breken tests die
// aan de geometrie van die kaart hangen, zoals de hoogte voor de eindfase van de overstroming).
const path = require('path');
const { laadMaps } = require('../../../modules/disasters/server');

const TESTKAART = 'castle';
const MAPS = path.join(__dirname, '../../../web/disasters/maps');

function testKaarten() {
  const maps = laadMaps(MAPS);
  const kaart = maps.find(m => m.id === TESTKAART) || maps[0];
  return { maps, kaart };
}

module.exports = { testKaarten, TESTKAART };
