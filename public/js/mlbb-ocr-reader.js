// =========================================================
// MLBB SPECTATOR AUTO-READER (ZERO-DEPENDENCY BROADCAST OCR)
// Features:
// - WebRTC Capture (Screen/Window, OBS Virtual Cam, Capture Card)
// - Local Image/Video File Test Mode (calibrate before live match!)
// - Chroma-aware white/gold text extraction (suppresses blue/red HUD bars)
// - Auto/Light/Dark polarity + manual threshold bias slider
// - Multi-font + bold + italic-sheared template library with soft-IoU matching
// - Touching-digit vertical valley splitter + tolerant '.' & ':' detection
// - Per-field live B&W diagnostic mask thumbnail + clear failure reason
// - 3-frame stability filter + monotonic anti-drop guard + resettable sync cache
// =========================================================

export const OCR_FIELD_DEFS = [
  { key: 'lordsA', label: 'Lord Blue', color: '#fbbf24', kind: 'int', max: 15 },
  { key: 'turretsA', label: 'Turret Blue', color: '#2dd4bf', kind: 'int', max: 9 },
  { key: 'goldA', label: 'Gold Blue', color: '#facc15', kind: 'gold', max: 250000 },
  { key: 'killsA', label: 'Kills Blue', color: '#38bdf8', kind: 'int', max: 200 },
  { key: 'clock', label: 'Timer Match', color: '#c084fc', kind: 'clock', max: 5400 },
  { key: 'killsB', label: 'Kills Red', color: '#f43f5e', kind: 'int', max: 200 },
  { key: 'goldB', label: 'Gold Red', color: '#fb923c', kind: 'gold', max: 250000 },
  { key: 'turretsB', label: 'Turret Red', color: '#f472b6', kind: 'int', max: 9 },
  { key: 'lordsB', label: 'Lord Red', color: '#a3e635', kind: 'int', max: 15 }
];

export const OCR_PRESETS = {
  'mlbb-16-9': {
    label: 'MLBB Spectator 16:9 (Replay / In-Game Asli 1080p)',
    regions: {
      lordsA: { x: 0.303, y: 0.011, w: 0.016, h: 0.032 },
      turretsA: { x: 0.347, y: 0.011, w: 0.013, h: 0.032 },
      goldA: { x: 0.388, y: 0.011, w: 0.040, h: 0.032 },
      killsA: { x: 0.436, y: 0.011, w: 0.032, h: 0.032 },
      clock: { x: 0.480, y: 0.011, w: 0.042, h: 0.032 },
      killsB: { x: 0.530, y: 0.011, w: 0.032, h: 0.032 },
      goldB: { x: 0.591, y: 0.011, w: 0.042, h: 0.032 },
      turretsB: { x: 0.653, y: 0.011, w: 0.014, h: 0.032 },
      lordsB: { x: 0.695, y: 0.011, w: 0.015, h: 0.032 }
    }
  },
  'wec-broadcast-16-9': {
    label: 'Broadcast MPL / WEC26 16:9 (Overlay Siaran)',
    regions: {
      lordsA: { x: 0.368, y: 0.012, w: 0.010, h: 0.022 },
      turretsA: { x: 0.404, y: 0.012, w: 0.009, h: 0.022 },
      goldA: { x: 0.213, y: 0.012, w: 0.035, h: 0.022 },
      killsA: { x: 0.382, y: 0.050, w: 0.026, h: 0.044 },
      clock: { x: 0.480, y: 0.106, w: 0.040, h: 0.024 },
      killsB: { x: 0.592, y: 0.050, w: 0.026, h: 0.044 },
      goldB: { x: 0.754, y: 0.012, w: 0.035, h: 0.022 },
      turretsB: { x: 0.588, y: 0.012, w: 0.009, h: 0.022 },
      lordsB: { x: 0.624, y: 0.012, w: 0.010, h: 0.022 }
    }
  },
  'mlbb-20-9': {
    label: 'HP Layar Lebar 20:9 (scrcpy / USB Mirroring)',
    regions: {
      lordsA: { x: 0.340, y: 0.011, w: 0.015, h: 0.028 },
      turretsA: { x: 0.372, y: 0.011, w: 0.015, h: 0.028 },
      goldA: { x: 0.404, y: 0.011, w: 0.036, h: 0.028 },
      killsA: { x: 0.448, y: 0.010, w: 0.028, h: 0.030 },
      clock: { x: 0.483, y: 0.011, w: 0.034, h: 0.028 },
      killsB: { x: 0.524, y: 0.010, w: 0.028, h: 0.030 },
      goldB: { x: 0.560, y: 0.011, w: 0.036, h: 0.028 },
      turretsB: { x: 0.613, y: 0.011, w: 0.015, h: 0.028 },
      lordsB: { x: 0.645, y: 0.011, w: 0.015, h: 0.028 }
    }
  },
  'mlbb-tablet': {
    label: 'Tablet / iPad 4:3 (Capture Fit 16:9)',
    regions: {
      lordsA: { x: 0.258, y: 0.010, w: 0.018, h: 0.026 },
      turretsA: { x: 0.308, y: 0.010, w: 0.018, h: 0.026 },
      goldA: { x: 0.358, y: 0.010, w: 0.048, h: 0.026 },
      killsA: { x: 0.422, y: 0.009, w: 0.038, h: 0.028 },
      clock: { x: 0.476, y: 0.010, w: 0.048, h: 0.026 },
      killsB: { x: 0.540, y: 0.009, w: 0.038, h: 0.028 },
      goldB: { x: 0.594, y: 0.010, w: 0.048, h: 0.026 },
      turretsB: { x: 0.674, y: 0.010, w: 0.018, h: 0.026 },
      lordsB: { x: 0.724, y: 0.010, w: 0.018, h: 0.026 }
    }
  }
};

const TMPL_W = 16;
const TMPL_H = 24;

function dilate1(vec, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let hit = 0;
      for (let dy = -1; dy <= 1 && !hit; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          if (vec[ny * w + nx]) {
            hit = 1;
            break;
          }
        }
      }
      out[y * w + x] = hit;
    }
  }
  return out;
}

