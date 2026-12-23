export function fitStageToViewport(stageEl) {
  function resize() {
    const w = window.innerWidth || document.documentElement.clientWidth || 1920;
    const h = window.innerHeight || document.documentElement.clientHeight || 1080;
    if (w <= 0 || h <= 0) return;
    const scale = Math.min(w / 1920, h / 1080);
    stageEl.style.transform = `translate(-50%, -50%) scale(${scale})`;
  }
  resize();
  requestAnimationFrame(resize);
  window.addEventListener('resize', resize);
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(resize);
    ro.observe(document.documentElement);
  }
}

/**
 * Uniformly fits a symmetrical pair or group of team/school name elements so EVERY
 * visible element in the group shares the exact same computed font-size (and scaleX
 * when single-line condensation is needed).
 * - Accepts an array of DOM elements OR objects `{ el, origin }`.
 * - Subtracts each parent's horizontal padding accurately.
 * - Binary searches the largest shared upright font-size in [minFontPx, maxFontPx].
 * - If still overflowing at minFontPx:
 *     - allowWrap: true  -> balanced 2-line wrap sharing the exact same font-size.
 *     - allowWrap: false -> gentle uniform horizontal condense (minScaleX) down to hardMinFontPx.
 */
export function autoFitUniformGroup(
  entries,
  {
    maxFontPx = 32,
    minFontPx = 15,
    hardMinFontPx = 11.5,
    minScaleX = 0.86,
    origin = 'center center',
    padPx = 4,
    allowWrap = false,
    maxLines = 2
  } = {}
) {
  if (!Array.isArray(entries) || entries.length === 0) return;

  const items = [];
  for (const raw of entries) {
    const isDescriptor = raw && typeof raw === 'object' && 'el' in raw;
    const el = isDescriptor ? raw.el : raw;
    if (!el || !el.parentElement) continue;
    const box = el.parentElement;
    const boxStyle = window.getComputedStyle(box);
    const padL = parseFloat(boxStyle.paddingLeft) || 0;
    const padR = parseFloat(boxStyle.paddingRight) || 0;
    const padT = parseFloat(boxStyle.paddingTop) || 0;
    const padB = parseFloat(boxStyle.paddingBottom) || 0;
    const available = Math.max(0, box.clientWidth - padL - padR - padPx);
    if (available <= 0) continue;
    const itemOrigin = (isDescriptor && raw.origin) ? raw.origin : origin;
    const textAlign = itemOrigin.startsWith('left')
      ? 'left'
      : itemOrigin.startsWith('right')
      ? 'right'
      : 'center';
    const innerBoxH = box.clientHeight > 0 ? box.clientHeight - padT - padB : 0;
    items.push({ el, origin: itemOrigin, textAlign, available, innerBoxH });
  }
  if (items.length === 0) return;

  const setGroupFontSize = (px) => {
    const val = `${px}px`;
    for (const item of items) {
      item.el.style.fontSize = val;
    }
  };
  const setGroupScaleX = (sx) => {
    const val = `scaleX(${sx === 1 ? '1' : sx.toFixed(4)})`;
    for (const item of items) {
      item.el.style.transform = val;
    }
  };
  const allFitSingleLine = () => items.every((item) => item.el.scrollWidth <= item.available);

  // Reset every element in the group to a clean single-line baseline at maxFontPx
  for (const item of items) {
    const { el } = item;
    el.style.transformOrigin = item.origin;
    el.style.transform = 'scaleX(1)';
    el.style.whiteSpace = 'nowrap';
    el.style.textWrap = '';
    el.style.lineHeight = '';
    el.style.maxWidth = '';
    el.style.width = '';
    el.style.textAlign = '';
    el.style.fontSize = `${maxFontPx}px`;
    el.classList.remove('is-wrapped-2line');
  }

  if (allFitSingleLine()) return;

  // Stage 1: Binary search the largest shared upright font-size in [minFontPx, maxFontPx] (0.5px steps)
  const minSteps = Math.round(minFontPx * 2);
  const maxSteps = Math.round(maxFontPx * 2);
  let lo = minSteps;
  let hi = maxSteps;
  let bestSteps = -1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    setGroupFontSize(mid / 2);
    if (allFitSingleLine()) {
      bestSteps = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (bestSteps >= 0) {
    setGroupFontSize(bestSteps / 2);
    setGroupScaleX(1);
    return;
  }

  // Stage 2a: Balanced 2-line wrap sharing one uniform font-size across the group
  if (allowWrap) {
    for (const item of items) {
      const { el } = item;
      el.classList.add('is-wrapped-2line');
      el.style.whiteSpace = 'normal';
      el.style.textWrap = 'balance';
      el.style.lineHeight = '1.06';
      el.style.width = '100%';
      el.style.maxWidth = `${item.available}px`;
      el.style.textAlign = item.textAlign;
    }

    const startWrapSteps = Math.round(
      Math.min(maxFontPx, Math.max(hardMinFontPx, Math.round(maxFontPx * 0.75))) * 2
    );
    const hardMinSteps = Math.round(hardMinFontPx * 2);
    for (let step = startWrapSteps; step >= hardMinSteps; step -= 1) {
      const wrapSize = step / 2;
      setGroupFontSize(wrapSize);
      const fitsAll = items.every((item) => {
        const lineCap = wrapSize * 1.16 * maxLines + 4;
        const maxAllowedH = item.innerBoxH > 0 ? Math.min(item.innerBoxH, lineCap) : lineCap;
        return item.el.scrollHeight <= maxAllowedH && item.el.scrollWidth <= item.available + 2;
      });
      if (fitsAll) {
        setGroupScaleX(1);
        return;
      }
    }
    setGroupFontSize(hardMinFontPx);
    setGroupScaleX(1);
    return;
  }

  // Stage 2b: Single-line slim bars — shrink & apply identical gentle condense across the group
  const hardMinSteps = Math.round(hardMinFontPx * 2);
  for (let step = minSteps; step >= hardMinSteps; step -= 1) {
    const fs = step / 2;
    setGroupFontSize(fs);
    let worstRatio = 1;
    for (const item of items) {
      const w = item.el.scrollWidth;
      if (w > item.available && w > 0) {
        worstRatio = Math.min(worstRatio, item.available / w);
      }
    }
    if (worstRatio >= 1) {
      setGroupScaleX(1);
      return;
    }
    if (worstRatio >= minScaleX) {
      setGroupScaleX(worstRatio);
      return;
    }
  }

  setGroupFontSize(hardMinFontPx);
  let worstFinalRatio = 1;
  for (const item of items) {
    const w = item.el.scrollWidth;
    if (w > item.available && w > 0) {
      worstFinalRatio = Math.min(worstFinalRatio, item.available / w);
    }
  }
  const finalScale = worstFinalRatio < 1 ? Math.max(0.74, worstFinalRatio) : 1;
  setGroupScaleX(finalScale);
}

/**
 * Dynamically fits a single team/title element inside its parent container with zero clipping.
 * Delegates to autoFitUniformGroup so sizing rules never drift.
 */
export function autoFitSingleLine(el, opts = {}) {
  if (!el) return;
  autoFitUniformGroup([{ el, origin: opts.origin }], opts);
}

export function onFontsReady(callback) {
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => callback()).catch(() => {});
  }
}

