/**
 * Stats Card - de spelerkaart van de /stats pagina als afbeelding, voor /stats in Discord.
 * Alles is zelf getekende SVG (geen emoji's, die ontbreken vaak in de serverfonts); sharp maakt er een PNG van.
 */

const sharp = require('sharp');

const WIDTH = 760;
const PAD = 24;
const INNER = WIDTH - PAD * 2;
const SCALE = 2; // scherp op telefoons en bij inzoomen
const FONT = "'DejaVu Sans', 'Noto Sans', Arial, sans-serif";

// Zelfde kleuren als web/stats.html
const C = {
  panel: '#16181b', side: '#1b1d21', field: '#111315', raise: '#262a2f', line: '#2b2e33',
  text: '#eceae6', muted: '#8d9299', gold: '#f2c14e', silver: '#c9d1db', bronze: '#d68a52',
  green: '#4cd47b', red: '#ef5b4c'
};

const GAMES = {
  rocket: { name: 'Rocket', color: '#7c8cff' },
  blackjack: { name: 'Blackjack', color: '#3fcf7f' },
  roulette: { name: 'Roulette', color: '#ef5b4c' },
  sterrenrad: { name: 'Sterrenrad', color: '#b98cff' },
  routegok: { name: 'Routegok', color: '#3fc6b0' },
  wieisjson: { name: 'Wie is JSON', color: '#1fb5a8' },
  wapentekenen: { name: 'Wapentekenen', color: '#ff7a59' },
  slots: { name: 'Slots', color: '#ffb347' },
  plinko: { name: 'Plinko', color: '#ff5fa2' },
  mines: { name: 'Mines', color: '#5ec8ff' },
  freecell: { name: "Baker's Game", color: '#e7c56a' },
  bets: { name: 'Weddenschappen', color: '#c49bff' }
};

// Iconen op een 24x24 raster, getekend als lijnen
const ICONS = {
  up: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  down: '<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',
  coins: '<ellipse cx="9" cy="7" rx="6" ry="2.6"/><path d="M3 7v4c0 1.4 2.7 2.6 6 2.6s6-1.2 6-2.6V7"/><path d="M9 13.6v3.8c0 1.4 2.7 2.6 6 2.6s6-1.2 6-2.6v-4c0-1.4-2.7-2.6-6-2.6"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 8.5h.01M15.5 15.5h.01M12 12h.01M15.5 8.5h.01M8.5 15.5h.01" stroke-width="2.8"/>',
  crown: '<path d="M3 8l4.5 4L12 4.5 16.5 12 21 8l-2 11H5z"/><path d="M5.5 15.5h13"/>'
};

const nf = new Intl.NumberFormat('nl-NL');
const fmt = n => nf.format(Math.round(n || 0));
const signed = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n))}`;
const tone = (n, neutral = C.text) => (n > 0 ? C.green : n < 0 ? C.red : neutral);
const fmtMult = m => `${Number(m).toLocaleString('nl-NL', { maximumFractionDigits: 2, minimumFractionDigits: m < 10 ? 2 : 0 })}×`;

function esc(value) {
  return String(value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff￾￿]/gu, '') // niet toegestaan in XML
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function truncate(value, max) {
  const chars = Array.from(String(value));
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : chars.join('');
}

function text(x, y, value, { size = 13, color = C.text, weight = 400, anchor = 'start', spacing = 0 } = {}) {
  return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}" letter-spacing="${spacing}">${esc(value)}</text>`;
}

function rect(x, y, w, h, r, fill, extra = '') {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${extra}/>`;
}

function icon(name, x, y, size, color, opacity = 1) {
  return `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}">${ICONS[name]}</g>`;
}

function heading(y, title) {
  return text(PAD, y, title.toUpperCase(), { size: 11, color: C.muted, weight: 700, spacing: 1.4 });
}

// Medaille met lint, plaatsnummer en eventueel het aantal; geeft de gebruikte breedte terug
function medal(x, y, position, count) {
  const c = [C.gold, C.silver, C.bronze][position - 1];
  let out = `<g transform="translate(${x} ${y}) scale(1.1)"><path d="M3 0h3.2l1.8 5-2 2.6zM11 0H7.8L6 5l2 2.6z" fill="${c}" opacity=".55"/>`
    + `<circle cx="7" cy="11.5" r="5.6" fill="${c}"/><circle cx="7" cy="11.5" r="4" fill="none" stroke="#000" stroke-opacity=".22"/>`
    + `<text x="7" y="14" text-anchor="middle" font-family="${FONT}" font-size="6.5" font-weight="700" fill="#000" fill-opacity=".6">${position}</text></g>`;
  if (count > 1) out += text(x + 19, y + 18, count, { size: 12, color: C.muted, weight: 700 });
  return { svg: out, width: count > 1 ? 19 + String(count).length * 9 + 6 : 22 };
}

