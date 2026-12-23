// =========================================================
// MLBB SPECTATOR AUTO-READER (ZERO-DEPENDENCY BROWSER OCR)
// Uses WebRTC Capture (OBS Virtual Cam / Capture Card / Screen Share)
// + Canvas Adaptive Thresholding + Multi-Template Digit Matcher
// + Interactive Drag/Resize ROI Calibrator + 2-Frame Stability Filter
// =========================================================

export const OCR_FIELD_DEFS = [
  { key: 'killsA', label: 'Kills Blue', color: '#38bdf8', kind: 'int', max: 200 },
  { key: 'killsB', label: 'Kills Red', color: '#f43f5e', kind: 'int', max: 200 },
  { key: 'goldA', label: 'Gold Blue', color: '#facc15', kind: 'gold', max: 250000 },
  { key: 'goldB', label: 'Gold Red', color: '#fb923c', kind: 'gold', max: 250000 },
  { key: 'turretsA', label: 'Turret Blue', color: '#2dd4bf', kind: 'int', max: 9 },
  { key: 'turretsB', label: 'Turret Red', color: '#f472b6', kind: 'int', max: 9 },
  { key: 'clock', label: 'Timer Match', color: '#c084fc', kind: 'clock', max: 5400 }
];

export const OCR_PRESETS = {
  'mlbb-16-9': {
    label: 'MLBB Spectator 16:9 (1080p / Capture Card / Emulator)',
    regions: {
      killsA: { x: 0.445, y: 0.012, w: 0.036, h: 0.038 },
      killsB: { x: 0.519, y: 0.012, w: 0.036, h: 0.038 },
      goldA: { x: 0.375, y: 0.015, w: 0.056, h: 0.032 },
      goldB: { x: 0.569, y: 0.015, w: 0.056, h: 0.032 },
      turretsA: { x: 0.338, y: 0.015, w: 0.028, h: 0.032 },
      turretsB: { x: 0.634, y: 0.015, w: 0.028, h: 0.032 },
      clock: { x: 0.478, y: 0.048, w: 0.044, h: 0.026 }
    }
  },
  'mlbb-20-9': {
    label: 'HP Layar Lebar 20:9 (scrcpy / USB Mirroring)',
    regions: {
      killsA: { x: 0.452, y: 0.014, w: 0.032, h: 0.04 },
      killsB: { x: 0.516, y: 0.014, w: 0.032, h: 0.04 },
      goldA: { x: 0.39, y: 0.017, w: 0.05, h: 0.034 },
      goldB: { x: 0.56, y: 0.017, w: 0.05, h: 0.034 },
      turretsA: { x: 0.356, y: 0.017, w: 0.025, h: 0.034 },
      turretsB: { x: 0.619, y: 0.017, w: 0.025, h: 0.034 },
      clock: { x: 0.481, y: 0.052, w: 0.038, h: 0.028 }
    }
  },
  'mlbb-tablet': {
    label: 'Tablet / iPad 4:3 (Capture Fit 16:9)',
    regions: {
      killsA: { x: 0.436, y: 0.012, w: 0.042, h: 0.038 },
      killsB: { x: 0.522, y: 0.012, w: 0.042, h: 0.038 },
      goldA: { x: 0.356, y: 0.015, w: 0.064, h: 0.032 },
      goldB: { x: 0.58, y: 0.015, w: 0.064, h: 0.032 },
      turretsA: { x: 0.314, y: 0.015, w: 0.032, h: 0.032 },
      turretsB: { x: 0.654, y: 0.015, w: 0.032, h: 0.032 },
      clock: { x: 0.474, y: 0.046, w: 0.052, h: 0.026 }
    }
  }
};

const TMPL_W = 14;
const TMPL_H = 22;