export const BROADCAST_THEME_PRESETS = [
  // ============ TERANG / PUTIH (8 PRESET) ============
  {
    id: 'studio-light',
    category: 'light',
    name: 'Daylight Studio',
    desc: 'Putih bersih & gradasi merah-oranye',
    accentMode: 'gradient-2',
    gradientAngle: 120,
    brAccent: '#e11d48',
    brAccent2: '#f97316',
    brAccent3: '#6366f1',
    brSideA: '#0284c7',
    brSideB: '#e11d48',
    brBg: '#f8fafc',
    brBg2: '#e2e8f0',
    brSurface: '#ffffff',
    brSurfaceOpacity: 96,
    brText: '#0f172a',
    brMuted: '#475569',
    bgGradientEnabled: true
  },
  {
    id: 'pearl-gold',
    category: 'light',
    name: 'Pearl Championship',
    desc: 'Ivory krem mewah & gradasi emas',
    accentMode: 'gradient-2',
    gradientAngle: 125,
    brAccent: '#b45309',
    brAccent2: '#eab308',
    brAccent3: '#f59e0b',
    brSideA: '#0369a1',
    brSideB: '#b45309',
    brBg: '#fffdf5',
    brBg2: '#f3e7cb',
    brSurface: '#ffffff',
    brSurfaceOpacity: 96,
    brText: '#1c1917',
    brMuted: '#57534e',
    bgGradientEnabled: true
  },
  {
    id: 'sky-ice',
    category: 'light',
    name: 'Sky Broadcast',
    desc: 'Biru langit muda & gradasi samudra',
    accentMode: 'gradient-2',
    gradientAngle: 120,
    brAccent: '#0284c7',
    brAccent2: '#4f46e5',
    brAccent3: '#06b6d4',
    brSideA: '#0284c7',
    brSideB: '#e11d48',
    brBg: '#f0f9ff',
    brBg2: '#dbeafe',
    brSurface: '#ffffff',
    brSurfaceOpacity: 95,
    brText: '#0c4a6e',
    brMuted: '#475569',
    bgGradientEnabled: true
  },
  {
    id: 'mint-arena',
    category: 'light',
    name: 'Fresh Mint Arena',
    desc: 'Hijau mint segar & teal modern',
    accentMode: 'gradient-2',
    gradientAngle: 120,
    brAccent: '#059669',
    brAccent2: '#0d9488',
    brAccent3: '#84cc16',
    brSideA: '#059669',
    brSideB: '#e11d48',
    brBg: '#f0fdf4',
    brBg2: '#d1fae5',
    brSurface: '#ffffff',
    brSurfaceOpacity: 96,
    brText: '#064e3b',
    brMuted: '#3f6258',
    bgGradientEnabled: true
  },
  {
    id: 'sakura-blush',
    category: 'light',
    name: 'Sakura Cream',
    desc: 'Putih mawar lembut & rose-ungu',
    accentMode: 'gradient-3',
    gradientAngle: 125,
    brAccent: '#db2777',
    brAccent2: '#9333ea',
    brAccent3: '#2563eb',
    brSideA: '#2563eb',
    brSideB: '#db2777',
    brBg: '#fff5f7',
    brBg2: '#fce7f3',
    brSurface: '#ffffff',
    brSurfaceOpacity: 96,
    brText: '#500724',
    brMuted: '#704457',
    bgGradientEnabled: true
  },
  {
    id: 'lavender-mist',
    category: 'light',
    name: 'Lavender Editorial',
    desc: 'Lilac pucat & gradasi 3 warna cerah',
    accentMode: 'gradient-3',
    gradientAngle: 130,
    brAccent: '#7c3aed',
    brAccent2: '#ec4899',
    brAccent3: '#0ea5e9',
    brSideA: '#0284c7',
    brSideB: '#c026d3',
    brBg: '#faf5ff',
    brBg2: '#e9d5ff',
    brSurface: '#ffffff',
    brSurfaceOpacity: 95,
    brText: '#2e1065',
    brMuted: '#5b4b7a',
    bgGradientEnabled: true
  },
  {
    id: 'sandstone-classic',
    category: 'light',
    name: 'Sand & Terracotta',
    desc: 'Krem hangat & terakota-emas',
    accentMode: 'gradient-2',
    gradientAngle: 120,
    brAccent: '#c2410c',
    brAccent2: '#d97706',
    brAccent3: '#f59e0b',
    brSideA: '#0f766e',
    brSideB: '#c2410c',
    brBg: '#faf6f0',
    brBg2: '#eadbc8',
    brSurface: '#fffcf7',
    brSurfaceOpacity: 96,
    brText: '#431407',
    brMuted: '#785a4b',
    bgGradientEnabled: true
  },
  {
    id: 'silver-slate',
    category: 'light',
    name: 'Nordic Silver',
    desc: 'Platinum minimalis & biru kobalt',
    accentMode: 'solid',
    gradientAngle: 120,
    brAccent: '#1d4ed8',
    brAccent2: '#3b82f6',
    brAccent3: '#0f172a',
    brSideA: '#1d4ed8',
    brSideB: '#dc2626',
    brBg: '#f8fafc',
    brBg2: '#cbd5e1',
    brSurface: '#ffffff',
    brSurfaceOpacity: 97,
    brText: '#0f172a',
    brMuted: '#475569',
    bgGradientEnabled: true
  },

  // ============ WARNA CERAH / BERWARNA (8 PRESET) ============
  {
    id: 'royal-blue-live',
    category: 'vibrant',
    name: 'Royal Blue Arena',
    desc: 'Biru stadion & aksen emas-cyan',
    accentMode: 'gradient-2',
    gradientAngle: 120,
    brAccent: '#38bdf8',
    brAccent2: '#facc15',
    brAccent3: '#ffffff',
    brSideA: '#38bdf8',
    brSideB: '#fb7185',
    brBg: '#0c4a6e',
    brBg2: '#1d4ed8',
    brSurface: '#0a254d',
    brSurfaceOpacity: 92,
    brText: '#f8fafc',
    brMuted: '#bae6fd',
    bgGradientEnabled: true
  },
  {
    id: 'emerald-stadium',
    category: 'vibrant',
    name: 'Emerald Stadium',
    desc: 'Hijau zamrud hidup & lime-cyan',
    accentMode: 'gradient-3',
    gradientAngle: 125,
    brAccent: '#10b981',
    brAccent2: '#84cc16',
    brAccent3: '#22d3ee',
    brSideA: '#38bdf8',
    brSideB: '#facc15',
    brBg: '#064e3b',
    brBg2: '#047857',
    brSurface: '#053126',
    brSurfaceOpacity: 92,
    brText: '#ecfdf5',
    brMuted: '#a7f3d0',
    bgGradientEnabled: true
  },
  {
    id: 'crimson-broadcast',
    category: 'vibrant',
    name: 'Championship Red',
    desc: 'Merah menyala & gradasi emas-putih',
    accentMode: 'gradient-2',
    gradientAngle: 120,
    brAccent: '#f59e0b',
    brAccent2: '#fef08a',
    brAccent3: '#fb7185',
    brSideA: '#38bdf8',
    brSideB: '#fbbf24',
    brBg: '#7f1d1d',
    brBg2: '#be123c',
    brSurface: '#450a14',
    brSurfaceOpacity: 92,
    brText: '#fff1f2',
    brMuted: '#fecdd3',
    bgGradientEnabled: true
  },
  {
    id: 'solar-tangerine',
    category: 'vibrant',
    name: 'Solar Sunset',
    desc: 'Oranye senja hangat & pink-amber',
    accentMode: 'gradient-3',
    gradientAngle: 115,
    brAccent: '#f59e0b',
    brAccent2: '#f43f5e',
    brAccent3: '#fde047',
    brSideA: '#38bdf8',
    brSideB: '#facc15',
    brBg: '#7c2d12',
    brBg2: '#c2410c',
    brSurface: '#431407',
    brSurfaceOpacity: 92,
    brText: '#fff7ed',
    brMuted: '#fed7aa',
    bgGradientEnabled: true
  },
  {
    id: 'royal-msa',
    category: 'vibrant',
    name: 'MSA Royal Vivid',
    desc: 'Ungu semarak, magenta & emas',
    accentMode: 'gradient-3',
    gradientAngle: 120,
    brAccent: '#e5137e',
    brAccent2: '#f7a600',
    brAccent3: '#a855f7',
    brSideA: '#38bdf8',
    brSideB: '#f7a600',
    brBg: '#3b0764',
    brBg2: '#6d28d9',
    brSurface: '#220b3d',
    brSurfaceOpacity: 92,
    brText: '#ffffff',
    brMuted: '#e9d5ff',
    bgGradientEnabled: true
  },
  {
    id: 'tropical-teal',
    category: 'vibrant',
    name: 'Tropical Horizon',
    desc: 'Teal cerah & cyan-amber kontras',
    accentMode: 'gradient-3',
    gradientAngle: 125,
    brAccent: '#2dd4bf',
    brAccent2: '#38bdf8',
    brAccent3: '#fbbf24',
    brSideA: '#2dd4bf',
    brSideB: '#fb7185',
    brBg: '#134e4a',
    brBg2: '#0f766e',
    brSurface: '#0b2d2b',
    brSurfaceOpacity: 92,
    brText: '#f0fdfa',
    brMuted: '#99f6e4',
    bgGradientEnabled: true
  },
  {
    id: 'electric-indigo',
    category: 'vibrant',
    name: 'Indigo Pulse',
    desc: 'Indigo elektrik & pink-cyan neon',
    accentMode: 'gradient-3',
    gradientAngle: 130,
    brAccent: '#ec4899',
    brAccent2: '#8b5cf6',
    brAccent3: '#38bdf8',
    brSideA: '#38bdf8',
    brSideB: '#f472b6',
    brBg: '#1e1b4b',
    brBg2: '#4338ca',
    brSurface: '#151238',
    brSurfaceOpacity: 92,
    brText: '#eef2ff',
    brMuted: '#c7d2fe',
    bgGradientEnabled: true
  },
  {
    id: 'rose-pop',
    category: 'vibrant',
    name: 'Magenta Festival',
    desc: 'Fuchsia festival & gradasi emas',
    accentMode: 'gradient-3',
    gradientAngle: 120,
    brAccent: '#fbbf24',
    brAccent2: '#f472b6',
    brAccent3: '#38bdf8',
    brSideA: '#38bdf8',
    brSideB: '#fbbf24',
    brBg: '#831843',
    brBg2: '#be185d',
    brSurface: '#4a0d26',
    brSurfaceOpacity: 92,
    brText: '#fdf2f8',
    brMuted: '#fbcfe8',
    bgGradientEnabled: true
  },

  // ============ GELAP / OLED (8 PRESET) ============
  {
    id: 'crimson-obsidian',
    category: 'dark',
    name: 'Crimson Obsidian',
    desc: 'Obsidian gelap & merah tajam',
    accentMode: 'gradient-2',
    gradientAngle: 120,
    brAccent: '#e11d48',
    brAccent2: '#fb7185',
    brAccent3: '#38bdf8',
    brSideA: '#38bdf8',
    brSideB: '#f43f5e',
    brBg: '#08070d',
    brBg2: '#180c1c',
    brSurface: '#0a090f',
    brSurfaceOpacity: 94,
    brText: '#ffffff',
    brMuted: '#a1a1aa',
    bgGradientEnabled: true
  },
  {
    id: 'cyber-cyan',
    category: 'dark',
    name: 'Cyber Electric',
    desc: 'Midnight navy & cyan-biru',
    accentMode: 'gradient-2',
    gradientAngle: 120,
    brAccent: '#06b6d4',
    brAccent2: '#3b82f6',
    brAccent3: '#a855f7',
    brSideA: '#22d3ee',
    brSideB: '#f43f5e',
    brBg: '#050b18',
    brBg2: '#0f2344',
    brSurface: '#091224',
    brSurfaceOpacity: 93,
    brText: '#f8fafc',
    brMuted: '#94a3b8',
    bgGradientEnabled: true
  },
  {
    id: 'mpl-gold',
    category: 'dark',
    name: 'Imperial Gold',
    desc: 'Charcoal mewah & emas juara',
    accentMode: 'gradient-2',
    gradientAngle: 125,
    brAccent: '#d97706',
    brAccent2: '#facc15',
    brAccent3: '#fef08a',
    brSideA: '#38bdf8',
    brSideB: '#f59e0b',
    brBg: '#0b0907',
    brBg2: '#1f1608',
    brSurface: '#120f0b',
    brSurfaceOpacity: 94,
    brText: '#fefce8',
    brMuted: '#bfb6a2',
    bgGradientEnabled: true
  },
  {
    id: 'violet-pulse',
    category: 'dark',
    name: 'Aurora Violet',
    desc: 'Ungu malam & 3-warna aurora',
    accentMode: 'gradient-3',
    gradientAngle: 130,
    brAccent: '#8b5cf6',
    brAccent2: '#ec4899',
    brAccent3: '#38bdf8',
    brSideA: '#38bdf8',
    brSideB: '#ec4899',
    brBg: '#0c0718',
    brBg2: '#1c0f30',
    brSurface: '#120c21',
    brSurfaceOpacity: 92,
    brText: '#ffffff',
    brMuted: '#b8b0cc',
    bgGradientEnabled: true
  },
  {
    id: 'emerald-tech',
    category: 'dark',
    name: 'Emerald Matrix',
    desc: 'Hutan malam & teal futuristik',
    accentMode: 'gradient-2',
    gradientAngle: 120,
    brAccent: '#10b981',
    brAccent2: '#06b6d4',
    brAccent3: '#a3e635',
    brSideA: '#34d399',
    brSideB: '#fb7185',
    brBg: '#05110e',
    brBg2: '#0b2220',
    brSurface: '#091815',
    brSurfaceOpacity: 93,
    brText: '#ecfdf5',
    brMuted: '#91b3a8',
    bgGradientEnabled: true
  },
  {
    id: 'sunset-ember',
    category: 'dark',
    name: 'Volcano Ember',
    desc: 'Gelap vulkanik & api 3 warna',
    accentMode: 'gradient-3',
    gradientAngle: 115,
    brAccent: '#f97316',
    brAccent2: '#ef4444',
    brAccent3: '#ec4899',
    brSideA: '#fb923c',
    brSideB: '#e11d48',
    brBg: '#120806',
    brBg2: '#260e12',
    brSurface: '#180c0b',
    brSurfaceOpacity: 93,
    brText: '#fff7ed',
    brMuted: '#c2aba2',
    bgGradientEnabled: true
  },
  {
    id: 'arctic-frost',
    category: 'dark',
    name: 'Arctic Ice',
    desc: 'Baja gelap & biru es tajam',
    accentMode: 'gradient-2',
    gradientAngle: 135,
    brAccent: '#38bdf8',
    brAccent2: '#e0f2fe',
    brAccent3: '#818cf8',
    brSideA: '#7dd3fc',
    brSideB: '#fb7185',
    brBg: '#060c14',
    brBg2: '#142436',
    brSurface: '#0b1522',
    brSurfaceOpacity: 92,
    brText: '#f8fafc',
    brMuted: '#9db4c9',
    bgGradientEnabled: true
  },
  {
    id: 'clean-mono',
    category: 'dark',
    name: 'Minimal Mono',
    desc: 'Hitam-putih editorial bersih',
    accentMode: 'solid',
    gradientAngle: 120,
    brAccent: '#e4e4e7',
    brAccent2: '#a1a1aa',
    brAccent3: '#71717a',
    brSideA: '#60a5fa',
    brSideB: '#f87171',
    brBg: '#09090b',
    brBg2: '#18181b',
    brSurface: '#101014',
    brSurfaceOpacity: 95,
    brText: '#ffffff',
    brMuted: '#a1a1aa',
    bgGradientEnabled: true
  }
];

