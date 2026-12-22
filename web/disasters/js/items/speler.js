// Items op de eigen speler: snelheid, sprong, bescherming, lanceerplatform en boot. Zonder Three.js.
// koppel(player) wikkelt player.tick en player.damage van DEZE speler in; player.js zelf blijft zoals het is, en zonder
// items verandert er niets. De ramp-velden (snelheid, sprong, springenUit) worden alleen tijdens een tick aangepast en
// daarna teruggezet, zodat Hete aardappel, Weerwolf en Aan de grond ze gewoon kunnen blijven zetten.

import { ITEMS, EFFECT, LANCEER, GEEN_PANTSER, BRAND } from './gegevens.js';
import { PLAYER } from '../player.js';

export class SpelerItems {
  // meld(b): bericht naar de server (slijtage, boot stuk). opLanceer(): beeld en geluid.
  constructor({ meld = () => {}, opLanceer = () => {}, nu = () => performance.now() } = {}) {
    this.meld = meld; this.opLanceer = opLanceer; this.nu = nu;
    this.pads = []; this.player = null;
    this.leeg();
  }

  leeg() {
    this.eff = {}; this.pantser = {}; this.uit = new Set(); this.boot = 0; this.goudRest = 0; this.landVrij = false; this.padWacht = 0;
    this.aambeeldVrij = 0; this.bootLand = 0;
  }
  zetInv(m) {
    const nu = this.nu();
    this.eff = {};
    for (const [k, ms] of Object.entries(m.e || {})) this.eff[k] = nu + ms;
    this.pantser = m.p || {};
    this.uit = new Set(m.u);   // door een ramp uitgezet (logica.js, itemMag)
  }
  heeft(e) { return !this.uit.has(e) && (this.eff[e] || 0) > this.nu(); }
  zetBoot(ms) { this.boot = ms > 0 ? this.nu() + ms : 0; this.bootLand = 0; }
  get inBoot() { return this.boot > this.nu(); }
  draagt(plek, soort) { return !this.uit.has(soort) && this.pantser[plek]?.[0] === soort; }

  koppel(p) {
    if (this.player === p) return;
    this.player = p; p.items = this;   // rampen kunnen player.items?.heeft('melk') vragen
    const tick = p.tick.bind(p), damage = p.damage.bind(p);
    p.tick = inv => this.tick(p, inv, tick);
    p.damage = (n, oorzaak) => {
      if (p.dead || !(n > 0) || (p.rampImmuun && !['val', 'void', 'test'].includes(oorzaak)) || (p.hurtTicks > 0 && n !== Infinity)) return damage(n, oorzaak);
      const over = this.schade(n, oorzaak);
      return over > 0 ? damage(over, oorzaak) : 0;
    };
  }

  // Hoeveel schade er overblijft. Meldt slijtage aan de server en telt die hier alvast mee.
  schade(n, oorzaak) {
    const helm = this.pantser.hoofd, voet = this.pantser.voeten;
    if (oorzaak === 'aambeeld' && this.nu() < this.aambeeldVrij) return 0;
    if (helm?.[0] === 'veiligheidshelm' && helm[1] > 0) {
      if (oorzaak === 'zuurregen') { this.slijt('hoofd', EFFECT.zuurSlijt); return 0; }
      if (oorzaak === 'aambeeld') { this.slijt('hoofd', helm[1]); this.aambeeldVrij = this.nu() + 500; return 0; }   // één extra leven
    }
    if (n === Infinity) return n;
    if ((BRAND.has(oorzaak) && this.heeft('vuurvast')) || (oorzaak === 'wither' && this.heeft('melk'))) return 0;
    if (oorzaak === 'val' && this.draagt('voeten', 'veerlaarzen') && voet[1] > 0) { this.slijt('voeten', 1); return Math.floor(n * EFFECT.val); }
    if (GEEN_PANTSER.has(oorzaak)) return n;
    let deel = 0;
    for (const k in this.pantser) deel += ITEMS[this.pantser[k]?.[0]]?.goud || 0;
    if (!deel) return n;
    // Schade gaat per half hartje: wat er te weinig af ging, telt mee bij de volgende klap.
    const af = n * deel + this.goudRest, heel = Math.min(n - 1, Math.floor(af + 1e-9));
    this.goudRest = Math.min(1, af - heel);
    return n - heel;
  }
  slijt(plek, n) {
    const i = this.pantser[plek];
    i[1] -= n;
    if (i[1] <= 0) this.pantser[plek] = null;
    this.meld({ a: 'slijt', p: plek, n });
  }