function buildDigitTemplates() {
  const chars = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'K'];
  const fontSpecs = [
    '800 36px "Chakra Petch", "Barlow Condensed", "Segoe UI", Arial, sans-serif',
    '700 36px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif',
    '900 36px "Arial Narrow", Impact, Arial, sans-serif'
  ];
  const off = document.createElement('canvas');
  off.width = 48;
  off.height = 56;
  const ctx = off.getContext('2d', { willReadFrequently: true });
  const templates = [];

  for (const ch of chars) {
    for (const font of fontSpecs) {
      ctx.clearRect(0, 0, off.width, off.height);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, off.width, off.height);
      ctx.fillStyle = '#ffffff';
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch, off.width / 2, off.height / 2);

      const img = ctx.getImageData(0, 0, off.width, off.height).data;
      let minX = off.width;
      let minY = off.height;
      let maxX = -1;
      let maxY = -1;
      for (let y = 0; y < off.height; y++) {
        for (let x = 0; x < off.width; x++) {
          if (img[(y * off.width + x) * 4] > 110) {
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
      const vec = resampleBinaryRegion(img, off.width, minX, minY, bw, bh, 110);
      templates.push({ ch, vec, aspect: bw / bh });
    }
  }
  return templates;
}

function resampleBinaryRegion(rgbaOrGray, stride, bx, by, bw, bh, thresh, isGray = false) {
  const vec = new Float32Array(TMPL_W * TMPL_H);
  for (let ty = 0; ty < TMPL_H; ty++) {
    const sy = by + Math.min(bh - 1, Math.floor((ty + 0.5) * (bh / TMPL_H)));
    for (let tx = 0; tx < TMPL_W; tx++) {
      const sx = bx + Math.min(bw - 1, Math.floor((tx + 0.5) * (bw / TMPL_W)));
      const v = isGray ? rgbaOrGray[sy * stride + sx] : rgbaOrGray[(sy * stride + sx) * 4];
      vec[ty * TMPL_W + tx] = v >= thresh ? 1 : 0;
    }
  }
  return vec;
}

function otsuThreshold(gray) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let maxVar = 0;
  let threshold = 145;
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
  return Math.max(120, Math.min(215, threshold));
}

function matchGlyph(vec, aspect, templates, allowedChars) {
  let bestChar = '';
  let bestScore = -1;
  for (const t of templates) {
    if (!allowedChars.has(t.ch)) continue;
    // Aspect ratio penalty avoids confusing '1' with '0'/'8'
    const aspectDiff = Math.abs(aspect - t.aspect);
    if (t.ch === '1' && aspect > 0.65) continue;
    if (t.ch !== '1' && aspect < 0.28) continue;

    let inter = 0;
    let union = 0;
    for (let i = 0; i < vec.length; i++) {
      const a = vec[i] > 0.5;
      const b = t.vec[i] > 0.5;
      if (a && b) inter++;
      if (a || b) union++;
    }
    const iou = union > 0 ? inter / union : 0;
    const score = iou - aspectDiff * 0.22;
    if (score > bestScore) {
      bestScore = score;
      bestChar = t.ch;
    }
  }
  return { ch: bestChar, score: bestScore };
}