function hexToRgbTuple(hex, fallback = [225, 29, 72]) {
  const clean = String(hex || '').trim().replace('#', '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16)
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16)
    ];
  }
  return fallback;
}

function getRelativeLuminance([r, g, b]) {
  const toLinear = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function buildAccentFillCss(theme = {}, angleOverride = null) {
  const mode = ['solid', 'gradient-2', 'gradient-3'].includes(theme.accentMode) ? theme.accentMode : 'gradient-2';
  const angle = Number.isFinite(angleOverride) ? angleOverride : (Number(theme.gradientAngle) || 120);
  const c1 = theme.brAccent || theme.ribbonAccent || '#e11d48';
  const c2 = theme.brAccent2 || c1;
  const c3 = theme.brAccent3 || c2;
  if (mode === 'solid') return c1;
  if (mode === 'gradient-3') return `linear-gradient(${angle}deg, ${c1} 0%, ${c2} 50%, ${c3} 100%)`;
  return `linear-gradient(${angle}deg, ${c1} 0%, ${c2} 100%)`;
}

export function applyTheme(profile) {
  if (!profile || !profile.theme) return;
  const t = profile.theme;
  const root = document.documentElement;

  // Legacy Classic In-Game tokens
  const legacyMap = {
    '--wing-top': t.wingTop,
    '--wing-bottom': t.wingBottom,
    '--wing-border': t.wingBorder,
    '--ribbon-bg': t.ribbonBg,
    '--ribbon-text': t.ribbonText,
    '--ribbon-accent': t.ribbonAccent,
    '--pip-inactive': t.pipInactive,
    '--pip-active': t.pipActive,
    '--stage-bg': t.stageBg,
    '--stage-day-color': t.stageDayColor,
    '--stage-label-color': t.stageLabelColor,
    '--event-text-color': t.eventTextColor,
    '--caster-bg': t.casterBg,
    '--caster-text': t.casterText,
    '--bg-primary': t.bgPrimary,
    '--bg-secondary': t.bgSecondary
  };
  for (const [k, v] of Object.entries(legacyMap)) {
    if (v) root.style.setProperty(k, v);
  }

  // Unified Modern Broadcast Multi-Color & Gradient Tokens
  const a1 = t.brAccent || t.ribbonAccent || '#e11d48';
  const a2 = t.brAccent2 || a1;
  const a3 = t.brAccent3 || a2;
  const sideA = t.brSideA || '#38bdf8';
  const sideB = t.brSideB || '#f43f5e';
  const bg1 = t.brBg || '#08070d';
  const bg2 = t.brBg2 || bg1;
  const surf = t.brSurface || '#0a090f';
  const surfOpacity = Math.max(55, Math.min(100, Number(t.brSurfaceOpacity ?? 94))) / 100;
  const angle = Math.max(0, Math.min(360, Number(t.gradientAngle ?? 120)));
  const mode = ['solid', 'gradient-2', 'gradient-3'].includes(t.accentMode) ? t.accentMode : 'gradient-2';
  const bgGradOn = t.bgGradientEnabled !== false;

  const [a1r, a1g, a1b] = hexToRgbTuple(a1, [225, 29, 72]);
  const [a2r, a2g, a2b] = hexToRgbTuple(a2, [251, 113, 133]);
  const [a3r, a3g, a3b] = hexToRgbTuple(a3, [56, 189, 248]);
  const [sar, sag, sab] = hexToRgbTuple(sideA, [56, 189, 248]);
  const [sbr, sbg, sbb] = hexToRgbTuple(sideB, [244, 63, 94]);
  const [sr, sg, sb] = hexToRgbTuple(surf, [10, 9, 15]);
  const [b1r, b1g, b1b] = hexToRgbTuple(bg1, [8, 7, 13]);

  const isLightSurface = getRelativeLuminance([sr, sg, sb]) > 0.56;
  const isLightBg = getRelativeLuminance([b1r, b1g, b1b]) > 0.56;
  const accentLum = mode === 'solid'
    ? getRelativeLuminance([a1r, a1g, a1b])
    : (getRelativeLuminance([a1r, a1g, a1b]) + getRelativeLuminance([a2r, a2g, a2b])) / 2;
  const onAccent = accentLum > 0.5 ? '#09080e' : '#ffffff';

  const textCol = t.brText || (isLightSurface ? '#0f172a' : '#ffffff');
  const mutedCol = t.brMuted || (isLightSurface ? '#475569' : '#a1a1aa');
  const borderCol = isLightSurface ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.13)';
  const borderSoft = isLightSurface ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.08)';
  const cellBg = isLightSurface ? 'rgba(15, 23, 42, 0.045)' : 'rgba(255, 255, 255, 0.045)';
  const gridLine = isLightBg ? 'rgba(15, 23, 42, 0.09)' : 'rgba(255, 255, 255, 0.085)';
  const badgeBg = isLightSurface ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.08)';
  const scrimTop = isLightBg
    ? 'linear-gradient(to top, rgba(255, 255, 255, 0.88) 0%, rgba(255, 255, 255, 0.36) 55%, rgba(255, 255, 255, 0) 100%)'
    : 'linear-gradient(to top, rgba(6, 5, 10, 0.86) 0%, rgba(6, 5, 10, 0.4) 55%, rgba(6, 5, 10, 0) 100%)';

  const accentFill = buildAccentFillCss({ accentMode: mode, gradientAngle: angle, brAccent: a1, brAccent2: a2, brAccent3: a3 });
  const accentGradH = buildAccentFillCss({ accentMode: mode, gradientAngle: 90, brAccent: a1, brAccent2: a2, brAccent3: a3 });
  const accentGradV = buildAccentFillCss({ accentMode: mode, gradientAngle: 180, brAccent: a1, brAccent2: a2, brAccent3: a3 });
  const bgCanvas = bgGradOn
    ? `radial-gradient(circle at 18% 20%, rgba(${a1r}, ${a1g}, ${a1b}, ${isLightBg ? 0.14 : 0.22}) 0%, transparent 48%), radial-gradient(circle at 82% 78%, rgba(${a2r}, ${a2g}, ${a2b}, ${isLightBg ? 0.12 : 0.19}) 0%, transparent 50%), ${mode === 'gradient-3' ? `radial-gradient(circle at 52% 10%, rgba(${a3r}, ${a3g}, ${a3b}, ${isLightBg ? 0.09 : 0.14}) 0%, transparent 46%),` : ''} linear-gradient(${angle}deg, ${bg1} 0%, ${bg2} 100%)`
    : bg1;

  const modernMap = {
    '--br-accent': a1,
    '--br-accent-2': a2,
    '--br-accent-3': a3,
    '--br-accent-rgb': `${a1r}, ${a1g}, ${a1b}`,
    '--br-accent-2-rgb': `${a2r}, ${a2g}, ${a2b}`,
    '--br-accent-3-rgb': `${a3r}, ${a3g}, ${a3b}`,
    '--br-accent-fill': accentFill,
    '--br-accent-grad-h': accentGradH,
    '--br-accent-grad-v': accentGradV,
    '--br-accent-soft': `rgba(${a1r}, ${a1g}, ${a1b}, 0.24)`,
    '--br-accent-2-soft': `rgba(${a2r}, ${a2g}, ${a2b}, 0.22)`,
    '--br-on-accent': onAccent,
    '--br-side-a': sideA,
    '--br-side-b': sideB,
    '--br-side-a-rgb': `${sar}, ${sag}, ${sab}`,
    '--br-side-b-rgb': `${sbr}, ${sbg}, ${sbb}`,
    '--br-blue': sideA,
    '--br-red': sideB,
    '--br-bg': bg1,
    '--br-bg-2': bg2,
    '--br-bg-canvas': bgCanvas,
    '--br-surface': `rgba(${sr}, ${sg}, ${sb}, ${surfOpacity.toFixed(2)})`,
    '--br-surface-solid': surf,
    '--br-cell': cellBg,
    '--br-text': textCol,
    '--br-muted': mutedCol,
    '--br-border': borderCol,
    '--br-border-soft': borderSoft,
    '--br-grid-line': gridLine,
    '--br-badge-bg': badgeBg,
    '--br-dock-scrim': scrimTop,
    '--br-shadow': isLightSurface ? '0 12px 30px rgba(15, 23, 42, 0.14)' : '0 12px 28px rgba(0, 0, 0, 0.42)'
  };
  for (const [k, v] of Object.entries(modernMap)) {
    root.style.setProperty(k, v);
  }
  root.classList.toggle('theme-is-light', isLightBg);
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function connectOverlayState(viewName, onState) {
  const params = new URLSearchParams(window.location.search);
  const isPreview = params.get('preview') === '1';

  let es = null;
  let retryMs = 800;

  async function fetchInitial() {
    try {
      const r = await fetch('/api/state', { cache: 'no-store' });
      if (r.ok) {
        const data = await r.json();
        onState(data);
      }
    } catch {
      // Retry via SSE or parent postMessage
    }
  }

  // Always accept pushed state from parent (Admin Preview or Master Switcher)
  window.addEventListener('message', (evt) => {
    if (evt.data && evt.data.type === 'OBS_STATE' && evt.data.state) {
      const meta = typeof evt.data.masterActive === 'boolean' ? { masterActive: evt.data.masterActive } : {};
      onState(evt.data.state, meta);
    }
  });

  fetchInitial();

  if (isPreview) {
    // Preview mode avoids opening extra SSE sockets (prevents HTTP/1.1 6-connection browser stall)
    try {
      window.parent.postMessage({ type: 'OBS_PREVIEW_READY', view: viewName }, '*');
    } catch {
      // Ignore cross-origin parent
    }
    // Forward keyboard shortcuts from inside the preview iframe back to Admin Control Desk
    // so clicking the Live Preview never steals/kills operator hotkeys.
    window.addEventListener('keydown', (evt) => {
      if (evt.repeat) return;
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(evt.key)) return;
      try {
        window.parent.postMessage(
          {
            type: 'OBS_PREVIEW_KEYDOWN',
            code: evt.code || '',
            key: evt.key || '',
            altKey: Boolean(evt.altKey),
            ctrlKey: Boolean(evt.ctrlKey),
            shiftKey: Boolean(evt.shiftKey),
            metaKey: Boolean(evt.metaKey)
          },
          '*'
        );
      } catch {
        // Ignore cross-origin parent
      }
    });
    window.addEventListener('message', (evt) => {
      if (evt.data && evt.data.type === 'OBS_PREVIEW_KEYDOWN' && window.parent && window.parent !== window) {
        try {
          window.parent.postMessage(evt.data, '*');
        } catch {
          // Ignore
        }
      }
    });
    return;
  }

  function openStream() {
    if (es) es.close();
    es = new EventSource(`/api/events?role=overlay&view=${encodeURIComponent(viewName)}`);
    es.addEventListener('state', (evt) => {
      retryMs = 800;
      try {
        const data = JSON.parse(evt.data);
        onState(data);
      } catch (e) {
        console.error('[Overlay] Parse state error:', e);
      }
    });
    es.onerror = () => {
      if (es) es.close();
      setTimeout(openStream, retryMs);
      retryMs = Math.min(5000, Math.round(retryMs * 1.5));
    };
  }

  openStream();
}

