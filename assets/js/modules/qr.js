// Générateur de QR code sans dépendance : mode octets (UTF-8), correction d'erreur M, versions 1 à 9 (181 octets au plus).
const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22];            // octets de correction par bloc, par version
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5];                  // nombre de blocs
const TOTAL = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292];    // octets au total (données + correction)
const ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];

/* ---------- Corps de Galois GF(256) et code Reed-Solomon ---------- */
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
const generator = d => { let g = [1]; for (let i = 0; i < d; i++) { const n = new Array(g.length + 1).fill(0); g.forEach((c, j) => { n[j] ^= c; n[j + 1] ^= mul(c, EXP[i]); }); g = n; } return g; };
const remainder = (data, d) => { const g = generator(d).slice(1), r = new Array(d).fill(0); for (const b of data) { const f = b ^ r.shift(); r.push(0); g.forEach((c, i) => { r[i] ^= mul(c, f); }); } return r; };

/* ---------- Données : mode, longueur, octets, remplissage ---------- */
function dataWords(bytes, v) {
  const cap = TOTAL[v] - ECC[v] * BLOCKS[v], bits = [], put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach(b => put(b, 8)); put(0, Math.min(4, cap * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < cap * 8; pad ^= 0xec ^ 0x11) put(pad, 8);
  return Array.from({ length: cap }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));
}
// Découpe en blocs, ajoute la correction d'erreur et entrelace
function codewords(data, v) {
  const nb = BLOCKS[v], ec = ECC[v], raw = TOTAL[v], short = nb - raw % nb, len = Math.floor(raw / nb), blocks = []; let k = 0;
  for (let i = 0; i < nb; i++) { const l = len - ec + (i < short ? 0 : 1), d = data.slice(k, k + l); k += l; blocks.push({ d, e: remainder(d, ec) }); }
  const out = [];
  for (let i = 0; i <= len - ec; i++) blocks.forEach(b => { if (i < b.d.length) out.push(b.d[i]); });
  for (let i = 0; i < ec; i++) blocks.forEach(b => out.push(b.e[i]));
  return out;
}

/* ---------- Matrice : motifs fixes, placement des octets, masque ---------- */
const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
  (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
const bit = (v, i) => ((v >>> i) & 1) === 1;

function build(v, words, mask) {
  const n = 17 + 4 * v, m = Array.from({ length: n }, () => new Array(n).fill(false)), fx = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (x, y, dark) => { m[y][x] = dark; fx[y][x] = true; };       // x = colonne, y = ligne
  const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy; if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, Math.max(Math.abs(dx), Math.abs(dy)) !== 2 && Math.max(Math.abs(dx), Math.abs(dy)) !== 4); } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
  const p = ALIGN[v];
  p.forEach((cy, i) => p.forEach((cx, j) => { if ((i === 0 && j === 0) || (i === 0 && j === p.length - 1) || (i === p.length - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  const info = bits => {                                                  // format (15 bits) : deux copies
    for (let i = 0; i <= 5; i++) set(8, i, bit(bits, i)); set(8, 7, bit(bits, 6)); set(8, 8, bit(bits, 7)); set(7, 8, bit(bits, 8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(bits, i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(bits, i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(bits, i));
    set(8, n - 8, true);
  };
  info(0);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, c = Math.floor(i / 3); set(a, c, bit(b, i)); set(c, a, bit(b, i)); } }
  // Octets en zigzag, de droite à gauche, en sautant la colonne de synchronisation
  let k = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - vert : vert;
      if (!fx[y][x] && k < words.length * 8) { m[y][x] = bit(words[k >>> 3], 7 - (k & 7)); k++; }
    }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fx[y][x] && MASKS[mask](x, y)) m[y][x] = !m[y][x];
  let r = mask; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);       // correction d'erreur M = 00
  info(((mask << 10) | r) ^ 0x5412);
  return m;
}

// Pénalité du masque (séquences, blocs, motifs de repérage, équilibre) : on garde le masque le moins pénalisé
function penalty(m) {
  const n = m.length; let p = 0;
  for (const L of [...m, ...m[0].map((_, c) => m.map(r => r[c]))]) {
    let run = 1; for (let i = 1; i <= n; i++) { if (i < n && L[i] === L[i - 1]) run++; else { if (run >= 5) p += run - 2; run = 1; } }
    const s = L.map(Number).join('');
    for (const pat of ['10111010000', '00001011101']) for (let k = s.indexOf(pat); k >= 0; k = s.indexOf(pat, k + 1)) p += 40;
  }
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) if (m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) p += 3;
  return p + Math.floor(Math.abs(m.flat().filter(Boolean).length * 20 - n * n * 10) / (n * n)) * 10;
}

/** Matrice booléenne du QR code de `text` ; `mask` (0 à 7) force le masque, sinon le meilleur est choisi. */
export function qrMatrix(text, mask) {
  const bytes = [...new TextEncoder().encode(text)];
  const v = [1, 2, 3, 4, 5, 6, 7, 8, 9].find(x => 12 + bytes.length * 8 <= (TOTAL[x] - ECC[x] * BLOCKS[x]) * 8);
  if (!v) throw new Error('Texte trop long pour le QR code');
  const words = codewords(dataWords(bytes, v), v);
  if (mask !== undefined) return build(v, words, mask);
  return MASKS.map((_, i) => build(v, words, i)).reduce((best, m) => penalty(m) < penalty(best) ? m : best);
}

/** QR code en SVG (fond blanc, zone de silence de 4 modules). */
export function qrSvg(text, label = 'QR code') {
  const m = qrMatrix(text), n = m.length + 8;
  const d = m.map((row, y) => row.map((on, x) => on ? `M${x + 4} ${y + 4}h1v1h-1z` : '').join('')).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