function buildDigitTemplates() {
  const chars = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'K', 'k'];
  const fontSpecs = [
    '900 40px "Arial", "Helvetica", sans-serif',
    '700 40px "Segoe UI", "Roboto", "Arial", sans-serif',
    '800 40px "Chakra Petch", "Segoe UI", sans-serif',
    '800 40px "Barlow Condensed", "Arial Narrow", sans-serif',
    '700 40px "Verdana", "Trebuchet MS", sans-serif'
  ];
  const shears = [0, -0.15]; // upright + slight MLBB italic shear
  const off = document.createElement('canvas');
  off.width = 64;
  off.height = 64;
  const ctx = off.getContext('2d', { willReadFrequently: true });
  const templates = [];

  for (const ch of chars) {
    for (const font of fontSpecs) {
      for (const shear of shears) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, off.width, off.height);
        ctx.translate(off.width / 2, off.height / 2);
        if (shear) ctx.transform(1, 0, shear, 1, 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.font = font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ch, 0, 0);
        ctx.restore();

        const img = ctx.getImageData(0, 0, off.width, off.height).data;
        let minX = off.width;
        let minY = off.height;
        let maxX = -1;
        let maxY = -1;
        for (let y = 0; y < off.height; y++) {
          for (let x = 0; x < off.width; x++) {
            if (img[(y * off.width + x) * 4] > 115) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX < minX || maxY < minY) continue;
        const bw = maxX - minX + 1;
        const bh = maxY - minY + 1;
        const vec = resampleBinaryRegion(img, off.width, minX, minY, bw, bh, 115, false);
        const dilated = dilate1(vec, TMPL_W, TMPL_H);
        let mass = 0;
        for (let i = 0; i < vec.length; i++) mass += vec[i];
        templates.push({ ch, vec, dilated, mass, aspect: bw / bh });
      }
    }
  }
  return templates;
}

function resampleBinaryRegion(rgbaOrGray, stride, bx, by, bw, bh, thresh, isGray = false) {
  const vec = new Uint8Array(TMPL_W * TMPL_H);
  for (let ty = 0; ty < TMPL_H; ty++) {
    const sy0 = by + Math.floor((ty * bh) / TMPL_H);
    const sy1 = Math.max(sy0 + 1, by + Math.floor(((ty + 1) * bh) / TMPL_H));
    for (let tx = 0; tx < TMPL_W; tx++) {
      const sx0 = bx + Math.floor((tx * bw) / TMPL_W);
      const sx1 = Math.max(sx0 + 1, bx + Math.floor(((tx + 1) * bw) / TMPL_W));
      let sum = 0;
      let cnt = 0;
      for (let sy = sy0; sy < sy1 && sy < by + bh; sy++) {
        for (let sx = sx0; sx < sx1 && sx < bx + bw; sx++) {
          sum += isGray ? rgbaOrGray[sy * stride + sx] : rgbaOrGray[(sy * stride + sx) * 4];
          cnt++;
        }
      }
      vec[ty * TMPL_W + tx] = cnt > 0 && sum / cnt >= thresh ? 1 : 0;
    }
  }
  return vec;
}

function otsuThreshold(gray) {
  const hist = new Uint32Array(256);
  let minV = 255;
  let maxV = 0;
  for (let i = 0; i < gray.length; i++) {
    const v = gray[i];
    hist[v]++;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  if (maxV - minV < 26) return -1; // Flat/blank crop (no visible text)
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let maxVar = 0;
  let threshold = Math.round((minV + maxV) * 0.52);
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      threshold = t;
    }
  }
  return Math.max(55, Math.min(225, threshold));
}

function matchGlyph(vec, dilated, aspect, templates, allowedChars) {
  let vecMass = 0;
  for (let i = 0; i < vec.length; i++) vecMass += vec[i];
  if (vecMass === 0) return { ch: '', score: 0 };

  let bestChar = '';
  let bestScore = -1;
  for (const t of templates) {
    if (!allowedChars.has(t.ch)) continue;
    if (t.ch === '1' && aspect > 0.68) continue;
    if (t.ch !== '1' && aspect < 0.24) continue;

    let inter = 0;
    let union = 0;
    let softA = 0;
    let softB = 0;
    for (let i = 0; i < vec.length; i++) {
      const a = vec[i];
      const b = t.vec[i];
      if (a && b) inter++;
      if (a || b) union++;
      if (a && t.dilated[i]) softA++;
      if (b && dilated[i]) softB++;
    }
    const iou = union > 0 ? inter / union : 0;
    const softDice = (softA + softB) / (vecMass + t.mass);
    const aspectDiff = Math.abs(aspect - t.aspect);
    const score = iou * 0.48 + softDice * 0.52 - aspectDiff * 0.2;
    if (score > bestScore) {
      bestScore = score;
      bestChar = t.ch;
    }
  }
  return { ch: bestChar, score: Math.max(0, Math.min(1, bestScore)) };
}