export function getDefaultTeamEmblemSvg(shortLabel = 'MSA') {
  const safe = escapeHtml(String(shortLabel || 'MSA').slice(0, 6).toUpperCase());
  return `
  <svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" class="team-default-svg">
    <defs>
      <radialGradient id="crestGlow" cx="50%" cy="40%" r="55%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0.06"/>
      </radialGradient>
    </defs>
    <circle cx="60" cy="60" r="54" fill="url(#crestGlow)" stroke="#ffffff" stroke-width="5"/>
    <circle cx="60" cy="60" r="45" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="2" stroke-dasharray="6 4"/>
    <path d="M60 22 C69 34 75 44 75 56 C75 67 68 75 60 79 C52 75 45 67 45 56 C45 44 51 34 60 22 Z" fill="#ffffff" opacity="0.94"/>
    <path d="M60 35 C65 44 68 51 68 58 C68 65 64 70 60 73 C56 70 52 65 52 58 C52 51 55 44 60 35 Z" fill="var(--wing-bottom)" opacity="0.9"/>
    <path d="M35 66 C41 80 51 87 60 90 C69 87 79 80 85 66" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>
    <text x="60" y="102" text-anchor="middle" fill="#ffffff" font-family="Barlow Condensed, sans-serif" font-size="13" font-weight="800" letter-spacing="1.5">${safe}</text>
  </svg>`;
}