function ago(ms) {
  if (!ms) return 'nooit';
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'zojuist';
  if (s < 3600) return `${Math.floor(s / 60)} min geleden`;
  if (s < 86400) return `${Math.floor(s / 3600)} uur geleden`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'gisteren' : `${d} dagen geleden`;
}

function header(p, ranks, avatarData) {
  const parts = [
    rect(0, 0, WIDTH, 128, 0, C.panel),
    rect(0, 0, WIDTH, 128, 0, 'url(#glow)'),
    rect(0, 0, WIDTH, 128, 0, 'url(#dots)'),
    rect(0, 127, WIDTH, 1, 0, C.line)
  ];

  const cx = PAD + 38, cy = 64;
  if (avatarData) {
    parts.push(`<image x="${cx - 36}" y="${cy - 36}" width="72" height="72" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatar)" href="${avatarData}"/>`);
  } else {
    parts.push(`<circle cx="${cx}" cy="${cy}" r="36" fill="${C.raise}"/>`,
      text(cx, cy + 10, (Array.from(p.name)[0] || '?').toUpperCase(), { size: 28, color: C.muted, weight: 700, anchor: 'middle' }));
  }
  parts.push(`<circle cx="${cx}" cy="${cy}" r="37.5" fill="none" stroke="${C.gold}" stroke-width="3"/>`);

  const x = PAD + 96;
  parts.push(text(x, 56, truncate(p.name, 20), { size: 24, weight: 700 }));
  parts.push(text(x, 79, `#${ranks.balance} op saldo · #${ranks.net} op winst`, { size: 13, color: C.muted }));
  parts.push(text(x, 98, `Laatst actief ${ago(p.lastPlayed)}`, { size: 12, color: C.muted }));

  let mx = x;
  [p.medals.gold, p.medals.silver, p.medals.bronze].forEach((count, i) => {
    if (!count) return;
    const m = medal(mx, 104, i + 1, count);
    parts.push(m.svg);
    mx += m.width + 4;
  });

  parts.push(text(WIDTH - PAD, 50, 'SALDO', { size: 11, color: C.muted, weight: 700, anchor: 'end', spacing: 1.4 }));
  parts.push(text(WIDTH - PAD, 82, `${fmt(p.balance)} pt`, { size: 26, color: C.gold, weight: 700, anchor: 'end' }));
  return parts.join('');
}

function tiles(p, y) {
  const items = [
    ['Netto winst', signed(p.net), tone(p.net), p.net < 0 ? 'down' : 'up', tone(p.net, C.muted)],
    ['Ingezet', fmt(p.wagered), C.text, 'coins', C.gold],
    ['Rondes', fmt(p.played), C.text, 'dice', '#7c8cff'],
    ['Grootste winst', p.biggest.amount ? `+${fmt(p.biggest.amount)}` : '–', p.biggest.amount ? C.green : C.text, 'crown', C.gold]
  ];
  const w = (INNER - 30) / 4;
  return items.map(([label, value, color, iconName, iconColor], i) => {
    const x = PAD + i * (w + 10);
    return rect(x, y, w, 68, 12, C.field, `stroke="${C.line}"`)
      + icon(iconName, x + w - 30, y + 10, 18, iconColor, 0.8)
      + text(x + 12, y + 23, label, { size: 11, color: C.muted, weight: 700 })
      + text(x + 12, y + 51, value, { size: 18, color, weight: 700 });
  }).join('');
}

// Balken vanaf de middenlijn: rechts winst, links verlies
function chart(entries, y) {
  const max = Math.max(1, ...entries.map(([, g]) => Math.abs(g.net)));
  const trackX = PAD + 136, trackW = INNER - 136 - 100;
  const mid = trackX + trackW / 2;
  const parts = [rect(mid - 0.5, y - 3, 1, entries.length * 23 - 1, 0, '#44474d')];

  entries.forEach(([key, g], i) => {
    const top = y + i * 23;
    parts.push(rect(PAD, top + 4, 7, 7, 3.5, GAMES[key].color));
    parts.push(text(PAD + 14, top + 12, GAMES[key].name, { size: 12, weight: 700 }));
    if (g.net) {
      const w = Math.max(3, (Math.abs(g.net) / max) * (trackW / 2));
      parts.push(rect(g.net > 0 ? mid : mid - w, top + 1, w, 13, 3, g.net > 0 ? 'url(#win)' : 'url(#loss)'));
    }
    parts.push(text(WIDTH - PAD, top + 12, signed(g.net), { size: 12, color: tone(g.net), weight: 700, anchor: 'end' }));
  });

  return { svg: parts.join(''), height: entries.length * 23 };
}