function splitWideBox(bin, w, h, box, medH, depth = 0) {
  if (depth >= 2 || box.w <= Math.max(12, medH * 0.98)) return [box];
  const minSplit = box.x + Math.max(4, Math.floor(box.w * 0.26));
  const maxSplit = box.x + Math.min(box.w - 4, Math.floor(box.w * 0.74));
  let bestX = -1;
  let bestCount = Infinity;
  for (let x = minSplit; x <= maxSplit; x++) {
    let c = 0;
    for (let y = box.y; y < box.y + box.h; y++) {
      if (bin[y * w + x]) c++;
    }
    if (c < bestCount) {
      bestCount = c;
      bestX = x;
    }
  }
  // Only split if there is a clear valley
  if (bestX < 0 || bestCount > box.h * 0.42) return [box];
  const makeSub = (sx, ex) => {
    let minY = h;
    let maxY = -1;
    let minX = w;
    let maxX = -1;
    for (let y = box.y; y < box.y + box.h; y++) {
      for (let x = sx; x <= ex; x++) {
        if (bin[y * w + x]) {
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }
    if (maxY < minY || maxX < minX) return null;
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  };
  const left = makeSub(box.x, bestX - 1);
  const right = makeSub(bestX + 1, box.x + box.w - 1);
  if (!left || !right) return [box];
  return [
    ...splitWideBox(bin, w, h, left, medH, depth + 1),
    ...splitWideBox(bin, w, h, right, medH, depth + 1)
  ];
}

function buildBinaryThumb(bin, w, h, outCanvas) {
  const tw = 76;
  const th = 28;
  outCanvas.width = tw;
  outCanvas.height = th;
  const ctx = outCanvas.getContext('2d');
  const img = ctx.createImageData(tw, th);
  const d = img.data;
  for (let y = 0; y < th; y++) {
    const sy = Math.min(h - 1, Math.floor((y * h) / th));
    for (let x = 0; x < tw; x++) {
      const sx = Math.min(w - 1, Math.floor((x * w) / tw));
      const v = bin[sy * w + sx] ? 255 : 16;
      const p = (y * tw + x) * 4;
      d[p] = v;
      d[p + 1] = v;
      d[p + 2] = v;
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return outCanvas.toDataURL('image/png');
}

function extractBinary(rgba, w, h, { polarity = 'light', thresholdBias = 0 } = {}) {
  // Sample border RGB to compute adaptive background color (so cyan '30' & coral-red '36' pop cleanly!)
  let br = 0;
  let bg = 0;
  let bb = 0;
  let bCnt = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (y <= 1 || y >= h - 2 || x <= 1 || x >= w - 2) {
        const p = (y * w + x) * 4;
        br += rgba[p];
        bg += rgba[p + 1];
        bb += rgba[p + 2];
        bCnt++;
      }
    }
  }
  const bgR = bCnt > 0 ? br / bCnt : 20;
  const bgG = bCnt > 0 ? bg / bCnt : 20;
  const bgB = bCnt > 0 ? bb / bCnt : 20;
  const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;

  const gray = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const p = i * 4;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const maxCh = Math.max(r, g, b);
      // Combine luminance & RGB distance from border background — preserves white, gold, cyan (Blue kills) & coral-red (Red kills)!
      const dist = Math.hypot(r - bgR, g - bgG, b - bgB) * 0.72;
      const brightScore = Math.max(lum, maxCh * 0.92);
      const v = lum >= bgLum - 16 ? Math.min(255, Math.round(brightScore * 0.55 + dist * 0.68)) : Math.round(lum * 0.45);
      gray[i] = Math.max(0, Math.min(255, v));
    }
  }

  let effectivePolarity = polarity;
  if (polarity === 'auto') {
    effectivePolarity = bgLum > 140 ? 'dark' : 'light';
  }

  const base = effectivePolarity === 'dark'
    ? (() => {
        const inv = new Uint8Array(gray.length);
        for (let i = 0; i < gray.length; i++) inv[i] = 255 - gray[i];
        return inv;
      })()
    : gray;

  const autoT = otsuThreshold(base);
  const bin = new Uint8Array(w * h);
  if (autoT < 0) {
    return { bin, thresh: -1, flat: true, fgRatio: 0 };
  }
  const thresh = Math.max(40, Math.min(238, autoT + Math.round(thresholdBias)));

  let active = 0;
  for (let i = 0; i < base.length; i++) {
    if (base[i] >= thresh) {
      bin[i] = 1;
      active++;
    }
  }

  // Remove isolated 1px speckles
  const clean = new Uint8Array(w * h);
  let fg = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (!bin[idx]) continue;
      const nb =
        bin[idx - 1] +
        bin[idx + 1] +
        bin[idx - w] +
        bin[idx + w];
      if (nb >= 1) {
        clean[idx] = 1;
        fg++;
      }
    }
  }

  // Remove full-width top/bottom 1-3px border bars accidentally captured in ROI
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    for (let x = 0; x < w; x++) rowSum += clean[y * w + x];
    if (rowSum > w * 0.88) {
      for (let x = 0; x < w; x++) clean[y * w + x] = 0;
    }
  }

  return { bin: clean, thresh, flat: false, fgRatio: fg / (w * h) };
}