export function getCenterBadgeSvg(profile) {
  const title = escapeHtml((profile?.centerTitle || 'SEMARAK ALIYAH').toUpperCase());
  const sub = escapeHtml((profile?.centerSubtitle || 'SEASON 5').toUpperCase());
  const parts = title.split(/\s+/);
  const line1 = parts.length > 1 ? parts.slice(0, Math.ceil(parts.length / 2)).join(' ') : title;
  const line2 = parts.length > 1 ? parts.slice(Math.ceil(parts.length / 2)).join(' ') : '';

  return `
  <svg viewBox="0 0 220 140" xmlns="http://www.w3.org/2000/svg" class="center-badge-svg">
    <defs>
      <linearGradient id="cbShield" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#6d4bc4"/>
        <stop offset="55%" stop-color="#9b6ee8"/>
        <stop offset="100%" stop-color="#452383"/>
      </linearGradient>
      <linearGradient id="cbWing" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ff6b6b"/>
        <stop offset="50%" stop-color="#e5137e"/>
        <stop offset="100%" stop-color="#f7a600"/>
      </linearGradient>
      <linearGradient id="cbGold" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#fff099"/>
        <stop offset="50%" stop-color="#f7b500"/>
        <stop offset="100%" stop-color="#d97706"/>
      </linearGradient>
    </defs>
    <!-- Back Shield -->
    <polygon points="48,18 172,18 184,92 110,130 36,92" fill="#160a2b" stroke="#ffffff" stroke-width="4"/>
    <polygon points="53,23 167,23 177,89 110,122 43,89" fill="url(#cbShield)"/>
    <!-- Stylized Wings -->
    <path d="M52 24 C32 22 18 32 14 48 C28 45 36 48 44 56 C27 57 20 65 18 76 C33 74 44 77 56 86 L68 62 Z" fill="url(#cbWing)" stroke="#4c0d2e" stroke-width="2.5"/>
    <path d="M168 24 C188 22 202 32 206 48 C192 45 184 48 176 56 C193 57 200 65 202 76 C187 74 176 77 164 86 L152 62 Z" fill="url(#cbWing)" stroke="#4c0d2e" stroke-width="2.5"/>
    <!-- Inner Emblem Banner -->
    <polygon points="44,44 176,44 166,94 110,112 54,94" fill="#9f1239" stroke="url(#cbGold)" stroke-width="3.5"/>
    <text x="110" y="${line2 ? '68' : '78'}" text-anchor="middle" fill="url(#cbGold)" font-family="Anton, Barlow Condensed, sans-serif" font-size="${line1.length > 10 ? 18 : 22}" letter-spacing="0.8" stroke="#3b071c" stroke-width="3" paint-order="stroke">${line1}</text>
    ${
      line2
        ? `<text x="110" y="90" text-anchor="middle" fill="#ffffff" font-family="Anton, Barlow Condensed, sans-serif" font-size="${line2.length > 10 ? 17 : 21}" letter-spacing="1" stroke="#3b071c" stroke-width="3" paint-order="stroke">${line2}</text>`
        : ''
    }
    <!-- Bottom Season Ribbon -->
    <polygon points="62,95 158,95 150,115 110,124 70,115" fill="url(#cbGold)" stroke="#3b071c" stroke-width="2.5"/>
    <text x="110" y="111" text-anchor="middle" fill="#2c0918" font-family="Chakra Petch, sans-serif" font-size="13" font-weight="700" letter-spacing="1.4">${sub}</text>
  </svg>`;
}

