// Speler: zwaartekracht, lopen, springen, ladders en zwemmen, met botsingen tegen de blokvormen.
// Bewust zonder Three.js, zodat de natuurkunde ook in Node te testen is.
// Coördinaten: x/z horizontaal, y omhoog; pos = midden van de voeten.
//
// Ladderregels (balans 16 dec 2026):
// - Springen (of vooruit tegen de ladder duwen) klimt omhoog; sluipen houdt je op de ladder, anders zak je hooguit
//   PLAYER.ladderFall per tick. Bovenaan de ladder geeft springen nog één sprong (ook tijdens Aan de grond).
// - Klimmen gaat net als eerst met 0,118 per tick (~2,35 blok/s).
// - Een ladderblok is zelf geen water. Staat er water of lava naast of boven, dan telt die ladder voor de speler als
//   nat: je verdrinkt, krijgt vloed- en lavaschade en water sleept je zoals overal. Zo blijf je op een ladder onder
//   water niet droog leven (bij Overstroming worden alleen luchtblokken water; de ladder zelf blijft staan).
// - Vallen langs een ladder of in water vangt je val op (zoals in Minecraft). Een ladder boven lava blijft veilig
//   zolang je niet op de lava staat: De vloer is lava en Brekende grond kijken alleen naar blokken onder de voeten.
//
// Gravity Shift (ramp, 16 dec 2026): `player.gravityShift = true` laat de speler zweven met omgedraaide
// hoogtebesturing: springen (spatie) duwt omlaag, sluipen (en shift/sprint, dat in deze modus de stijgknop is) duwt
// omhoog, zonder hoogte-invoer hoor je stil te hangen (verticale snelheid dempt). Horizontaal blijft WASD normaal;
// sluipen vertraagt niet en beschermt niet tegen van randen lopen, en er wordt niet gesprint. Geen valschade tijdens
// het zweven. Stopt de modus hoog in de lucht, dan krijg je een veilige landing (`zachteLanding`): begrensde
// daalsnelheid en geen valschade tot je de grond (of water/ladder) raakt. Staat de vlag uit, dan is alles precies
// zoals vroeger.

import { shapeBoxes } from './shapes.js';

// Waarden zoals in Minecraft: de natuurkunde draait op 20 ticks per seconde, snelheden in blokken per tick.
export const PLAYER = {
  half: 0.3,         // halve breedte
  height: 1.8,
  eye: 1.62,
  sneakEye: 1.27,
  tps: 20,
  speedScale: 1.15,  // iets sneller dan Minecraft (1 = precies Minecraft)
  walk: 0.1,         // versnelling op de grond (~4,3 blok/s)
  sprint: 0.13,      // ~5,6 blok/s, met sprintspringen ~7
  sneak: 0.3,        // factor op de invoer (~1,3 blok/s)
  air: 0.02,         // versnelling in de lucht
  airSprint: 0.026,
  friction: 0.546,   // horizontale demping op de grond per tick (0,6 × 0,91)
  airDrag: 0.91,
  gravity: 0.08,
  vDrag: 0.98,
  jump: 0.42,        // ~1,25 blok hoog
  sprintJump: 0.2,   // extra zet vooruit bij springen tijdens sprinten
  step: 0.6,         // automatisch opstappen (treden, halve blokken)
  climb: 0.118,      // ladder omhoog (~2,35 blok/s)
  ladderFall: 0.15,  // maximaal zakken op een ladder
  voidY: -30,        // hieronder: dood (void)
  // Levens en schade (in ticks van 1/20 s, zoals in Minecraft).
  maxHealth: 20,
  safeFall: 4,       // zoveel blokken vallen kan zonder schade (Minecraft: 3)
  fallDamage: 0.5,   // schade per blok daarboven, 1 schade = half hartje (Minecraft: 1)
  invulnerable: 10,  // ticks onkwetsbaar na schade (0,5 s)
  maxAir: 300,       // ticks adem onder water (15 s, zoals Minecraft)
  airRefill: 15,     // ticks adem terug per tick boven water (volle balk in 1 s)
  drown: 2,          // schade per seconde als de adem op is (1 hartje)
  lava: 4,           // schade in lava (2 hartjes), door de onkwetsbaarheid hooguit elke 0,5 s, zoals Minecraft
  burn: 200,         // ticks in brand na lava (10 s; Minecraft 15 s, was te lang); water blust
  burnDamage: 1,     // schade per seconde in brand (een half hartje)
  maxKnock: 1.2,     // hoogste snelheid door wegslingeren, blokken per tick (24 blok/s)
  // Slijmblok (zoals Minecraft Java): terugstuiteren met dezelfde snelheid, geen valschade; sluipen = gewoon landen.
  bounceMin: 0.1,    // trager vallen dan dit (blokken per tick) = gewoon landen, anders blijf je eindeloos trillen
  slimeSlip: 0.8,    // gladheid van slijm (gewone blokken 0,6): trager optrekken, langer doorglijden
  slimeWalk: 0.4,    // lopen op slijm remt elke tick af tot deze factor
  // Gravity Shift (alleen actief met player.gravityShift; normale speler onveranderd).
  gsOp: 0.05,        // versnelling omhoog per tick (sluipen/shift), blokken per tick²
  gsNeer: 0.06,      // versnelling omlaag per tick (springen)
  gsMaxOp: 0.23,     // hoogste stijgsnelheid (~4,6 blok/s)
  gsMaxNeer: 0.21,   // hoogste daalsnelheid (~4,2 blok/s)
  gsZweefDemp: 0.72, // demping van de hoogtesnelheid zonder hoogte-invoer: je hangt stil (zweven)
  gsValSnelheid: 0.35, // hoogste daalsnelheid tijdens de veilige landing na Gravity Shift (~7 blok/s)
  // Geen automatisch herstel: levens komen alleen terug via heal() (bijv. later een powerup).
};