function readRoiCanvas(cropCanvas, thumbCanvas, kind, templates, opts, maxVal) {
  const w = cropCanvas.width;
  const h = cropCanvas.height;
  const ctx = cropCanvas.getContext('2d', { willReadFrequently: true });
  const rgba = ctx.getImageData(0, 0, w, h).data;

  const { bin, flat, fgRatio } = extractBinary(rgba, w, h, opts);
  const previewUrl = buildBinaryThumb(bin, w, h, thumbCanvas);

  if (flat || fgRatio < 0.015) {
    return { text: '', value: null, confidence: 0, reason: 'Kosong / kontras kurang', previewUrl };
  }
  if (fgRatio > 0.56) {
    return { text: '', value: null, confidence: 0, reason: 'Terlalu terang / bukan angka HUD', previewUrl };
  }

  const colCounts = new Uint16Array(w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (bin[y * w + x]) colCounts[x]++;
    }
  }

  const minCol = h > 54 ? 2 : 1;
  const spans = [];
  let inRun = false;
  let startX = 0;
  for (let x = 0; x < w; x++) {
    const active = colCounts[x] >= minCol;
    if (active && !inRun) {
      inRun = true;
      startX = x;
    } else if (!active && inRun) {
      inRun = false;
      if (x - startX >= 2) spans.push([startX, x - 1]);
    }
  }
  if (inRun && w - startX >= 2) spans.push([startX, w - 1]);

  if (!spans.length) {
    return { text: '', value: null, confidence: 0, reason: 'Tidak ada angka terdeteksi', previewUrl };
  }

  const rawBoxes = [];
  let globalMinY = h;
  for (const [sx, ex] of spans) {
    let minY = h;
    let maxY = -1;
    let filled = 0;
    for (let y = 0; y < h; y++) {
      for (let x = sx; x <= ex; x++) {
        if (bin[y * w + x]) {
          filled++;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxY < minY || filled < 6) continue;
    const bw = ex - sx + 1;
    const bh = maxY - minY + 1;
    if (bh < 4 || bh > h * 0.99 || bw > w * 0.96) continue;
    if (minY < globalMinY) globalMinY = minY;
    rawBoxes.push({ x: sx, y: minY, w: bw, h: bh, filled });
  }

  if (!rawBoxes.length) {
    return { text: '', value: null, confidence: 0, reason: 'Kotak terlalu sempit / penuh', previewUrl };
  }

  const sortedH = rawBoxes.map((b) => b.h).sort((a, b) => a - b);
  const medH = sortedH[Math.floor(sortedH.length * 0.65)] || h * 0.5;

  // Split glued/touching digits
  const boxes = [];
  for (const b of rawBoxes) {
    if (b.h >= medH * 0.65 && b.w > medH * 0.98) {
      boxes.push(...splitWideBox(bin, w, h, b, medH));
    } else {
      boxes.push(b);
    }
  }

  const allowed =
    kind === 'gold'
      ? new Set(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'K', 'k'])
      : new Set(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);

  let out = '';
  let confSum = 0;
  let confCount = 0;
  for (const b of boxes) {
    const midCenterY = b.y + b.h / 2;
    // Decimal dot in gold (e.g., 10.2K, 48.6K)
    if (kind === 'gold' && b.h < medH * 0.52 && b.w < medH * 0.55 && midCenterY > globalMinY + medH * 0.42) {
      out += '.';
      continue;
    }
    // Colon in clock (e.g., 04:06, 12:34) — tolerant to 1 compression pixel in middle
    if (kind === 'clock' && b.w < medH * 0.52 && b.h >= medH * 0.3) {
      const midY0 = Math.max(b.y, Math.floor(b.y + b.h * 0.42));
      const midY1 = Math.min(b.y + b.h - 1, Math.floor(b.y + b.h * 0.58));
      let midFg = 0;
      let midTot = 0;
      for (let y = midY0; y <= midY1; y++) {
        for (let x = b.x; x < b.x + b.w; x++) {
          midFg += bin[y * w + x];
          midTot++;
        }
      }
      if (midTot > 0 && midFg / midTot < 0.25) {
        out += ':';
        continue;
      }
    }
    if (b.h < medH * 0.46) continue;
    // Reject flat horizontal stripes, stretched menu bars, and tiny noise specks that masquerade as digits
    if (b.h < Math.max(8, h * 0.34)) continue;
    const glyphAspect = b.w / b.h;
    if (glyphAspect > 1.25) continue;
    const boxFill = b.filled / (b.w * b.h);
    if (boxFill > 0.9 && glyphAspect > 0.5) continue;

    const vec = resampleBinaryRegion(bin, w, b.x, b.y, b.w, b.h, 1, true);
    const dil = dilate1(vec, TMPL_W, TMPL_H);
    const matched = matchGlyph(vec, dil, glyphAspect, templates, allowed);
    if (matched.score >= 0.5 && matched.ch) {
      out += matched.ch === 'k' ? 'K' : matched.ch;
      confSum += matched.score;
      confCount++;
    }
  }

  const confidence = confCount > 0 ? Math.min(1, confSum / confCount) : 0;
  const parsed = parseFieldText(out, kind, confidence, maxVal);
  return { ...parsed, previewUrl };
}

function parseFieldText(rawText, kind, confidence, maxVal) {
  const clean = String(rawText || '').trim();
  if (!clean) {
    return { text: '', value: null, confidence, reason: 'Karakter tidak terbaca' };
  }
  if (confidence < 0.68) {
    return { text: '', value: null, confidence, reason: `Keyakinan rendah (${Math.round(confidence * 100)}%)` };
  }

  if (kind === 'int') {
    const digits = clean.replace(/[^0-9]/g, '');
    if (!digits || digits.length > 3) {
      return { text: clean, value: null, confidence, reason: 'Format angka salah' };
    }
    const val = Number(digits);
    if (Number.isFinite(maxVal) && val > maxVal) {
      return { text: digits, value: null, confidence, reason: `Melebihi batas (${maxVal})` };
    }
    return { text: digits, value: val, confidence, reason: 'OK' };
  }

  if (kind === 'gold') {
    const decM = clean.match(/^(\d{1,3})\.(\d)K?$/i);
    const intKM = !decM ? clean.match(/^(\d{1,3})K$/i) : null;
    const earlyM = !decM && !intKM ? clean.match(/^([1-9]\d{2})$/) : null; // Early-game raw gold 100..999 before 'k' appears
    const zeroM = !decM && !intKM && !earlyM && /^0{1,3}$/.test(clean);
    const m = decM || intKM;
    if (m || earlyM || zeroM) {
      if (zeroM) {
        return { text: '0', value: 0, confidence, reason: 'OK' };
      }
      if (earlyM) {
        const raw = Number(earlyM[1]);
        return { text: String(raw), value: raw, confidence, reason: 'OK' };
      }
      const whole = Number(m[1]);
      const dec = decM ? Number(decM[2]) : null;
      const hasK = clean.toUpperCase().includes('K') || dec !== null;
      const val = hasK ? Math.round((whole + (dec || 0) / 10) * 1000) : whole;
      const cap = Number.isFinite(maxVal) ? maxVal : 250000;
      if (val > cap) {
        return {
          text: hasK ? `${whole}.${dec ?? 0}K` : String(val),
          value: null,
          confidence,
          reason: `Gold tidak wajar (>${Math.round(cap / 1000)}K)`
        };
      }
      return { text: hasK ? `${whole}.${dec ?? 0}K` : String(val), value: val, confidence, reason: 'OK' };
    }
    return { text: '', value: null, confidence, reason: 'Bukan angka gold (contoh: 300 / 12.5K)' };
  }

  if (kind === 'clock') {
    const m = clean.match(/(\d{1,2}):?(\d{2})/);
    if (m) {
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      if (mins <= 90 && secs < 60) {
        return {
          text: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
          value: mins * 60 + secs,
          confidence,
          reason: 'OK'
        };
      }
    }
    return { text: clean, value: null, confidence, reason: 'Format jam MM:SS salah' };
  }

  return { text: clean, value: null, confidence, reason: 'Format tidak dikenal' };
}

