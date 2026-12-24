// Lampen die we zelf in de kaarten hangen (scripts/disasters/lampen.js). lamp('kroon') of lamp('wandlamp:n') geeft
// een paletregel [materiaal, kleur, vorm, texture]. Vormen: web/disasters/js/siervormen.js, texturen: atlas.js,
// lichtkleur en sterkte: light.js. Alles behalve de drie hele blokken is een sierblok: geen botsing, geen dak, en het
// valt weg als het plafond of de muur waar het aan hangt verdwijnt.
const LICHT = 20, SIERLICHT = 26, WIT = 0xffffff;
const RICHTINGEN = 'nesw';

function lamp(naam) {
  // Achter een lamp die aan het plafond hangt mag :hx, :hz of :hxz: een half blok opgeschoven (siervormen.js, schuifVan).
  const half = /^(kroon|hanglamp|hanglantaarn|zielenlantaarn|kooilamp|tl:[xz])(:h(?:x|z|xz))$/.exec(naam);
  if (half) { const [m, kleur, vorm, tex] = lamp(half[1]); return [m, kleur, vorm + half[2], tex]; }
  const [soort, ...rest] = naam.split(':');
  if (rest.length > (/^(tl|fakkel|wandlamp|kooilamp)$/.test(soort) ? 1 : 0)) throw new Error(`'${naam}': te veel delen`);
  const sier = (vorm, tex, kleur = WIT) => [SIERLICHT, kleur, vorm, tex];
  const uit = (lijst, v) => { if (!lijst.includes(v) || !v) throw new Error(`'${naam}': kies ${[...lijst].join(', ')}`); return v; };
  switch (soort) {
    // Hele blokken in plafond, muur of vloer
    case 'plafondlamp': return [LICHT, 0xfff0c8, 'vol', 'licht'];
    case 'gloeisteen': return [LICHT, 0xf2d48a, 'vol', 'licht'];
    case 'zeelantaarn': return [LICHT, 0xd6ece4, 'vol', 'licht'];
    // Aan het plafond
    case 'hanglantaarn': return sier('lantaarn:hang', 'lantaarn');
    case 'zielenlantaarn': return sier('lantaarn:hang', 'lantaarn_blauw');
    case 'kroon': case 'hanglamp': return sier(soort, soort);
    case 'tl': return sier(`tl:${uit(['x', 'z'], rest[0])}`, 'tl');
    // Op de grond of op een hek/muurtje
    case 'lantaarn': return sier('lantaarn:staand', 'lantaarn');
    case 'fakkel': return rest[0] ? sier(`fakkel:${uit([...RICHTINGEN], rest[0])}`, 'fakkel_muur') : sier('fakkel:staand', 'fakkel');
    // Aan de muur: de richting is de kant waar de lamp heen wijst (van de muur af)
    case 'wandlamp': return sier(`wandlamp:${uit([...RICHTINGEN], rest[0])}`, 'wandlamp');
    // kooilamp hangt aan het plafond, kooilamp:<richting> aan de muur
    case 'kooilamp': return sier(`kooilamp:${rest[0] ? uit([...RICHTINGEN], rest[0]) : 'hang'}`, 'kooilamp', 0xfff4e0);
    default: throw new Error(`onbekende lamp '${naam}'`);
  }
}

module.exports = { lamp, LICHT, SIERLICHT };