  tick(p, inv, echt) {
    if (p.dead) { this.landVrij = false; return echt(inv); }
    if (this.padWacht > 0) this.padWacht--;
    if (this.inBoot && !p.gravityShift) return this.vaar(p, inv);
    if (p.onGround && !p.gravityShift && !this.padWacht && this.pads.length && !this.uit.has('lanceer')) {
      const pad = this.pads.find(q => Math.abs(q[2] - p.pos.y) < 0.3 && Math.abs(q[1] - p.pos.x) < LANCEER.straal && Math.abs(q[3] - p.pos.z) < LANCEER.straal);
      if (pad) {
        p.vel.y = LANCEER.omhoog; p.onGround = false;
        this.landVrij = true; this.padWacht = Math.round(LANCEER.wacht * PLAYER.tps);
        this.opLanceer(pad);
        inv = { ...inv, jump: false };
      }
    }
    if (this.heeft('vuurvast') && !p.inLava) p.burning = 0;
    const { snelheid, sprong, springenUit } = p;
    if (this.heeft('snelheid')) p.snelheid = Math.max(snelheid, Math.min(EFFECT.maxSnelheid, snelheid * EFFECT.snelheid));
    if (p.inLiquid && !p.inLava && this.draagt('voeten', 'flippers')) p.snelheid *= EFFECT.zwem;
    if (this.heeft('sprong')) { p.sprong = Math.max(sprong, Math.min(EFFECT.maxSprong, sprong * EFFECT.sprong)); p.springenUit = false; }
    const uit = echt(inv);
    p.snelheid = snelheid; p.sprong = sprong; p.springenUit = springenUit;
    if (this.landVrij) { p.fallDistance = 0; if (p.onGround || p.inLiquid || p.onLadder) this.landVrij = false; }
    return uit;
  }

  // Varen: op het wateroppervlak, sneller dan zwemmen en zonder nat te worden. Hard ergens tegenaan, te lang op het droge
  // of sluipen = de boot is weg. Uit de lucht vallen in een boot doet geen pijn (Hypixel).
  vaar(p, { forward = 0, right = 0, yaw = 0, jump = false, sneak = false }) {
    Object.assign(p.invoer, { forward, right, yaw, jump, sneak, sprint: false });
    if (forward || right || jump || sneak) p.invoerTicks++;
    if (p.world.version !== p.worldVersion) { p.worldVersion = p.world.version; p.unstick(); }
    const v = p.vel, stuk = () => { this.boot = 0; this.meld({ a: 'boot' }); };
    let mx = -Math.sin(yaw) * forward + Math.cos(yaw) * right * 0.4, mz = -Math.cos(yaw) * forward - Math.sin(yaw) * right * 0.4;
    const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
    v.x = v.x * 0.9 + mx * EFFECT.bootSnelheid * 0.1; v.z = v.z * 0.9 + mz * EFFECT.bootSnelheid * 0.1;
    // Het wateroppervlak onder of net boven de boot.
    const x = Math.floor(p.pos.x), z = Math.floor(p.pos.z);
    let vlak = null;
    for (let y = Math.floor(p.pos.y) + 2; y >= Math.floor(p.pos.y) - 1; y--) if (p.vloeistof(x, y, z) === 1) { vlak = y + 1.02; break; }
    if (vlak !== null) { v.y = Math.max(-0.5, Math.min(0.25, vlak - p.pos.y)); this.bootLand = 0; }
    else { v.y = (Math.min(v.y, 0.2) - PLAYER.gravity) * PLAYER.vDrag; this.bootLand++; }
    const snel = Math.hypot(v.x, v.z), r = p.sweep(p.aabb(), v.x, v.y, v.z);
    const kwijt = snel - Math.hypot(r.dx, r.dz);
    p.pos = { x: (r.box[0] + r.box[3]) / 2, y: r.box[1], z: (r.box[2] + r.box[5]) / 2 };
    if (Math.abs(r.dx - v.x) > 1e-4) v.x = 0;
    if (Math.abs(r.dz - v.z) > 1e-4) v.z = 0;
    if (Math.abs(r.dy - v.y) > 1e-4) v.y = 0;
    p.inLiquid = p.inLava = p.onLadder = p.sprinting = false; p.sneaking = false; p.onGround = p.wasGround = false; p.fallDistance = 0;
    p.updateHealth(0);
    if (kwijt > EFFECT.bootStuk || this.bootLand > EFFECT.bootLand * PLAYER.tps || sneak) stuk();
    return p.pos.y < PLAYER.voidY ? 'void' : null;
  }
}
