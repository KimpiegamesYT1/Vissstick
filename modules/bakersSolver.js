/**
 * Baker's Game-oplosser (best-first zoeken) voor hints en dealverificatie.
 *
 * Werkt met losse-kaartzetten: een supermove is een reeks losse zetten via vrije cellen en lege
 * kolommen, dus wat met losse zetten oplosbaar is, is ook in het spel oplosbaar (en andersom).
 * Kaarten naar de basisstapel zijn in Baker's Game altijd veilig (op een kaart past alleen de
 * lagere kaart van dezelfde soort, en die ligt dan al op de basisstapel), dus die gebeuren direct.
 */

const SUITS = ['S', 'H', 'D', 'C'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

const encode = card => {
  const rank = RANKS.indexOf(card.slice(0, -1)) + 1;
  const suit = SUITS.indexOf(card.slice(-1));
  return suit * 16 + rank;
};
const rankOf = c => c & 15;
const suitOf = c => c >> 4;

/** Min-heap op prioriteit */
class Heap {
  constructor() { this.items = []; }
  get size() { return this.items.length; }
  push(priority, value) {
    const items = this.items;
    items.push({ priority, value });
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent].priority <= items[i].priority) break;
      [items[parent], items[i]] = [items[i], items[parent]];
      i = parent;
    }
  }
  pop() {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (items.length) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < items.length && items[l].priority < items[m].priority) m = l;
        if (r < items.length && items[r].priority < items[m].priority) m = r;
        if (m === i) break;
        [items[m], items[i]] = [items[i], items[m]];
        i = m;
      }
    }
    return top.value;
  }
}

function keyOf(node) {
  const cells = node.c.filter(Boolean).sort((a, b) => a - b).join(',');
  const cols = node.t.map(col => col.join('.')).sort().join('/');
  return `${node.f.join(',')}|${cells}|${cols}`;
}

function clone(node) {
  return { t: node.t.map(col => col.slice()), c: node.c.slice(), f: node.f.slice() };
}

/** Alle kaarten die naar de basisstapel kunnen daar neerleggen; geeft de zetten terug. */
function autoFoundation(node) {
  const moves = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < node.c.length; i++) {
      const card = node.c[i];
      if (card && rankOf(card) === node.f[suitOf(card)] + 1) {
        node.f[suitOf(card)]++;
        node.c[i] = 0;
        moves.push({ from: { zone: 'free', index: i }, to: { zone: 'foundation', index: suitOf(card) } });
        changed = true;
      }
    }
    for (let i = 0; i < node.t.length; i++) {
      const col = node.t[i];
      const card = col[col.length - 1];
      if (card && rankOf(card) === node.f[suitOf(card)] + 1) {
        node.f[suitOf(card)]++;
        col.pop();
        moves.push({ from: { zone: 'tableau', index: i }, to: { zone: 'foundation', index: suitOf(card) } });
        changed = true;
      }
    }
  }
  return moves;
}

function heuristic(node) {
  let left = 52;
  for (const n of node.f) left -= n;
  let blocked = 0;
  for (const col of node.t) {
    // Kaarten die op een lagere kaart van dezelfde soort liggen, moeten nog een keer verplaatst worden
    for (let i = 0; i < col.length; i++) {
      for (let j = i + 1; j < col.length; j++) {
        if (suitOf(col[j]) === suitOf(col[i]) && rankOf(col[j]) > rankOf(col[i])) { blocked++; break; }
      }
    }
  }
  let cells = 0;
  for (const card of node.c) if (card) cells++;
  return left + blocked * 1.5 + cells * 0.5;
}

function* successors(node) {
  const emptyCell = node.c.indexOf(0);
  for (let i = 0; i < node.t.length; i++) {
    const col = node.t[i];
    if (!col.length) continue;
    const card = col[col.length - 1];
    let usedEmpty = false;
    for (let j = 0; j < node.t.length; j++) {
      if (j === i) continue;
      const dest = node.t[j];
      if (dest.length) {
        const top = dest[dest.length - 1];
        if (suitOf(top) !== suitOf(card) || rankOf(top) !== rankOf(card) + 1) continue;
      } else {
        // Eén lege kolom proberen is genoeg; een losse kaart naar een lege kolom is zinloos
        if (usedEmpty || col.length === 1) continue;
        usedEmpty = true;
      }
      const next = clone(node);
      next.t[j].push(next.t[i].pop());
      yield { next, move: { from: { zone: 'tableau', index: i }, to: { zone: 'tableau', index: j } } };
    }
    if (emptyCell >= 0) {
      const next = clone(node);
      next.c[emptyCell] = next.t[i].pop();
      yield { next, move: { from: { zone: 'tableau', index: i }, to: { zone: 'free', index: emptyCell } } };
    }
  }
  for (let k = 0; k < node.c.length; k++) {
    const card = node.c[k];
    if (!card) continue;
    let usedEmpty = false;
    for (let j = 0; j < node.t.length; j++) {
      const dest = node.t[j];
      if (dest.length) {
        const top = dest[dest.length - 1];
        if (suitOf(top) !== suitOf(card) || rankOf(top) !== rankOf(card) + 1) continue;
      } else {
        if (usedEmpty) continue;
        usedEmpty = true;
      }
      const next = clone(node);
      next.c[k] = 0;
      next.t[j].push(card);
      yield { next, move: { from: { zone: 'free', index: k }, to: { zone: 'tableau', index: j } } };
    }
  }
}

/**
 * Zoek een oplossing vanaf een spelstand ({ tableau, freeCells, foundations } met kaartstrings).
 * @returns {{ status: 'solved', moves: Array } | { status: 'unsolvable' } | { status: 'unknown' }}
 *   moves zijn losse zetten in het formaat van freecell.move ({ from, to }), inclusief basisstapelzetten.
 */
function solve(state, options = {}) {
  const maxNodes = options.maxNodes || 60000;
  const root = {
    t: state.tableau.map(col => col.map(encode)),
    c: state.freeCells.map(card => (card ? encode(card) : 0)),
    f: state.foundations.map(stack => stack.length)
  };
  const rootMoves = autoFoundation(root);
  const start = { node: root, parent: null, moves: rootMoves };
  if (root.f.every(n => n === 13)) return { status: 'solved', moves: rootMoves };

  const seen = new Set();
  const open = new Heap();
  open.push(heuristic(root), start);
  let expanded = 0;

  while (open.size) {
    const entry = open.pop();
    const key = keyOf(entry.node);
    if (seen.has(key)) continue;
    seen.add(key);
    if (++expanded > maxNodes) return { status: 'unknown' };

    for (const { next, move } of successors(entry.node)) {
      const auto = autoFoundation(next);
      const child = { node: next, parent: entry, moves: [move, ...auto] };
      if (next.f.every(n => n === 13)) {
        const path = [];
        for (let e = child; e; e = e.parent) path.unshift(...e.moves);
        return { status: 'solved', moves: path };
      }
      if (!seen.has(keyOf(next))) open.push(heuristic(next), child);
    }
  }
  return { status: 'unsolvable' };
}

module.exports = { solve };