export function renderTeamLogoHtml(logoUrl, fallbackProfileLogo, shortName) {
  const src = logoUrl || fallbackProfileLogo || '';
  if (src) {
    return `<img src="${escapeHtml(src)}" alt="Team Logo" class="team-logo-img" />`;
  }
  return getDefaultTeamEmblemSvg(shortName);
}

export function resolveTeamById(state, id) {
  return (state.teams || []).find((t) => t.id === id) || null;
}

export function formatCountdown(totalSec) {
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

const ID_MONTHS_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'];

export function extractTimeHHMM(raw) {
  const s = String(raw || '').trim();
  const m = /(\d{1,2})[:.](\d{2})/.exec(s);
  if (!m) return '';
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function formatScheduleDateShort(isoDate, { withYear = false } = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim());
  if (!m) return '';
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, monthIdx, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== monthIdx || dt.getUTCDate() !== day) return '';
  const mon = ID_MONTHS_SHORT[monthIdx];
  return withYear ? `${day} ${mon} ${year}` : `${day} ${mon}`;
}

export function formatScheduleDisplay({ date = '', time = '', tz = '', dayFallback = null, withYear = false } = {}) {
  const datePart = formatScheduleDateShort(date, { withYear });
  const rawTime = String(time || '').trim();
  const hhmm = extractTimeHHMM(rawTime);
  const tzClean = String(tz || '').trim();
  let timePart = '';
  if (hhmm) {
    timePart = tzClean ? `${hhmm} ${tzClean}` : hhmm;
  } else if (rawTime) {
    timePart = rawTime;
  }
  if (datePart && timePart) return `${datePart} • ${timePart}`;
  if (timePart) return timePart;
  if (datePart) return datePart;
  if (dayFallback !== null && dayFallback !== undefined && dayFallback !== '') {
    return `HARI ${dayFallback}`;
  }
  return '';
}

