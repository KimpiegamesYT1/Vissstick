const path = require('path');
const REPO = process.env.REPO || path.join(__dirname, '..', '..');
const http = require('http');
const db = require(path.join(REPO, 'database'));
db.initDatabase();
const { createCasinoWebHandler } = require(path.join(REPO, 'api/casinoWeb'));
const rocketAuth = require(path.join(REPO, 'modules/rocketAuth'));
const casino = require(path.join(REPO, 'modules/casino'));
const handler = createCasinoWebHandler();
const user = { id: '123456789012345678', username: 'bench', avatar: null };
try { casino.addBalance(user.id, 'bench', 100000); } catch (e) { console.error('bal', e.message); }
// Testspeler heeft van elke soort keys, zodat de kisten op /keys er 'klaar om te openen' uitzien (zwaarste toestand)
try {
  const crates = require(path.join(REPO, 'modules/crates'));
  for (const kind of ['wood', 'iron', 'gold']) crates.addKeys(user.id, user.username, kind, 50);
} catch (e) { console.error('keys', e.message); }
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/__code') { res.end(rocketAuth.createLoginCode(user)); return; }
  if (!handler(req, res, u)) { res.statusCode = 404; res.end('nf'); }
});
server.listen(process.env.PORT || 8787, () => console.log('ready'));