export class MlbbSpectatorOcrController {
  constructor({ canvasEl, onRegionsChanged, onSelectionChanged, onReading, onTelemetryReady, onStatus }) {
    this.canvasEl = canvasEl;
    this.ctx = canvasEl?.getContext('2d', { willReadFrequently: true }) || null;
    this.onRegionsChanged = onRegionsChanged || (() => {});
    this.onSelectionChanged = onSelectionChanged || (() => {});
    this.onReading = onReading || (() => {});
    this.onTelemetryReady = onTelemetryReady || (() => {});
    this.onStatus = onStatus || (() => {});

    this.videoEl = document.createElement('video');
    this.videoEl.muted = true;
    this.videoEl.playsInline = true;
    this.videoEl.autoplay = true;
    this.videoEl.loop = true;

    this.imageEl = null;
    this.objectUrl = '';
    this.mediaMode = 'none'; // 'none' | 'stream' | 'video-file' | 'image-file'

    this.cropCanvas = document.createElement('canvas');
    this.cropCtx = this.cropCanvas.getContext('2d', { willReadFrequently: true });
    this.thumbCanvas = document.createElement('canvas');
    this.templates = null;

    this.stream = null;
    this.regions = structuredClone(OCR_PRESETS['mlbb-16-9'].regions);
    this.selectedKey = 'killsA';
    this.autoSyncEnabled = false;
    this.polarity = 'light';
    this.thresholdBias = 0;
    this.lastReadings = {};
    this.stabilityBuffer = {};
    this.lastSentValues = {};
    this.hudDetected = null;
    this.nonHudStreak = 0;
    this.zoomMode = 'top-bar'; // 'top-bar' (~5x zoomed HUD calibrator) | 'full' (16:9 full frame)
    this.calibrateCooldownUntil = 0;

    this.rafId = 0;
    this.ocrTimer = null;
    this.dragState = null;

    this.bindCanvasPointer();
  }

  ensureTemplates() {
    if (!this.templates) {
      this.templates = buildDigitTemplates();
    }
  }

  setOptions({ polarity, thresholdBias } = {}) {
    if (polarity && ['auto', 'light', 'dark'].includes(polarity)) {
      this.polarity = polarity;
    }
    if (thresholdBias !== undefined && Number.isFinite(Number(thresholdBias))) {
      this.thresholdBias = Math.max(-50, Math.min(50, Math.round(Number(thresholdBias))));
    }
    if (this.isActive()) this.runOcrPass();
  }

  setRegions(regions) {
    if (!regions || typeof regions !== 'object') return;
    const merged = structuredClone(OCR_PRESETS['mlbb-16-9'].regions);
    for (const def of OCR_FIELD_DEFS) {
      if (regions[def.key]) {
        merged[def.key] = { ...merged[def.key], ...regions[def.key] };
      }
    }
    this.regions = merged;
    this.drawPreview();
    this.onSelectionChanged(this.selectedKey, this.regions[this.selectedKey]);
    if (this.mediaMode === 'image-file') this.runOcrPass();
  }

  getViewRect() {
    if (this.zoomMode === 'top-bar') {
      return { vx: 0.18, vy: 0, vw: 0.64, vh: 0.166 };
    }
    return { vx: 0, vy: 0, vw: 1, vh: 1 };
  }

  setZoomMode(mode) {
    this.zoomMode = mode === 'full' ? 'full' : 'top-bar';
    if (this.canvasEl) {
      this.canvasEl.width = 960;
      this.canvasEl.height = this.zoomMode === 'top-bar' ? 140 : 540;
    }
    this.drawPreview();
  }

  selectRegion(key) {
    if (!this.regions[key]) return;
    this.selectedKey = key;
    this.drawPreview();
    this.onSelectionChanged(key, this.regions[key]);
  }

  getRefSize() {
    const { w, h } = this.getSourceSize();
    return { w: w > 0 ? w : 1920, h: h > 0 ? h : 1080 };
  }

  roundRegions(regions) {
    const out = {};
    for (const def of OCR_FIELD_DEFS) {
      const r = regions[def.key];
      if (!r) continue;
      const w = Math.max(0.008, Math.min(0.5, Number(r.w) || 0.02));
      const h = Math.max(0.01, Math.min(0.3, Number(r.h) || 0.03));
      out[def.key] = {
        x: Math.round(Math.max(0, Math.min(1 - w, Number(r.x) || 0)) * 10000) / 10000,
        y: Math.round(Math.max(0, Math.min(1 - h, Number(r.y) || 0)) * 10000) / 10000,
        w: Math.round(w * 10000) / 10000,
        h: Math.round(h * 10000) / 10000
      };
    }
    return out;
  }

  setRegionBoxPx(key, { x, y, w, h }, commit = true) {
    const cur = this.regions[key];
    if (!cur) return;
    const ref = this.getRefSize();
    const nw = w !== undefined ? Math.max(0.008, Math.min(0.5, Number(w) / ref.w)) : cur.w;
    const nh = h !== undefined ? Math.max(0.01, Math.min(0.3, Number(h) / ref.h)) : cur.h;
    const nx = x !== undefined ? Math.max(0, Math.min(1 - nw, Number(x) / ref.w)) : Math.min(cur.x, 1 - nw);
    const ny = y !== undefined ? Math.max(0, Math.min(1 - nh, Number(y) / ref.h)) : Math.min(cur.y, 1 - nh);
    this.regions[key] = {
      x: Math.round(nx * 10000) / 10000,
      y: Math.round(ny * 10000) / 10000,
      w: Math.round(nw * 10000) / 10000,
      h: Math.round(nh * 10000) / 10000
    };
    this.selectedKey = key;
    this.calibrateCooldownUntil = Date.now() + 1500;
    this.stabilityBuffer = {};
    this.drawPreview();
    if (this.isActive()) this.runOcrPass();
    this.onSelectionChanged(key, this.regions[key]);
    if (commit) this.onRegionsChanged(this.roundRegions(this.regions));
  }

