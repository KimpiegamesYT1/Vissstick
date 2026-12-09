// Stroomveld voor de zombies (Zombie-apocalyps): één gedeeld padvindveld vanaf de speler, door alle zombies gelezen.
//
// - Knopen zijn staanplekken (x, y, z): voeten-cel en hoofd-cel zijn niet hard, en onder de voeten is een vast blok.
//   Een cel met een slopbaar blok mag wel (dure stap: SLOOP per cel), een hard blok (bedrock, sterkte oneindig) niet.
// - Stappen: lopen (kost 2, schuin 3), één blok opstappen (+1), tot 3 blokken vallen (+1 per blok). Schuin alleen vlak of omlaag.
// - Dijkstra (heap in een Float64Array) vanaf de speler over de omgekeerde stappen, in een kader van 2R+1 blokken breed om de
//   speler. Het bouwen is gespreid: elke tick hooguit `budget` knopen (en het wissen van de buffer in stukken).
// - Twee buffers: de zombies lezen de laatst afgeronde, de nieuwe wordt ernaast gebouwd. Niets wordt per tick aangemaakt.
// - kies(x, y, z, uit): de beste volgende cel voor een zombie op (x, y, z) -> uit = [tx, ty, tz].

const WALK = 2, DIAG = 3, SLOOP = 14, MAXC = 260, BKMAX = 2, INF = 65535;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];