function gameCard(key, g) {
  const rows = [['Rondes', fmt(g.played)], ['Ingezet', fmt(g.bet)], ['Uitbetaald', fmt(g.payout)]];
  if (g.biggest) rows.push(['Grootste winst', `+${fmt(g.biggest)}`]);
  if (g.bestMult) rows.push(['Beste multiplier', fmtMult(g.bestMult)]);
  if (g.blackjacks) rows.push(['Blackjacks', fmt(g.blackjacks)]);
  if (g.bestStreak) rows.push(['Beste reeks', `${g.bestStreak}× op rij`]);
  if (g.fevers) rows.push(['Fevers', fmt(g.fevers)]);
  if (g.freeSpins) rows.push(['Free spins', fmt(g.freeSpins)]);
  if (g.bestTimeMs) rows.push([key === 'freecell' ? 'Snelste potje' : 'Snelst gevonden', `${(g.bestTimeMs / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} s`]);
  if (g.bestMoves) rows.push(['Beste zetten', fmt(g.bestMoves)]);
  if (g.apples) rows.push(['Appelmannen', fmt(g.apples)]);
  if (g.comets) rows.push(['Kometen', fmt(g.comets)]);

  let bar = null;
  if (g.wins !== undefined && g.played) {
    rows.unshift(['Gewonnen', `${fmt(g.wins)} (${Math.round((g.wins / g.played) * 100)}%)`]);
    bar = { wins: g.wins / g.played, pushes: (g.pushes || 0) / g.played };
  }
  return { title: GAMES[key].name, color: GAMES[key].color, net: g.net, rows, bar };
}

function extraCards(p) {
  const ex = p.extras;
  const cards = [];
  const add = (title, color, rows) => cards.push({ title, color, rows });
  if (ex.spin) add('Daily spin', C.gold, [['Spins', fmt(ex.spin.spins)], ['Gewonnen', `+${fmt(ex.spin.won)}`], ['Beste spin', `+${fmt(ex.spin.best)}`]]);
  if (ex.afwas) add('Afwassen', '#5ec8ff', [['Borden schoon', fmt(ex.afwas.plates)], ['Afgekeurd', fmt(ex.afwas.rejected)], ['Verdiend', `+${fmt(ex.afwas.earned)}`]]);
  if (ex.fuik) add('Fuiken', '#3fbf9f', [['Opgehaald', fmt(ex.fuik.hauls)], ['Vissen', fmt(ex.fuik.fish)], ['Weggezwommen', fmt(ex.fuik.escaped)], ['Verdiend', `+${fmt(ex.fuik.earned)}`]]);
  if (ex.snackmaster) add('Snackmaster', '#ff9f43', [['Klanten', fmt(ex.snackmaster.customers)], ['Snacks', fmt(ex.snackmaster.snacks)], ['Verbrand', fmt(ex.snackmaster.burnt)], ['Verdiend', `+${fmt(ex.snackmaster.earned)}`]]);
  if (ex.quiz) add('Dagelijkse quiz', '#c49bff', [['Goed', `${fmt(ex.quiz.correct)} / ${fmt(ex.quiz.total)}`], ['Score', `${Math.round((ex.quiz.correct / ex.quiz.total) * 100)}%`]]);
  const { gold, silver, bronze } = p.medals;
  if (gold || silver || bronze) add('Maandtitels', C.gold, [['Eerste plek', fmt(gold)], ['Tweede plek', fmt(silver)], ['Derde plek', fmt(bronze)]]);
  return cards;
}

const cardHeight = card => 38 + (card.bar ? 14 : 0) + card.rows.length * 18 + 4;

