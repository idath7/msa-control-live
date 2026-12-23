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

export function applyTheme(profile) {
  if (!profile || !profile.theme) return;
  const t = profile.theme;
  const root = document.documentElement;
  const map = {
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
  for (const [k, v] of Object.entries(map)) {
    if (v) root.style.setProperty(k, v);
  }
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

/* Shared widget renderer for Lower Third + Ticker + Sponsor */
export class SharedBroadcastWidgets {
  constructor(rootEl) {
    this.rootEl = rootEl;
    this.sponsorIndex = 0;
    this.sponsorTimer = null;
    this.lastSponsorKey = '';
    this.lastTickerKey = '';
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

    const tickerKey = JSON.stringify({ items, speed: tk.speed, size: tkSize });
    if (tickerKey !== this.lastTickerKey) {
      this.lastTickerKey = tickerKey;
      const track = this.tickerEl.querySelector('[data-tk-track]');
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
