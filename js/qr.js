// QR code generator (byte mode, error correction level M), ISO/IEC 18004.
// JavaScript port of my PHP generator that draws NBS IPS QR codes on the studio's invoices.
// Besides the final matrix it records every construction step, so the page can animate them.
(function (global) {
  'use strict';

  const ECC_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28,
    28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
  const BLOCKS_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26,
    28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];

  const rawModules = v => {
    let r = (16 * v + 128) * v + 64;
    if (v >= 2) {
      const n = Math.floor(v / 7) + 2;
      r -= (25 * n - 10) * n - 55;
      if (v >= 7) r -= 36;
    }
    return r;
  };
  const dataCodewords = v => Math.floor(rawModules(v) / 8) - ECC_M[v] * BLOCKS_M[v];

  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = ((z << 1) ^ ((z >> 7) * 0x11D)) & 0x1FF;
      z ^= ((y >> i) & 1) * x;
    }
    return z & 0xFF;
  }

  function maskBit(mask, x, y) {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
      case 5: return x * y % 2 + x * y % 3 === 0;
      case 6: return (x * y % 2 + x * y % 3) % 2 === 0;
      default: return ((x + y) % 2 + x * y % 3) % 2 === 0;
    }
  }

  function build(text) {
    const bytes = Array.from(new TextEncoder().encode(text));

    let v = 1;
    for (; v <= 40; v++) {
      if (4 + (v <= 9 ? 8 : 16) + 8 * bytes.length <= dataCodewords(v) * 8) break;
    }
    if (v > 40) throw new Error('Text too long for a QR code');

    // data bits: mode, length, bytes, terminator, padding
    const bits = [];
    const add = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    add(4, 4);
    add(bytes.length, v <= 9 ? 8 : 16);
    bytes.forEach(b => add(b, 8));
    const capacity = dataCodewords(v) * 8;
    add(0, Math.min(4, capacity - bits.length));
    add(0, (8 - bits.length % 8) % 8);
    for (let pad = 0xEC; bits.length < capacity; pad ^= 0xEC ^ 0x11) add(pad, 8);
    const words = [];
    for (let i = 0; i < bits.length; i += 8) {
      let x = 0;
      for (let j = 0; j < 8; j++) x = (x << 1) | bits[i + j];
      words.push(x);
    }

    const n = v * 4 + 17;
    const m = Array.from({ length: n }, () => Array(n).fill(false));
    const kind = Array.from({ length: n }, () => Array(n).fill(null)); // null = data module
    const set = (x, y, dark, k) => { m[y][x] = dark; kind[y][x] = k; };

    // timing patterns
    for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0, 'timing'); set(i, 6, i % 2 === 0, 'timing'); }
    // finder patterns (with separator ring)
    for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
        if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4, 'finder');
      }
    }
    // alignment patterns
    const align = [];
    if (v > 1) {
      const count = Math.floor(v / 7) + 2;
      const step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (count * 2 - 2)) * 2;
      align.push(6);
      for (let pos = n - 7; align.length < count; pos -= step) align.splice(1, 0, pos);
    }
    const k = align.length;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === k - 1) || (i === k - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
        set(align[i] + dx, align[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1, 'align');
    }

    const drawFormat = mask => {
      const data = (0 << 3) | mask; // level M = 00
      let rem = data;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
      const fb = ((data << 10) | rem) ^ 0x5412;
      const bit = i => ((fb >> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i), 'format');
      set(8, 7, bit(6), 'format'); set(8, 8, bit(7), 'format'); set(7, 8, bit(8), 'format');
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i), 'format');
      for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i), 'format');
      for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i), 'format');
      set(8, n - 8, true, 'format');
    };
    drawFormat(0); // reserves the format area

    if (v >= 7) {
      let rem = v;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1F25);
      const vb = (v << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const b = ((vb >> i) & 1) === 1, a = n - 11 + i % 3, c = Math.floor(i / 3);
        set(a, c, b, 'version'); set(c, a, b, 'version');
      }
    }

    // Reed-Solomon error correction, split into blocks and interleaved
    const blockCount = BLOCKS_M[v], eccLen = ECC_M[v];
    const raw = Math.floor(rawModules(v) / 8);
    const shortBlocks = blockCount - raw % blockCount;
    const shortLen = Math.floor(raw / blockCount);
    const divisor = Array(eccLen).fill(0);
    divisor[eccLen - 1] = 1;
    let root = 1;
    for (let i = 0; i < eccLen; i++) {
      for (let j = 0; j < eccLen; j++) {
        divisor[j] = gfMul(divisor[j], root);
        if (j + 1 < eccLen) divisor[j] ^= divisor[j + 1];
      }
      root = gfMul(root, 0x02);
    }
    const blocks = [];
    for (let i = 0, p = 0; i < blockCount; i++) {
      const len = shortLen - eccLen + (i < shortBlocks ? 0 : 1);
      const dat = words.slice(p, p + len);
      p += len;
      const rest = Array(eccLen).fill(0);
      for (const b of dat) {
        const f = b ^ rest.shift();
        rest.push(0);
        for (let j = 0; j < eccLen; j++) rest[j] ^= gfMul(divisor[j], f);
      }
      if (i < shortBlocks) dat.push(0);
      blocks.push({ dat, ecc: rest });
    }
    const all = [], isEcc = [];
    const blockLen = blocks[0].dat.length + eccLen;
    for (let i = 0; i < blockLen; i++) {
      blocks.forEach((b, j) => {
        if (i !== shortLen - eccLen || j >= shortBlocks) {
          const full = b.dat.concat(b.ecc);
          all.push(full[i]);
          isEcc.push(i >= b.dat.length);
        }
      });
    }

    // place codewords in the zig-zag, remembering the order for the animation
    const order = [];
    const total = all.length * 8;
    let bi = 0;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
        const x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - vert : vert;
        if (kind[y][x] === null) {
          const isBit = bi < total;
          m[y][x] = isBit && ((all[bi >> 3] >> (7 - (bi & 7))) & 1) === 1;
          order.push({ x, y, ecc: isBit && isEcc[bi >> 3] });
          if (isBit) bi++;
        }
      }
    }

    const applyMask = mask => {
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++)
        if (kind[y][x] === null && maskBit(mask, x, y)) m[y][x] = !m[y][x];
    };
    const penalty = () => {
      let p = 0, dark = 0;
      for (let y = 0; y < n; y++) {
        let runX = 0, runY = 0;
        for (let x = 0; x < n; x++) {
          dark += m[y][x] ? 1 : 0;
          if (x > 0 && m[y][x] === m[y][x - 1]) { runX++; if (runX === 5) p += 3; else if (runX > 5) p++; } else runX = 1;
          if (x > 0 && m[x][y] === m[x - 1][y]) { runY++; if (runY === 5) p += 3; else if (runY > 5) p++; } else runY = 1;
          if (x > 0 && y > 0) {
            const c = m[y][x];
            if (c === m[y][x - 1] && c === m[y - 1][x] && c === m[y - 1][x - 1]) p += 3;
          }
        }
      }
      return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
    };
    const copy = () => m.map(r => r.slice());

    const unmasked = copy();
    const masks = [];
    let best = 0, min = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      applyMask(mask);
      drawFormat(mask);
      const p = penalty();
      masks.push({ mask, penalty: p, matrix: copy() });
      if (p < min) { min = p; best = mask; }
      applyMask(mask);
    }
    applyMask(best);
    drawFormat(best);

    return { version: v, size: n, bytes: bytes.length, kind, order, unmasked, masks, best, matrix: copy() };
  }

  global.QR = { build, maskBit };
})(typeof window !== 'undefined' ? window : globalThis);