// kind: Uint8Array per bloktype: 0 vrij, 1 slopbaar, 2 hard.
export function maakVeld(w, kind, R = 34) {
  const [sx, sy, sz] = w.size;
  const D = 2 * R + 1, vlak = D * D, N = vlak * sy;
  let M = 1; while (M < N) M *= 2;
  const dist = [new Uint16Array(N), new Uint16Array(N)];
  const kc = new Uint8Array(8), mk = new Uint8Array(6);
  const bk = new Uint8Array(N);   // hoeveel opeenvolgende sloopcellen op het beste pad (tunnels blijven kort)
  const ox = [0, 0], oz = [0, 0];
  const heap = new Float64Array(1 << 18);
  let hn = 0, B = w.blocks;
  const v = {
    lees: -1, bouwt: -1, fase: 0, wis: 0,
    gx: 0, gy: 0, gz: 0,            // doel van de laatst afgeronde bouw
    bgx: 0, bgy: 0, bgz: 0,         // doel van de bouw die bezig is
    leesTik: 0, vuil: false,
    bouwen: 0, knopen: 0, gebouwd: 0, bouwTikken: 0,   // tellers (tests)
  };

  const k = (x, y, z) => {
    if (x < 0 || z < 0 || x >= sx || z >= sz || y < 0) return 2;
    if (y >= sy) return 0;
    return kind[B[(y * sz + z) * sx + x]];
  };
  v.kind = k;

  // Kan een zombie hier staan? Geeft de extra kosten (slopen) of -1.
  const betreed = (x, y, z) => {
    if (k(x, y - 1, z) === 0) return -1;
    const a = k(x, y, z), b = k(x, y + 1, z);
    if (a > 1 || b > 1) return -1;
    return (a + b) * SLOOP;
  };

  // Kosten van de stap van (nx, ny, nz) naar (nx+dx, my, nz+dz); e = betreed van het doel. -1 = kan niet.
  const kant = (nx, ny, nz, dx, dz, my, e) => {
    const r = my - ny, mx = nx + dx, mz = nz + dz;
    let c;
    if (dx !== 0 && dz !== 0) {
      if (r > 0 || e > 0) return -1;
      if (k(nx + dx, ny, nz) !== 0 || k(nx + dx, ny + 1, nz) !== 0 || k(nx, ny, nz + dz) !== 0 || k(nx, ny + 1, nz + dz) !== 0) return -1;
      c = DIAG;
    } else c = WALK;
    c += e;
    if (r > 0) { if (k(nx, ny + 2, nz) !== 0) return -1; c += 1; }
    else if (r < 0) {
      if (e > 0) return -1;
      for (let y = my + 2; y <= ny + 1; y++) if (k(mx, y, mz) !== 0) return -1;
      c -= r;
    }
    return c;
  };

  const push = key => {
    if (hn >= heap.length) return;
    let i = hn++;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p] <= key) break; heap[i] = heap[p]; i = p; }
    heap[i] = key;
  };
  const pop = () => {
    const top = heap[0], last = heap[--hn];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= hn) break;
      if (c + 1 < hn && heap[c + 1] < heap[c]) c++;
      if (heap[c] >= last) break;
      heap[i] = heap[c]; i = c;
    }
    heap[i] = last;
    return top;
  };

  // Zoek de grond onder de speler en begin een nieuwe bouw. Geeft false als er geen grond is.
  v.begin = (px, py, pz, tik) => {
    B = w.blocks;
    const gx = Math.floor(px), gz = Math.floor(pz);
    let gy = Math.floor(py + 0.01), n = 0;
    while (gy > 0 && k(gx, gy - 1, gz) === 0 && n < 6) { gy--; n++; }
    if (gy <= 0 || k(gx, gy - 1, gz) === 0 || gx < 0 || gz < 0 || gx >= sx || gz >= sz) return false;
    const b = v.lees === 0 ? 1 : 0;
    v.bouwt = b; v.fase = 0; v.wis = 0; hn = 0;
    ox[b] = gx - R; oz[b] = gz - R;
    v.bgx = gx; v.bgy = gy; v.bgz = gz;
    v.bouwen++; v.bouwTikken = 0; v.knopen = 0; v.vuil = false;
    return true;
  };

  // Elke tick: wissen en uitbreiden binnen het budget (aantal knopen).
  v.stap = budget => {
    const b = v.bouwt;
    if (b < 0) return;
    B = w.blocks;
    v.bouwTikken++;
    const dst = dist[b];
    if (v.fase === 0) {
      const tot = Math.min(N, v.wis + 120000);
      dst.fill(INF, v.wis, tot); v.wis = tot;
      if (tot < N) return;
      v.fase = 1;
      const si = v.bgy * vlak + (v.bgz - oz[b]) * D + (v.bgx - ox[b]);
      dst[si] = 0; bk[si] = 0; push(si);   // sleutel 0 * M + si
    }
    const bx = ox[b], bz = oz[b];
    let n = 0;
    while (hn > 0 && n < budget) {
      const key = pop(), d = Math.floor(key / M), idx = key - d * M;
      if (d > dst[idx]) continue;
      n++;
      const my = Math.floor(idx / vlak), rem = idx - my * vlak, lz = Math.floor(rem / D), lx = rem - lz * D;
      const mx = bx + lx, mz = bz + lz;
      let e = betreed(mx, my, mz); if (e < 0) e = 0;
      const bkm = bk[idx];
      for (let j = 0; j < 6; j++) mk[j] = k(mx, my + j, mz);   // de kolom van m (voor drops)
      for (let i = 0; i < 8; i++) {
        const dx = DX[i], dz = DZ[i], nlx = lx - dx, nlz = lz - dz;
        if (nlx < 0 || nlz < 0 || nlx >= D || nlz >= D) continue;
        const nx = mx - dx, nz = mz - dz, diag = dx !== 0 && dz !== 0;
        if (diag && e > 0) continue;
        // De kolom van n van my-2 tot my+5 in één keer.
        if (nx >= 0 && nz >= 0 && nx < sx && nz < sz && my >= 2 && my + 5 < sy) {
          let o = ((my - 2) * sz + nz) * sx + nx; const st = sz * sx;
          for (let j = 0; j < 8; j++, o += st) kc[j] = kind[B[o]];
        } else for (let j = 0; j < 8; j++) kc[j] = k(nx, my - 2 + j, nz);
        for (let ny = my - 1; ny <= my + 3; ny++) {
          if (ny < 0 || ny >= sy) continue;
          const f = ny - my + 2;                 // index van y = ny in kc
          if (kc[f - 1] === 0) continue;         // geen vloer
          const ka = kc[f], kb = kc[f + 1];
          if (ka > 1 || kb > 1) continue;
          const en = (ka + kb) * SLOOP, r = my - ny;
          let c = (diag ? DIAG : WALK) + e;
          if (r > 0) {
            if (diag || kc[f + 2] !== 0) continue;
            c += 1;
          } else if (r < 0) {
            if (e > 0) continue;
            let vrij = true;
            for (let y = my + 2; y <= ny + 1; y++) if (mk[y - my] !== 0) { vrij = false; break; }
            if (!vrij) continue;
            c -= r;
          }
          if (diag && (k(nx + dx, ny, nz) !== 0 || k(nx + dx, ny + 1, nz) !== 0 || k(nx, ny, nz + dz) !== 0 || k(nx, ny + 1, nz + dz) !== 0)) continue;
          const nd = d + c;
          if (nd >= MAXC) continue;
          const nb = en > 0 ? bkm + 1 : 0;
          if (nb > BKMAX) continue;
          const ni = ny * vlak + nlz * D + nlx;
          if (nd < dst[ni]) { dst[ni] = nd; bk[ni] = nb; push(nd * M + ni); }
        }
      }
    }
    v.knopen += n;
    if (hn === 0) {   // klaar: dit is nu het veld om te lezen
      v.lees = b; v.bouwt = -1; v.gx = v.bgx; v.gy = v.bgy; v.gz = v.bgz; v.leesTik = v.nu || 0; v.gebouwd++;
    }
  };

  // De beste volgende cel voor een zombie op (x, y, z). 0 = geen veld hier, 1 = ok (uit gevuld), 2 = al bij het doel.
  v.kies = (x, y, z, uit) => {
    const b = v.lees;
    if (b < 0) return 0;
    B = w.blocks;
    const dst = dist[b], bx = ox[b], bz = oz[b];
    const lx = x - bx, lz = z - bz;
    if (lx < 0 || lz < 0 || lx >= D || lz >= D || y < 0 || y >= sy) return 0;
    const eigen = dst[y * vlak + lz * D + lx];
    if (eigen === 0) return 2;
    let beste = INF * 2;
    for (let i = 0; i < 8; i++) {
      const dx = DX[i], dz = DZ[i], mlx = lx + dx, mlz = lz + dz;
      if (mlx < 0 || mlz < 0 || mlx >= D || mlz >= D) continue;
      for (let r = 1; r >= -3; r--) {
        const my = y + r;
        if (my < 0 || my >= sy) continue;
        const dm = dst[my * vlak + mlz * D + mlx];
        if (dm >= INF) continue;
        const e = betreed(x + dx, my, z + dz);
        if (e < 0) continue;
        const c = kant(x, y, z, dx, dz, my, e);
        if (c < 0) continue;
        if (c + dm < beste) { beste = c + dm; uit[0] = x + dx; uit[1] = my; uit[2] = z + dz; }
      }
    }
    return beste < INF * 2 ? 1 : 0;
  };

  return v;
}
