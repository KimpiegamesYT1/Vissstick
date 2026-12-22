// Stroomveld voor de zombies (Zombie-apocalyps): één gedeeld padvindveld vanaf alle spelers, door alle zombies gelezen.
// Zonder Three.js: draait op de server (rampen/server/zombies.js) en in de oefenmodus in de browser.
//
// - Knopen zijn staanplekken (x, y, z): voeten-cel en hoofd-cel zijn niet hard, en onder de voeten is een vast blok.
//   Een cel met een slopbaar blok mag wel (dure stap: SLOOP per cel), een hard blok (bedrock, sterkte oneindig) niet.
// - Stappen: lopen (kost 2, schuin 3), één blok opstappen (+1), tot 3 blokken vallen (+1 per blok). Schuin alleen vlak of omlaag.
// - Dijkstra met ALLE doelen (spelers) tegelijk als begin (afstand 0), over de omgekeerde stappen:
//   zo volgt elke zombie vanzelf het pad naar de dichtstbijzijnde speler, en kost het veld evenveel bij 1 als bij 20 spelers
//   (geen veld per speler). Het kader is de rechthoek om alle doelen plus R blokken, binnen de map en hooguit `MAXD` breed.
//   Afstanden zijn kleine gehele getallen (< MAXC), dus de prioriteitswachtrij is een set emmers per afstand (met
//   dubbel gekoppelde lijsten, zodat een betere afstand in O(1) verplaatst). Het bouwen is gespreid: elke tick hooguit
//   `budget` knopen (en het wissen van de buffer in stukken).
// - Twee buffers: de zombies lezen de laatst afgeronde, de nieuwe wordt ernaast gebouwd. Niets wordt per tick aangemaakt.
// - begin(doelen, n): nieuwe bouw met n doelen (Float64Array [x, y, z, ...], spelerposities); false als geen doel grond heeft.
// - dichtbij(x, y, z, r): ligt (x, y, z) binnen r van een doel van het afgeronde veld? (anders opnieuw bouwen)
// - kies(x, y, z, uit): de beste volgende cel voor een zombie op (x, y, z) -> uit = [tx, ty, tz].

const WALK = 2, DIAG = 3, SLOOP = 14, MAXC = 260, BKMAX = 2, INF = 65535, MAXD = 161, MAXDOEL = 64;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];