  setAutoSync(enabled) {
    this.autoSyncEnabled = Boolean(enabled);
    if (!enabled) {
      this.stabilityBuffer = {};
    } else {
      this.lastSentValues = {};
    }
    this.emitStatus();
  }

  resetSyncCache() {
    this.stabilityBuffer = {};
    this.lastSentValues = {};
    this.hudDetected = null;
    this.nonHudStreak = 0;
  }

  isActive() {
    if (this.mediaMode === 'stream') return Boolean(this.stream && this.stream.active);
    if (this.mediaMode === 'video-file') return Boolean(this.videoEl && this.videoEl.src);
    if (this.mediaMode === 'image-file') return Boolean(this.imageEl && this.imageEl.complete && this.imageEl.naturalWidth > 0);
    return false;
  }

  getSourceElement() {
    if (this.mediaMode === 'image-file') return this.imageEl;
    return this.videoEl;
  }

  getSourceSize() {
    if (this.mediaMode === 'image-file' && this.imageEl) {
      return { w: this.imageEl.naturalWidth || 0, h: this.imageEl.naturalHeight || 0 };
    }
    return { w: this.videoEl.videoWidth || 0, h: this.videoEl.videoHeight || 0 };
  }

  async listVideoDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter((d) => d.kind === 'videoinput');
    } catch {
      return [];
    }
  }

  async startScreenCapture() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getDisplayMedia) {
      throw new Error(
        'Browser memblokir Screen Capture pada alamat HTTP LAN. Buka Admin melalui http://localhost:3456 atau http://127.0.0.1:3456 di PC penangkap layar MLBB (atau gunakan HTTPS).'
      );
    }
    this.stop();
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 15, max: 30 } },
      audio: false
    });
    await this.attachStream(stream, 'Screen / Window Capture');
  }

  async startCameraCapture(deviceId = '') {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        'Browser memblokir Virtual Cam / Capture Card pada alamat HTTP LAN. Buka Admin melalui http://localhost:3456 atau http://127.0.0.1:3456 di PC OBS (atau gunakan HTTPS).'
      );
    }
    this.stop();
    const constraints = {
      video: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 15, max: 30 }
      },
      audio: false
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    await this.attachStream(stream, 'Capture Card / OBS Virtual Cam');
  }

  async startImageFile(file) {
    this.stop();
    const url = URL.createObjectURL(file);
    this.objectUrl = url;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('Gagal memuat gambar screenshot.'));
      img.src = url;
    });
    this.ensureTemplates();
    this.imageEl = img;
    this.mediaMode = 'image-file';
    this.sourceLabel = `Tes Gambar: ${file.name}`;
    this.resetSyncCache();
    this.drawPreview();
    this.runOcrPass();
    this.emitStatus();
  }

  async startVideoFile(file) {
    this.stop();
    const url = URL.createObjectURL(file);
    this.objectUrl = url;
    this.ensureTemplates();
    this.videoEl.srcObject = null;
    this.videoEl.src = url;
    this.mediaMode = 'video-file';
    this.sourceLabel = `Tes Video: ${file.name}`;
    await this.videoEl.play();
    this.resetSyncCache();
    this.startLoops();
    this.emitStatus();
  }

  async attachStream(stream, sourceLabel) {
    this.ensureTemplates();
    this.stream = stream;
    this.mediaMode = 'stream';
    this.sourceLabel = sourceLabel;
    this.videoEl.src = '';
    this.videoEl.srcObject = stream;
    const track = stream.getVideoTracks()[0];
    if (track) {
      track.addEventListener('ended', () => this.stop());
    }
    await this.videoEl.play();
    this.resetSyncCache();
    this.startLoops();
    this.emitStatus();
  }

  stop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    if (this.ocrTimer) clearInterval(this.ocrTimer);
    this.ocrTimer = null;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.videoEl.srcObject = null;
    this.videoEl.removeAttribute('src');
    this.imageEl = null;
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = '';
    }
    this.mediaMode = 'none';
    this.hudDetected = null;
    this.nonHudStreak = 0;
    this.drawPreview();
    this.emitStatus();
  }

  emitStatus() {
    const running = this.isActive();
    const { w, h } = this.getSourceSize();
    this.onStatus({
      connected: running,
      mediaMode: this.mediaMode,
      autoSync: this.autoSyncEnabled,
      hudDetected: this.hudDetected,
      sourceLabel: running ? `${this.sourceLabel} (${w}×${h})` : 'Belum tersambung'
    });
  }

  startLoops() {
    const drawFrame = () => {
      if (!this.isActive() || this.mediaMode === 'image-file') return;
      this.drawPreview();
      this.rafId = requestAnimationFrame(drawFrame);
    };
    this.rafId = requestAnimationFrame(drawFrame);

    if (this.ocrTimer) clearInterval(this.ocrTimer);
    this.ocrTimer = setInterval(() => this.runOcrPass(), 450);
  }

  drawPreview() {
    if (!this.canvasEl || !this.ctx) return;
    const cw = this.canvasEl.width;
    const ch = this.canvasEl.height;
    const ctx = this.ctx;
    const v = this.getViewRect();
    const { w: sw, h: sh } = this.getSourceSize();

    ctx.clearRect(0, 0, cw, ch);
    if (this.isActive() && sw > 0 && sh > 0) {
      ctx.drawImage(this.getSourceElement(), v.vx * sw, v.vy * sh, v.vw * sw, v.vh * sh, 0, 0, cw, ch);
    } else {
      ctx.fillStyle = '#090612';
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = 'rgba(255,255,255,0.58)';
      ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Hubungkan OBS Virtual Cam / Layar Spectator MLBB / Tes Gambar untuk kalibrasi kotak OCR', cw / 2, ch / 2);
    }

    OCR_FIELD_DEFS.forEach((def, idx) => {
      const r = this.regions[def.key];
      if (!r) return;
      const rx = ((r.x - v.vx) / v.vw) * cw;
      const ry = ((r.y - v.vy) / v.vh) * ch;
      const rw = (r.w / v.vw) * cw;
      const rh = (r.h / v.vh) * ch;
      const isSel = def.key === this.selectedKey;

      ctx.save();
      ctx.strokeStyle = isSel ? '#ffffff' : def.color;
      ctx.lineWidth = isSel ? 2.6 : 1.7;
      ctx.fillStyle = isSel ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.10)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      if (isSel) {
        ctx.strokeStyle = def.color;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(rx + 1.5, ry + 1.5, Math.max(2, rw - 3), Math.max(2, rh - 3));
      }

      const handle = Math.min(8, Math.max(5, Math.min(rw, rh) * 0.35));
      ctx.fillStyle = def.color;
      ctx.fillRect(rx + rw - handle, ry + rh - handle, handle, handle);

      const reading = this.lastReadings[def.key];
      const valTag = reading?.value !== null && reading?.value !== undefined ? `: ${reading.text}` : '';
      const label = `${def.label.replace(' Blue', ' B').replace(' Red', ' R').replace('Timer Match', 'Timer')}${valTag}`;
      ctx.font = isSel ? '700 10.5px "Chakra Petch", sans-serif' : '600 9.5px "Chakra Petch", sans-serif';
      const tw = ctx.measureText(label).width + 8;
      // Stagger labels below boxes in zoom mode so neighboring tags never obscure digits or each other
      const rowOff = this.zoomMode === 'top-bar' ? (idx % 2) * 18 : 0;
      const tagY = this.zoomMode === 'top-bar' ? Math.min(ch - 15, ry + rh + 5 + rowOff) : ry > 18 ? ry - 16 : ry + rh + 2;
      ctx.fillStyle = isSel ? def.color : 'rgba(8, 5, 16, 0.9)';
      ctx.fillRect(rx, tagY, tw, 14);
      ctx.fillStyle = isSel ? '#090612' : def.color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(label, rx + 4, tagY + 2);
      ctx.restore();
    });
  }

  runOcrPass() {
    const { w: vw, h: vh } = this.getSourceSize();
    if (!this.isActive() || vw < 64) return;
    this.ensureTemplates();

    const srcEl = this.getSourceElement();
    const readings = {};
    const validKeys = [];
    const isStaticImage = this.mediaMode === 'image-file';

    for (const def of OCR_FIELD_DEFS) {
      const r = this.regions[def.key];
      if (!r) continue;
      const sx = Math.max(0, Math.floor(r.x * vw));
      const sy = Math.max(0, Math.floor(r.y * vh));
      const sw = Math.max(8, Math.floor(r.w * vw));
      const sh = Math.max(8, Math.floor(r.h * vh));

      // Normalize crop height to ~52px for clean, font-matched segmentation regardless of 720p/1080p/4K
      const targetH = 52;
      const scale = Math.max(2, Math.min(5, targetH / sh));
      this.cropCanvas.width = Math.min(360, Math.max(24, Math.round(sw * scale)));
      this.cropCanvas.height = Math.min(120, Math.max(24, Math.round(sh * scale)));
      this.cropCtx.imageSmoothingEnabled = true;
      this.cropCtx.imageSmoothingQuality = 'high';
      this.cropCtx.drawImage(srcEl, sx, sy, sw, sh, 0, 0, this.cropCanvas.width, this.cropCanvas.height);

      const res = readRoiCanvas(
        this.cropCanvas,
        this.thumbCanvas,
        def.kind,
        this.templates,
        {
          polarity: this.polarity,
          thresholdBias: this.thresholdBias
        },
        def.max
      );
      readings[def.key] = res;
      if (res.value !== null && res.value >= 0 && res.value <= def.max) {
        validKeys.push(def.key);
      }
    }

    // Frame-level HUD Presence Gate with 4-frame hysteresis (~1.8s) so brief VFX flashes never kill live sync
    const hasValidClock = validKeys.includes('clock');
    const hasBothKills = validKeys.includes('killsA') && validKeys.includes('killsB');
    const hasBothGold = validKeys.includes('goldA') && validKeys.includes('goldB');
    const frameLooksLikeHud = validKeys.length >= 4 && (hasValidClock || hasBothKills || hasBothGold);
    if (frameLooksLikeHud) {
      this.nonHudStreak = 0;
    } else {
      this.nonHudStreak = (this.nonHudStreak || 0) + 1;
    }
    const prevHudDetected = this.hudDetected;
    const hudDetected = isStaticImage
      ? frameLooksLikeHud
      : frameLooksLikeHud
      ? true
      : this.nonHudStreak >= 4
      ? false
      : Boolean(this.hudDetected);
    this.hudDetected = hudDetected;

    const verifiedPayload = {};
    let hasUpdates = false;
    const isCalibrating = Boolean(this.dragState) || Date.now() < this.calibrateCooldownUntil;
    if (!isStaticImage) {
      if (isCalibrating) {
        this.stabilityBuffer = {};
      } else if (!frameLooksLikeHud) {
        if (this.nonHudStreak >= 4) {
          this.stabilityBuffer = {};
        }
      } else if (this.autoSyncEnabled) {
        const forceFields = [];
        for (const def of OCR_FIELD_DEFS) {
          const res = readings[def.key];
          if (!res || res.value === null || res.value < 0 || res.value > def.max) continue;
          const prevSent = this.lastSentValues[def.key];
          const delta = prevSent === undefined ? 0 : res.value - prevSent;
          const apiField = def.key === 'clock' ? 'gameTimeSec' : def.key;

          // Smooth live forward steps for Clock (ticks every 1s) & Gold (ticks every ~1s)
          if (def.key === 'clock' && res.value !== prevSent && res.confidence >= 0.72 && (prevSent === undefined || (delta > 0 && delta <= 5))) {
            verifiedPayload.gameTimeSec = res.value;
            this.lastSentValues.clock = res.value;
            delete this.stabilityBuffer[def.key];
            hasUpdates = true;
            continue;
          }
          if ((def.key === 'goldA' || def.key === 'goldB') && res.confidence >= 0.75 && (prevSent === undefined || (delta > 0 && delta <= 2500))) {
            verifiedPayload[def.key] = res.value;
            this.lastSentValues[def.key] = res.value;
            delete this.stabilityBuffer[def.key];
            hasUpdates = true;
            continue;
          }

          // Track consistent stability across frames (including lower/new-game values so a single side never freezes permanently!)
          const buf = this.stabilityBuffer[def.key];
          if (buf && buf.val === res.value) {
            buf.streak += 1;
          } else {
            this.stabilityBuffer[def.key] = { val: res.value, streak: 1 };
          }
          const isBackwardOrBigJump = prevSent !== undefined && (res.value < prevSent || (def.key === 'clock' && delta > 5));
          const needed = isBackwardOrBigJump ? 4 : 2; // 2 frames (~0.9s) normal, 4 frames (~1.8s) to recover from game switch/stuck side
          if (this.stabilityBuffer[def.key].streak >= needed && prevSent !== res.value) {
            verifiedPayload[apiField] = res.value;
            this.lastSentValues[def.key] = res.value;
            if (isBackwardOrBigJump) forceFields.push(apiField);
            hasUpdates = true;
          }
        }
        if (forceFields.length > 0) {
          verifiedPayload._forceResync = true;
        }
      }
    }

    this.lastReadings = readings;
    this.onReading(readings);
    if (isStaticImage) this.drawPreview();
    if (prevHudDetected !== hudDetected) this.emitStatus();

    if (this.autoSyncEnabled && !isStaticImage && !isCalibrating && frameLooksLikeHud && hasUpdates && Object.keys(verifiedPayload).length > 0) {
      const useForce = Boolean(verifiedPayload._forceResync);
      delete verifiedPayload._forceResync;
      this.onTelemetryReady({ source: 'browser-ocr', ...(useForce ? { forceSync: true } : {}), ...verifiedPayload });
    }
  }

  forcePushNow() {
    if (!this.isActive()) {
      throw new Error('Belum ada sumber video / gambar aktif.');
    }
    this.runOcrPass();
    const payload = { source: 'browser-ocr', forceSync: true };
    let count = 0;
    for (const def of OCR_FIELD_DEFS) {
      const r = this.lastReadings[def.key];
      if (r && r.value !== null && r.value >= 0 && r.value <= def.max) {
        const apiField = def.key === 'clock' ? 'gameTimeSec' : def.key;
        payload[apiField] = r.value;
        this.lastSentValues[def.key] = r.value;
        count++;
      }
    }
    if (!count) {
      throw new Error('Belum ada angka OCR yang terbaca valid. Geser kotak tepat ke angka lalu cek preview hitam-putih.');
    }
    this.onTelemetryReady(payload);
    return count;
  }

  bindCanvasPointer() {
    if (!this.canvasEl) return;

    const toNorm = (evt) => {
      const rect = this.canvasEl.getBoundingClientRect();
      const v = this.getViewRect();
      const fx = Math.max(0, Math.min(1, (evt.clientX - rect.left) / rect.width));
      const fy = Math.max(0, Math.min(1, (evt.clientY - rect.top) / rect.height));
      return {
        nx: Math.max(0, Math.min(1, v.vx + fx * v.vw)),
        ny: Math.max(0, Math.min(1, v.vy + fy * v.vh))
      };
    };

    this.canvasEl.addEventListener('pointerdown', (e) => {
      const { nx, ny } = toNorm(e);
      const v = this.getViewRect();
      for (let i = OCR_FIELD_DEFS.length - 1; i >= 0; i--) {
        const key = OCR_FIELD_DEFS[i].key;
        const r = this.regions[key];
        if (!r) continue;
        if (nx >= r.x && nx <= r.x + r.w && ny >= r.y && ny <= r.y + r.h) {
          this.selectedKey = key;
          const rxPad = Math.min(0.012 * v.vw / 0.64, Math.max(0.004, r.w * 0.35));
          const ryPad = Math.min(0.018 * v.vh / 0.166, Math.max(0.007, r.h * 0.35));
          const nearResize = nx >= r.x + r.w - rxPad && ny >= r.y + r.h - ryPad;
          this.dragState = {
            key,
            mode: nearResize ? 'resize' : 'move',
            startNx: nx,
            startNy: ny,
            orig: { ...r }
          };
          this.stabilityBuffer = {};
          this.canvasEl.setPointerCapture(e.pointerId);
          this.drawPreview();
          this.onSelectionChanged(key, r);
          return;
        }
      }
    });

    this.canvasEl.addEventListener('pointermove', (e) => {
      if (!this.dragState) return;
      const { nx, ny } = toNorm(e);
      const dx = nx - this.dragState.startNx;
      const dy = ny - this.dragState.startNy;
      const o = this.dragState.orig;
      const r = this.regions[this.dragState.key];
      if (!r) return;

      if (this.dragState.mode === 'move') {
        r.x = Math.max(0, Math.min(1 - o.w, o.x + dx));
        r.y = Math.max(0, Math.min(1 - o.h, o.y + dy));
      } else {
        r.w = Math.max(0.008, Math.min(0.5, Math.min(1 - o.x, o.w + dx)));
        r.h = Math.max(0.01, Math.min(0.3, Math.min(1 - o.y, o.h + dy)));
      }
      this.drawPreview();
      this.onSelectionChanged(this.dragState.key, r);
      if (this.mediaMode === 'image-file') this.runOcrPass();
    });

    const finishDrag = () => {
      if (!this.dragState) return;
      const key = this.dragState.key;
      this.dragState = null;
      this.calibrateCooldownUntil = Date.now() + 1500;
      this.stabilityBuffer = {};
      const cleaned = this.roundRegions(this.regions);
      this.regions = cleaned;
      this.onSelectionChanged(key, cleaned[key]);
      this.onRegionsChanged(cleaned);
      if (this.isActive()) this.runOcrPass();
    };

    this.canvasEl.addEventListener('pointerup', finishDrag);
    this.canvasEl.addEventListener('pointercancel', finishDrag);
  }
}
