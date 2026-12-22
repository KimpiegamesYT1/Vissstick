// Aambeeldregen (Anvil Rain), zoals bij Hypixel: "Anvils will start falling from the sky! ... Hit players are killed
// unless they are wearing a hard hat. Anvils will also break the blocks they land on except if they are material
// blocks (e.g. iron, quartz, hardened clay, etc.). Anvil Rain is a persistent disaster". Blijft tot het einde van het potje.
// Doodsberichten (Hypixel): "forgot an umbrella for Anvil Rain" / "thought the Anvil Rain was actual rain" /
// "was pancaked by Anvil Rain".
//
// Keuzes:
// - Om de 4-8 ticks (0,2-0,4 s) valt er één aambeeld, ergens willekeurig boven een kolom waar iets staat; hooguit
//   `max` tegelijk. Vallen zoals TNT-regen (zwaartekracht 0,04, demping 0,98); in water zakt hij langzaam.
// - Raakt een aambeeld de speler (overlap met de speler, ook tussen twee ticks door): meteen dood (player.damage(Infinity)).
//   TODO Hard Hat (powerup): met helm overleeft hij de treffer (komt met de powerups).
// - Landt het op een breekbaar blok, dan slaat het een klein kratervlak: het landingblok plus 2-3 buren en de blokken
//   direct eronder, in een halve bol met straal ±1,5 (alleen hetzelfde niveau en één laag eronder, nooit omhoog),
//   samen ±4-7 blokken en hard begrensd op 7. Planten boven weggehaalde blokken gaan mee. Materiaalblokken breken niet:
//   sterkte >= `materiaal` (klei/terracotta 4, kwarts 5, metaal 6) of onbreekbaar (Infinity). Steen en baksteen (3) en
//   alles zwakkers breken dus wel. Water breekt niet maar remt. Valt hij de kaart uit (y < -20), dan is hij weg. Hij
//   landt altijd op het eerste vaste blok onder zich (ook in een gat/overhang en bij de hoogste valsnelheid); zit hij al
//   in een blok, dan gaat hij naar de bovenkant. Nooit dieper dan één laag onder de landing en geen gang door de kaart.
// - Een aambeeld dat landt, verdwijnt (het palet van de kaart heeft geen aambeeld-blok dat we mogen neerzetten, en een
//   stapel liggende aambeelden zou de kaart dichtstoppen en de hit-detectie ingewikkeld maken).
//
// Wat draait waar (plan-rampen-server.md):
// - Server-deel (server/aambeeldregen.js): waar en wanneer een aambeeld valt, de val zelf, het landen en het blok breken.
//   Per aambeeld gaat er één bericht heen bij het begin (plek, draai) en één als hij weg is (met wat er brak).
// - Dit browser-deel rekent de val na met dezelfde val() (voor het beeld en voor de treffer op de eigen speler: de schade
//   blijft hier), tekent via js/aambeelden.js (één InstancedMesh, vloeiend tussen de ticks) en doet plons en kruimels.
//   Landt het aambeeld hier eerder dan op de server, dan wacht het op de plek tot het bericht komt.

import { Aambeelden } from '../aambeelden.js';
import { AAMBEELDREGEN, maakTabellen, val, maakServer } from './server/aambeeldregen.js';

export { AAMBEELDREGEN };

export function aambeeldregen() {
  return {
    id: 'aambeeldregen',
    naam: 'Aambeeldregen',
    soort: 'secundair',   // Hypixel: "persistent", tot het einde van het potje
    kleur: 'rood',
    tekst: 'Aambeelden vallen uit de lucht! Zoek dekking!',

    server: maakServer(),

    start(ctx, s) {
      s.tab = maakTabellen(ctx.world);
      s.lijst = [];
      s.t = 0;
      const group = ctx.effecten?.group;
      s.beeld = group ? new Aambeelden(group, s.lijst, ctx.tps || 20) : null;
    },

    ontvang(ctx, s, m) {
      if (m.a) for (const [nr, x, y, z, draai, vy] of m.a) {
        if (s.lijst.some(t => t.nr === nr)) continue;
        s.lijst.push({ nr, x, y, z, px: x, py: y, pz: z, vy, draai: !!draai });
      }
      if (m.w) for (const [nr, bx, by, bz, soort] of m.w) {
        const i = s.lijst.findIndex(t => t.nr === nr);
        if (i >= 0) s.lijst.splice(i, 1);   // zelfde array: het beeld houdt hem vast
        if (soort === 1) ctx.effecten?.kruimels(bx, by, bz, 3);
        else if (soort === 0) ctx.effecten?.kruimels(bx, by, bz, AAMBEELDREGEN.kruimels);
        if (soort !== 1) {   // zware klap: stofring en een korte dreun
          ctx.effecten?.klank?.los('aambeeld', bx + 0.5, by + 1, bz + 0.5);
          ctx.effecten?.stofring?.(bx + 0.5, by + 1, bz + 0.5, 2.6, 10);
          ctx.effecten?.ring?.(bx + 0.5, by + 1.1, bz + 0.5, 4.5, 0.45, 0xe8e2d8, 0.85);
          ctx.effecten?.sintelregen?.(bx + 0.5, by + 1.2, bz + 0.5, 10, 7, 0xffb020);
          ctx.effecten?.trilling?.(bx + 0.5, by + 1, bz + 0.5, 14, 0.4);
        }
      }
    },

    tick(ctx, s) {
      const A = AAMBEELDREGEN, p = ctx.player();
      for (let i = s.lijst.length - 1; i >= 0; i--) {
        const t = s.lijst[i];
        if (t.geland) { t.px = t.x; t.py = t.y; t.pz = t.z; continue; }   // wacht op het bericht van de server
        val(t, ctx.world, s.tab);
        // Luchtspoor achter een vallend aambeeld, zodat je hem ziet aankomen.
        if (s.t++ % 2 === 0) ctx.effecten?.decoVonk?.(t.x + (Math.random() - 0.5) * 0.6, t.y + 1.4, t.z + (Math.random() - 0.5) * 0.6, 0, 1.5, 0, 0.35, 0.16, 0xd8d8de);
        if (t.plons) ctx.effecten?.spetters(t.x, t.y + 0.5, t.z, 14);   // plons

        // Treffer: de speler zit tussen de oude en de nieuwe hoogte van het aambeeld (en ervoor 1 hoog).
        // Hooguit één treffer per aambeeld: anders blijft een aambeeld die langs je blijft hangen elke tick schade doen.
        const ny = t.ny;
        if (!t.geraakt && p && !p.dead && Math.abs(p.pos.x - t.x) < A.breed + 0.3 && Math.abs(p.pos.z - t.z) < A.breed + 0.3
          && p.pos.y < Math.max(t.py, ny) + A.hoog && p.pos.y + 1.8 > Math.min(t.py, ny)) {
          t.geraakt = true;
          p.damage(Infinity, 'aambeeld');
        }

        if (t.ly >= 0) { t.y = t.ly + t.lh; t.geland = true; }
        else t.y = ny;
        if (!(t.y >= -20)) s.lijst.splice(i, 1);   // onder de kaart (of een kapotte y): weg
      }
      s.beeld?.nieuweTick();
    },

    stop(ctx, s) {
      s.lijst.length = 0;
      s.beeld?.weg();
      s.beeld = null;
    },
  };
}
