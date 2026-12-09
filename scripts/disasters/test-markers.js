// Test van de markeerlogica: node scripts/disasters/test-markers.js
const assert = require('assert');
const { MARKER_BLOCKS, resolveMarkers } = require('./markers');
assert.deepStrictEqual(Object.values(MARKER_BLOCKS).sort(), ['midden', 'powerup', 'spawn', 'vloed']);
let r = resolveMarkers({ vloed: [], spawn: [], powerup: [] });
assert.strictEqual(r.vloed, undefined); assert.strictEqual(r.spawns.length, 0); assert.strictEqual(r.midden, undefined);
assert.deepStrictEqual(resolveMarkers({ vloed: [], spawn: [], powerup: [], midden: [[32, 12, 52]] }).midden, [32.5, 13, 52.5]);
r = resolveMarkers({ vloed: [20, 20, 20, 30, 30], spawn: [[5, 3, 7], [1, 3, 1]], powerup: [[9, 4, 9], [2, 4, 2]] });
assert.strictEqual(r.vloed, 20);                       // meest voorkomende laag
assert.deepStrictEqual(r.spawns, [[1.5, 4, 1.5], [5.5, 4, 7.5]]); // midden, voeten op het blok
assert.deepStrictEqual(r.powerups, [[2, 4, 2], [9, 4, 9]]);
assert.strictEqual(resolveMarkers({ vloed: [10, 25], spawn: [], powerup: [] }).vloed, 25); // gelijkstand: hoogste
console.log('markers: ok');