const EPS = 1e-4;
const HOEKEN = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];
// Buren voor een ladder die in water/lava staat: horizontaal en erboven (niet eronder: een ladder boven water of
// lava is droog zolang je er niet in staat).
const NAT_BUREN = [1, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, -1, 0, 1, 0];

// Botsingskaders per paletnummer, uit de header van de map.
export function collisionTable(header) {
  const mats = header.materials;
  return header.palette.map(([matId, , shape, tex], i) => {
    const m = mats[matId] || {};
    const kind = shape.split(':')[0];
    let boxes = [];
    // Niet vast: lucht, planten, water en ladders (klimbaar). Tapijt is een laagje van 1/16 waar je op staat.
    if (i !== 0 && m.vast && kind !== 'plant') {
      boxes = shapeBoxes(shape);
      // Hekken en muren zijn 1,5 hoog, zodat je er niet overheen springt.
      if (kind === 'hek' || kind === 'muur') boxes = boxes.map(b => [b[0], b[1], b[2], b[3], 1.5, b[5]]);
    }
    // Hekken en muren (1,5 hoog) mag je niet vanuit een sprong op stappen; al het andere wel (sprintspringen op een trap).
    const tall = kind === 'hek' || kind === 'muur';
    const bouncy = !!m.stuiterend;
    return { boxes: boxes.map(b => Object.assign(b.slice(), { tall, bouncy })), bouncy, climb: !!m.klimbaar, liquid: !!m.vloeibaar, hot: tex === 'lava', mat: m.key };
  });
}

export class Player {
  constructor(world, table) {
    this.world = world;     // heeft getBlock(x, y, z)
    this.table = table;
    this.pos = { x: 0, y: 0, z: 0 };
    this.prev = { ...this.pos };   // stand bij de vorige tick, voor vloeiend tekenen
    this.vel = { x: 0, y: 0, z: 0 }; // blokken per tick
    this.onGround = false;
    this.inLiquid = false;
    this.inLava = false;
    this.onLadder = false;
    this.sprinting = false;
    this.sneaking = false;
    this.acc = 0;
    this.maxHealth = PLAYER.maxHealth;   // rampen kunnen dit verlagen (Half leven: 10)
    this.springenUit = false;            // Aan de grond: niet springen (ladders, zwemmen en opstappen werken wel)
    this.sprintenUit = false;            // Black-out: niet sprinten (blindheid, zoals Minecraft)
    this.valUit = false;                 // Geen valschade (tijdens het verspreiden: je valt daar alleen van je spawnpunt)
    // Gravity Shift (zie de uitleg bovenaan): zweven met spatie omlaag en sluipen/shift omhoog. Alleen aan zolang de
    // ramp hem aanzet; resetHealth() en spawn() zetten hem weer uit. zachteLanding vangt het einde van de ramp op.
    this.gravityShift = false;
    this.zachteLanding = false;
    this.hoofdTeller = 0;                // ticks tot de volgende 'hoofd'-melding (voorkomt geluidsspam tegen een plafond)
    // Per-speler modifiers voor de PvP-rampen (Weerwolf, Hete aardappel, Zuivering, Wisselen). Ze staan ook in
    // resetHealth(), zodat een respawn of spawn() weer met de gewone speler begint.
    this.snelheid = 1;                   // × de versnelling in tick() (lopen, sprinten, lucht; ook zwemmen/lava)
    this.sprong = 1;                     // × PLAYER.jump (de extra sprintzet vooruit, PLAYER.sprintJump, blijft gelijk)
    this.rampImmuun = false;             // geen schade door een ramp; val, void en test gaan er altijd door
    // Invoer voor rampen als Vissstick zegt: de invoer van de laatste tick, het aantal muisklikken (alleen optellen,
    // gezet door de pagina) en de kijkhoek omhoog/omlaag (radialen, + = omhoog, gezet door de pagina).
    this.invoer = { forward: 0, right: 0, yaw: 0, jump: false, sprint: false, sneak: false };
    this.kliks = 0;
    this.pitch = 0;
    this.invoerTicks = 0;   // telt de ticks waarin de speler zelf bewoog (toets of sprong); voor rampen als Rood licht, groen licht
    this.events = [];   // { type: 'schade' | 'dood' | 'herstel' | 'stap' | 'land' | 'stuiter' | 'hoofd', ... }, op te halen met takeEvents()
    this.stapAfstand = 0.6;   // voor voetstapgeluid: bij 1 klinkt een stap (zoals Minecraft elke ~1,67 blok)
    this.wasGround = false;
    // Onzichtbare muur (multiplayer, plan stap 3): { x0, x1, z0, z1, y1 } in blokken, of null. Botst als een blok,
    // ook bovenaan (y1); onder de map blijft de leegte.
    this.muur = null;
    this.resetHealth();
  }