function readRoiCanvas(cropCanvas, kind, templates) {
  const w = cropCanvas.width;
  const h = cropCanvas.height;
  const ctx = cropCanvas.getContext('2d', { willReadFrequently: true });
  const rgba = ctx.getImageData(0, 0, w, h).data;

  // High-contrast bright-channel extraction (preserves white, cyan, gold, and bright red HUD text)
  const gray = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const maxCh = Math.max(r, g, b);
    gray[i] = Math.round(lum * 0.55 + maxCh * 0.45);
  }

  const thresh = otsuThreshold(gray);
  const bin = new Uint8Array(w * h);
  const colCounts = new Uint16Array(w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (gray[idx] >= thresh) {
        bin[idx] = 255;
        colCounts[x]++;
      }
    }
  }

  // Segment horizontal character spans
  const spans = [];
  let inRun = false;
  let startX = 0;
  for (let x = 0; x < w; x++) {
    const active = colCounts[x] >= 2;
    if (active && !inRun) {
      inRun = true;
      startX = x;
    } else if (!active && inRun) {
      inRun = false;
      if (x - startX >= 2) spans.push([startX, x - 1]);
    }
  }
  if (inRun && w - startX >= 2) spans.push([startX, w - 1]);

  if (spans.length === 0) return { text: '', value: null, confidence: 0 };

  const allowed =
    kind === 'gold'
      ? new Set(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'K'])
      : new Set(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);

  // Measure median glyph height to distinguish '.' and ':' from full digits
  const boxes = [];
  for (const [sx, ex] of spans) {
    let minY = h;
    let maxY = -1;
    let filled = 0;
    for (let y = 0; y < h; y++) {
      for (let x = sx; x <= ex; x++) {
        if (bin[y * w + x] > 0) {
          filled++;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxY < minY) continue;
    const bw = ex - sx + 1;
    const bh = maxY - minY + 1;
    if (bh < 3 || bh > h * 0.96 || bw > w * 0.72) continue;
    boxes.push({ x: sx, y: minY, w: bw, h: bh, filled });
  }

  if (boxes.length === 0) return { text: '', value: null, confidence: 0 };

  const sortedHeights = boxes.map((b) => b.h).sort((a, b) => a - b);
  const medH = sortedHeights[Math.floor(sortedHeights.length * 0.65)] || h * 0.5;
  let out = '';
  let confSum = 0;
  let confCount = 0;

  for (const b of boxes) {
    // Decimal dot in gold (e.g., 42.3K): small square near bottom
    if (kind === 'gold' && b.h < medH * 0.42 && b.w < medH * 0.45 && b.y > h * 0.45) {
      out += '.';
      continue;
    }
    // Colon in clock (e.g., 12:34): narrow vertical box with a middle gap
    if (kind === 'clock' && b.w < medH * 0.45 && b.h >= medH * 0.35) {
      const midY = Math.floor(b.y + b.h / 2);
      let midPixels = 0;
      for (let x = b.x; x < b.x + b.w; x++) {
        if (bin[midY * w + x] > 0) midPixels++;
      }
      if (midPixels === 0) {
        out += ':';
        continue;
      }
    }
    if (b.h < medH * 0.48) continue;

    const vec = resampleBinaryRegion(bin, w, b.x, b.y, b.w, b.h, 128, true);
    const matched = matchGlyph(vec, b.w / b.h, templates, allowed);
    if (matched.score >= 0.24 && matched.ch) {
      out += matched.ch;
      confSum += matched.score;
      confCount++;
    }
  }

  const confidence = confCount > 0 ? Math.min(1, confSum / confCount) : 0;
  return parseFieldText(out, kind, confidence);
}

function parseFieldText(rawText, kind, confidence) {
  const clean = String(rawText || '').trim();
  if (!clean || confidence < 0.28) return { text: clean, value: null, confidence };

  if (kind === 'int') {
    const digits = clean.replace(/[^0-9]/g, '');
    if (!digits || digits.length > 3) return { text: clean, value: null, confidence };
    return { text: digits, value: Number(digits), confidence };
  }

  if (kind === 'gold') {
    // Matches "42.3K", "42.3", "850", "102.4K"
    const m = clean.match(/^(\d{1,3})(?:\.(\d))?K?$/i);
    if (m) {
      const whole = Number(m[1]);
      const dec = m[2] !== undefined ? Number(m[2]) : null;
      const hasK = clean.toUpperCase().includes('K') || dec !== null;
      const val = hasK ? Math.round((whole + (dec || 0) / 10) * 1000) : whole;
      return { text: hasK ? `${whole}.${dec ?? 0}K` : String(val), value: val, confidence };
    }
    return { text: clean, value: null, confidence };
  }

  if (kind === 'clock') {
    const m = clean.match(/^(\d{1,2}):?(\d{2})$/);
    if (m) {
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      if (mins <= 90 && secs < 60) {
        return {
          text: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
          value: mins * 60 + secs,
          confidence
        };
      }
    }
    return { text: clean, value: null, confidence };
  }

  return { text: clean, value: null, confidence };
}

export class MlbbSpectatorOcrController {
  constructor({ canvasEl, onRegionsChanged, onReading, onTelemetryReady, onStatus }) {
    this.canvasEl = canvasEl;
    this.ctx = canvasEl?.getContext('2d', { willReadFrequently: true }) || null;
    this.onRegionsChanged = onRegionsChanged || (() => {});
    this.onReading = onReading || (() => {});
    this.onTelemetryReady = onTelemetryReady || (() => {});
    this.onStatus = onStatus || (() => {});

    this.videoEl = document.createElement('video');
    this.videoEl.muted = true;
    this.videoEl.playsInline = true;
    this.videoEl.autoplay = true;

    this.cropCanvas = document.createElement('canvas');
    this.cropCtx = this.cropCanvas.getContext('2d', { willReadFrequently: true });
    this.templates = null;

    this.stream = null;
    this.regions = structuredClone(OCR_PRESETS['mlbb-16-9'].regions);
    this.selectedKey = 'killsA';
    this.autoSyncEnabled = false;
    this.lastReadings = {};
    this.stabilityBuffer = {}; // key -> { val, streak }
    this.lastSentValues = {};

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
  }

  setAutoSync(enabled) {
    this.autoSyncEnabled = Boolean(enabled);
    if (!enabled) {
      this.stabilityBuffer = {};
      this.lastSentValues = {};
    }
    this.emitStatus();
  }

  isActive() {
    return Boolean(this.stream && this.stream.active);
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
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error('Browser tidak mendukung Screen / Window Capture (gunakan Chrome/Edge terbaru).');
    }
    this.stop();
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 15, max: 30 } },
      audio: false
    });
    await this.attachStream(stream, 'Screen / Window Capture');
  }

  async startCameraCapture(deviceId = '') {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Browser tidak mendukung Camera / OBS Virtual Cam capture.');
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

  async attachStream(stream, sourceLabel) {
    this.ensureTemplates();
    this.stream = stream;
    this.sourceLabel = sourceLabel;
    this.videoEl.srcObject = stream;
    const track = stream.getVideoTracks()[0];
    if (track) {
      track.addEventListener('ended', () => this.stop());
    }
    await this.videoEl.play();
    this.stabilityBuffer = {};
    this.lastSentValues = {};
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
    this.drawPreview();
    this.emitStatus();
  }

  emitStatus() {
    const running = this.isActive();
    const vw = this.videoEl.videoWidth || 0;
    const vh = this.videoEl.videoHeight || 0;
    this.onStatus({
      connected: running,
      autoSync: this.autoSyncEnabled,
      sourceLabel: running ? `${this.sourceLabel} (${vw}×${vh})` : 'Belum tersambung'
    });
  }

  startLoops() {
    const drawFrame = () => {
      if (!this.isActive()) return;
      this.drawPreview();
      this.rafId = requestAnimationFrame(drawFrame);
    };
    this.rafId = requestAnimationFrame(drawFrame);

    if (this.ocrTimer) clearInterval(this.ocrTimer);
    this.ocrTimer = setInterval(() => this.runOcrPass(), 650);
  }

  drawPreview() {
    if (!this.canvasEl || !this.ctx) return;
    const cw = this.canvasEl.width;
    const ch = this.canvasEl.height;
    const ctx = this.ctx;

    ctx.clearRect(0, 0, cw, ch);
    if (this.isActive() && this.videoEl.videoWidth > 0) {
      ctx.drawImage(this.videoEl, 0, 0, cw, ch);
    } else {
      ctx.fillStyle = '#090612';
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Hubungkan OBS Virtual Cam / Capture Card / Window Spectator MLBB untuk kalibrasi kotak OCR', cw / 2, ch / 2);
    }

    // Draw interactive ROI boxes
    for (const def of OCR_FIELD_DEFS) {
      const r = this.regions[def.key];
      if (!r) continue;
      const rx = r.x * cw;
      const ry = r.y * ch;
      const rw = r.w * cw;
      const rh = r.h * ch;
      const isSel = def.key === this.selectedKey;

      ctx.save();
      ctx.strokeStyle = def.color;
      ctx.lineWidth = isSel ? 2.5 : 1.6;
      ctx.fillStyle = isSel ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.22)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);

      // Resize handle on bottom-right corner
      ctx.fillStyle = def.color;
      ctx.fillRect(rx + rw - 7, ry + rh - 7, 7, 7);

      // Compact tag above or below ROI
      const reading = this.lastReadings[def.key];
      const valTag = reading?.text ? `: ${reading.text}` : '';
      const label = `${def.label}${valTag}`;
      ctx.font = '700 10.5px "Chakra Petch", sans-serif';
      const tw = ctx.measureText(label).width + 8;
      const tagY = ry > 18 ? ry - 16 : ry + rh + 2;
      ctx.fillStyle = 'rgba(8, 5, 16, 0.88)';
      ctx.fillRect(rx, tagY, tw, 15);
      ctx.fillStyle = def.color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(label, rx + 4, tagY + 2);
      ctx.restore();
    }
  }

  runOcrPass() {
    if (!this.isActive() || this.videoEl.videoWidth < 64) return;
    this.ensureTemplates();

    const vw = this.videoEl.videoWidth;
    const vh = this.videoEl.videoHeight;
    const readings = {};
    const verifiedPayload = {};
    let hasUpdates = false;

    for (const def of OCR_FIELD_DEFS) {
      const r = this.regions[def.key];
      if (!r) continue;
      const sx = Math.max(0, Math.floor(r.x * vw));
      const sy = Math.max(0, Math.floor(r.y * vh));
      const sw = Math.max(8, Math.floor(r.w * vw));
      const sh = Math.max(8, Math.floor(r.h * vh));

      const scale = 3;
      this.cropCanvas.width = Math.min(360, sw * scale);
      this.cropCanvas.height = Math.min(180, sh * scale);
      this.cropCtx.imageSmoothingEnabled = true;
      this.cropCtx.drawImage(this.videoEl, sx, sy, sw, sh, 0, 0, this.cropCanvas.width, this.cropCanvas.height);

      const res = readRoiCanvas(this.cropCanvas, def.kind, this.templates);
      readings[def.key] = res;

      // 2-frame stability check before emitting to backend API
      if (res.value !== null && res.value >= 0 && res.value <= def.max) {
        const buf = this.stabilityBuffer[def.key];
        if (buf && buf.val === res.value) {
          buf.streak += 1;
        } else {
          this.stabilityBuffer[def.key] = { val: res.value, streak: 1 };
        }
        if (this.stabilityBuffer[def.key].streak >= 2 && this.lastSentValues[def.key] !== res.value) {
          const apiField = def.key === 'clock' ? 'gameTimeSec' : def.key;
          verifiedPayload[apiField] = res.value;
          this.lastSentValues[def.key] = res.value;
          hasUpdates = true;
        }
      }
    }

    this.lastReadings = readings;
    this.onReading(readings);

    if (this.autoSyncEnabled && hasUpdates) {
      this.onTelemetryReady({ source: 'browser-ocr', ...verifiedPayload });
    }
  }

  bindCanvasPointer() {
    if (!this.canvasEl) return;

    const toNorm = (evt) => {
      const rect = this.canvasEl.getBoundingClientRect();
      return {
        nx: Math.max(0, Math.min(1, (evt.clientX - rect.left) / rect.width)),
        ny: Math.max(0, Math.min(1, (evt.clientY - rect.top) / rect.height))
      };
    };

    this.canvasEl.addEventListener('pointerdown', (e) => {
      const { nx, ny } = toNorm(e);
      // Hit-test reverse order so top-most drawn box wins
      for (let i = OCR_FIELD_DEFS.length - 1; i >= 0; i--) {
        const key = OCR_FIELD_DEFS[i].key;
        const r = this.regions[key];
        if (!r) continue;
        if (nx >= r.x && nx <= r.x + r.w && ny >= r.y && ny <= r.y + r.h) {
          this.selectedKey = key;
          const nearResize = nx >= r.x + r.w - 0.018 && ny >= r.y + r.h - 0.025;
          this.dragState = {
            key,
            mode: nearResize ? 'resize' : 'move',
            startNx: nx,
            startNy: ny,
            orig: { ...r }
          };
          this.canvasEl.setPointerCapture(e.pointerId);
          this.drawPreview();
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
        r.w = Math.max(0.018, Math.min(1 - o.x, o.w + dx));
        r.h = Math.max(0.018, Math.min(1 - o.y, o.h + dy));
      }
      this.drawPreview();
    });

    const finishDrag = () => {
      if (!this.dragState) return;
      this.dragState = null;
      this.onRegionsChanged(structuredClone(this.regions));
    };

    this.canvasEl.addEventListener('pointerup', finishDrag);
    this.canvasEl.addEventListener('pointercancel', finishDrag);
  }
}