/* Shared widget renderer for Lower Third + Ticker + Sponsor */
export class SharedBroadcastWidgets {
  constructor(rootEl) {
    this.rootEl = rootEl;
    this.sponsorIndex = 0;
    this.sponsorTimer = null;
    this.lastSponsorKey = '';
    this.lastTickerKey = '';
    this.lastTickerStructureKey = '';
    this.ensureDom();
  }

  ensureDom() {
    this.ltEl = document.createElement('div');
    this.ltEl.className = 'lt-layer';
    this.ltEl.innerHTML = `
      <div class="lt-card">
        <div class="lt-accent-bar"></div>
        <div class="lt-body">
          <div class="lt-badge" data-lt-badge></div>
          <div class="lt-title" data-lt-title></div>
          <div class="lt-subtitle" data-lt-sub></div>
        </div>
      </div>`;

    this.tickerEl = document.createElement('div');
    this.tickerEl.className = 'ticker-layer';
    this.tickerEl.innerHTML = `
      <div class="ticker-tag"><span class="ticker-dot"></span><span data-tk-label>LIVE INFO</span></div>
      <div class="ticker-viewport"><div class="ticker-track" data-tk-track></div></div>`;

    this.sponsorEl = document.createElement('div');
    this.sponsorEl.className = 'sponsor-layer';
    this.sponsorEl.innerHTML = `
      <div class="sponsor-label" data-sp-label>SUPPORTED BY</div>
      <div class="sponsor-stage" data-sp-stage></div>`;

    this.rootEl.append(this.ltEl, this.tickerEl, this.sponsorEl);
  }