  resetHealth() {
    this.health = this.maxHealth;
    this.dead = false;
    this.fallDistance = 0;
    this.hurtTicks = 0;        // nog onkwetsbaar
    this.air = PLAYER.maxAir;  // adem in ticks
    this.eyeInLiquid = false;
    this.drownTicks = 0;
    this.burning = 0;          // ticks nog in brand
    this.brandOorzaak = 'lava'; // wat de brand aanstak: de oorzaak die de brandschade meekrijgt
    this.sinceDamage = 1e9;    // ticks sinds de laatste schade
    // Ramp-modifiers terug naar gewoon (zie de constructor). Een respawn begint dus zonder Weerwolf-immuniteit.
    this.snelheid = 1;
    this.sprong = 1;
    this.rampImmuun = false;
    this.gravityShift = false;
    this.zachteLanding = false;
  }

  // Schade oplopen. cause: 'val', 'void', of later de naam van een ramp. Geeft de echte schade terug.
  damage(amount, cause) {
    if (this.dead || amount <= 0) return 0;
    // Weerwolf: geen schade door rampen of PvP, maar vallen, de leegte en de testtoets blijven werken.
    if (this.rampImmuun && cause !== 'val' && cause !== 'void' && cause !== 'test') return 0;
    if (this.hurtTicks > 0 && amount !== Infinity) return 0;   // void en atoombom (Infinity) doden altijd
    const taken = Math.min(this.health, amount);
    this.health -= taken;
    this.hurtTicks = PLAYER.invulnerable;
    this.sinceDamage = 0;
    this.events.push({ type: 'schade', amount: taken, cause, health: this.health });
    if (this.health <= 0) {
      this.dead = true;
      this.events.push({ type: 'dood', cause });
    }
    return taken;
  }

  // Ander maximum (Half leven): levens erboven gaan eraf, de hartjes in de HUD volgen.
  setMaxHealth(max) {
    this.maxHealth = max;
    if (this.health > max) this.health = max;
    this.events.push({ type: 'herstel', amount: 0, health: this.health });
  }

  heal(amount) {
    if (this.dead) return;
    const before = this.health;
    this.health = Math.min(this.maxHealth, this.health + amount);
    if (this.health !== before) this.events.push({ type: 'herstel', amount: this.health - before, health: this.health });
  }

  // Wegslingeren (explosies, later draken, stormloop, tornado): snelheid in blokken per tick erbij, zoals in Minecraft.
  // Met een plafond, en altijd een beetje omhoog: anders eet de wrijving op de grond (×0,55 per tick) de duw meteen op.
  knockback(x, y, z) {
    if (this.dead) return;
    const v = this.vel, max = PLAYER.maxKnock;
    v.x = Math.max(-max, Math.min(max, v.x + x));
    v.z = Math.max(-max, Math.min(max, v.z + z));
    const lift = Math.max(y, Math.min(0.35, Math.hypot(x, z) * 0.5));
    v.y = Math.min(max, Math.max(v.y, 0) + lift);
    this.onGround = false;
  }

  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  spawn([x, y, z]) {
    this.pos = { x, y: y + EPS, z };
    this.prev = { ...this.pos };
    this.vel = { x: 0, y: 0, z: 0 };
    this.onGround = false;
    this.sprinting = false;
    this.acc = 0;
    this.resetHealth();
  }

  // Verplaatsen zonder te herstellen (de server zette je terug, of teleporteren als toeschouwer).
  teleport(x, y, z) {
    this.pos = { x, y: y + EPS, z };
    this.prev = { ...this.pos };
    this.vel = { x: 0, y: 0, z: 0 };
    this.fallDistance = 0;
  }

  // Gravity Shift netjes beëindigen: de ramp zet de modus aan/uit. Hang je nog in de lucht, dan val je met een
  // begrensde snelheid en zonder valschade naar de grond tot je landt (zachteLanding); zo doodt het einde je niet.
  stopGravityShift() {
    if (!this.gravityShift) return;
    this.gravityShift = false;
    this.fallDistance = 0;
    this.zachteLanding = !this.dead && !this.onGround && !this.inLiquid && !this.onLadder;
  }

  // Stand tussen de laatste twee ticks, voor de camera.
  renderPos() {
    const t = Math.min(1, this.acc * PLAYER.tps);
    const { prev: a, pos: b } = this;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
  }