// Raster van drie kolommen; kaarten in dezelfde rij zijn even hoog
function grid(cards, y) {
  const w = (INNER - 20) / 3;
  const parts = [];
  let top = y;
  for (let start = 0; start < cards.length; start += 3) {
    const row = cards.slice(start, start + 3);
    const h = Math.max(...row.map(cardHeight));
    row.forEach((card, i) => {
      const x = PAD + i * (w + 10);
      const id = `card${start + i}`;
      parts.push(`<clipPath id="${id}">${rect(x, top, w, h, 12, '#fff')}</clipPath>`);
      parts.push(rect(x, top, w, h, 12, C.field, `stroke="${C.line}"`));
      parts.push(`<rect x="${x}" y="${top}" width="${w}" height="3" fill="${card.color}" clip-path="url(#${id})"/>`);
      parts.push(text(x + 12, top + 24, card.title, { size: 13, weight: 700 }));
      if (card.net !== undefined) parts.push(text(x + w - 12, top + 24, signed(card.net), { size: 11, color: tone(card.net), weight: 700, anchor: 'end' }));

      let rowY = top + 48;
      if (card.bar) {
        const barW = w - 24, wins = barW * card.bar.wins;
        parts.push(`<clipPath id="${id}bar">${rect(x + 12, top + 34, barW, 6, 3, '#fff')}</clipPath>`);
        parts.push(`<g clip-path="url(#${id}bar)">${rect(x + 12, top + 34, barW, 6, 0, '#5c2b28')}`
          + `${rect(x + 12, top + 34, wins, 6, 0, C.green)}${rect(x + 12 + wins, top + 34, barW * card.bar.pushes, 6, 0, C.muted)}</g>`);
        rowY += 14;
      }
      for (const [label, value] of card.rows) {
        parts.push(text(x + 12, rowY, label, { size: 11, color: C.muted }));
        parts.push(text(x + w - 12, rowY, value, { size: 11, weight: 700, anchor: 'end' }));
        rowY += 18;
      }
    });
    top += h + 10;
  }
  return { svg: parts.join(''), height: top - y - 10 };
}

/**
 * @param {object} p       speler zoals uit stats.getPlayer()
 * @param {{balance: number, net: number}} ranks
 * @param {string|null} avatarData  data-URI van de avatar (png)
 */
function buildStatsSvg(p, ranks, avatarData = null) {
  const parts = [header(p, ranks, avatarData), tiles(p, 146)];
  let y = 214; // onderkant van de tegels

  const section = (title, render) => {
    parts.push(heading(y + 32, title));
    const block = render(y + 46);
    parts.push(block.svg);
    y += 46 + block.height;
  };

  const entries = Object.entries(p.games).sort((a, b) => b[1].bet - a[1].bet);
  if (entries.length) {
    section('Winst & verlies per spel', top => chart(entries, top));
    section('Details', top => grid(entries.map(([key, g]) => gameCard(key, g)), top));
  } else {
    parts.push(text(WIDTH / 2, y + 42, 'Nog geen casinospellen gespeeld.', { size: 14, color: C.muted, anchor: 'middle' }));
    y += 56;
  }

  const extras = extraCards(p);
  if (extras.length) {
    // Eigen clipPath-id's, anders botsen ze met die van de spelkaarten
    section('Buiten het casino', top => {
      const block = grid(extras, top);
      return { svg: block.svg.replace(/(id="|url\(#)card/g, '$1extra'), height: block.height };
    });
  }

  const height = Math.ceil(y + PAD);
  const cx = PAD + 38;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}">
<defs>
  <radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="440"><stop offset="0" stop-color="${C.gold}" stop-opacity=".2"/><stop offset="1" stop-color="${C.gold}" stop-opacity="0"/></radialGradient>
  <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="11" cy="11" r="1" fill="#fff" fill-opacity=".06"/></pattern>
  <linearGradient id="win" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="${C.green}" stop-opacity=".55"/><stop offset="1" stop-color="${C.green}"/></linearGradient>
  <linearGradient id="loss" x1="1" x2="0" y1="0" y2="0"><stop offset="0" stop-color="${C.red}" stop-opacity=".55"/><stop offset="1" stop-color="${C.red}"/></linearGradient>
  <clipPath id="avatar"><circle cx="${cx}" cy="64" r="36"/></clipPath>
</defs>
${rect(0, 0, WIDTH, height, 0, C.side)}
${parts.join('\n')}
</svg>`;
}

async function renderStatsCard(player, ranks, avatarData) {
  return sharp(Buffer.from(buildStatsSvg(player, ranks, avatarData)), { density: 72 * SCALE }).png().toBuffer();
}

module.exports = {
  renderStatsCard
};