  update(state, options = {}) {
    const allowLt = options.lowerThird !== false;
    const allowTicker = options.ticker !== false;
    const allowSponsor = options.sponsor !== false;

    // 1. Lower Third (adaptive per-display, transparent option, 5 styles, 5 IN/OUT animations)
    const lt = state.lowerThird || {};
    const validLtPos = ['auto', 'bottom-left', 'bottom-center', 'bottom-right', 'top-left', 'top-right'];
    const ltPos = validLtPos.includes(lt.position) ? lt.position : 'auto';
    const validLtStyles = ['auto', 'editorial-dark', 'minimal-bar', 'light-clean', 'glass-frost'];
    const ltStyle = validLtStyles.includes(lt.style) ? lt.style : 'auto';
    const validLtAnims = ['shutter', 'slide', 'fade-rise', 'split-line', 'blur-fade'];
    const ltAnim = validLtAnims.includes(lt.animation) ? lt.animation : 'shutter';
    const ltVisible = allowLt && Boolean(lt.visible);
    this.ltEl.className = [
      'lt-layer',
      `pos-${ltPos}`,
      `lt-style-${ltStyle}`,
      `lt-anim-${ltAnim}`,
      lt.transparentBg ? 'lt-transparent' : '',
      ltVisible ? 'visible' : ''
    ]
      .filter(Boolean)
      .join(' ');
    this.ltEl.querySelector('[data-lt-badge]').textContent = lt.badge || 'INFO';
    this.ltEl.querySelector('[data-lt-title]').textContent = lt.title || '';
    const subEl = this.ltEl.querySelector('[data-lt-sub]');
    subEl.textContent = lt.subtitle || '';
    subEl.style.display = lt.subtitle ? 'block' : 'none';

    // 2. Running Ticker (readable broadcast sizes + auto-gap coordination on #stage)
    const tk = state.ticker || {};
    const items = [...(tk.items || []).filter(Boolean)];
    if (tk.includeLiveScore && state.live) {
      items.unshift(
        `LIVE SCORE: ${state.live.teamAName} (${state.live.scoreA}) VS (${state.live.scoreB}) ${state.live.teamBName} — HARI ${state.live.day} ${state.live.stagePrefix} ${state.live.stage}`
      );
    }
    const tkSize = ['compact', 'normal', 'large'].includes(tk.size) ? tk.size : 'normal';
    const tkHeightMap = { compact: 42, normal: 50, large: 58 };
    const tickerVisible = allowTicker && tk.visible && items.length > 0;
    this.tickerEl.className = `ticker-layer size-${tkSize} ${tickerVisible ? 'visible' : ''}`;
    this.tickerEl.querySelector('[data-tk-label]').textContent = tk.label || 'LIVE INFO';
    this.rootEl.classList.toggle('has-ticker', tickerVisible);
    this.rootEl.style.setProperty('--active-ticker-h', tickerVisible ? `${tkHeightMap[tkSize]}px` : '0px');

    const tickerStructureKey = JSON.stringify({ count: items.length, speed: tk.speed, size: tkSize });
    const tickerKey = JSON.stringify({ items, speed: tk.speed, size: tkSize });
    if (tickerKey !== this.lastTickerKey) {
      this.lastTickerKey = tickerKey;
      const track = this.tickerEl.querySelector('[data-tk-track]');
      const existingItems = track.querySelectorAll('.ticker-item');
      if (tickerStructureKey === this.lastTickerStructureKey && existingItems.length === items.length * 2) {
        // Update live score / text silently in-place so the marquee never jumps back to 0%
        for (let i = 0; i < items.length; i++) {
          existingItems[i].textContent = items[i];
          existingItems[i + items.length].textContent = items[i];
        }
      } else {
        this.lastTickerStructureKey = tickerStructureKey;
        const unitHtml = items
          .map((txt) => `<span class="ticker-item">${escapeHtml(txt)}</span><span class="ticker-sep"></span>`)
          .join('');
        track.innerHTML = unitHtml + unitHtml;
        const charPx = tkSize === 'large' ? 15 : tkSize === 'compact' ? 12 : 13.5;
        const approxWidth = Math.max(1000, items.join('   ').length * charPx + items.length * 120);
        const speed = Math.max(25, Math.min(200, Number(tk.speed) || 70));
        const duration = Math.max(10, Math.round(approxWidth / speed));
        track.style.setProperty('--ticker-duration', `${duration}s`);
      }
    }

    // 3. Sponsor Rotator
    const sp = state.sponsors || {};
    const activeSponsors = (sp.items || []).filter((i) => i.active !== false);
    const showSponsor = allowSponsor && sp.visible && activeSponsors.length > 0;
    this.sponsorEl.className = `sponsor-layer pos-${sp.position || 'bottom-right'} ${showSponsor ? 'visible' : ''}`;
    this.sponsorEl.querySelector('[data-sp-label]').textContent = sp.label || 'SUPPORTED BY';

    const spKey = JSON.stringify({ activeSponsors, intervalSec: sp.intervalSec });
    if (spKey !== this.lastSponsorKey) {
      this.lastSponsorKey = spKey;
      if (this.sponsorTimer) clearInterval(this.sponsorTimer);
      this.sponsorIndex = 0;

      const intervalSec = Math.max(3, Number(sp.intervalSec) || 8);

      const renderCurrentSponsor = (animateSwap = false) => {
        const stage = this.sponsorEl.querySelector('[data-sp-stage]');
        if (activeSponsors.length === 0) {
          stage.innerHTML = '';
          return;
        }
        const applyContent = () => {
          const item = activeSponsors[this.sponsorIndex % activeSponsors.length];
          stage.innerHTML = item.logoUrl
            ? `<img src="${escapeHtml(item.logoUrl)}" alt="${escapeHtml(item.name)}" class="sponsor-logo-img" />`
            : `<div class="sponsor-name-fallback">${escapeHtml(item.name)}</div>`;
          stage.classList.remove('is-swapping');
        };
        if (animateSwap) {
          stage.classList.add('is-swapping');
          setTimeout(applyContent, 200);
        } else {
          applyContent();
        }
      };

      renderCurrentSponsor(false);
      if (activeSponsors.length > 1) {
        this.sponsorTimer = setInterval(() => {
          this.sponsorIndex = (this.sponsorIndex + 1) % activeSponsors.length;
          renderCurrentSponsor(true);
        }, intervalSec * 1000);
      }
    }
  }
}
