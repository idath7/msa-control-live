/**
 * Zero-dependency ISO/IEC 18004 QR Code Generator (Byte mode, EC Level L, Versions 1..5).
 * Supports URLs up to 106 UTF-8 bytes — ideal for offline local WiFi admin URLs.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(function initGaloisField() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeRemainder(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Array(ecCount).fill(0);
  for (const b of data) {
    const factor = b ^ rem.shift();
    rem.push(0);
    if (factor !== 0) {
      for (let i = 0; i < ecCount; i++) {
        rem[i] ^= gfMul(gen[i + 1], factor);
      }
    }
  }
  return rem;
}

// Single-block EC Level L specifications (ISO/IEC 18004 Table 9)
const VERSION_SPECS = [
  { version: 1, size: 21, dataBytes: 19, ecBytes: 7, align: [] },
  { version: 2, size: 25, dataBytes: 34, ecBytes: 10, align: [6, 18] },
  { version: 3, size: 29, dataBytes: 55, ecBytes: 15, align: [6, 22] },
  { version: 4, size: 33, dataBytes: 80, ecBytes: 20, align: [6, 26] },
  { version: 5, size: 37, dataBytes: 108, ecBytes: 26, align: [6, 30] }
];

function computeFormatBits(maskPattern) {
  // EC Level L = 01
  const data = (0b01 << 3) | (maskPattern & 0b111);
  let rem = data;
  for (let i = 0; i < 10; i++) {
    rem = (rem << 1) ^ ((rem >> 9) * 0x537);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function encodeDataBytes(text, spec) {
  const utf8 = Array.from(new TextEncoder().encode(text));
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  // Mode indicator: Byte (0100) + 8-bit length (for versions 1..9)
  pushBits(0b0100, 4);
  pushBits(utf8.length, 8);
  for (const byte of utf8) pushBits(byte, 8);

  // Terminator (up to 4 zero bits)
  const capBits = spec.dataBytes * 8;
  const termLen = Math.min(4, capBits - bits.length);
  pushBits(0, termLen);

  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const bytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    bytes.push(b);
  }

  // Pad codewords 0xEC, 0x11
  let padToggle = true;
  while (bytes.length < spec.dataBytes) {
    bytes.push(padToggle ? 0xec : 0x11);
    padToggle = !padToggle;
  }

  const ec = rsComputeRemainder(bytes, spec.ecBytes);
  return bytes.concat(ec);
}

function placeFinder(grid, isFunc, r0, c0, size) {
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const r = r0 + dr;
      const c = c0 + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
      const dark = dist !== 2 && dist !== 4;
      grid[r][c] = dark ? 1 : 0;
      isFunc[r][c] = true;
    }
  }
}

function placeAlignment(grid, isFunc, cr, cc) {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      grid[cr + dr][cc + dc] = dist !== 1 ? 1 : 0;
      isFunc[cr + dr][cc + dc] = true;
    }
  }
}

function drawFormatBits(grid, isFunc, size, maskPattern) {
  const bits = computeFormatBits(maskPattern);
  const getBit = (idx) => (bits >> idx) & 1;

  // Around top-left finder (bit 14 -> bit 0)
  for (let i = 0; i <= 5; i++) {
    grid[8][i] = getBit(14 - i);
    isFunc[8][i] = true;
  }
  grid[8][7] = getBit(8);
  isFunc[8][7] = true;
  grid[8][8] = getBit(7);
  isFunc[8][8] = true;
  grid[7][8] = getBit(6);
  isFunc[7][8] = true;
  for (let i = 0; i <= 5; i++) {
    grid[5 - i][8] = getBit(5 - i);
    isFunc[5 - i][8] = true;
  }

  // Bottom-left and top-right copies
  for (let i = 0; i < 7; i++) {
    grid[size - 1 - i][8] = getBit(14 - i);
    isFunc[size - 1 - i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    grid[8][size - 8 + i] = getBit(7 - i);
    isFunc[8][size - 8 + i] = true;
  }
}

function maskBit(mask, r, c) {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function penaltyScore(grid) {
  const n = grid.length;
  let score = 0;

  // Rule 1: adjacent same-color runs
  for (let r = 0; r < n; r++) {
    let run = 1;
    for (let c = 1; c < n; c++) {
      if (grid[r][c] === grid[r][c - 1]) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else {
        run = 1;
      }
    }
  }
  for (let c = 0; c < n; c++) {
    let run = 1;
    for (let r = 1; r < n; r++) {
      if (grid[r][c] === grid[r - 1][c]) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else {
        run = 1;
      }
    }
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // Rule 4: dark/light balance
  let dark = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) dark += grid[r][c];
  }
  const pct = (dark * 100) / (n * n);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

export function generateQrMatrix(text) {
  const byteLen = new TextEncoder().encode(text).length;
  const spec = VERSION_SPECS.find((s) => byteLen + 2 <= s.dataBytes);
  if (!spec) {
    throw new Error('URL terlalu panjang untuk QR Code (maks 106 karakter)');
  }

  const size = spec.size;
  const baseGrid = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));

  // Finder patterns
  placeFinder(baseGrid, isFunc, 0, 0, size);
  placeFinder(baseGrid, isFunc, 0, size - 7, size);
  placeFinder(baseGrid, isFunc, size - 7, 0, size);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    baseGrid[6][i] = i % 2 === 0 ? 1 : 0;
    isFunc[6][i] = true;
    baseGrid[i][6] = i % 2 === 0 ? 1 : 0;
    isFunc[i][6] = true;
  }

  // Alignment patterns
  for (const r of spec.align) {
    for (const c of spec.align) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) {
        continue;
      }
      placeAlignment(baseGrid, isFunc, r, c);
    }
  }

  // Dark module
  baseGrid[4 * spec.version + 9][8] = 1;
  isFunc[4 * spec.version + 9][8] = true;

  // Reserve format info area
  drawFormatBits(baseGrid, isFunc, size, 0);

  // Place data + EC bits in zigzag upward/downward columns
  const codewords = encodeDataBytes(text, spec);
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;

  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let j = 0; j < 2; j++) {
        const c = rightCol - j;
        if (!isFunc[r][c]) {
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          baseGrid[r][c] = bit;
        }
      }
    }
    upward = !upward;
  }

  // Pick best mask 0..7
  let bestGrid = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = baseGrid.map((row) => Uint8Array.from(row));
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c] && maskBit(mask, r, c)) {
          candidate[r][c] ^= 1;
        }
      }
    }
    drawFormatBits(candidate, isFunc, size, mask);
    const score = penaltyScore(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestGrid = candidate;
    }
  }

  return bestGrid;
}

export function renderQrSvg(text, { margin = 3, darkColor = '#0f172a', lightColor = '#ffffff' } = {}) {
  const matrix = generateQrMatrix(text);
  const n = matrix.length;
  const full = n + margin * 2;
  const rects = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c]) {
        rects.push(`<rect x="${c + margin}" y="${r + margin}" width="1" height="1"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges"><rect width="${full}" height="${full}" fill="${lightColor}"/><g fill="${darkColor}">${rects.join('')}</g></svg>`;
}