  // Alle vaste kaders (wereldcoördinaten) die het gebied [lo, hi] raken.
  boxesIn(x0, y0, z0, x1, y1, z1) {
    const out = [];
    for (let y = Math.floor(y0) - 1; y <= Math.floor(y1); y++)   // -1: hekken steken boven hun blok uit
      for (let z = Math.floor(z0); z <= Math.floor(z1); z++)
        for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
          const t = this.table[this.world.getBlock(x, y, z)];
          if (!t) continue;
          for (const b of t.boxes) {
            const bx = [x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5]];
            if (bx[3] > x0 && bx[0] < x1 && bx[4] > y0 && bx[1] < y1 && bx[5] > z0 && bx[2] < z1) out.push(Object.assign(bx, { tall: b.tall, bouncy: b.bouncy }));
          }
        }
    const m = this.muur;
    if (m) {
      // Vier wanden en een plafond: grote kaders net buiten het speelveld (tall: er valt niet op te stappen).
      const G = 1e4, wand = b => out.push(Object.assign(b, { tall: true, bouncy: false }));
      if (x0 < m.x0) wand([m.x0 - G, -G, -G, m.x0, G, G]);
      if (x1 > m.x1) wand([m.x1, -G, -G, m.x1 + G, G, G]);
      if (z0 < m.z0) wand([-G, -G, m.z0 - G, G, G, m.z0]);
      if (z1 > m.z1) wand([-G, -G, m.z1, G, G, m.z1 + G]);
      if (y1 > m.y1) wand([-G, m.y1, -G, G, m.y1 + G, G]);
    }
    return out;
  }

  aabb(p = this.pos) {
    const h = PLAYER.half;
    return [p.x - h, p.y, p.z - h, p.x + h, p.y + PLAYER.height, p.z + h];
  }

  // Zit de speler in een blok, dan naar de dichtstbijzijnde vrije plek: eerst omhoog (tot 3 blokken),
  // anders opzij of omlaag. Geeft true als de speler verplaatst is.
  unstick() {
    const free = p => !this.boxesIn(...this.aabb(p)).length;
    const p = this.pos;
    if (free(p)) return false;
    const tries = [];
    for (let d = 0.25; d <= 3; d += 0.25) tries.push([0, d, 0]);
    for (let d = 1; d <= 3; d++) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) tries.push([dx * d, 0, dz * d], [dx * d, 1, dz * d]);
    tries.push([0, -1, 0], [0, -2, 0]);
    for (const [dx, dy, dz] of tries) {
      const q = { x: p.x + dx, y: dy > 0 && dx === 0 && dz === 0 ? p.y + dy : Math.floor(p.y) + dy, z: p.z + dz };
      if (free(q)) {
        this.pos = q; this.prev = { ...q };
        this.vel.y = Math.max(0, this.vel.y);
        return true;
      }
    }
    return false;
  }

  // Verplaatst het kader stap voor stap per as (y, x, z) en stopt tegen kaders. Geeft de echte verplaatsing.
  sweep(box, dx, dy, dz) {
    const near = this.boxesIn(
      Math.min(box[0], box[0] + dx), Math.min(box[1], box[1] + dy), Math.min(box[2], box[2] + dz),
      Math.max(box[3], box[3] + dx), Math.max(box[4], box[4] + dy), Math.max(box[5], box[5] + dz));
    const b = box.slice();
    const clip = (axis, d) => {
      const o1 = (axis + 1) % 3, o2 = (axis + 2) % 3;
      for (const c of near) {
        if (c[o1 + 3] <= b[o1] + EPS || c[o1] >= b[o1 + 3] - EPS) continue;
        if (c[o2 + 3] <= b[o2] + EPS || c[o2] >= b[o2 + 3] - EPS) continue;
        if (d > 0 && c[axis] >= b[axis + 3] - EPS) d = Math.min(d, c[axis] - b[axis + 3]);
        else if (d < 0 && c[axis + 3] <= b[axis] + EPS) d = Math.max(d, c[axis + 3] - b[axis]);
      }
      b[axis] += d; b[axis + 3] += d;
      return d;
    };
    const ry = clip(1, dy), rx = clip(0, dx), rz = clip(2, dz);
    return { box: b, dx: rx, dy: ry, dz: rz };
  }

  // Staat het kader op slijm? Zoals Minecraft telt het blok onder het midden van de voeten; sta je met je
  // midden boven lucht (op de rand), dan telt wat je wél draagt.
  onBouncy(b) {
    const under = this.boxesIn(b[0] + EPS, b[1] - 0.01, b[2] + EPS, b[3] - EPS, b[1] + EPS, b[5] - EPS).filter(c => c[4] <= b[1] + 0.01);
    if (!under.some(c => c.bouncy)) return false;
    const mid = this.table[this.world.getBlock(Math.floor((b[0] + b[3]) / 2), Math.floor(b[1] - 0.2), Math.floor((b[2] + b[5]) / 2))];
    return !mid || !mid.boxes.length || mid.bouncy;
  }

  // Materiaal (key uit materials.js) van het blok waar de speler op staat, voor voetstapgeluid. Eerst direct onder het
  // midden, dan onder de hoeken (op een rand); de tweede laag is voor bovenop hekken en muren (1,5 hoog).
  matOnder() {
    const { x, y, z } = this.pos, h = 0.28;
    for (const yy of [Math.floor(y - 0.01), Math.floor(y - 0.51)])
      for (const [dx, dz] of HOEKEN) {
        const t = this.table[this.world.getBlock(Math.floor(x + dx * h), yy, Math.floor(z + dz * h))];
        if (t?.boxes.length) return t.mat;
      }
    return null;
  }

  // Vloeistof bij (x, y, z): 0 = droog, 1 = water, 2 = lava (3 = beide).
  // Een ladderblok is zelf geen vloeistof, maar bij Overstroming worden alleen luchtblokken water: de ladder blijft
  // staan terwijl het water eromheen staat. Zo'n ladder telt voor de speler als nat, anders zou je eronder droog
  // blijven en geen adem verliezen. Kijk daarvoor naar de buren horizontaal en erboven (NAT_BUREN).
  vloeistof(x, y, z) {
    let t = this.table[this.world.getBlock(x, y, z)];
    if (!t) return 0;
    if (t.liquid) return t.hot ? 2 : 1;
    if (!t.climb) return 0;
    let soort = 0;
    for (let i = 0; i < NAT_BUREN.length; i += 3) {
      t = this.table[this.world.getBlock(x + NAT_BUREN[i], y + NAT_BUREN[i + 1], z + NAT_BUREN[i + 2])];
      if (t?.liquid) soort |= t.hot ? 2 : 1;
    }
    return soort;
  }

  // Raakt het kader een blok met deze eigenschap?
  touches(key, grow = 0, lift = 0) {
    const [x0, y0, z0, x1, y1, z1] = this.aabb({ ...this.pos, y: this.pos.y + lift });
    for (let y = Math.floor(y0); y <= Math.floor(y1 - EPS); y++)
      for (let z = Math.floor(z0 - grow); z <= Math.floor(z1 + grow - EPS); z++)
        for (let x = Math.floor(x0 - grow); x <= Math.floor(x1 + grow - EPS); x++) {
          if (key === 'liquid') { if (this.vloeistof(x, y, z)) return true; }
          else if (key === 'hot') { if (this.vloeistof(x, y, z) & 2) return true; }
          else if (this.table[this.world.getBlock(x, y, z)]?.[key]) return true;
        }
    return false;
  }

  // input: { forward, right (-1..1), yaw, jump, sprint, sneak }. Geeft 'void' als de speler eruit valt.
  update(dt, input) {
    this.acc += Math.min(dt, 0.25);
    let event = null;
    while (this.acc >= 1 / PLAYER.tps) {
      this.acc -= 1 / PLAYER.tps;
      this.prev = { ...this.pos };
      event = this.tick(this.dead ? { yaw: input.yaw } : input) || event;
    }
    return event;
  }

  // Eén stukje beweging met opstappen. Opstappen: als we horizontaal ergens tegenaan lopen, proberen we het
  // een stukje hoger: omhoog, opzij en dan weer omlaag tot de beoogde hoogte (in de lucht) of tot we ergens op staan.
  // In de lucht mag dat ook (trap op sprintspringen), behalve bovenop hekken en muren. Muren van 2 blokken
  // blijven onhaalbaar: sprong 1,25 + opstap 0,6 < 2.
  moveStep(box, dx, dy, dz, grounded, nudged = false) {
    const r = this.sweep(box, dx, dy, dz);
    const blockedH = Math.abs(r.dx - dx) > EPS || Math.abs(r.dz - dz) > EPS;
    if (!blockedH) return { ...r, blockedH };
    const res = this.stepUp(box, r, dx, dy, dz, grounded);
    return res.blockedH && !nudged ? this.nudge(box, res, dx, dy, dz, grounded) : res;
  }

  // Hoeken: raak je een obstakel maar met een randje (≤ 0,35 blok), schuif dan opzij en probeer het opnieuw.
  nudge(box, best, dx, dy, dz, grounded) {
    const main = Math.abs(dx) >= Math.abs(dz) ? 0 : 2, side = 2 - main;
    const d = main === 0 ? dx : dz;
    const ahead = this.boxesIn(box[0] + Math.min(dx, 0), box[1] + 0.01, box[2] + Math.min(dz, 0), box[3] + Math.max(dx, 0), box[4] - 0.01, box[5] + Math.max(dz, 0));
    const progress = m => (main === 0 ? m.dx : m.dz) * Math.sign(d);
    let out = best;
    for (const c of ahead) {
      if (c[main + 3] > box[main] + EPS && c[main] < box[main + 3] - EPS) continue;   // al naast ons, niet vóór ons
      for (const shift of [c[side + 3] - box[side], c[side] - box[side + 3]]) {
        if (Math.abs(shift) > 0.35 || Math.abs(shift) < EPS) continue;
        const sh = shift + Math.sign(shift) * 0.001;
        const moved = this.sweep(box, side === 0 ? sh : 0, 0, side === 2 ? sh : 0);
        if (Math.abs((side === 0 ? moved.dx : moved.dz) - sh) > EPS) continue;
        const m = this.moveStep(moved.box, dx, dy, dz, grounded, true);
        if (progress(m) > progress(out) + 0.02)
          out = { ...m, dx: m.dx + moved.dx, dz: m.dz + moved.dz };
      }
    }
    return out;
  }

  stepUp(box, r, dx, dy, dz, grounded) {
    const blockedH = true;
    const up = this.sweep(box, 0, PLAYER.step, 0);
    const over = this.sweep(up.box, dx, 0, dz);
    const want = grounded ? -up.dy : dy - up.dy;
    const down = this.sweep(over.box, 0, want, 0);
    // In de lucht niet opstappen als je dan bovenop een hek of muur uitkomt (anders klim je erover).
    const b = down.box;
    const onTall = !grounded && this.boxesIn(b[0], b[1] - 0.01, b[2], b[3], b[1] + EPS, b[5]).some(c => c.tall && c[4] <= b[1] + 0.02);
    if (onTall || Math.hypot(over.dx, over.dz) <= Math.hypot(r.dx, r.dz) + EPS) return grounded || dy <= 0 ? { ...r, blockedH } : this.duck(box, r, dx, dy, dz);
    return {
      box: down.box, dx: over.dx, dy: up.dy + down.dy, dz: over.dz,
      blockedH: Math.abs(over.dx - dx) > EPS || Math.abs(over.dz - dz) > EPS,
      stepped: { landed: want < 0 && Math.abs(down.dy - want) > EPS },
    };
  }

  // Hoofd stoten in de lucht (plafondrand boven een trap): tot 0,5 lager onder de rand door schuiven.
  duck(box, r, dx, dy, dz) {
    const blocked = { ...r, blockedH: true };
    const low = this.sweep(box, 0, Math.min(dy, 0) - 0.5, 0);
    if (low.dy > -EPS) return blocked;
    const over = this.sweep(low.box, dx, 0, dz);
    if (Math.hypot(over.dx, over.dz) <= Math.hypot(r.dx, r.dz) + EPS) return blocked;
    // Zo hoog mogelijk blijven: weer omhoog tot de oorspronkelijke hoogte (of tot het plafond).
    const back = this.sweep(over.box, 0, box[1] + dy - over.box[1], 0);
    return { box: back.box, dx: over.dx, dy: low.dy + back.dy, dz: over.dz,
      blockedH: Math.abs(over.dx - dx) > EPS || Math.abs(over.dz - dz) > EPS };
  }

  tick({ forward = 0, right = 0, yaw = 0, jump = false, sprint = false, sneak = false }) {
    const inv = this.invoer;
    inv.forward = forward; inv.right = right; inv.yaw = yaw; inv.jump = jump; inv.sprint = sprint; inv.sneak = sneak;
    const v = this.vel;
    const zweef = this.gravityShift && !this.dead;   // Gravity Shift (alleen levende spelers)
    if (this.hoofdTeller > 0) this.hoofdTeller--;
    if (zweef) this.zachteLanding = false;
    // Is de wereld veranderd (ramp)? Dan zitten we misschien vast in een nieuw blok.
    if (this.world.version !== this.worldVersion) { this.worldVersion = this.world.version; this.unstick(); }
    this.inLiquid = this.touches('liquid');
    this.inLava = this.inLiquid && this.touches('hot');
    this.onLadder = this.touches('climb', 0.05);
    this.sneaking = sneak;
    if (forward || right || jump || sneak || (zweef && sprint)) this.invoerTicks++;
    // Sprinten alleen vooruit en niet tijdens sluipen; blijft aan tot je stopt. In Gravity Shift is shift/sprint de
    // stijgknop en wordt er niet gesprint (anders zou je tegelijk sneller én omhoog gaan).
    if (!zweef && sprint && forward > 0 && !sneak && !this.sprintenUit) this.sprinting = true;
    if (zweef || forward <= 0 || sneak || this.sprintenUit) this.sprinting = false;

    // Invoer in de kijkrichting, genormaliseerd.
    let mx = -Math.sin(yaw) * forward + Math.cos(yaw) * right;
    let mz = -Math.cos(yaw) * forward - Math.sin(yaw) * right;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    // In Gravity Shift is sluipen de stijgknop: niet horizontaal vertragen (en verderop ook geen randbeveiliging).
    if (sneak && !zweef) { mx *= PLAYER.sneak; mz *= PLAYER.sneak; }
    mx *= 0.98; mz *= 0.98;

    let accel, drag;
    if (this.inLava) { accel = 0.02; drag = 0.5; }   // lava is stroperiger dan water (Minecraft)
    else if (this.inLiquid) { accel = 0.02; drag = 0.8; }
    else if (this.onGround) {
      accel = this.sprinting ? PLAYER.sprint : PLAYER.walk; drag = PLAYER.friction;
      // Op slijm: gladder (Minecraft: versnelling × (0,6 / gladheid)³, demping = gladheid × 0,91).
      if (this.onBouncy(this.aabb())) { accel *= (0.6 / PLAYER.slimeSlip) ** 3; drag = PLAYER.slimeSlip * PLAYER.airDrag; }
    }
    else { accel = this.sprinting ? PLAYER.airSprint : PLAYER.air; drag = PLAYER.airDrag; }

    if (zweef) {
      // Gravity Shift: geen gewone sprong of zwaartekracht. Spatie (jump) duwt omlaag, sluipen (en shift/sprint, de
      // stijgknop in deze modus) duwt omhoog; zonder hoogte-invoer dempt de snelheid naar 0 en blijf je hangen.
      // Allebei tegelijk heft elkaar op (zweven). De snelheid is altijd begrensd, ook na wegslingeren.
      const op = sneak || sprint, neer = jump;
      if (op && !neer) v.y += PLAYER.gsOp * this.snelheid;
      else if (neer && !op) v.y -= PLAYER.gsNeer * this.snelheid;
      else {
        v.y *= PLAYER.gsZweefDemp;
        if (v.y > -0.002 && v.y < 0.002) v.y = 0;   // echt stil hangen (geen oneindig kleine drift)
      }
      if (v.y > PLAYER.gsMaxOp) v.y = PLAYER.gsMaxOp;
      else if (v.y < -PLAYER.gsMaxNeer) v.y = -PLAYER.gsMaxNeer;
    } else {
      // Op de grond altijd gewoon springen, ook als je kader net water raakt (rand van een vijver of fontein);
      // alleen zwevend in het water zwem je omhoog.
      if (jump && this.onGround && !this.springenUit) {
        v.y = PLAYER.jump * this.sprong;
        if (this.sprinting) { v.x += -Math.sin(yaw) * PLAYER.sprintJump; v.z += -Math.cos(yaw) * PLAYER.sprintJump; }
      }
      else if (jump && this.inLiquid) v.y += 0.04;
    }
    accel *= PLAYER.speedScale * this.snelheid;
    v.x += mx * accel;
    v.z += mz * accel;

    if (this.onLadder && !zweef) {
      v.x = Math.max(-0.15, Math.min(0.15, v.x));
      v.z = Math.max(-0.15, Math.min(0.15, v.z));
      v.y = Math.max(v.y, sneak ? 0 : -PLAYER.ladderFall);
      if (jump || (this.pushing && len > 0)) v.y = Math.max(v.y, PLAYER.climb);   // een gewone sprong blijft een sprong
      // Bovenaan de ladder (erboven geen ladder meer): nog één sprong om eroverheen/erop te komen.
      if (jump && v.y <= PLAYER.climb && !this.touches('climb', 0.05, 1)) v.y = PLAYER.jump * this.sprong;
    }

    // Bewegen in stukjes van hoogstens 0,25 blok, elk met een eigen opstap: met sprintspringen ga je
    // ~0,66 blok per tick en zou je anders in één keer twee halve treden (1 blok) moeten nemen.
    const box = this.aabb();
    const dx = v.x, dy = v.y, dz = v.z;
    this.wasGround = this.onGround;
    let grounded = (this.onGround || this.inLiquid) && dy <= 0;
    const parts = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25));
    let r = { box, dx: 0, dy: 0, dz: 0 }, stepped = null, blockedH = false;
    for (let i = 0; i < parts; i++) {
      const m = this.moveStep(r.box, dx / parts, dy / parts, dz / parts, grounded);
      if (dy < 0 && m.dy > dy / parts + EPS) grounded = true;   // geland: de rest van de tick telt als op de grond
      r = { box: m.box, dx: r.dx + m.dx, dy: r.dy + m.dy, dz: r.dz + m.dz };
      blockedH = m.blockedH;
      if (m.stepped) stepped = m.stepped;
      else if (Math.abs(m.dy - dy / parts) > EPS) stepped = null;   // daarna gewoon ergens op/tegen gekomen
    }

    // Sluipen: niet van een rand af lopen. In Gravity Shift is sluipen de stijgknop, dus daar niet.
    if (sneak && this.onGround && !this.inLiquid && !zweef) {
      const fall = (b) => this.boxesIn(b[0] + 0.05, b[1] - 0.6, b[2] + 0.05, b[3] - 0.05, b[1], b[5] - 0.05).length === 0;
      const tryX = [r.box[0], box[1], box[2], r.box[3], box[4], box[5]];
      if (fall(tryX)) { r.box[0] = box[0]; r.box[3] = box[3]; r.dx = 0; v.x = 0; }
      const tryZ = [r.box[0], box[1], r.box[2], r.box[3], box[4], r.box[5]];
      if (fall(tryZ)) { r.box[2] = box[2]; r.box[5] = box[5]; r.dz = 0; v.z = 0; }
    }

    this.pushing = blockedH;
    if (Math.abs(r.dx - dx) > EPS) v.x = 0;
    if (Math.abs(r.dz - dz) > EPS) v.z = 0;
    // Op de grond = er zit echt iets direct onder de voeten (en we gaan niet omhoog). Niet afleiden uit
    // 'de val werd ergens afgeremd': met opstappen en opgedeelde beweging kan dat ook midden in de lucht.
    const fb = r.box;
    const support = this.boxesIn(fb[0] + EPS, fb[1] - 0.01, fb[2] + EPS, fb[3] - EPS, fb[1] + EPS, fb[5] - EPS).some(c => c[4] <= fb[1] + 0.01);
    // Op slijm geland (niet sluipend): terugstuiteren met de valsnelheid van deze tick.
    const slimeLanding = support && dy < -PLAYER.bounceMin && this.onBouncy(fb);
    const bounced = slimeLanding && !sneak;
    if (bounced) { v.y = -dy; this.events.push({ type: 'stuiter', kracht: -dy }); }
    // Sluipend op slijm geland: niet stuiteren en meteen stilstaan, ook horizontaal (geen doorglijden).
    if (slimeLanding && sneak && !zweef) { v.x = 0; v.z = 0; }
    this.onGround = support && v.y <= 0;
    if (this.onGround) v.y = 0;
    // Lopen op slijm remt af (ook tijdens sluipen, anders glijd je door).
    if (this.onGround && this.onBouncy(fb)) { v.x *= PLAYER.slimeWalk; v.z *= PLAYER.slimeWalk; }
    else if (dy > 0 && r.dy < dy - EPS && !stepped) {   // hoofd gestoten
      if (dy > 0.1 && (!zweef || this.hoofdTeller === 0)) {
        this.events.push({ type: 'hoofd' });
        if (zweef) this.hoofdTeller = 8;   // niet elke paar ticks geluid tegen een plafond aan
      }
      v.y = 0;
    }

    // Demping en zwaartekracht na het bewegen, zoals in Minecraft.
    v.x *= drag; v.z *= drag;
    if (zweef) {
      // Gravity Shift: geen zwaartekracht (ook niet in water of lava); de hoogtesnelheid is hierboven al bijgewerkt.
    } else if (this.inLava) v.y = v.y * 0.5 - 0.02;
    else if (this.inLiquid) v.y = v.y * 0.8 - 0.02;
    else {
      v.y = (v.y - PLAYER.gravity) * PLAYER.vDrag;
      // Veilige landing na Gravity Shift: niet te snel vallen (valschade telt zolang niet mee, zie updateHealth).
      if (this.zachteLanding && v.y < -PLAYER.gsValSnelheid) v.y = -PLAYER.gsValSnelheid;
    }

    this.pos = { x: (r.box[0] + r.box[3]) / 2, y: r.box[1], z: (r.box[2] + r.box[5]) / 2 };
    // Voetstappen (geluid): afstand over de grond, of omhoog/omlaag langs een ladder.
    const stap = this.onGround && !this.inLiquid ? Math.hypot(r.dx, r.dz) : this.onLadder && !this.inLiquid ? Math.abs(r.dy) : 0;
    if (stap > 0 && !this.dead && (this.stapAfstand += stap * 0.6) >= 1) {
      this.stapAfstand %= 1;
      const mat = this.onGround ? this.matOnder() : 'ladder';
      if (mat) this.events.push({ type: 'stap', mat, sluip: this.sneaking, sprint: this.sprinting });
    }
    this.updateHealth(r.dy);
    if (bounced) this.fallDistance = 0;   // slijm vangt de val op: geen schade, ook niet bij de volgende landing
    return this.pos.y < PLAYER.voidY ? 'void' : null;
  }

  // Valschade, void en herstel; na het bewegen van een tick. fell = verticale verplaatsing deze tick.
  updateHealth(fell) {
    if (this.hurtTicks > 0) this.hurtTicks--;
    this.sinceDamage++;
    // Ladder en water vangen je val op (ook landen in water: geen schade). Tijdens het verspreiden telt een val
    // helemaal niet mee (valUit): je valt daar alleen van je spawnpunt naar de grond. In Gravity Shift (en tijdens
    // de veilige landing daarna) telt vallen niet mee: je zweeft en valt niet te pletter.
    if (this.onLadder || this.inLiquid || this.touches('liquid') || this.valUit || (this.gravityShift && !this.dead) || this.zachteLanding) this.fallDistance = 0;
    else if (fell < 0) this.fallDistance -= fell;
    if (this.onGround) {
      if (!this.wasGround && !this.dead) this.events.push({ type: 'land', val: this.fallDistance, mat: this.matOnder() });
      const dmg = Math.ceil((this.fallDistance - PLAYER.safeFall - 0.01) * PLAYER.fallDamage);
      if (dmg > 0) this.damage(dmg, 'val');
      this.fallDistance = 0;
    }
    // De veilige landing is klaar zodra je de grond, het water of een ladder raakt.
    if (this.zachteLanding && (this.onGround || this.inLiquid || this.onLadder)) this.zachteLanding = false;
    if (this.pos.y < PLAYER.voidY && !this.dead) this.damage(Infinity, 'void');
    // Water dat op deze kaart als de leegte werkt (bijv. de zee onder de Oil Rig): markers.doodWater is de
    // bovenste laag daarvan (mapcoördinaten). Alleen dat lage water doodt; water hoger op de kaart blijft zwemwater.
    const doodWater = this.world.header?.markers?.doodWater;
    if (doodWater !== undefined && this.inLiquid && !this.inLava && !this.dead && this.pos.y < doodWater + 1) {
      this.damage(Infinity, 'void');
    }
    this.updateBurn();
    this.updateAir();
  }

  // Lava: schade zolang je erin staat, en daarna nog een tijd in brand (elke seconde een half hartje). Water blust.
  updateBurn() {
    if (this.dead) { this.burning = 0; this.brandOorzaak = 'lava'; return; }
    if (this.inLava) {
      this.burning = PLAYER.burn;
      this.brandOorzaak = 'lava';
      this.damage(PLAYER.lava, 'lava');
    } else if (this.inLiquid) this.burning = 0;
    else if (this.burning > 0 && --this.burning % PLAYER.tps === 0) this.damage(PLAYER.burnDamage, this.brandOorzaak);
  }

  // In brand steken door iets anders dan lava (bijv. de Zonnevlam): minstens `ticks` ticks in brand, met die oorzaak.
  ontsteek(ticks, oorzaak) {
    if (this.dead) return;
    this.burning = Math.max(this.burning, ticks);
    this.brandOorzaak = oorzaak;
  }

  // Adem: met je hoofd onder water loopt de luchtbalk leeg, daarna elke seconde schade ('verdronken').
  updateAir() {
    const eyeY = this.pos.y + (this.sneaking ? PLAYER.sneakEye : PLAYER.eye);
    // Alleen water telt (in lava raak je geen adem kwijt); een ladder in water telt ook als water (zie vloeistof).
    this.eyeInLiquid = (this.vloeistof(Math.floor(this.pos.x), Math.floor(eyeY), Math.floor(this.pos.z)) & 1) !== 0;
    if (this.dead) return;
    if (!this.eyeInLiquid) {
      this.air = Math.min(PLAYER.maxAir, this.air + PLAYER.airRefill);
      this.drownTicks = 0;
    } else if (this.air > 0) this.air--;
    else if (++this.drownTicks >= PLAYER.tps) {
      this.drownTicks = 0;
      this.damage(PLAYER.drown, 'verdronken');
    }
  }
}