// kind: Uint8Array per bloktype: 0 vrij, 1 slopbaar, 2 hard.
export function maakVeld(w, kind, R = 34) {
  const [sx, sy, sz] = w.size;
  const FX = Math.min(sx, Math.max(MAXD, 2 * R + 1)), FZ = Math.min(sz, Math.max(MAXD, 2 * R + 1));   // grootste kader
  const N = FX * FZ * sy;
  const dist = [new Uint16Array(N), new Uint16Array(N)];
  const kc = new Uint8Array(7), mk = new Uint8Array(6);
  const bk = new Uint8Array(N);   // hoeveel opeenvolgende sloopcellen op het beste pad (tunnels blijven kort)
  const ox = [0, 0], oz = [0, 0], DXs = [FX, FX], DZs = [FZ, FZ];   // kader per buffer: hoek en maten
  // Buckets in plaats van een binaire heap: alle afstanden zijn kleine gehele getallen (< MAXC), dus de knoop met de
  // kleinste afstand staat altijd in de eerstvolgende niet-lege emmer. Elke knoop zit in hooguit één emmer (dubbele
  // koppelingen), dus bij een betere afstand verkassen we hem in O(1). Scheelt veel tijd in het gewone tick-pad.
  const emmer = new Int32Array(MAXC).fill(-1);   // kop van elke afstandsemmer
  const volgende = new Int32Array(N), vorige = new Int32Array(N);
  const zaad = new Int32Array(MAXDOEL * 3);   // grondcellen van de doelen van de bouw die bezig is
  const bpos = new Float64Array(MAXDOEL * 3), lpos = new Float64Array(MAXDOEL * 3);   // doelposities: bouw / afgerond
  let huidig = 0, inEmmer = 0, B = w.blocks, nZaad = 0, nb = 0, nl = 0, wisTot = 0;
  const v = {
    lees: -1, bouwt: -1, fase: 0, wis: 0,
    leesTik: 0, vuil: false,
    nDoelen: 0,                     // aantal doelen (gegeven) van het afgeronde veld
    bouwen: 0, knopen: 0, gebouwd: 0, bouwTikken: 0, heapMax: 0,   // tellers (tests; heapMax = grootste emmerbezetting)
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

  // Zoek de grond onder elk doel en begin een nieuwe bouw. Geeft false als geen enkel doel grond heeft.
  v.begin = (doelen, n) => {
    B = w.blocks;
    n = Math.min(n, MAXDOEL);
    nZaad = 0;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let d = 0; d < n; d++) {
      const px = doelen[d * 3], py = doelen[d * 3 + 1], pz = doelen[d * 3 + 2];
      bpos[d * 3] = px; bpos[d * 3 + 1] = py; bpos[d * 3 + 2] = pz;
      const gx = Math.floor(px), gz = Math.floor(pz);
      let gy = Math.floor(py + 0.01), m = 0;
      while (gy > 0 && k(gx, gy - 1, gz) === 0 && m < 6) { gy--; m++; }
      if (gy <= 0 || gy >= sy || k(gx, gy - 1, gz) === 0 || gx < 0 || gz < 0 || gx >= sx || gz >= sz) continue;
      zaad[nZaad * 3] = gx; zaad[nZaad * 3 + 1] = gy; zaad[nZaad * 3 + 2] = gz; nZaad++;
      if (gx < x0) x0 = gx; if (gx > x1) x1 = gx; if (gz < z0) z0 = gz; if (gz > z1) z1 = gz;
    }
    nb = n;
    if (!nZaad) return false;
    const b = v.lees === 0 ? 1 : 0;
    // Kader: de rechthoek om de doelen plus R, binnen de map; te breed: om het midden (doelen erbuiten tellen niet mee).
    const kader = (a0, a1, F, S) => {
      let o = Math.max(0, a0 - R), e = Math.min(S - 1, a1 + R);
      if (e - o + 1 > F) { o = Math.max(0, Math.min(S - F, Math.round((a0 + a1) / 2) - (F >> 1))); e = o + F - 1; }
      return [o, e - o + 1];
    };
    [ox[b], DXs[b]] = kader(x0, x1, FX, sx);
    [oz[b], DZs[b]] = kader(z0, z1, FZ, sz);
    v.bouwt = b; v.fase = 0; v.wis = 0;
    emmer.fill(-1); huidig = 0; inEmmer = 0;
    wisTot = DXs[b] * DZs[b] * sy;
    v.bouwen++; v.bouwTikken = 0; v.knopen = 0; v.vuil = false;
    return true;
  };

  // Ligt (x, y, z) binnen r (per as) van een doel van het afgeronde veld?
  v.dichtbij = (x, y, z, r) => {
    for (let d = 0; d < nl; d++)
      if (Math.abs(x - lpos[d * 3]) < r && Math.abs(y - lpos[d * 3 + 1]) < r && Math.abs(z - lpos[d * 3 + 2]) < r) return true;
    return false;
  };

  // Eén knoop uitbreiden (idx, op afstand d). Bewust een eigen functie: stond dit in de lus van v.stap, dan bleef V8 die ene
  // grote functie terugzetten en opnieuw vertalen, en duurde een tick soms een paar keer achter elkaar 2 ms in plaats van 0,3.
  const breidUit = (idx, d, dst, bx, bz, DD, DZZ, vlak) => {
    const SX = sx, SY = sy, SZ = sz, KK = kind, BL = B, stMap = SX * SZ, E = emmer, VOL = volgende, VOR = vorige;
    const my = Math.floor(idx / vlak), rem = idx - my * vlak, lz = Math.floor(rem / DD), lx = rem - lz * DD;
    const mx = bx + lx, mz = bz + lz;
    // De kolom van m van my-1 tot my+4 in één keer: voor de kosten (betreed) en de vrije ruimte bij vallen.
    const colM = mz * SX + mx;
    for (let j = 0; j < 6; j++) {
      const yy = my - 1 + j;
      mk[j] = yy < 0 ? 2 : yy >= SY ? 0 : KK[BL[yy * stMap + colM]];
    }
    const e = mk[0] !== 0 && mk[1] <= 1 && mk[2] <= 1 ? (mk[1] + mk[2]) * SLOOP : 0;
    const bkm = bk[idx];
    for (let i = 0; i < 8; i++) {
      const dx = DX[i], dz = DZ[i], nlx = lx - dx, nlz = lz - dz;
      if (nlx < 0 || nlz < 0 || nlx >= DD || nlz >= DZZ) continue;
      const nx = mx - dx, nz = mz - dz, diag = i >= 4;
      if (diag && e > 0) continue;
      // De kolom van n van my-2 tot my+4 in één keer.
      if (nx >= 0 && nz >= 0 && nx < SX && nz < SZ && my >= 2 && my + 4 < SY) {
        let o = (my - 2) * stMap + nz * SX + nx;
        for (let j = 0; j < 7; j++, o += stMap) kc[j] = KK[BL[o]];
      } else for (let j = 0; j < 7; j++) kc[j] = k(nx, my - 2 + j, nz);
      const ny0 = my > 0 ? my - 1 : 0, ny1 = my + 3 < SY ? my + 3 : SY - 1;
      for (let ny = ny0; ny <= ny1; ny++) {
        const f = ny - my + 2;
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
          for (let y = my + 2; y <= ny + 1; y++) if (mk[y - my + 1] !== 0) { vrij = false; break; }
          if (!vrij) continue;
          c -= r;
        }
        // Schuin: de twee hoekcellen naast n moeten vrij zijn (m en n liggen binnen het kader).
        if (diag) {
          const c1 = ny * stMap + nz * SX + mx, c2 = ny * stMap + mz * SX + nx;
          if (KK[BL[c1]] !== 0 || KK[BL[c2]] !== 0) continue;
          if (ny + 1 < SY && (KK[BL[c1 + stMap]] !== 0 || KK[BL[c2 + stMap]] !== 0)) continue;
        }
        const nd = d + c;
        if (nd >= MAXC) continue;
        const nb = en > 0 ? bkm + 1 : 0;
        if (nb > BKMAX) continue;
        const ni = ny * vlak + nlz * DD + nlx;
        if (nd < dst[ni]) {
          const oud = dst[ni];
          if (oud < INF) {   // lag al in een emmer: eruit halen en straks op de betere afstand terugzetten
            const p = VOR[ni], nx2 = VOL[ni];
            if (p >= 0) VOL[p] = nx2; else E[oud] = nx2;
            if (nx2 >= 0) VOR[nx2] = p;
          } else inEmmer++;
          dst[ni] = nd; bk[ni] = nb;
          VOL[ni] = E[nd]; VOR[ni] = -1;
          if (E[nd] >= 0) VOR[E[nd]] = ni;
          E[nd] = ni;
          if (inEmmer > v.heapMax) v.heapMax = inEmmer;
        }
      }
    }
  };

  // Elke tick: wissen en uitbreiden binnen het budget (aantal knopen).
  v.stap = budget => {
    const b = v.bouwt;
    if (b < 0) return;
    B = w.blocks;
    v.bouwTikken++;
    const dst = dist[b], D = DXs[b], DZ_ = DZs[b], vlak = D * DZ_;
    if (v.fase === 0) {
      const tot = Math.min(wisTot, v.wis + 120000);
      dst.fill(INF, v.wis, tot); v.wis = tot;
      if (tot < wisTot) return;
      v.fase = 1;
      for (let d = 0; d < nZaad; d++) {
        const lx = zaad[d * 3] - ox[b], lz = zaad[d * 3 + 2] - oz[b];
        if (lx < 0 || lz < 0 || lx >= D || lz >= DZ_) continue;
        const si = zaad[d * 3 + 1] * vlak + lz * D + lx;
        if (dst[si] === 0) continue;
        dst[si] = 0; bk[si] = 0;
        volgende[si] = emmer[0]; vorige[si] = -1;
        if (emmer[0] >= 0) vorige[emmer[0]] = si;
        emmer[0] = si; inEmmer++;
        if (inEmmer > v.heapMax) v.heapMax = inEmmer;
      }
    }
    const bx = ox[b], bz = oz[b];
    let hui = huidig, n = 0;
    while (n < budget) {
      while (hui < MAXC && emmer[hui] < 0) hui++;
      if (hui >= MAXC) break;
      const idx = emmer[hui], nx = volgende[idx];
      emmer[hui] = nx;
      if (nx >= 0) vorige[nx] = -1;
      inEmmer--;
      if (dst[idx] !== hui) continue;   // kan niet met de koppelingen, maar veilig
      n++;
      breidUit(idx, hui, dst, bx, bz, D, DZ_, vlak);
    }
    v.knopen += n;
    let leeg = hui >= MAXC;
    if (!leeg) { while (hui < MAXC && emmer[hui] < 0) hui++; leeg = hui >= MAXC; }
    huidig = hui;
    if (leeg) {   // klaar: dit is nu het veld om te lezen
      v.lees = b; v.bouwt = -1; v.leesTik = v.nu || 0; v.gebouwd++;
      lpos.set(bpos.subarray(0, nb * 3)); nl = nb; v.nDoelen = nb;
    }
  };

  // De beste volgende cel voor een zombie op (x, y, z). 0 = geen veld hier, 1 = ok (uit gevuld), 2 = al bij het doel.
  v.kies = (x, y, z, uit) => {
    const b = v.lees;
    if (b < 0) return 0;
    B = w.blocks;
    const dst = dist[b], bx = ox[b], bz = oz[b], D = DXs[b], DZ_ = DZs[b], vlak = D * DZ_;
    const lx = x - bx, lz = z - bz;
    if (lx < 0 || lz < 0 || lx >= D || lz >= DZ_ || y < 0 || y >= sy) return 0;
    const eigen = dst[y * vlak + lz * D + lx];
    if (eigen === 0) return 2;
    let beste = INF * 2;
    for (let i = 0; i < 8; i++) {
      const dx = DX[i], dz = DZ[i], mlx = lx + dx, mlz = lz + dz;
      if (mlx < 0 || mlz < 0 || mlx >= D || mlz >= DZ_) continue;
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
