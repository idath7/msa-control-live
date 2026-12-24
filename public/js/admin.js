import { renderQrSvg } from '/js/qrcode.js';
import {
  escapeHtml,
  formatCountdown,
  extractTimeHHMM,
  formatScheduleDateShort,
  formatScheduleDisplay,
  BROADCAST_THEME_PRESETS,
  buildAccentFillCss
} from '/js/overlay-common.js?v=20261223-keys1';
import {
  obsConfirm,
  obsPrompt,
  initCustomSelects,
  syncCustomSelects,
  initIndonesianDateTimePickers,
  syncDateTimePickers
} from '/js/ui-widgets.js?v=20261223-idsched1';
import { MlbbSpectatorOcrController, OCR_FIELD_DEFS, OCR_PRESETS } from '/js/mlbb-ocr-reader.js?v=20261224-flank2';

const EXPECTED_SERVER_VERSION = '20261224-flank1';

// Per-PC customizable keyboard shortcuts (saved in localStorage so LAN operators don't collide)
const SHORTCUT_STORAGE_KEY = 'msa_obs_shortcuts_v1';
const SHORTCUT_GROUPS = [
  { id: 'score', label: 'Skor & Match' },
  { id: 'scene', label: 'Master Switcher (Scene)' },
  { id: 'onair', label: 'Layer On-Air (Context-Aware)' },
  { id: 'timer', label: 'Countdown Waiting' }
];
const SHORTCUT_DEFS = [
  { id: 'scoreAPlus', group: 'score', label: '+1 Skor Kiri', short: '+1 Kiri', desc: 'Tambah 1 skor Blue Side', defaultCode: 'Digit1', strip: true },
  { id: 'scoreAMinus', group: 'score', label: '−1 Skor Kiri', short: '−1 Kiri', desc: 'Koreksi skor Blue Side', defaultCode: 'KeyQ', strip: true },
  { id: 'scoreBPlus', group: 'score', label: '+1 Skor Kanan', short: '+1 Kanan', desc: 'Tambah 1 skor Red Side', defaultCode: 'Digit2', strip: true },
  { id: 'scoreBMinus', group: 'score', label: '−1 Skor Kanan', short: '−1 Kanan', desc: 'Koreksi skor Red Side', defaultCode: 'KeyW', strip: true },
  { id: 'swapAll', group: 'score', label: 'Swap Sisi + Skor', short: 'Swap', desc: 'Tukar posisi tim beserta skor', defaultCode: 'KeyS', strip: true },

  { id: 'sceneIngame', group: 'scene', label: 'Scene: In-Game', short: 'In-Game', desc: 'Pindah Master Switcher ke In-Game', defaultCode: 'KeyG' },
  { id: 'sceneWaiting', group: 'scene', label: 'Scene: Waiting', short: 'Waiting', desc: 'Pindah Master Switcher ke Waiting', defaultCode: 'KeyT' },
  { id: 'sceneDraft', group: 'scene', label: 'Scene: Draft Pick', short: 'Draft', desc: 'Pindah Master Switcher ke Draft Pick', defaultCode: 'KeyD' },
  { id: 'sceneRoster', group: 'scene', label: 'Scene: Roster 5v5', short: 'Roster', desc: 'Pindah Master Switcher ke Roster 5v5', defaultCode: 'KeyR' },
  { id: 'sceneWinner', group: 'scene', label: 'Scene: Winner', short: 'Winner', desc: 'Pindah Master Switcher ke Winner', defaultCode: 'KeyV' },
  { id: 'sceneBlank', group: 'scene', label: 'Scene: Kosong (Blank)', short: 'Blank', desc: 'Kosongkan Master Switcher', defaultCode: 'KeyB' },

  { id: 'toggleScoreboard', group: 'onair', label: 'Toggle Scoreboard', short: 'Scoreboard', desc: 'Tampil/sembunyi Scoreboard In-Game', defaultCode: 'KeyH', strip: true },
  { id: 'toggleCaster', group: 'onair', label: 'Toggle Bar Caster', short: 'Caster', desc: 'Tampil/sembunyi Bar Caster', defaultCode: 'KeyC' },
  { id: 'toggleLowerThird', group: 'onair', label: 'Toggle Lower Third', short: 'Lower Third', desc: 'Mengikuti overlay aktif', defaultCode: 'KeyL', strip: true },
  { id: 'toggleSponsor', group: 'onair', label: 'Toggle Sponsor', short: 'Sponsor', desc: 'Mengikuti overlay aktif', defaultCode: 'KeyP', strip: true },
  { id: 'toggleTicker', group: 'onair', label: 'Toggle Ticker', short: 'Ticker', desc: 'Hanya di overlay berticker (Waiting/Roster/Winner)', defaultCode: 'KeyK' },
  { id: 'showMain', group: 'onair', label: 'Tampil Utama', short: 'Tampil Utama', desc: 'Tampilkan kembali overlay utama', defaultCode: 'KeyZ' },
  { id: 'hideAll', group: 'onair', label: 'Hide All (Clean Feed)', short: 'Hide All', desc: 'Sembunyikan semua overlay sekaligus', defaultCode: 'KeyX', strip: true },

  { id: 'timerToggle', group: 'timer', label: 'Start / Pause Timer', short: 'Timer', desc: 'Mulai / jeda countdown Waiting', defaultCode: 'Space', strip: true }
];

function buildDefaultShortcutConfig() {
  const bindings = {};
  for (const d of SHORTCUT_DEFS) bindings[d.id] = d.defaultCode;
  return { enabled: true, mode: 'single', bindings };
}

function loadShortcutConfig() {
  const base = buildDefaultShortcutConfig();
  try {
    const raw = localStorage.getItem(SHORTCUT_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    const mode = ['single', 'alt', 'ctrlshift'].includes(parsed.mode) ? parsed.mode : 'single';
    const bindings = { ...base.bindings };
    if (parsed.bindings && typeof parsed.bindings === 'object') {
      for (const d of SHORTCUT_DEFS) {
        if (typeof parsed.bindings[d.id] === 'string') {
          bindings[d.id] = parsed.bindings[d.id];
        }
      }
    }
    return { enabled: parsed.enabled !== false, mode, bindings };
  } catch {
    return base;
  }
}

function saveShortcutConfig(cfg) {
  try {
    localStorage.setItem(SHORTCUT_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

function formatCodeLabel(code) {
  if (!code) return 'Kosong';
  if (code === 'Space') return 'Space';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num${code.slice(6)}`;
  const map = {
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backquote: '`',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→'
  };
  return map[code] || code;
}

function formatShortcutCombo(code, mode) {
  if (!code) return '—';
  const k = formatCodeLabel(code);
  if (mode === 'alt') return `Alt+${k}`;
  if (mode === 'ctrlshift') return `Ctrl+Shift+${k}`;
  return k;
}

function flashEl(selectorOrEl) {
  const el = typeof selectorOrEl === 'string' ? document.querySelector(selectorOrEl) : selectorOrEl;
  if (!el) return;
  el.classList.remove('is-hotkey-flash');
  void el.offsetWidth;
  el.classList.add('is-hotkey-flash');
  setTimeout(() => el.classList.remove('is-hotkey-flash'), 480);
}

let shortcutConfig = loadShortcutConfig();
let recordingShortcutId = '';

// Exact layers that actually render on each overlay (prevents irrelevant / confusing buttons)
const ONAIR_CONTEXTS = {
  ingame: {
    label: 'In-Game',
    wideKey: 'showScoreboard',
    buttons: ['showScoreboard', 'showCasterBar', 'showCorners', 'lowerThird', 'sponsors'],
    shortcuts: [
      { tab: 'graphics', subtab: 'ingame-hud', label: 'Atur HUD MLBB →' },
      { tab: 'graphics', subtab: 'lowerthird', label: 'Lower Third →' },
      { tab: 'graphics', subtab: 'ticker-sponsor', label: 'Sponsor →' }
    ]
  },
  waiting: {
    label: 'Waiting',
    wideKey: '',
    buttons: ['waiting', 'lowerThird', 'ticker', 'sponsors'],
    shortcuts: [
      { tab: 'graphics', subtab: 'waiting', label: 'Atur Waiting →' },
      { tab: 'graphics', subtab: 'lowerthird', label: 'Lower Third →' },
      { tab: 'graphics', subtab: 'ticker-sponsor', label: 'Ticker & Sponsor →' }
    ]
  },
  draft: {
    label: 'Draft Pick',
    wideKey: 'draft',
    buttons: ['draft', 'lowerThird', 'sponsors'],
    shortcuts: [
      { tab: 'graphics', subtab: 'draft', label: 'Kontrol Draft →' },
      { tab: 'graphics', subtab: 'lowerthird', label: 'Lower Third →' },
      { tab: 'graphics', subtab: 'ticker-sponsor', label: 'Sponsor →' }
    ]
  },
  roster: {
    label: 'Roster 5v5',
    wideKey: '',
    buttons: ['roster', 'lowerThird', 'ticker', 'sponsors'],
    shortcuts: [
      { tab: 'graphics', subtab: 'roster', label: 'Atur Roster →' },
      { tab: 'graphics', subtab: 'lowerthird', label: 'Lower Third →' },
      { tab: 'graphics', subtab: 'ticker-sponsor', label: 'Ticker & Sponsor →' }
    ]
  },
  winner: {
    label: 'Winner',
    wideKey: '',
    buttons: ['winner', 'lowerThird', 'ticker', 'sponsors'],
    shortcuts: [
      { tab: 'graphics', subtab: 'winner', label: 'Atur Winner →' },
      { tab: 'graphics', subtab: 'lowerthird', label: 'Lower Third →' },
      { tab: 'graphics', subtab: 'ticker-sponsor', label: 'Ticker & Sponsor →' }
    ]
  },
  'lower-third': {
    label: 'Lower Third',
    wideKey: 'lowerThird',
    buttons: ['lowerThird', 'ticker', 'sponsors'],
    shortcuts: [
      { tab: 'graphics', subtab: 'lowerthird', label: 'Atur Lower Third →' },
      { tab: 'graphics', subtab: 'ticker-sponsor', label: 'Ticker & Sponsor →' }
    ]
  },
  blank: {
    label: 'Kosong',
    wideKey: '',
    buttons: [],
    shortcuts: []
  }
};

function isProHudModeActive(state) {
  const hud = state?.ingameHud || {};
  const profile = state?.activeProfile || {};
  const useCustom = Boolean(profile.customTemplate?.enabled && profile.customTemplate?.ingameUrl);
  return Boolean(hud.enabled && (hud.layoutMode || 'mlbb-pro') === 'mlbb-pro' && !useCustom);
}

function isSponsorShownOnIngame(state) {
  const sp = state?.sponsors || {};
  const live = state?.live || {};
  if (sp.visible === false) return false;
  return isProHudModeActive(state) ? live.showSponsorOnIngame !== false : live.showSponsorOnIngame === true;
}

function resolveActiveOnAirContext(previewPath, state) {
  if (previewPath === '/overlay/master') {
    const mv = state?.live?.masterView || 'ingame';
    return {
      key: ONAIR_CONTEXTS[mv] ? mv : 'ingame',
      isMaster: true
    };
  }
  const pathToKey = {
    '/overlay/ingame': 'ingame',
    '/overlay/waiting': 'waiting',
    '/overlay/draft': 'draft',
    '/overlay/roster': 'roster',
    '/overlay/winner': 'winner',
    '/overlay/lower-third': 'lower-third'
  };
  return {
    key: pathToKey[previewPath] || 'ingame',
    isMaster: false
  };
}
let activeThemeCategory = 'all';
const LAST_VIEW_STORAGE_KEY = 'msa_obs_last_view_v1';

const WAITING_QUICK_PRESETS = {
  opening: {
    label: 'Opening / Pre-Show',
    timerSec: 600,
    patch: {
      visible: true,
      layoutMode: 'broadcast-dock',
      videoSource: 'obs-slot',
      bgAnimation: 'aurora',
      headline: 'SEGERA DIMULAI',
      subheadline: 'OPENING CEREMONY',
      videoLabel: 'PRE-SHOW FEED',
      dockLabel: 'COMING UP',
      dockStyle: 'gold-esports',
      dockScrim: true,
      dockPromoEnabled: true,
      dockPromoLabel: 'PRE-SHOW',
      dockPromoTitle: 'OPENING / PRE-SHOW',
      dockPromoSubtitle: 'LIVE TURNAMENT',
      showNextMatch: true,
      showQueue: true,
      transparentBg: false
    }
  },
  break: {
    label: 'Break Antar Match',
    timerSec: 300,
    patch: {
      visible: true,
      layoutMode: 'broadcast-dock',
      videoSource: 'animated-bg',
      bgAnimation: 'aurora',
      headline: 'ISTIRAHAT / BREAK',
      subheadline: 'PERTANDINGAN BERIKUTNYA',
      videoLabel: '',
      dockLabel: 'NEXT MATCH',
      dockStyle: 'pro-crimson',
      dockScrim: true,
      dockPromoEnabled: false,
      showNextMatch: true,
      showQueue: true,
      transparentBg: false
    }
  },
  'split-video': {
    label: 'Split Video + Jadwal',
    timerSec: 300,
    patch: {
      visible: true,
      layoutMode: 'video-frame',
      videoSource: 'obs-slot',
      bgAnimation: 'grid',
      headline: 'SEGERA DIMULAI',
      subheadline: 'HIGHLIGHT & JADWAL',
      videoLabel: 'HIGHLIGHT / REPLAY',
      showNextMatch: true,
      showQueue: true,
      transparentBg: false
    }
  },
  'focus-video': {
    label: 'Fokus Video + Bar Bawah',
    timerSec: 300,
    patch: {
      visible: true,
      layoutMode: 'video-focus',
      videoSource: 'obs-slot',
      bgAnimation: 'aurora',
      headline: 'PERTANDINGAN BERIKUTNYA',
      subheadline: 'LIVE ARENA FEED',
      videoLabel: 'LIVE ARENA FEED',
      showNextMatch: true,
      showQueue: false,
      transparentBg: false
    }
  },
  'tech-pause': {
    label: 'Technical Pause',
    timerSec: 180,
    patch: {
      visible: true,
      layoutMode: 'standard',
      videoSource: 'obs-slot',
      bgAnimation: 'pulse',
      headline: 'TECHNICAL PAUSE',
      subheadline: 'MOHON TUNGGU SEBENTAR',
      dockLabel: 'TECHNICAL PAUSE',
      showNextMatch: false,
      showQueue: false,
      transparentBg: false
    }
  },
  'clean-clock': {
    label: 'Clean Countdown Alpha',
    timerSec: 300,
    patch: {
      visible: true,
      layoutMode: 'broadcast-dock',
      videoSource: 'obs-slot',
      headline: 'SEGERA KEMBALI',
      subheadline: 'STARTING SOON',
      videoLabel: '',
      dockLabel: 'STARTING SOON',
      dockStyle: 'light-clean',
      dockScrim: false,
      dockPromoEnabled: false,
      showNextMatch: false,
      showQueue: false,
      transparentBg: true
    }
  }
};

function loadLastView() {
  try {
    const raw = localStorage.getItem(LAST_VIEW_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveLastView(patch) {
  try {
    const cur = loadLastView();
    const next = {
      ...cur,
      ...patch,
      subtabs: { ...(cur.subtabs || {}), ...(patch.subtabs || {}) },
      accordions: { ...(cur.accordions || {}), ...(patch.accordions || {}) }
    };
    localStorage.setItem(LAST_VIEW_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota / privacy errors
  }
}

let appState = null;
let networkInfo = null;
let selectedObsBaseUrl = '';
let clockOffsetMs = 0;
let selectedSlotKey = 'teamAName';
let isDraggingSlot = false;
let editingRosterTeamId = '';
let rosterDraft = [];
let heroCatalogData = { heroes: [], source: '', cached: false, stale: false, error: '' };
let draftHeroRoleFilter = 'all';
let draftSwapSource = null; // { side: 'A'|'B', index: 0..4 }
let draftReviseTarget = null; // { side: 'A'|'B', type: 'pick'|'ban', index: 0..4 }
let lastDraftHeroGridKey = '';
let ocrController = null;
let ocrLocalEditLockUntil = 0;

const SLOT_DEFS = [
  { key: 'teamALogo', label: 'Logo Kiri', type: 'logo' },
  { key: 'teamAName', label: 'Nama Tim Kiri', type: 'text' },
  { key: 'scoreA', label: 'Skor Kiri', type: 'score' },
  { key: 'teamBLogo', label: 'Logo Kanan', type: 'logo' },
  { key: 'teamBName', label: 'Nama Tim Kanan', type: 'text' },
  { key: 'scoreB', label: 'Skor Kanan', type: 'score' },
  { key: 'day', label: 'Hari', type: 'text', hasPrefix: true },
  { key: 'stage', label: 'Babak', type: 'text', hasPrefix: true },
  { key: 'caster', label: 'Caster', type: 'text', hasPrefix: true }
];

const DEFAULT_CUSTOM_SLOTS = {
  teamALogo: { visible: true, x: 358, y: 13, w: 86, h: 86 },
  teamAName: { visible: true, x: 498, y: 56, w: 325, h: 49, fontSize: 39, fontWeight: 600, color: '#0f5a02', align: 'center', italic: false, shadow: false },
  scoreA: { visible: true, x: 830, y: 56, w: 58, h: 49, fontSize: 34, fontWeight: 800, color: '#4c3489', align: 'center', italic: false, shadow: false },
  teamBLogo: { visible: true, x: 1476, y: 13, w: 86, h: 86 },
  teamBName: { visible: true, x: 1097, y: 56, w: 325, h: 49, fontSize: 39, fontWeight: 600, color: '#0f5a02', align: 'center', italic: false, shadow: false },
  scoreB: { visible: true, x: 1032, y: 56, w: 58, h: 49, fontSize: 34, fontWeight: 800, color: '#4c3489', align: 'center', italic: false, shadow: false },
  day: { visible: true, x: 1768, y: 6, w: 118, h: 56, fontSize: 44, fontWeight: 600, color: '#ffffff', align: 'center', italic: true, shadow: true, prefix: 'HARI ' },
  stage: { visible: true, x: 1768, y: 66, w: 118, h: 52, fontSize: 24, fontWeight: 600, color: '#f6b731', align: 'center', italic: true, shadow: true, prefix: 'BABAK ' },
  caster: { visible: true, x: 1622, y: 128, w: 286, h: 28, fontSize: 16, fontWeight: 700, color: '#ffffff', align: 'left', italic: false, shadow: true, prefix: '' }
};

const BROADCAST_ACCENT_FIELDS = [
  { key: 'brAccent', label: 'Aksen Utama' },
  { key: 'brAccent2', label: 'Gradasi 2', requiresMode: 'gradient' },
  { key: 'brAccent3', label: 'Gradasi 3', requiresMode: 'gradient-3' }
];
const BROADCAST_SIDE_FIELDS = [
  { key: 'brSideA', label: 'Sisi Tim A (Biru)' },
  { key: 'brSideB', label: 'Sisi Tim B (Merah)' }
];
const BROADCAST_SURFACE_FIELDS = [
  { key: 'brBg', label: 'Background 1' },
  { key: 'brBg2', label: 'Background 2' },
  { key: 'brSurface', label: 'Panel / Kartu' },
  { key: 'brText', label: 'Teks Utama' },
  { key: 'brMuted', label: 'Teks Sekunder' }
];

const THEME_COLOR_FIELDS = [
  { key: 'wingTop', label: 'Wing Atas' },
  { key: 'wingBottom', label: 'Wing Bawah' },
  { key: 'wingBorder', label: 'Border Emas' },
  { key: 'ribbonBg', label: 'Bar Nama Tim' },
  { key: 'ribbonText', label: 'Teks Nama Tim' },
  { key: 'ribbonAccent', label: 'Aksen Pink' },
  { key: 'pipInactive', label: 'Pip Skor Mati' },
  { key: 'pipActive', label: 'Pip Skor Aktif' },
  { key: 'stageBg', label: 'Kotak Hari/Babak' },
  { key: 'stageLabelColor', label: 'Teks Babak' },
  { key: 'eventTextColor', label: 'Teks Event' },
  { key: 'casterBg', label: 'Bar Caster' },
  { key: 'bgPrimary', label: 'BG Scene 1' },
  { key: 'bgSecondary', label: 'BG Scene 2' }
];

// =========================================================
// HELPERS & API
// =========================================================
function toast(message, isError = false) {
  const stack = document.getElementById('toastStack');
  const el = document.createElement('div');
  el.className = `toast ${isError ? 'error' : ''}`;
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

async function api(url, method = 'GET', body = null) {
  const opts = { method, headers: {} };
  if (body !== null) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    let errMsg = data.error || `Request gagal (${res.status})`;
    if (res.status === 404 && url.startsWith('/api/draft/')) {
      errMsg += ' — Klik tombol Restart di pojok kanan atas agar server memuat fitur Draft terbaru.';
    }
    toast(errMsg, true);
    throw new Error(errMsg);
  }
  return data;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Gagal membaca file'));
    reader.readAsDataURL(file);
  });
}

async function uploadImageFile(file, category) {
  const dataUrl = await readFileAsDataUrl(file);
  const res = await api('/api/upload', 'POST', {
    filename: file.name,
    category,
    dataUrl
  });
  return res.url;
}

async function uploadVideoFile(file) {
  const res = await fetch(`/api/upload-video?filename=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.error || `Gagal upload video (${res.status})`;
    toast(msg, true);
    throw new Error(msg);
  }
  return data;
}

async function uploadTemplateFile(file) {
  const res = await fetch(`/api/upload-template?filename=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.error || `Gagal upload template (${res.status})`;
    toast(msg, true);
    throw new Error(msg);
  }
  return data;
}

function setInputSafe(id, value) {
  const el = document.getElementById(id);
  if (!el) return;
  if (document.activeElement === el) return;
  if (el.type === 'checkbox') {
    el.checked = Boolean(value);
  } else {
    el.value = value ?? '';
    if (el.tagName === 'SELECT') syncCustomSelects(el);
    else if (el.type === 'date' || el.type === 'time') syncDateTimePickers(el);
  }
}

async function copyText(text, label = 'URL') {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${label} berhasil disalin!`);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast(`${label} disalin!`);
  }
}

function teamById(id) {
  return (appState?.teams || []).find((t) => t.id === id) || null;
}

function renderAvatarHtml(logoUrl, shortText) {
  if (logoUrl) return `<img src="${escapeHtml(logoUrl)}" alt="" />`;
  return escapeHtml(String(shortText || 'TM').slice(0, 5).toUpperCase());
}

// =========================================================
// SSE REALTIME SYNC
// =========================================================
function connectRealtime() {
  const pill = document.getElementById('sseStatusPill');
  const txt = document.getElementById('sseStatusText');
  let es = null;

  function open() {
    if (es) es.close();
    es = new EventSource('/api/events?role=admin&view=dashboard');
    es.onopen = () => {
      pill.classList.add('online');
      txt.textContent = 'Realtime Aktif';
    };
    es.addEventListener('state', (evt) => {
      try {
        const next = JSON.parse(evt.data);
        if (next.serverTime) clockOffsetMs = next.serverTime - Date.now();
        appState = next;
        const verBanner = document.getElementById('serverVersionWarn');
        if (verBanner) {
          verBanner.style.display = next.serverVersion !== EXPECTED_SERVER_VERSION ? 'flex' : 'none';
        }
        renderAll();
      } catch (e) {
        console.error(e);
      }
    });
    es.addEventListener('clients', (evt) => {
      try {
        const stats = JSON.parse(evt.data);
        document.getElementById('clientsStatusPill').textContent = `OBS: ${stats.overlays} • Admin: ${stats.admins}`;
      } catch {
        // Ignore
      }
    });
    es.onerror = () => {
      pill.classList.remove('online');
      txt.textContent = 'Reconnecting...';
      es.close();
      setTimeout(open, 1500);
    };
  }

  open();
}

async function loadNetworkInfo() {
  try {
    networkInfo = await api('/api/network');
    renderObsUrlsAndQr();
  } catch {
    // Ignore
  }
}

// =========================================================
// RENDERING
// =========================================================
function setSelectOptionsSafe(id, html) {
  const el = document.getElementById(id);
  if (!el || document.activeElement === el) return;
  if (el.dataset.lastHtml !== html) {
    el.innerHTML = html;
    el.dataset.lastHtml = html;
    syncCustomSelects(el);
  }
}

function syncPreviewFrame() {
  const frame = document.getElementById('previewFrame');
  if (!frame || !appState) return;
  try {
    frame.contentWindow?.postMessage({ type: 'OBS_STATE', state: appState }, '*');
  } catch {
    // Ignore
  }
}

function updatePreviewScale() {
  const box = document.getElementById('previewBox');
  const frame = document.getElementById('previewFrame');
  if (!box || !frame) return;
  const w = Math.round(box.getBoundingClientRect().width || box.clientWidth);
  if (w > 0) {
    const scale = w / 1920;
    frame.style.transform = `scale(${scale})`;
  }
}

function renderAll() {
  if (!appState) return;
  const profile = appState.activeProfile || {};

  // Header profile dropdown
  document.getElementById('activeEventSubtitle').textContent = profile.name || 'Tournament Profile';
  const profOpts = (appState.profiles || [])
    .map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === appState.activeProfileId ? 'selected' : ''}>${escapeHtml(p.name)}</option>`)
    .join('');
  setSelectOptionsSafe('headerProfileSelect', profOpts);
  setSelectOptionsSafe('setupProfileSelect', profOpts);

  renderLiveTab();
  renderMatchesTab();
  renderTeamsTab();
  renderGraphicsTab();
  renderTemplateTab();
  renderProfileEditor();
  renderPortalSync();
  syncPreviewFrame();
}

function renderTeamSelectOptions(selectedId, includeManual = true) {
  const isDbMode = appState?.scheduleMode === 'database';
  const teams = appState?.teams || [];
  const opts = [];
  if (isDbMode && teams.length === 0) {
    opts.push(`<option value="">— Belum ada tim Portal (Pull Data dulu) —</option>`);
    return opts.join('');
  }
  if (includeManual && !isDbMode) {
    opts.push(`<option value="">— Teks bebas (Mode Bebas) —</option>`);
  }
  for (const t of teams) {
    const tagPart = t.shortName && t.shortName.toUpperCase() !== String(t.name || '').toUpperCase()
      ? ` [${escapeHtml(t.shortName)}]`
      : '';
    opts.push(
      `<option value="${escapeHtml(t.id)}" ${t.id === selectedId ? 'selected' : ''}>${escapeHtml(t.name)}${tagPart}</option>`
    );
  }
  return opts.join('');
}

let updatePreviewHiddenHintFn = null;
let updateOnAirContextFn = null;

function renderLiveTab() {
  const live = appState.live || {};
  const lt = appState.lowerThird || {};
  const tk = appState.ticker || {};
  const sp = appState.sponsors || {};

  // Team selectors & avatars (strictly isolated in Mode Database)
  const isDbMode = appState.scheduleMode === 'database';
  const dbTeamsCount = (appState.teams || []).length;
  setSelectOptionsSafe('liveTeamASelect', renderTeamSelectOptions(live.teamAId, !isDbMode));
  setSelectOptionsSafe('liveTeamBSelect', renderTeamSelectOptions(live.teamBId, !isDbMode));

  setInputSafe('liveTeamANameInput', live.teamAName);
  setInputSafe('liveTeamBNameInput', live.teamBName);
  const nameAEl = document.getElementById('liveTeamANameInput');
  const nameBEl = document.getElementById('liveTeamBNameInput');
  if (nameAEl) {
    nameAEl.disabled = isDbMode;
    nameAEl.title = isDbMode ? 'Mode Database: nama tim dikunci — pilih tim resmi dari dropdown Portal.' : '';
  }
  if (nameBEl) {
    nameBEl.disabled = isDbMode;
    nameBEl.title = isDbMode ? 'Mode Database: nama tim dikunci — pilih tim resmi dari dropdown Portal.' : '';
  }
  const liveModeBadge = document.getElementById('liveDataModeBadge');
  if (liveModeBadge) {
    liveModeBadge.textContent = isDbMode ? '🔒 Mode Database' : '✎ Mode Bebas';
    liveModeBadge.className = `badge ${isDbMode ? 'badge-portal' : 'badge-free'}`;
  }
  const liveDbWarn = document.getElementById('liveDbEmptyWarn');
  if (liveDbWarn) {
    liveDbWarn.style.display = isDbMode && dbTeamsCount === 0 ? 'block' : 'none';
  }

  const tA = teamById(live.teamAId);
  const tB = teamById(live.teamBId);
  document.getElementById('liveAvatarA').innerHTML = renderAvatarHtml(live.teamALogo, tA?.shortName || 'A');
  document.getElementById('liveAvatarB').innerHTML = renderAvatarHtml(live.teamBLogo, tB?.shortName || 'B');

  // Match Lifecycle status pill & Start / Finish actions
  const mStatus = live.matchStatus || 'upcoming';
  const ingameShown = live.showScoreboard !== false;
  const statusBadge = document.getElementById('liveMatchStatusBadge');
  const visHint = document.getElementById('liveIngameVisHint');
  const startBtn = document.getElementById('btnStartMatch');
  const finishBtn = document.getElementById('btnFinishMatch');
  if (statusBadge) {
    statusBadge.classList.remove('is-live', 'is-finished');
    if (mStatus === 'live') {
      statusBadge.textContent = '● LIVE';
      statusBadge.classList.add('is-live');
    } else if (mStatus === 'finished') {
      statusBadge.textContent = '■ SELESAI';
      statusBadge.classList.add('is-finished');
    } else {
      statusBadge.textContent = 'SIAP';
    }
  }
  if (visHint) {
    visHint.textContent = ingameShown
      ? 'Overlay In-Game: TAMPIL'
      : mStatus === 'finished'
      ? 'Overlay In-Game: HIDE (otomatis selesai)'
      : 'Overlay In-Game: HIDE';
  }
  if (startBtn) {
    startBtn.textContent =
      mStatus === 'live' && ingameShown
        ? '● Sedang LIVE'
        : mStatus === 'live'
        ? '▶ Tampilkan In-Game'
        : mStatus === 'finished'
        ? '▶ Mulai Ulang / LIVE'
        : '▶ Mulai Pertandingan';
    startBtn.disabled = mStatus === 'live' && ingameShown;
  }
  if (finishBtn) {
    finishBtn.textContent = mStatus === 'finished' && !ingameShown ? '✓ Sudah Selesai' : '■ Selesai Pertandingan';
    finishBtn.disabled = mStatus === 'finished' && !ingameShown;
  }

  // Scores & BO
  document.getElementById('liveScoreA').textContent = String(live.scoreA ?? 0);
  document.getElementById('liveScoreB').textContent = String(live.scoreB ?? 0);
  document.querySelectorAll('[data-bo]').forEach((btn) => {
    btn.classList.toggle('active-pill', Number(btn.dataset.bo) === Number(live.bestOf));
  });
  setInputSafe('liveScoreStyle', live.scoreStyle || 'pips');

  // Smart In-Game Mode & Conflict Status Bar
  const tpl = appState.activeProfile?.customTemplate || {};
  const hud = appState.ingameHud || {};
  const useCustom = Boolean(tpl.enabled && tpl.ingameUrl);
  const hudProWanted = Boolean(hud.enabled && hud.layoutMode === 'mlbb-pro');
  const modeChip = document.getElementById('ingameModeChip');
  const conflictEl = document.getElementById('ingameModeConflict');
  const disableTplBtn = document.getElementById('btnDisableCustomTplQuick');
  if (modeChip) {
    modeChip.classList.remove('is-custom', 'is-pro');
    if (useCustom) {
      modeChip.textContent = 'Custom Template PNG';
      modeChip.classList.add('is-custom');
    } else if (hudProWanted) {
      modeChip.textContent = 'HUD MLBB Pro';
      modeChip.classList.add('is-pro');
    } else {
      modeChip.textContent = 'Scoreboard Klasik';
    }
  }
  const hasConflict = useCustom && hudProWanted;
  if (conflictEl) conflictEl.style.display = hasConflict ? 'block' : 'none';
  if (disableTplBtn) disableTplBtn.style.display = hasConflict ? 'inline-flex' : 'none';

  // Day / Stage / Caster
  setInputSafe('liveDayInput', live.day ?? 1);
  setInputSafe('liveStagePrefixInput', live.stagePrefix ?? 'BABAK');
  setInputSafe('liveStageInput', live.stage ?? '');
  setInputSafe('liveCasterInput', live.casterText ?? '');

  document.querySelectorAll('#stagePresetChips .chip').forEach((ch) => {
    ch.classList.toggle('selected', (live.stage || '').toUpperCase() === ch.dataset.stage);
  });

  // Caster quick chips (click name to toggle On-Air, ✎ to replace/rename, ✕ to delete preset)
  const activeCasters = (live.casterText || '').split('&').map((x) => x.trim().toLowerCase());
  const casterList = appState.casters || [];
  document.getElementById('casterQuickChips').innerHTML = casterList.length
    ? casterList
        .map((c) => {
          const sel = activeCasters.includes(c.name.toLowerCase());
          return `
            <span class="caster-chip-pill ${sel ? 'selected' : ''}">
              <button type="button" class="caster-chip-main" data-toggle-caster="${escapeHtml(c.name)}" title="Klik untuk tampilkan/turunkan caster On-Air">${escapeHtml(c.name)}</button>
              <button type="button" class="caster-chip-act" data-edit-caster="${escapeHtml(c.id)}" title="Edit / ganti nama caster">✎</button>
              <button type="button" class="caster-chip-act is-del" data-del-caster="${escapeHtml(c.id)}" title="Hapus preset caster">✕</button>
            </span>`;
        })
        .join('')
    : `<span class="muted" style="font-size:11.5px;">Belum ada preset caster — klik <b>+ Tambah Preset</b>.</span>`;

  // In-Game Routing Switches (non-duplicate)
  setInputSafe('quickToggleTickerIngame', Boolean(live.showTickerOnIngame));
  setInputSafe('quickToggleSponsorIngame', Boolean(live.showSponsorOnIngame));
  const activeSponsorCount = (sp.items || []).filter((i) => i.active !== false).length;
  const spStatusEl = document.getElementById('quickSponsorStatus');
  if (spStatusEl) {
    const ingameSpOn = isSponsorShownOnIngame(appState);
    spStatusEl.textContent =
      activeSponsorCount > 0
        ? `${activeSponsorCount} sponsor aktif • ${ingameSpOn ? 'Tampil di In-Game' : 'Tersembunyi di In-Game'}`
        : 'Belum ada sponsor — tambah di Scene & Grafis → Ticker & Sponsor';
  }

  // Corner controls
  setInputSafe('liveCornerMode', live.cornerMode || 'off');
  setInputSafe('quickToggleCorners', live.showCorners !== false);
  setInputSafe('liveCornerLeftLabel', live.cornerLeftLabel || '');
  setInputSafe('liveCornerRightLabel', live.cornerRightLabel || '');

  if (updateOnAirContextFn) {
    updateOnAirContextFn();
  } else {
    const setVisBtn = (id, isOn) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.classList.toggle('is-on', Boolean(isOn));
      const badge = btn.querySelector('.vis-state');
      if (badge) badge.textContent = isOn ? 'TAMPIL' : 'HIDE';
    };
    setVisBtn('visBtnScoreboard', live.showScoreboard !== false);
    setVisBtn('visBtnCaster', live.showCasterBar !== false);
    setVisBtn('visBtnCorners', live.showCorners !== false && (live.cornerMode || 'off') !== 'off');
    setVisBtn('visBtnWaiting', appState.waiting?.visible !== false);
    setVisBtn('visBtnDraft', appState.draft?.visible !== false);
    setVisBtn('visBtnRoster', appState.roster?.visible !== false);
    setVisBtn('visBtnWinner', appState.winner?.visible !== false);
    setVisBtn('visBtnLowerThird', Boolean(lt.visible));
    setVisBtn('visBtnTicker', Boolean(tk.visible));
    setVisBtn('visBtnSponsors', Boolean(sp.visible));
  }

  // Master switcher pills
  document.querySelectorAll('#masterViewBtns [data-master]').forEach((btn) => {
    btn.classList.toggle('active-pill', btn.dataset.master === (live.masterView || 'ingame'));
  });

  if (updatePreviewHiddenHintFn) updatePreviewHiddenHintFn();

  // Quick upcoming queue in sidebar
  const quickTz = (appState.waiting?.dockTimezone || '').trim();
  const upcoming = (appState.matches || []).filter((m) => m.status === 'live' || m.status === 'upcoming').slice(0, 4);
  const qEl = document.getElementById('quickQueueList');
  if (upcoming.length === 0) {
    qEl.innerHTML = `<div class="muted" style="text-align:center; padding:16px;">Belum ada jadwal match mendatang.</div>`;
  } else {
    qEl.innerHTML = upcoming
      .map((m) => {
        const a = teamById(m.teamAId);
        const b = teamById(m.teamBId);
        const isLive = m.status === 'live';
        const schedStr = formatScheduleDisplay({ date: m.scheduledDate, time: m.scheduledTime, tz: quickTz, dayFallback: m.day });
        return `
        <div class="list-row ${isLive ? 'is-live' : ''}">
          <div>
            <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
              <span class="badge ${isLive ? 'badge-live' : 'badge-upcoming'}">${isLive ? 'LIVE' : 'UPCOMING'}</span>
              <span class="muted">${escapeHtml(schedStr)} • BO${m.bestOf} • ${escapeHtml(m.stage)}</span>
            </div>
            <div style="font-weight:800; font-size:13.5px;">${escapeHtml(a?.name || 'TBA')} <span style="color:var(--primary);">vs</span> ${escapeHtml(b?.name || 'TBA')}</div>
          </div>
          ${
            isLive
              ? `<span class="badge" style="color:#fde68a;">${m.scoreA} - ${m.scoreB}</span>`
              : `<button class="btn btn-sm btn-primary" data-load-match="${escapeHtml(m.id)}">Load Live</button>`
          }
        </div>`;
      })
      .join('');
  }
}

function normalizeNameClient(name) {
  return String(name || '').replace(/\s+/g, ' ').trim().toUpperCase();
}

function parseMatchupLineClient(rawLine) {
  const line = String(rawLine || '').trim();
  if (!line) return null;

  let scheduledTime = '';
  let body = line;
  const timePipe = body.match(/^(\d{1,2}[:.]\d{2})\s*[|\t]\s*(.+)$/);
  if (timePipe) {
    scheduledTime = timePipe[1].replace('.', ':');
    body = timePipe[2].trim();
  }

  let teamA = '';
  let teamB = '';

  if (body.includes('\t')) {
    const cols = body.split('\t').map((c) => c.trim()).filter(Boolean);
    if (cols.length >= 3 && /^(vs\.?|v\.?s\.?|-|x)$/i.test(cols[1])) {
      teamA = cols[0];
      teamB = cols[2];
    } else if (cols.length >= 2) {
      teamA = cols[0];
      teamB = cols[1];
    }
  }
  if (!teamA && body.includes('|')) {
    const cols = body.split('|').map((c) => c.trim()).filter(Boolean);
    if (cols.length >= 3 && /^(vs\.?|v\.?s\.?|-|x)$/i.test(cols[1])) {
      teamA = cols[0];
      teamB = cols[2];
    } else if (cols.length >= 2) {
      teamA = cols[0];
      teamB = cols[1];
    }
  }
  if (!teamA) {
    const vsSplit = body.split(/\s+(?:vs\.?|v\.s\.?)\s+/i);
    if (vsSplit.length >= 2) {
      teamA = vsSplit[0];
      teamB = vsSplit.slice(1).join(' ');
    }
  }

  teamA = normalizeNameClient(teamA);
  teamB = normalizeNameClient(teamB);
  if (!teamA || !teamB) return null;
  if (/^(TIM|TEAM|NAMA|PESERTA)\s*(A|1|KIRI)?$/i.test(teamA) && /^(TIM|TEAM|NAMA|PESERTA)\s*(B|2|KANAN)?$/i.test(teamB)) {
    return null;
  }
  return { teamA, teamB, scheduledTime };
}

function addMinutesClient(hhmm, addMin) {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return '';
  const total = (Number(m[1]) * 60 + Number(m[2]) + addMin) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function renderBulkMatchPreview() {
  const ta = document.getElementById('bulkMatchesText');
  const wrap = document.getElementById('bulkMatchPreviewWrap');
  const tbody = document.getElementById('bulkMatchPreviewBody');
  const btn = document.getElementById('btnBulkImportMatches');
  if (!ta || !wrap || !tbody || !btn) return;

  const lines = ta.value.split(/\r?\n/);
  const pairs = [];
  for (const l of lines) {
    const p = parseMatchupLineClient(l);
    if (p) pairs.push(p);
  }

  if (pairs.length === 0) {
    wrap.style.display = 'none';
    tbody.innerHTML = '';
    btn.textContent = '⚡ Import Peserta & Buat Jadwal';
    return;
  }

  const existingNames = new Set((appState?.teams || []).map((t) => normalizeNameClient(t.name)));
  const newUnique = new Set();
  const startTime = document.getElementById('bulkMatchStartTime')?.value.trim() || '';
  const intervalMin = Math.max(5, Math.min(360, Number(document.getElementById('bulkMatchInterval')?.value) || 60));

  const tagFor = (name) => {
    if (existingNames.has(name)) return `<span class="vs-tag vs-tag-exists">ADA</span>`;
    newUnique.add(name);
    return `<span class="vs-tag vs-tag-new">BARU</span>`;
  };

  const bulkDateVal = document.getElementById('bulkMatchDate')?.value || '';
  const bulkDateShort = formatScheduleDateShort(bulkDateVal);
  tbody.innerHTML = pairs
    .map((p, i) => {
      const jam = p.scheduledTime || (startTime ? addMinutesClient(startTime, i * intervalMin) : '—');
      const cellTime = bulkDateShort && jam !== '—' ? `${bulkDateShort} ${jam}` : jam;
      return `
      <tr>
        <td style="text-align:center; color:var(--text-muted);">${i + 1}</td>
        <td class="vs-cell-left">${escapeHtml(p.teamA)}${tagFor(p.teamA)}</td>
        <td class="vs-cell-mid">VS</td>
        <td class="vs-cell-right">${tagFor(p.teamB)}${escapeHtml(p.teamB)}</td>
        <td style="text-align:center; color:var(--text-muted); white-space:nowrap;">${escapeHtml(cellTime)}</td>
      </tr>`;
    })
    .join('');

  wrap.style.display = 'block';
  btn.textContent = `⚡ Import ${newUnique.size} Tim Baru & ${pairs.length} Match`;
}

function renderMatchesTab() {
  const isDbMode = appState.scheduleMode === 'database';
  const counts = appState.modeCounts || {};
  const ps = appState.portalSync || {};
  const dbTeamsCnt = Number(counts.databaseTeams ?? (isDbMode ? (appState.teams || []).length : 0));
  const dbMatchesCnt = Number(counts.databaseMatches ?? (isDbMode ? (appState.matches || []).length : 0));
  const freeTeamsCnt = Number(counts.freeTeams ?? (isDbMode ? 0 : (appState.teams || []).length));
  const freeMatchesCnt = Number(counts.freeMatches ?? (isDbMode ? 0 : (appState.matches || []).length));

  // Mode Bar & Workspace Isolation Toggle (always updated even when match list is empty)
  const modeBarEl = document.getElementById('scheduleModeBar');
  const modeDescEl = document.getElementById('scheduleModeDesc');
  const btnDb = document.getElementById('btnScheduleModeDatabase');
  const btnFree = document.getElementById('btnScheduleModeFree');
  if (modeBarEl) {
    modeBarEl.classList.toggle('is-database', isDbMode);
    modeBarEl.classList.toggle('is-free', !isDbMode);
  }
  if (btnDb) btnDb.classList.toggle('is-active', isDbMode);
  if (btnFree) btnFree.classList.toggle('is-active', !isDbMode);
  if (modeDescEl) {
    modeDescEl.innerHTML = isDbMode
      ? `<b>Mode Database Aktif (Terisolasi):</b> Menampilkan <b>${dbTeamsCnt} tim • ${dbMatchesCnt} match</b> resmi Portal. Tim lokal (${freeTeamsCnt} tim • ${freeMatchesCnt} match) tidak dicampurkan &amp; tetap aman di Mode Bebas.`
      : `<b>Mode Bebas Aktif (Terisolasi):</b> Menampilkan <b>${freeTeamsCnt} tim • ${freeMatchesCnt} match</b> lokal. Data Portal (${dbTeamsCnt} tim • ${dbMatchesCnt} match) tersimpan terpisah di Mode Database.`;
  }
  const modeBadgeEl = document.getElementById('matchesModeBadge');
  if (modeBadgeEl) {
    modeBadgeEl.textContent = isDbMode ? '🔒 Mode Database' : '✎ Mode Bebas';
    modeBadgeEl.className = `badge ${isDbMode ? 'badge-portal' : 'badge-free'}`;
    modeBadgeEl.title = isDbMode
      ? 'Workspace terisolasi khusus data resmi Portal Turnamen.'
      : 'Workspace lokal bebas edit tim, waktu, format & skor.';
  }

  // Strictly swap right panel: Database info card vs Local add/import forms
  const dbInfoCard = document.getElementById('matchesDbInfoCard');
  const editorCol = document.getElementById('matchesEditorCol');
  if (dbInfoCard) dbInfoCard.style.display = isDbMode ? '' : 'none';
  if (editorCol) editorCol.style.display = isDbMode ? 'none' : '';
  const dbTournEl = document.getElementById('dbCardTournament');
  const dbCountsEl = document.getElementById('dbCardCounts');
  const dbFreeEl = document.getElementById('dbCardFreeCounts');
  const dbPullEl = document.getElementById('dbCardLastPull');
  if (dbTournEl) dbTournEl.textContent = ps.lastTournamentName || ps.slug || 'Belum terhubung';
  if (dbCountsEl) dbCountsEl.textContent = `${dbTeamsCnt} tim • ${dbMatchesCnt} match`;
  if (dbFreeEl) dbFreeEl.textContent = `${freeTeamsCnt} tim • ${freeMatchesCnt} match`;
  if (dbPullEl) dbPullEl.textContent = ps.lastPullAt ? new Date(ps.lastPullAt).toLocaleString('id-ID') : 'Belum pernah';

  // Sync default day/stage for bulk import when user isn't editing them
  if (!isDbMode) {
    setInputSafe('bulkMatchDay', appState.live?.day ?? 1);
    setInputSafe('bulkMatchStage', appState.live?.stage ?? '8 BESAR');
    renderBulkMatchPreview();
  }

  // Populate new match selects without losing user selection if valid
  const selA = document.getElementById('newMatchTeamA');
  const selB = document.getElementById('newMatchTeamB');
  const prevA = selA.value;
  const prevB = selB.value;
  const teams = appState.teams || [];
  setSelectOptionsSafe('newMatchTeamA', renderTeamSelectOptions(prevA || teams[0]?.id, false));
  setSelectOptionsSafe('newMatchTeamB', renderTeamSelectOptions(prevB || teams[1]?.id || teams[0]?.id, false));

  const filter = document.getElementById('matchFilterSelect').value;
  const list = (appState.matches || []).filter((m) => {
    if (filter === 'active') return m.status === 'live' || m.status === 'upcoming';
    if (filter === 'finished') return m.status === 'finished';
    return true;
  });

  const container = document.getElementById('matchQueueFullList');
  if (list.length === 0) {
    if (isDbMode && (appState.matches || []).length === 0) {
      container.innerHTML = `<div class="muted" style="text-align:center; padding:28px; line-height:1.6;"><b>Mode Database masih kosong.</b><br/>Tidak ada data lokal yang dicampurkan. Klik <b>🔄 Pull Data Portal</b> di panel kanan untuk menarik jadwal resmi, atau pindah ke <b>Mode Bebas</b>.</div>`;
    } else {
      container.innerHTML = `<div class="muted" style="text-align:center; padding:28px;">Belum ada pertandingan pada filter ini.</div>`;
    }
    return;
  }

  const dockTz = (appState.waiting?.dockTimezone || '').trim();
  container.innerHTML = list
    .map((m) => {
      const a = teamById(m.teamAId);
      const b = teamById(m.teamBId);
      const isPortal = Boolean(m.externalId);
      const badgeCls =
        m.status === 'live' ? 'badge-live' : m.status === 'finished' ? 'badge-finished' : 'badge-upcoming';
      const schedLabel = formatScheduleDisplay({
        date: m.scheduledDate,
        time: m.scheduledTime,
        tz: dockTz,
        withYear: true
      });
      return `
      <div class="list-row ${m.status === 'live' ? 'is-live' : ''}">
        <div style="flex:1; min-width:220px;">
          <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-bottom:5px;">
            <span class="badge ${badgeCls}">${escapeHtml(m.status)}</span>
            ${isPortal ? '<span class="badge badge-portal" title="Tersinkron dengan Bagan Portal">PORTAL</span>' : ''}
            <span class="muted">Hari ${m.day || 1} • ${escapeHtml(m.stage || '')} • BO${m.bestOf || 3}${schedLabel ? ` • ${escapeHtml(schedLabel)}` : ''}</span>
          </div>
          <div style="font-size:15px; font-weight:800;">
            ${escapeHtml(a?.name || 'TBA')}
            <span style="color:var(--primary); margin:0 6px;">${m.scoreA} — ${m.scoreB}</span>
            ${escapeHtml(b?.name || 'TBA')}
          </div>
          ${m.notes ? `<div class="muted" style="margin-top:3px;">${escapeHtml(m.notes)}</div>` : ''}
        </div>
        <div class="btn-row">
          <button class="btn btn-sm btn-primary" data-load-match="${escapeHtml(m.id)}">▶ Load Live</button>
          <button class="btn btn-sm" data-edit-match="${escapeHtml(m.id)}" title="${isDbMode ? 'Mode Database: edit tanggal &amp; jam saja (tim dikunci)' : 'Mode Bebas: edit jadwal, waktu, tim &amp; skor'}">${isDbMode ? '🕒 Jadwal' : '✏️ Edit'}</button>
          <button class="btn btn-sm" data-move-match="${escapeHtml(m.id)}" data-dir="-1" title="Naikkan urutan">↑</button>
          <button class="btn btn-sm" data-move-match="${escapeHtml(m.id)}" data-dir="1" title="Turunkan urutan">↓</button>
          ${isDbMode ? '' : `<button class="btn btn-sm btn-danger" data-del-match="${escapeHtml(m.id)}" title="Hapus">🗑</button>`}
        </div>
      </div>`;
    })
    .join('');
}

function countRosterPhotos(team) {
  if (!team || !Array.isArray(team.roster)) return 0;
  return team.roster.filter((p) => p && p.photoUrl).length;
}

function renderTeamsTab() {
  const isDbMode = appState.scheduleMode === 'database';
  const teams = appState.teams || [];
  document.getElementById('teamCountLabel').textContent = String(teams.length);

  const dbLockedCard = document.getElementById('teamsDbLockedCard');
  const teamAddCard = document.getElementById('teamAddCard');
  const teamBulkCard = document.getElementById('teamBulkCard');
  if (dbLockedCard) dbLockedCard.style.display = isDbMode ? '' : 'none';
  if (teamAddCard) teamAddCard.style.display = isDbMode ? 'none' : '';
  if (teamBulkCard) teamBulkCard.style.display = isDbMode ? 'none' : '';

  const gridEl = document.getElementById('teamCardsGrid');
  if (teams.length === 0) {
    gridEl.innerHTML = isDbMode
      ? `<div class="muted" style="grid-column:1/-1; text-align:center; padding:28px; line-height:1.6;"><b>Mode Database masih kosong.</b><br/>Tim lokal tidak dicampurkan di sini. Klik <b>🔄 Pull Data Portal</b> di atas untuk menarik daftar tim resmi, atau pindah ke <b>Mode Bebas</b> di tab Jadwal.</div>`
      : `<div class="muted" style="grid-column:1/-1; text-align:center; padding:28px;">Belum ada tim lokal. Tambahkan tim di atas atau import massal.</div>`;
  } else {
    gridEl.innerHTML = teams
      .map((t) => {
        const photoCount = countRosterPhotos(t);
        const actionsRight = isDbMode
          ? `<span class="badge badge-portal" title="Nama & tag tim dikunci — hanya bisa diubah di Portal Turnamen">🔒 TERKUNCI</span>`
          : `<button class="btn btn-sm" data-rename-team="${escapeHtml(t.id)}">✏️ Edit</button>
             <button class="btn btn-sm btn-danger" data-del-team="${escapeHtml(t.id)}">🗑</button>`;
        return `
    <div class="team-card">
      <div class="team-card-top">
        <div class="mini-team-avatar" style="border-color:${escapeHtml(t.color || '#f59e0b')};">
          ${renderAvatarHtml(t.logoUrl, t.shortName)}
        </div>
        <div style="flex:1; min-width:0;">
          <div style="font-weight:800; font-size:14px; word-break:break-word; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <span>${escapeHtml(t.name)}</span>
            ${t.externalId ? '<span class="badge badge-portal" style="font-size:9px; padding:1px 5px;">PORTAL</span>' : ''}
          </div>
          <div class="muted">Tag: ${escapeHtml(t.shortName || '-')} • Roster: ${photoCount}/5 foto</div>
        </div>
      </div>
      <div class="btn-row" style="justify-content:space-between; align-items:center;">
        <div class="btn-row">
          <button type="button" class="btn btn-sm ${photoCount > 0 ? 'btn-green' : 'btn-primary'}" data-edit-roster="${escapeHtml(t.id)}">👥 Roster (${photoCount}/5)</button>
          <label class="btn btn-sm" style="cursor:pointer;">
            🖼️ Logo
            <input type="file" accept="image/*" data-upload-team-logo="${escapeHtml(t.id)}" style="display:none;" />
          </label>
        </div>
        <div class="btn-row">
          ${actionsRight}
        </div>
      </div>
    </div>`;
      })
      .join('');
  }

  const casterDbList = appState.casters || [];
  document.getElementById('casterDbList').innerHTML = casterDbList.length
    ? casterDbList
        .map(
          (c) => `
    <span class="caster-chip-pill">
      <span class="caster-chip-static">${escapeHtml(c.name)}</span>
      <button type="button" class="caster-chip-act" data-edit-caster="${escapeHtml(c.id)}" title="Edit / ganti nama caster">✎</button>
      <button type="button" class="caster-chip-act is-del" data-del-caster="${escapeHtml(c.id)}" title="Hapus preset caster">✕</button>
    </span>`
        )
        .join('')
    : `<span class="muted" style="font-size:12px;">Belum ada preset caster tersimpan.</span>`;
}

function renderGraphicsTab() {
  const w = appState.waiting || {};
  const win = appState.winner || {};
  const lt = appState.lowerThird || {};
  const tk = appState.ticker || {};
  const sp = appState.sponsors || {};

  // Waiting
  const waitOn = w.visible !== false;
  const waitBtn = document.getElementById('btnToggleWaitingMain');
  waitBtn.textContent = waitOn ? '🔴 Sembunyikan (Tampil)' : '▶ Tampilkan On-Air';
  waitBtn.classList.toggle('btn-danger', waitOn);
  waitBtn.classList.toggle('btn-green', !waitOn);
  setInputSafe('waitHeadline', w.headline);
  setInputSafe('waitSubheadline', w.subheadline);
  setInputSafe('waitBgAnimation', w.bgAnimation || 'aurora');
  setInputSafe('waitLayoutMode', w.layoutMode || 'standard');
  setInputSafe('waitVideoSource', w.videoSource || 'obs-slot');
  setInputSafe('waitVideoLabel', w.videoLabel ?? 'HIGHLIGHT / VIDEO FEED');
  setInputSafe('waitVideoUrlInput', w.videoUrl || '');
  setInputSafe('waitVideoFit', w.videoFit || 'cover');
  setInputSafe('waitVideoMuted', w.videoMuted !== false);
  setInputSafe('waitDockLabel', w.dockLabel ?? 'COMING UP');
  setInputSafe('waitDockTimezone', w.dockTimezone ?? 'WIB');
  setInputSafe('waitDockStyle', w.dockStyle || 'pro-crimson');
  setInputSafe('waitDockNameMode', w.dockNameMode === 'short' ? 'short' : 'full');
  setInputSafe('waitDockScrim', w.dockScrim !== false);
  setInputSafe('waitDockMaxCards', String(w.dockMaxCards || 3));
  const dockCardsStatusEl = document.getElementById('waitDockCardsStatus');
  if (dockCardsStatusEl) {
    const maxC = Math.max(1, Math.min(4, Number(w.dockMaxCards) || 3));
    const promoC = w.dockPromoEnabled ? 1 : 0;
    const showNext = w.showNextMatch !== false;
    const showQ = w.showQueue !== false;
    let rem = Math.max(0, maxC - promoC);
    if (!showNext && !showQ) rem = 0;
    else if (showNext && !showQ) rem = Math.min(1, rem);
    const activeCnt = (appState.matches || []).filter((m) => (!showNext && showQ ? m.status === 'upcoming' : m.status === 'live' || m.status === 'upcoming')).length;
    const finCnt = showQ ? (appState.matches || []).filter((m) => m.status === 'finished').length : 0;
    const usedActive = Math.min(rem, activeCnt > 0 ? activeCnt : (showNext && rem > 0 ? 1 : 0));
    const usedFinal = Math.min(Math.max(0, rem - usedActive), finCnt);
    const shownTotal = promoC + usedActive + usedFinal;
    const parts = [];
    if (promoC) parts.push(`${promoC} promo`);
    if (usedActive) parts.push(`${usedActive} aktif`);
    if (usedFinal) parts.push(`${usedFinal} FINAL`);
    dockCardsStatusEl.textContent = `Tampil ${shownTotal}/${maxC} kartu${parts.length ? ` (${parts.join(' + ')})` : ''}`;
  }
  setInputSafe('waitDockPromoEnabled', Boolean(w.dockPromoEnabled));
  const curPromoLabel = typeof w.dockPromoLabel === 'string' ? w.dockPromoLabel : 'SEGMEN KHUSUS';
  setInputSafe('waitDockPromoLabel', curPromoLabel);
  document.querySelectorAll('#waitDockPromoLabelChips [data-promo-label]').forEach((ch) => {
    ch.classList.toggle('selected', curPromoLabel.trim().toUpperCase() === ch.dataset.promoLabel.toUpperCase());
  });
  setInputSafe('waitDockPromoTitle', w.dockPromoTitle ?? 'SHOWMATCH / OPENING');
  setInputSafe('waitDockPromoDate', w.dockPromoDate || '');
  setInputSafe('waitDockPromoTime', extractTimeHHMM(w.dockPromoTime));
  setInputSafe('waitDockPromoSubtitle', w.dockPromoSubtitle ?? 'BEST OF 3');
  setInputSafe('waitShowNextMatch', w.showNextMatch !== false);
  setInputSafe('waitShowQueue', w.showQueue !== false);
  setInputSafe('waitTransparentBg', Boolean(w.transparentBg));

  const layoutMode = w.layoutMode || 'standard';
  const vSource = w.videoSource || 'obs-slot';
  document.getElementById('waitVideoConfigBox').style.display = layoutMode === 'standard' ? 'none' : 'flex';
  document.getElementById('waitDockConfigBox').style.display = layoutMode === 'broadcast-dock' ? 'flex' : 'none';
  document.getElementById('waitDockPromoFields').style.display = w.dockPromoEnabled ? 'flex' : 'none';
  document.getElementById('waitVideoUploadGroup').style.display = vSource === 'upload' ? 'flex' : 'none';
  const tipEl = document.getElementById('waitVideoObsTip');
  if (tipEl) {
    tipEl.style.display = vSource === 'upload' ? 'none' : 'block';
    tipEl.innerHTML =
      vSource === 'animated-bg'
        ? '💡 <b>Background Animasi Bawaan aktif</b> di belakang Dock/Frame — pilih variasi animasi (Aurora / Grid / Partikel / Pulse) di dropdown <b>Animasi Background</b> di atas.'
        : vSource === 'chroma'
        ? '💡 Area video berisi hijau solid (<code>#00FF00</code>) untuk filter Chroma Key. Jika ingin <b>tanpa green screen</b>, pilih <b>Alpha Channel Transparan</b>.'
        : layoutMode === 'broadcast-dock'
        ? '💡 <b>Alpha Channel (RGBA) aktif otomatis</b> — tidak butuh green screen atau filter Chroma Key! Di OBS, cukup taruh <b>Media Source / Video Venue / Kamera</b> tepat di bawah Browser Source <code>/overlay/waiting</code>.'
        : '💡 Area dalam frame otomatis <b>Alpha Channel 100% transparan</b> (tanpa green screen) meski animasi background aktif. Di OBS, letakkan <b>Media Source / Video / Kamera</b> tepat di bawah Browser Source <code>/overlay/waiting</code>.';
  }
  document.getElementById('waitVideoMeta').textContent = w.videoUrl
    ? `Terpasang: ${w.videoMeta || w.videoUrl}`
    : 'Belum ada video diupload.';

  // Winner
  const winOn = win.visible !== false;
  const winBtn = document.getElementById('btnToggleWinnerMain');
  winBtn.textContent = winOn ? '🔴 Sembunyikan (Tampil)' : '▶ Tampilkan On-Air';
  winBtn.classList.toggle('btn-danger', winOn);
  winBtn.classList.toggle('btn-green', !winOn);
  setInputSafe('winOverrideSide', win.overrideWinnerSide || 'auto');
  setInputSafe('winHeadline', win.headline);
  setInputSafe('winVictoryLabel', win.victoryLabel);
  setInputSafe('winMvpName', win.mvpName);
  setInputSafe('winMvpHero', win.mvpHero);
  setInputSafe('winMvpStat', win.mvpStat);
  setInputSafe('winCustomNote', win.customNote);
  setInputSafe('winShowNextTeaser', win.showNextTeaser !== false);
  setInputSafe('winTransparentBg', Boolean(win.transparentBg));

  // 5v5 Roster VS Screen
  const rCfg = appState.roster || {};
  const rosterOn = rCfg.visible !== false;
  const rBtn = document.getElementById('btnToggleRosterMain');
  rBtn.textContent = rosterOn ? '🔴 Sembunyikan (Tampil)' : '▶ Tampilkan On-Air';
  rBtn.classList.toggle('btn-danger', rosterOn);
  rBtn.classList.toggle('btn-green', !rosterOn);
  setInputSafe('rosterCardTheme', rCfg.cardTheme || 'gold');
  setInputSafe('rosterPhotoFit', rCfg.photoFit || 'cover-top');
  setInputSafe('rosterBgAnimation', rCfg.bgAnimation || 'esports-cyber');
  setInputSafe('rosterShowScore', rCfg.showScore !== false);
  setInputSafe('rosterShowPlayerNames', Boolean(rCfg.showPlayerNames));
  setInputSafe('rosterShowStageBadge', Boolean(rCfg.showStageBadge));
  setInputSafe('rosterTransparentBg', Boolean(rCfg.transparentBg));
  const bgAnimSel = document.getElementById('rosterBgAnimation');
  if (bgAnimSel) bgAnimSel.disabled = Boolean(rCfg.transparentBg);

  const liveTeamA = teamById(appState.live?.teamAId);
  const liveTeamB = teamById(appState.live?.teamBId);
  const btnRA = document.getElementById('btnEditLiveRosterA');
  const btnRB = document.getElementById('btnEditLiveRosterB');
  btnRA.textContent = liveTeamA
    ? `👥 Roster ${liveTeamA.shortName || 'Tim Kiri'} (${countRosterPhotos(liveTeamA)}/5)`
    : '👥 Pilih Tim Kiri di Database';
  btnRB.textContent = liveTeamB
    ? `👥 Roster ${liveTeamB.shortName || 'Tim Kanan'} (${countRosterPhotos(liveTeamB)}/5)`
    : '👥 Pilih Tim Kanan di Database';

  // Lower Third
  setInputSafe('ltBadge', lt.badge);
  setInputSafe('ltTitle', lt.title);
  setInputSafe('ltSubtitle', lt.subtitle);
  setInputSafe('ltPosition', lt.position || 'auto');
  setInputSafe('ltStyle', lt.style || 'auto');
  setInputSafe('ltAnimation', lt.animation || 'shutter');
  setInputSafe('ltTransparentBg', Boolean(lt.transparentBg));
  setInputSafe('ltAutoHide', String(lt.autoHideSec || 0));

  const ltBtn = document.getElementById('btnToggleLtMain');
  ltBtn.textContent = lt.visible ? '🔴 Sembunyikan (Sedang Tayang)' : '▶ Tampilkan On-Air';
  ltBtn.classList.toggle('btn-danger', Boolean(lt.visible));
  ltBtn.classList.toggle('btn-green', !lt.visible);

  document.getElementById('ltPresetList').innerHTML = (lt.presets || [])
    .map(
      (p) => `
    <div class="list-row">
      <div style="flex:1; min-width:180px;">
        <span class="badge" style="margin-bottom:4px;">${escapeHtml(p.badge)}</span>
        <div style="font-weight:800; font-size:13px;">${escapeHtml(p.title)}</div>
        <div class="muted">${escapeHtml(p.subtitle)}</div>
      </div>
      <div class="btn-row">
        <button class="btn btn-sm btn-primary" data-fire-lt-preset="${escapeHtml(p.id)}">⚡ Tayangkan</button>
        <button class="btn btn-sm btn-danger" data-del-lt-preset="${escapeHtml(p.id)}">✕</button>
      </div>
    </div>`
    )
    .join('');

  // Ticker
  setInputSafe('tickerVisibleToggle', Boolean(tk.visible));
  setInputSafe('tickerLabel', tk.label);
  setInputSafe('tickerSize', tk.size || 'normal');
  setInputSafe('tickerSpeed', tk.speed || 70);
  document.getElementById('tickerSpeedVal').textContent = String(tk.speed || 70);
  setInputSafe('tickerIncludeScore', tk.includeLiveScore !== false);
  setInputSafe('tickerItemsTextarea', (tk.items || []).join('\n'));

  // Sponsors
  setInputSafe('sponsorVisibleToggle', Boolean(sp.visible));
  setInputSafe('sponsorOnIngameToggle', Boolean(appState.live?.showSponsorOnIngame));
  setInputSafe('sponsorLabel', sp.label);
  setInputSafe('sponsorPosition', sp.position || 'bottom-right');
  setInputSafe('sponsorInterval', sp.intervalSec || 8);

  const spList = document.getElementById('sponsorList');
  if (!sp.items || sp.items.length === 0) {
    spList.innerHTML = sp.visible
      ? `<div style="text-align:center; padding:12px; border-radius:8px; border:1px solid rgba(245,158,11,0.5); background:rgba(245,158,11,0.12); color:#fde68a; font-size:12.5px;">⚠️ Saklar Sponsor sedang <b>ON</b>, tapi daftar sponsor masih kosong. Tambahkan nama/logo sponsor di form atas agar kotak sponsor tampil di OBS.</div>`
      : `<div class="muted" style="text-align:center; padding:12px;">Belum ada sponsor ditambahkan.</div>`;
  } else {
    spList.innerHTML = sp.items
      .map(
        (item) => `
      <div class="list-row">
        <div style="display:flex; align-items:center; gap:10px;">
          ${
            item.logoUrl
              ? `<img src="${escapeHtml(item.logoUrl)}" style="width:44px; height:28px; object-fit:contain; background:#fff; border-radius:4px; padding:2px;" />`
              : `<span class="badge">TEXT</span>`
          }
          <strong>${escapeHtml(item.name)}</strong>
        </div>
        <button class="btn btn-sm btn-danger" data-del-sponsor="${escapeHtml(item.id)}">Hapus</button>
      </div>`
      )
      .join('');
  }

  renderDraftTab();
  renderIngameHudTab();
}

function formatHudMMSS(totalSec) {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatHudGoldK(gold) {
  return `${((Math.max(0, Number(gold) || 0)) / 1000).toFixed(1)}K`;
}

function renderIngameHudTab() {
  if (!appState) return;
  const hud = appState.ingameHud || {};
  const st = hud.stats || {};
  const draft = appState.draft || {};
  const live = appState.live || {};

  const isOn = Boolean(hud.enabled);
  const statusEl = document.getElementById('hudStatusBadge');
  if (statusEl) {
    const modeTxt = hud.layoutMode === 'mlbb-pro' ? 'PRO HUD' : hud.layoutMode === 'classic' ? 'KLASIK' : 'HYBRID';
    statusEl.textContent = isOn ? `🟢 AKTIF • ${modeTxt}` : 'OPSI TAMBAHAN • OFF';
    statusEl.style.color = isOn ? '#6ee7b7' : '';
  }

  setInputSafe('hudEnabledToggle', isOn);
  setInputSafe('hudLayoutMode', hud.layoutMode || 'mlbb-pro');
  setInputSafe('hudAccentStyle', hud.accentStyle || 'esports-crimson');
  setInputSafe('hudLogoLayout', hud.logoLayout || 'oversized');

  // Detailed Pro HUD Custom Colors sync
  const isCustomCol = hud.accentStyle === 'custom';
  const cc = hud.customColors || {};
  const colBadge = document.getElementById('hudCustomColorBadge');
  if (colBadge) {
    colBadge.textContent = isCustomCol ? 'AKTIF' : 'NONAKTIF (PRESET)';
    colBadge.style.color = isCustomCol ? '#6ee7b7' : '';
    colBadge.style.borderColor = isCustomCol ? 'rgba(16,185,129,0.5)' : '';
  }
  const colCard = document.getElementById('hudCustomColorsCard');
  if (colCard) colCard.style.opacity = isCustomCol ? '1' : '0.82';
  setInputSafe('hudColUseGradient', Boolean(cc.useGradient));
  const ang = Number.isFinite(Number(cc.gradientAngle)) ? Number(cc.gradientAngle) : 120;
  const slOp = Number.isFinite(Number(cc.slashOpacity)) ? Number(cc.slashOpacity) : 18;
  setInputSafe('hudColGradientAngle', ang);
  setInputSafe('hudColSlashOpacity', slOp);
  const angLbl = document.getElementById('hudColAngleVal');
  if (angLbl) angLbl.textContent = `${ang}°`;
  const slLbl = document.getElementById('hudColSlashVal');
  if (slLbl) slLbl.textContent = `${slOp}%`;
  const hudColorDefaults = {
    accent: '#e5192d',
    accent2: '#f97316',
    accentBottom: '#e5192d',
    onAccent: '#ffffff',
    sideBlueAccent: '#e5192d',
    sideRedAccent: '#e5192d',
    sideBlueBottom: '#e5192d',
    sideRedBottom: '#e5192d',
    logoBg: '#070709',
    frameBorder: '#2a2c32',
    centerBg: '#070709',
    clockBg: '#e5192d',
    clockText: '#ffffff',
    telemetryBg: '#070709',
    goldText: '#ffffff',
    telemetryLabel: '#b8b8be',
    telemetryIcon: '#ffffff',
    wingBgTop: '#0d0e11',
    wingBgBottom: '#090a0c',
    slashColor: '#e5192d',
    teamNameColor: '#ffffff',
    killBg: '#141518',
    killText: '#ffffff',
    pipActive: '#ffffff',
    pipInactive: '#3a3b40',
    seasonBg: '#e5192d',
    seasonText: '#ffffff',
    stageBg: '#070709',
    dayText: '#b8b8be',
    stageText: '#ffffff',
    sponsorBg: '#070709',
    goldLeadBg: '#08090b',
    goldLeadText: '#ffffff',
    goldLeadValBg: '#e5192d',
    goldLeadValText: '#ffffff',
    metaBg: '#08090b',
    metaText: '#ffffff',
    liveDotColor: '#e5192d',
    casterTagBg: '#e5192d',
    casterTagText: '#ffffff',
    casterNameBg: '#08090b',
    casterNameText: '#ffffff'
  };
  document.querySelectorAll('[data-hud-color]').forEach((inp) => {
    const key = inp.dataset.hudColor;
    const val = /^#[0-9a-fA-F]{6}$/.test(cc[key] || '') ? cc[key] : hudColorDefaults[key];
    if (document.activeElement !== inp) inp.value = val;
    const hexEl = document.querySelector(`[data-hud-hex="${key}"]`);
    if (hexEl) hexEl.textContent = val;
  });

  // Render Saved Pro HUD Color Presets
  const presetList = Array.isArray(hud.colorPresets) ? hud.colorPresets : [];
  const activePresetId = hud.activeColorPresetId || '';
  const updateBtn = document.getElementById('btnHudUpdatePreset');
  if (updateBtn) updateBtn.disabled = !activePresetId || !presetList.some((p) => p.id === activePresetId);
  const presetBox = document.getElementById('hudColorPresetList');
  if (presetBox) {
    if (!presetList.length) {
      presetBox.innerHTML = '<span class="hud-preset-empty">Belum ada preset tersimpan. Atur warna lalu klik Simpan Preset.</span>';
    } else {
      presetBox.innerHTML = presetList
        .map((p) => {
          const pc = p.colors || {};
          const active = p.id === activePresetId && isCustomCol;
          const sw = [pc.accent || '#e5192d', pc.sideBlueAccent || pc.accent || '#e5192d', pc.wingBgTop || '#0d0e11', pc.seasonBg || pc.accent || '#e5192d'];
          return `
            <div class="hud-preset-chip ${active ? 'is-active' : ''}">
              <span class="hud-preset-swatches">${sw.map((c) => `<span class="hud-preset-dot" style="background:${escapeHtml(c)};"></span>`).join('')}</span>
              <button type="button" class="hud-preset-name" data-hud-preset-apply="${escapeHtml(p.id)}" title="Terapkan preset">${escapeHtml(p.name)}</button>
              <button type="button" class="btn btn-xs" style="padding:1px 5px;" data-hud-preset-rename="${escapeHtml(p.id)}" title="Ganti nama">✎</button>
              <button type="button" class="btn btn-xs btn-danger" style="padding:1px 5px;" data-hud-preset-del="${escapeHtml(p.id)}" title="Hapus preset">🗑</button>
            </div>`;
        })
        .join('');
    }
  }

  setInputSafe('hudShowGoldDiffBar', hud.showGoldDiffBar !== false);
  setInputSafe('hudShowObjectiveTimers', hud.showObjectiveTimers !== false);
  setInputSafe('hudShowEventPopups', hud.showEventPopups !== false);
  setInputSafe('hudAutoDetectEvents', Boolean(hud.autoDetectEvents));
  setInputSafe('hudSideHeroesEnabled', Boolean(hud.sideHeroesEnabled));
  setInputSafe('hudSideHeroesMode', ['hero-only', 'solid', 'frame'].includes(hud.sideHeroesMode) ? hud.sideHeroesMode : 'hero-only');
  setInputSafe('hudSideHeroesShowKda', Boolean(hud.sideHeroesShowKda));
  const flankTop = Math.max(220, Math.min(480, Number(hud.sideHeroesTopPx) || 300));
  setInputSafe('hudSideHeroesTopPx', String(flankTop));
  const flankTopVal = document.getElementById('hudSideHeroesTopVal');
  if (flankTopVal) flankTopVal.textContent = String(flankTop);
  setInputSafe('hudTelemetryApiKey', hud.telemetryApiKey || '');

  // Source badge
  const srcEl = document.getElementById('hudTelemetrySourceBadge');
  if (srcEl) {
    const srcMap = {
      'browser-ocr': '📹 BROWSER OCR',
      'external-api': '🔌 EXTERNAL API',
      manual: 'MANUAL'
    };
    srcEl.textContent = srcMap[hud.telemetrySource] || 'MANUAL';
  }

  // Live stat numbers
  document.getElementById('hudKillsA').textContent = String(st.killsA ?? 0);
  document.getElementById('hudKillsB').textContent = String(st.killsB ?? 0);
  document.getElementById('hudGoldA').textContent = formatHudGoldK(st.goldA);
  document.getElementById('hudGoldB').textContent = formatHudGoldK(st.goldB);
  document.getElementById('hudTurretsA').textContent = String(st.turretsA ?? 0);
  document.getElementById('hudTurretsB').textContent = String(st.turretsB ?? 0);
  document.getElementById('hudTurtlesA').textContent = String(st.turtlesA ?? 0);
  document.getElementById('hudTurtlesB').textContent = String(st.turtlesB ?? 0);
  document.getElementById('hudLordsA').textContent = String(st.lordsA ?? 0);
  document.getElementById('hudLordsB').textContent = String(st.lordsB ?? 0);

  // Event player selects synced from Draft Pick + Roster
  const buildPlayerOpts = (side) => {
    const picks = side === 'B' ? draft.picksB || [] : draft.picksA || [];
    const team = teamById(side === 'B' ? live.teamBId : live.teamAId);
    const opts = [`<option value="">— Tanpa Hero / Umum Tim —</option>`];
    for (let i = 0; i < 5; i++) {
      const p = picks[i] || {};
      const ign = (p.playerName || team?.roster?.[i]?.name || `PLAYER ${i + 1}`).trim();
      const label = p.heroName ? `P${i + 1}: ${ign} (${p.heroName})` : `P${i + 1}: ${ign}`;
      opts.push(`<option value="${i}">${escapeHtml(label)}</option>`);
    }
    return opts.join('');
  };
  setSelectOptionsSafe('hudEventPlayerA', buildPlayerOpts('A'));
  setSelectOptionsSafe('hudEventPlayerB', buildPlayerOpts('B'));

  // Active popup badge & Pause button state
  const pop = hud.activePopup || {};
  const popBadge = document.getElementById('hudActivePopupBadge');
  if (popBadge) {
    popBadge.textContent = pop.visible ? `🟢 TAYANG: ${pop.title || pop.type}` : 'Idle';
  }
  const pauseBtn = document.getElementById('btnHudTogglePause');
  if (pauseBtn) {
    pauseBtn.textContent = hud.paused ? '▶ Lanjutkan Match (Unpause)' : '⏸️ Technical Pause';
    pauseBtn.classList.toggle('btn-green', Boolean(hud.paused));
    pauseBtn.classList.toggle('btn-primary', !hud.paused);
  }

  // Webhook LAN URL
  const webhookEl = document.getElementById('hudWebhookUrlCode');
  if (webhookEl) {
    webhookEl.textContent = `${getActiveLanUrl()}/api/ingame-hud/telemetry`;
  }

  // Sync saved OCR regions to controller (skip while dragging OR right after local edit/reset so stale SSE never snaps boxes back!)
  if (ocrController && !ocrController.dragState && Date.now() >= ocrLocalEditLockUntil && hud.ocrRegions) {
    ocrController.setRegions(hud.ocrRegions);
  }
}

function formatDraftClockShort(totalSec) {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getDraftUsedHeroMap() {
  const map = new Map();
  const d = appState?.draft || {};
  const banCount = d.mode === 'ranked-6' ? 3 : 5;
  if (d.fearlessEnabled && Array.isArray(d.globalBannedHeroes)) {
    d.globalBannedHeroes.forEach((g) => {
      if (g?.name) map.set(g.name.toLowerCase(), { status: 'global', label: 'GLOBAL', reason: 'terkunci Global Ban (Fearless Draft)' });
    });
  }
  (d.bansA || []).slice(0, banCount).forEach((s, idx) => {
    if (s?.heroName) map.set(s.heroName.toLowerCase(), { status: 'ban', label: 'BAN', reason: `sudah di-BAN (BLUE Ban #${idx + 1})` });
  });
  (d.bansB || []).slice(0, banCount).forEach((s, idx) => {
    if (s?.heroName) map.set(s.heroName.toLowerCase(), { status: 'ban', label: 'BAN', reason: `sudah di-BAN (RED Ban #${idx + 1})` });
  });
  (d.picksA || []).forEach((s, idx) => {
    if (s?.heroName) map.set(s.heroName.toLowerCase(), { status: 'pick-a', label: 'BLUE', reason: `sudah di-PICK (BLUE Pick #${idx + 1})` });
  });
  (d.picksB || []).forEach((s, idx) => {
    if (s?.heroName) map.set(s.heroName.toLowerCase(), { status: 'pick-b', label: 'RED', reason: `sudah di-PICK (RED Pick #${idx + 1})` });
  });
  return map;
}

function getFilteredHeroes() {
  const q = (document.getElementById('draftHeroSearch')?.value || '').trim().toLowerCase();
  const hideUsed = Boolean(document.getElementById('draftHideUsedHeroes')?.checked);
  const usedMap = getDraftUsedHeroMap();
  return (heroCatalogData.heroes || []).filter((h) => {
    if (draftHeroRoleFilter !== 'all') {
      const roles = Array.isArray(h.roles) ? h.roles : [];
      if (!roles.some((r) => String(r).toLowerCase() === draftHeroRoleFilter.toLowerCase())) {
        return false;
      }
    }
    if (q) {
      const hay = `${h.name || ''} ${(h.roles || []).join(' ')} ${(h.lanes || []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (hideUsed && usedMap.has(String(h.name || '').toLowerCase())) {
      return false;
    }
    return true;
  });
}

function renderDraftHeroGrid(force = false) {
  const grid = document.getElementById('draftHeroGrid');
  const statusEl = document.getElementById('draftHeroApiStatus');
  if (!grid || !statusEl) return;

  const d = appState?.draft || {};
  const strict = d.strictRules !== false;
  const isRevising = Boolean(draftReviseTarget);
  const draftLockedOrAdjust = !isRevising && strict && (d.phase === 'adjust' || d.phase === 'done' || !d.activeType);

  let reviseCurrentHeroName = '';
  if (draftReviseTarget) {
    const arr = draftReviseTarget.type === 'ban'
      ? (draftReviseTarget.side === 'B' ? d.bansB : d.bansA)
      : (draftReviseTarget.side === 'B' ? d.picksB : d.picksA);
    reviseCurrentHeroName = String(arr?.[draftReviseTarget.index]?.heroName || '').toLowerCase();
  }

  const totalCount = (heroCatalogData.heroes || []).length;
  if (totalCount > 0) {
    const tag = heroCatalogData.stale
      ? 'Offline/Cache'
      : heroCatalogData.cached
      ? 'Cache LAN'
      : 'Live API';
    statusEl.textContent = `${heroCatalogData.source || 'External API'} • ${totalCount} Hero (${tag})`;
  } else {
    statusEl.textContent = heroCatalogData.error ? `Error API: ${heroCatalogData.error}` : 'Memuat API...';
  }

  const usedMap = getDraftUsedHeroMap();
  const filtered = getFilteredHeroes();
  const key = JSON.stringify({
    strict,
    revising: draftReviseTarget,
    locked: draftLockedOrAdjust,
    count: filtered.length,
    first: filtered[0]?.id || '',
    last: filtered[filtered.length - 1]?.id || '',
    used: [...usedMap.entries()]
  });
  if (!force && key === lastDraftHeroGridKey) return;
  lastDraftHeroGridKey = key;

  if (totalCount === 0) {
    grid.innerHTML = `<div class="muted" style="grid-column:1/-1; text-align:center; padding:22px;">Memuat katalog hero MLBB dari API eksternal...</div>`;
    return;
  }
  if (filtered.length === 0) {
    grid.innerHTML = `<div class="muted" style="grid-column:1/-1; text-align:center; padding:22px;">Tidak ada hero cocok dengan filter pencarian.</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((h) => {
      const hKey = String(h.name || '').toLowerCase();
      const isRevCurrent = isRevising && reviseCurrentHeroName && hKey === reviseCurrentHeroName;
      const used = isRevCurrent ? null : usedMap.get(hKey);
      const isDisabled = isRevising
        ? Boolean(used)
        : (strict && Boolean(used)) || draftLockedOrAdjust;
      const badgeHtml = isRevCurrent
        ? `<span class="draft-hero-used-tag is-current">SAAT INI</span>`
        : used
        ? `<span class="draft-hero-used-tag is-${used.status}">${used.label}</span>`
        : '';
      const imgHtml = h.avatarUrl
        ? `<img src="${escapeHtml(h.avatarUrl)}" alt="${escapeHtml(h.name)}" loading="lazy" />`
        : `<span>${escapeHtml(String(h.name || '?').slice(0, 2).toUpperCase())}</span>`;
      const roleTip = (h.roles || []).join(' / ');
      const titleText = isRevCurrent
        ? `${h.name} — Hero saat ini pada slot yang direvisi`
        : used
        ? `${h.name} — ${used.reason}`
        : draftLockedOrAdjust
        ? `${h.name} — Draft sudah selesai (klik ✎ untuk Revisi, ⇄ untuk Tukar Hero, atau Reset)`
        : `${h.name}${roleTip ? ` (${roleTip})` : ''}`;
      return `
        <button type="button" class="draft-hero-btn ${used ? 'is-used' : ''}" data-pick-hero-id="${escapeHtml(h.id)}" ${isDisabled ? 'disabled' : ''} title="${escapeHtml(titleText)}">
          ${badgeHtml}
          <div class="draft-hero-ava">${imgHtml}</div>
          <span class="draft-hero-name">${escapeHtml(h.name)}</span>
        </button>`;
    })
    .join('');
}

function renderDraftPhaseTimeline(draft) {
  const el = document.getElementById('draftPhaseTimeline');
  if (!el) return;
  const isRanked = draft.mode === 'ranked-6';
  const done = Number(draft.completedSteps) || 0;
  const phase = draft.phase || 'ban';

  const stages = isRanked
    ? [
        { label: 'BAN (6)', min: 0, max: 6, kind: 'ban' },
        { label: 'PICK 1 (6)', min: 6, max: 12, kind: 'pick' },
        { label: 'PICK 2 (4)', min: 12, max: 16, kind: 'pick' },
        { label: 'ADJUST', min: 16, max: 16, kind: 'adjust', matchPhase: 'adjust' },
        { label: 'READY', min: 16, max: 16, kind: 'done', matchPhase: 'done' }
      ]
    : [
        { label: 'BAN 1 (6)', min: 0, max: 6, kind: 'ban' },
        { label: 'PICK 1 (6)', min: 6, max: 12, kind: 'pick' },
        { label: 'BAN 2 (4)', min: 12, max: 16, kind: 'ban' },
        { label: 'PICK 2 (4)', min: 16, max: 20, kind: 'pick' },
        { label: 'ADJUST', min: 20, max: 20, kind: 'adjust', matchPhase: 'adjust' },
        { label: 'READY', min: 20, max: 20, kind: 'done', matchPhase: 'done' }
      ];

  const totalSteps = isRanked ? 16 : 20;
  el.innerHTML = stages
    .map((st) => {
      let cls = '';
      if (st.matchPhase) {
        if (phase === st.matchPhase) cls = `is-current is-${st.kind}`;
        else if (st.matchPhase === 'adjust' && phase === 'done') cls = 'is-done';
      } else {
        if (done >= st.max) cls = 'is-done';
        else if (done >= st.min && done < st.max && done < totalSteps) cls = `is-current is-${st.kind}`;
      }
      return `<div class="draft-phase-step ${cls}">${st.label}</div>`;
    })
    .join('');
}

function renderDraftWingHtml(side, draft, teamName, rosterArr, firstSide, banCount) {
  const strict = draft.strictRules !== false;
  const picks = side === 'B' ? draft.picksB || [] : draft.picksA || [];
  const bans = side === 'B' ? draft.bansB || [] : draft.bansA || [];
  const isFirst = firstSide === side;
  const sideLabel = side === 'B' ? 'RED SIDE' : 'BLUE SIDE';
  const filledPicksCount = picks.filter((s) => Boolean(s?.heroName)).length;
  const isDone = draft.phase === 'done';

  const picksHtml = Array.from({ length: 5 }, (_, idx) => {
    const slot = picks[idx] || {};
    const hasHero = Boolean(slot.heroName);
    const isActive = draft.activeSide === side && draft.activeType === 'pick' && Number(draft.activeIndex) === idx;
    const isSwapSrc = draftSwapSource && draftSwapSource.side === side && draftSwapSource.index === idx;
    const isRevTarget =
      draftReviseTarget &&
      draftReviseTarget.side === side &&
      draftReviseTarget.type === 'pick' &&
      draftReviseTarget.index === idx;
    const isLocked = strict && !isActive && !hasHero;
    const canRevise = hasHero && !isDone;
    const canSwap = !isDone && (!strict || (hasHero && filledPicksCount >= 2));
    const canManualClear = hasHero && !strict;
    const rosterIgn = rosterArr?.[idx]?.name || `PLAYER ${idx + 1}`;
    const imgSrc = slot.avatarUrl || slot.portraitUrl || '';
    const emptyText = isActive
      ? 'Giliran PICK — pilih hero di bawah'
      : isLocked
      ? 'Terkunci (menunggu urutan)'
      : 'Kosong — klik lalu pilih hero';
    const revisedDot = slot.revised
      ? `<span class="draft-revised-dot" title="Direvisi dari: ${escapeHtml(slot.revisedFrom || '-')}">✎</span>`
      : '';

    return `
      <div class="draft-pick-row ${isActive ? 'is-active' : ''} ${isSwapSrc ? 'is-swap-source' : ''} ${isRevTarget ? 'is-revising' : ''} ${isLocked ? 'is-locked' : ''} ${hasHero ? 'is-completed' : ''}" data-draft-target-side="${side}" data-draft-target-type="pick" data-draft-target-index="${idx}">
        <span class="draft-slot-idx">P${idx + 1}</span>
        <div class="draft-slot-thumb">
          ${imgSrc ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(slot.heroName)}" />` : isLocked ? '🔒' : '—'}
        </div>
        <div class="draft-pick-meta">
          <div class="draft-pick-hero-name ${hasHero ? '' : 'is-empty'}">${hasHero ? `${escapeHtml(slot.heroName)}${revisedDot}` : emptyText}</div>
          <input type="text" class="draft-ign-input" data-draft-ign-side="${side}" data-draft-ign-index="${idx}" value="${escapeHtml(slot.playerName || '')}" placeholder="IGN: ${escapeHtml(rosterIgn)}" />
        </div>
        <div class="draft-slot-actions">
          ${
            canRevise
              ? `<button type="button" class="draft-mini-btn is-rev" data-draft-revise-side="${side}" data-draft-revise-type="pick" data-draft-revise-index="${idx}" title="Revisi / ganti hero slot ini tanpa Undo semua langkah">✎</button>`
              : ''
          }
          ${
            canSwap
              ? `<button type="button" class="draft-mini-btn" data-draft-swap-side="${side}" data-draft-swap-index="${idx}" title="Tukar hero dengan pemain lain di tim ini">⇄</button>`
              : ''
          }
          ${
            canManualClear
              ? `<button type="button" class="draft-mini-btn is-del" data-draft-clear-side="${side}" data-draft-clear-type="pick" data-draft-clear-index="${idx}" title="Hapus hero">✕</button>`
              : ''
          }
        </div>
      </div>`;
  }).join('');

  const bansHtml = Array.from({ length: banCount }, (_, idx) => {
    const slot = bans[idx] || {};
    const hasHero = Boolean(slot.heroName);
    const isSkipped = Boolean(slot.skipped) && !hasHero;
    const isActive = draft.activeSide === side && draft.activeType === 'ban' && Number(draft.activeIndex) === idx;
    const isRevTarget =
      draftReviseTarget &&
      draftReviseTarget.side === side &&
      draftReviseTarget.type === 'ban' &&
      draftReviseTarget.index === idx;
    const isLocked = strict && !isActive && !hasHero && !isSkipped;
    const canRevise = (hasHero || isSkipped) && !isDone;
    const imgSrc = slot.avatarUrl || slot.bannerUrl || '';

    return `
      <div class="draft-ban-chip ${isActive ? 'is-active' : ''} ${isSkipped ? 'is-skipped' : ''} ${isRevTarget ? 'is-revising' : ''} ${isLocked ? 'is-locked' : ''}" data-draft-target-side="${side}" data-draft-target-type="ban" data-draft-target-index="${idx}" title="${hasHero ? `Banned: ${escapeHtml(slot.heroName)}${slot.revised ? ` (Revisi dari ${escapeHtml(slot.revisedFrom || '-')})` : ''}` : isSkipped ? 'NO BAN (Dilewati)' : isActive ? `Giliran BAN #${idx + 1}` : isLocked ? 'Menunggu giliran urutan resmi' : `Target Ban #${idx + 1}`}">
        ${imgSrc ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(slot.heroName)}" />` : ''}
        ${!hasHero ? `<span class="draft-ban-chip-code">${isSkipped ? 'NO BAN' : isActive ? 'BAN' : isLocked ? `🔒B${idx + 1}` : `B${idx + 1}`}</span>` : ''}
        ${hasHero ? `<span class="draft-ban-chip-name">${escapeHtml(slot.heroName)}</span>` : ''}
        ${
          canRevise
            ? `<button type="button" class="draft-ban-chip-rev" data-draft-revise-side="${side}" data-draft-revise-type="ban" data-draft-revise-index="${idx}" title="Revisi Ban #${idx + 1}">✎</button>`
            : ''
        }
        ${
          (hasHero || isSkipped) && !strict
            ? `<button type="button" class="draft-ban-chip-del" data-draft-clear-side="${side}" data-draft-clear-type="ban" data-draft-clear-index="${idx}" title="Hapus Ban">✕</button>`
            : ''
        }
      </div>`;
  }).join('');

  return `
    <div class="draft-wing-bar">
      <div class="draft-wing-title">${escapeHtml(teamName)}</div>
      <div class="draft-wing-tags">
        <span class="draft-tag-side">${sideLabel}</span>
        ${isFirst ? `<span class="draft-tag-first">1ST PICK</span>` : ''}
      </div>
    </div>
    <div class="draft-picks-list">${picksHtml}</div>
    <div class="draft-bans-section-label">BANS (${banCount})</div>
    <div class="draft-bans-list ${banCount === 3 ? 'mode-ranked-6' : ''}">${bansHtml}</div>`;
}

function renderDraftTab() {
  if (!appState) return;
  const d = appState.draft || {};
  const live = appState.live || {};
  const strict = d.strictRules !== false;
  const draftOn = d.visible !== false;
  const completedSteps = Number(d.completedSteps) || 0;
  const totalSteps = Number(d.totalSteps) || (d.mode === 'ranked-6' ? 16 : 20);
  const currentStep = Number(d.currentStep) || Math.min(completedSteps + 1, totalSteps);

  const togBtn = document.getElementById('btnToggleDraftMain');
  if (togBtn) {
    togBtn.textContent = draftOn ? '🔴 Sembunyikan (Tampil)' : '▶ Tampilkan On-Air';
    togBtn.classList.toggle('btn-danger', draftOn);
    togBtn.classList.toggle('btn-green', !draftOn);
  }

  // Quick Sponsor toggle button reflecting both Draft strip toggle and global On-Air Sponsor toggle
  const activeSpCount = (appState.sponsors?.items || []).filter((i) => i.active !== false).length;
  const spStripOn = d.showSponsorStrip !== false && appState.sponsors?.visible !== false;
  const spBtn = document.getElementById('btnToggleDraftSponsor');
  if (spBtn) {
    spBtn.textContent = spStripOn ? `🤝 Sponsor: ON (${activeSpCount})` : '🤝 Sponsor: OFF';
    spBtn.classList.toggle('btn-green', spStripOn);
  }
  const spHintEl = document.getElementById('draftSponsorHintText');
  if (spHintEl) {
    spHintEl.textContent =
      activeSpCount === 0
        ? 'Belum ada sponsor — tambahkan di Ticker & Sponsor'
        : spStripOn
        ? `${activeSpCount} sponsor tampil sejajar di bawah Draft Deck`
        : 'Sponsor disembunyikan di Draft Pick';
  }

  const ruleBadge = document.getElementById('draftRuleBadge');
  if (ruleBadge) {
    ruleBadge.textContent = strict ? '🔒 MODE KETAT' : '⚠️ MODE BEBAS';
    ruleBadge.className = `draft-rule-badge ${strict ? 'is-strict' : 'is-free'}`;
  }

  const firstSide = d.firstPickSide === 'B' ? 'B' : 'A';
  const fpBtn = document.getElementById('btnDraftSwapFirstPick');
  if (fpBtn) {
    fpBtn.textContent = `⇄ 1st Pick: ${firstSide === 'A' ? 'BLUE' : 'RED'}`;
    fpBtn.disabled = strict && completedSteps > 0;
  }

  renderDraftPhaseTimeline(d);

  // Turn badge & helper text
  const turnEl = document.getElementById('draftActiveTurnLabel');
  const helperEl = document.getElementById('draftTurnHelper');
  if (turnEl) {
    let txt = 'ADJUSTMENT • TUKAR HERO';
    let cls = 'is-neutral';
    let help = 'Semua 5 hero sudah dipilih. Gunakan ⇄ untuk tukar hero antar pemain lalu klik Kunci Draft.';
    if ((d.activeSide === 'A' || d.activeSide === 'B') && (d.activeType === 'ban' || d.activeType === 'pick') && Number(d.activeIndex) >= 0) {
      const sLabel = d.activeSide === 'A' ? 'BLUE SIDE' : 'RED SIDE';
      const tLabel = d.activeType === 'ban' ? 'BAN' : 'PICK';
      txt = `${sLabel} • ${tLabel} #${Number(d.activeIndex) + 1} (${currentStep}/${totalSteps})`;
      cls = d.activeSide === 'A' ? 'is-blue' : 'is-red';
      help = strict
        ? d.activeType === 'ban'
          ? `${d.subPhase || 'BAN PHASE'} — klik hero untuk BAN (anti duplikat) atau klik ⊘ No Ban.`
          : `${d.subPhase || 'PICK PHASE'} — klik hero tersedia di bawah untuk kunci Pick (anti duplikat & banned).`
        : 'Mode Bebas aktif: Anda dapat memilih slot mana saja di papan bawah.';
    } else if (d.phase === 'done') {
      txt = 'DRAFT TERKUNCI • READY';
      cls = 'is-neutral';
      help = 'Draft selesai & terkunci. Klik 🔓 Buka Swap jika ada tukar hero darurat, atau Reset untuk game berikutnya.';
    }
    turnEl.textContent = txt;
    turnEl.className = `draft-turn-pill ${cls}`;
    if (helperEl) helperEl.textContent = help;
  }

  // Strict action buttons (Undo, Skip Ban, Finalize/Reopen)
  const undoBtn = document.getElementById('btnDraftUndo');
  if (undoBtn) {
    undoBtn.disabled = completedSteps === 0;
  }
  const skipBanBtn = document.getElementById('btnDraftSkipBan');
  if (skipBanBtn) {
    const canSkipBan = d.activeType === 'ban' && (d.activeSide === 'A' || d.activeSide === 'B') && d.phase !== 'done';
    skipBanBtn.disabled = !canSkipBan;
  }
  const finBtn = document.getElementById('btnDraftFinalize');
  if (finBtn) {
    if (d.phase === 'done') {
      finBtn.textContent = '🔓 Buka Swap';
      finBtn.disabled = false;
      finBtn.classList.remove('btn-primary');
    } else {
      finBtn.textContent = '✅ Kunci Draft';
      finBtn.disabled = strict && completedSteps < totalSteps;
      finBtn.classList.add('btn-primary');
    }
  }

  // Swap banner
  const swapBanner = document.getElementById('draftSwapBanner');
  if (swapBanner) {
    swapBanner.style.display = draftSwapSource ? 'flex' : 'none';
    if (draftSwapSource) {
      document.getElementById('draftSwapBannerText').textContent = `Tukar Hero ${draftSwapSource.side === 'A' ? 'BLUE' : 'RED'} Slot P${draftSwapSource.index + 1}: klik slot Pick lain yang sudah terisi pada tim yang sama.`;
    }
  }

  // Revise banner
  const revBanner = document.getElementById('draftReviseBanner');
  const revNoBanBtn = document.getElementById('btnReviseToNoBan');
  if (revBanner) {
    if (draftReviseTarget) {
      const arr = draftReviseTarget.type === 'ban'
        ? (draftReviseTarget.side === 'B' ? d.bansB : d.bansA)
        : (draftReviseTarget.side === 'B' ? d.picksB : d.picksA);
      const curSlot = arr?.[draftReviseTarget.index] || {};
      const curName = curSlot.heroName || (curSlot.skipped ? 'NO BAN' : 'KOSONG');
      const sLbl = draftReviseTarget.side === 'B' ? 'RED' : 'BLUE';
      const tLbl = draftReviseTarget.type === 'ban' ? 'BAN' : 'PICK';
      document.getElementById('draftReviseBannerText').textContent =
        `✎ MODE REVISI: ${sLbl} ${tLbl} #${draftReviseTarget.index + 1} (sekarang: ${curName}) — Pilih hero pengganti di bawah`;
      if (revNoBanBtn) {
        revNoBanBtn.style.display =
          draftReviseTarget.type === 'ban' && !curSlot.skipped ? 'inline-flex' : 'none';
      }
      revBanner.style.display = 'flex';
    } else {
      revBanner.style.display = 'none';
    }
  }

  // Revision audit log
  const revLogWrap = document.getElementById('draftRevisionLogWrap');
  const revLogList = document.getElementById('draftRevisionLogList');
  const revLogs = Array.isArray(d.revisionLog) ? d.revisionLog : [];
  if (revLogWrap && revLogList) {
    revLogWrap.style.display = revLogs.length > 0 ? 'block' : 'none';
    if (revLogs.length > 0) {
      revLogList.innerHTML = revLogs
        .slice(-5)
        .reverse()
        .map((r) => {
          const tStr = r.ts ? new Date(r.ts).toLocaleTimeString('id-ID', { hour12: false }) : '';
          const sLbl = r.side === 'B' ? 'RED' : 'BLUE';
          const tyLbl = r.type === 'ban' ? 'BAN' : 'PICK';
          return `<div class="draft-revlog-item"><span class="draft-revlog-time">[${escapeHtml(tStr)}]</span> <b>${sLbl} ${tyLbl} #${Number(r.index) + 1}:</b> <span>${escapeHtml(r.from)} → <b>${escapeHtml(r.to)}</b></span></div>`;
        })
        .join('');
    }
  }

  setInputSafe('draftStrictRules', strict);
  setInputSafe('draftPhaseSelect', d.phase || 'ban');
  setInputSafe('draftModeSelect', d.mode || 'tournament-10');
  setInputSafe('draftAccentStyle', d.accentStyle || 'esports-crimson');
  setInputSafe('draftHeroMotionSelect', d.heroMotion || 'alive');
  setInputSafe('draftAutoAdvance', strict ? true : d.autoAdvance !== false);
  setInputSafe('draftAutoSkipOnTimeout', d.autoSkipOnTimeout !== false);
  setInputSafe('draftFearlessEnabled', Boolean(d.fearlessEnabled));
  setInputSafe('draftSubtitleInput', d.subtitle || '');
  setInputSafe('draftPhaseLabelInput', d.phaseLabel || '');
  setInputSafe('draftShowPlayerNames', d.showPlayerNames !== false);
  setInputSafe('draftShowHeroNames', Boolean(d.showHeroNames));
  setInputSafe('draftShowSponsorStrip', spStripOn);
  setInputSafe('draftTransparentBg', d.transparentBg !== false);
  setInputSafe('draftCustomHeroApiUrl', d.customHeroApiUrl || '');

  // Lock selects in Strict Mode when rules dictate
  const phaseSel = document.getElementById('draftPhaseSelect');
  if (phaseSel) {
    phaseSel.disabled = strict;
    syncCustomSelects(phaseSel);
  }
  const modeSel = document.getElementById('draftModeSelect');
  if (modeSel) {
    modeSel.disabled = strict && completedSteps > 0;
    syncCustomSelects(modeSel);
  }
  const autoAdvEl = document.getElementById('draftAutoAdvance');
  if (autoAdvEl) autoAdvEl.disabled = strict;

  // Fearless Draft Global Ban strip
  const gbBar = document.getElementById('draftGlobalBanBar');
  const gbChips = document.getElementById('draftGlobalBanChips');
  const gbList = Array.isArray(d.globalBannedHeroes) ? d.globalBannedHeroes : [];
  if (gbBar && gbChips) {
    gbBar.style.display = d.fearlessEnabled ? 'flex' : 'none';
    gbChips.innerHTML =
      gbList.length > 0
        ? gbList.map((g) => `<span class="chip selected" style="cursor:default;">🛡️ ${escapeHtml(g.name)}</span>`).join('')
        : `<span class="muted" style="font-size:11.5px;">Belum ada Global Ban. Setelah Game 1 selesai, klik "Simpan Pick &amp; Game Berikutnya".</span>`;
  }

  // Render 2-wing Draft Board (preserve cursor focus if typing an IGN)
  const banCount = d.mode === 'ranked-6' ? 3 : 5;
  const teamA = teamById(live.teamAId);
  const teamB = teamById(live.teamBId);
  const blueEl = document.getElementById('draftBoardBlue');
  const redEl = document.getElementById('draftBoardRed');
  if (blueEl && !blueEl.contains(document.activeElement)) {
    blueEl.innerHTML = renderDraftWingHtml('A', d, live.teamAName || 'TIM KIRI', teamA?.roster, firstSide, banCount);
  }
  if (redEl && !redEl.contains(document.activeElement)) {
    redEl.innerHTML = renderDraftWingHtml('B', d, live.teamBName || 'TIM KANAN', teamB?.roster, firstSide, banCount);
  }

  renderDraftHeroGrid();
}

async function loadHeroCatalog(forceRefresh = false) {
  const statusEl = document.getElementById('draftHeroApiStatus');
  if (statusEl && forceRefresh) statusEl.textContent = 'Menyinkronkan API eksternal...';
  try {
    const res = forceRefresh
      ? await api('/api/heroes/sync', 'POST', {})
      : await api('/api/heroes', 'GET');
    heroCatalogData = res || { heroes: [] };
    renderDraftHeroGrid(true);
    if (forceRefresh) {
      toast(`Katalog Hero sinkron: ${heroCatalogData.heroes?.length || 0} hero (${heroCatalogData.source || 'API'})`);
    }
  } catch (err) {
    heroCatalogData = { ...heroCatalogData, error: err.message };
    renderDraftHeroGrid(true);
  }
}

function updateTemplateStageScale() {
  const wrap = document.getElementById('tplStageWrap');
  const stage = document.getElementById('tplStage1080');
  if (!wrap || !stage) return;
  const w = wrap.clientWidth;
  if (w > 0) {
    const scale = w / 1920;
    stage.style.transform = `scale(${scale})`;
  }
}

function getActiveCustomTemplate() {
  return appState?.activeProfile?.customTemplate || { enabled: false, slots: DEFAULT_CUSTOM_SLOTS };
}

function getSlotSampleText(key) {
  const live = appState?.live || {};
  const tpl = getActiveCustomTemplate();
  const cfg = tpl.slots?.[key] || {};
  switch (key) {
    case 'teamALogo': return 'LOGO A';
    case 'teamBLogo': return 'LOGO B';
    case 'teamAName': return live.teamAName || 'TIM KIRI';
    case 'teamBName': return live.teamBName || 'TIM KANAN';
    case 'scoreA': return String(live.scoreA ?? 0);
    case 'scoreB': return String(live.scoreB ?? 0);
    case 'day': return `${cfg.prefix ?? ''}${live.day ?? 9}`;
    case 'stage': return `${cfg.prefix ?? ''}${live.stage || '8 BESAR'}`;
    case 'caster': return `${cfg.prefix ?? ''}${live.casterText || 'CASTER ON AIR'}`;
    default: return key;
  }
}

function renderSlotInspector() {
  const tpl = getActiveCustomTemplate();
  const def = SLOT_DEFS.find((d) => d.key === selectedSlotKey) || SLOT_DEFS[1];
  const cfg = tpl.slots?.[def.key] || DEFAULT_CUSTOM_SLOTS[def.key] || {};

  document.getElementById('tplSlotPickerChips').innerHTML = SLOT_DEFS.map(
    (d) => `<button type="button" class="chip ${d.key === selectedSlotKey ? 'selected' : ''}" data-pick-slot="${d.key}">${escapeHtml(d.label)}</button>`
  ).join('');

  setInputSafe('slotVisibleInput', cfg.visible !== false);
  setInputSafe('slotXInput', Math.round(Number(cfg.x) || 0));
  setInputSafe('slotYInput', Math.round(Number(cfg.y) || 0));
  setInputSafe('slotWInput', Math.round(Number(cfg.w) || 100));
  setInputSafe('slotHInput', Math.round(Number(cfg.h) || 40));

  const isLogo = def.type === 'logo';
  document.getElementById('slotTextStyleGroup').style.display = isLogo ? 'none' : 'flex';
  document.getElementById('slotPrefixField').style.display = def.hasPrefix ? 'flex' : 'none';

  if (!isLogo) {
    const defaultWeight = def.type === 'score' ? 800 : def.key === 'caster' ? 700 : 600;
    setInputSafe('slotFontSizeInput', Number(cfg.fontSize) || 32);
    setInputSafe('slotFontWeightInput', String(Number(cfg.fontWeight) || defaultWeight));
    setInputSafe('slotColorInput', cfg.color || '#ffffff');
    setInputSafe('slotAlignInput', cfg.align || 'center');
    setInputSafe('slotPrefixInput', cfg.prefix ?? '');
    setInputSafe('slotItalicInput', Boolean(cfg.italic));
    setInputSafe('slotShadowInput', Boolean(cfg.shadow));
  }
}

function renderTemplateTab() {
  if (!appState || isDraggingSlot) return;
  const tpl = getActiveCustomTemplate();
  const isCustom = Boolean(tpl.enabled);

  document.getElementById('btnModeBuiltin').classList.toggle('active-pill', !isCustom);
  document.getElementById('btnModeCustom').classList.toggle('active-pill', isCustom);
  setInputSafe('tplEnabledToggle', isCustom);
  document.getElementById('tplStatusText').textContent = isCustom
    ? tpl.ingameUrl
      ? 'Mode: Template Custom AKTIF'
      : 'Mode Custom (Upload gambar dulu)'
    : 'Mode: Desain Bawaan (HTML/SVG)';
  setInputSafe('tplLayerMode', tpl.ingameLayerMode || 'back');

  document.getElementById('tplIngameMeta').textContent = tpl.ingameUrl
    ? `Terpasang: ${tpl.ingameMeta || tpl.ingameUrl}`
    : 'Belum ada template In-Game diupload.';
  document.getElementById('tplWaitingMeta').textContent = tpl.waitingBgUrl
    ? `Terpasang: ${tpl.waitingBgMeta || tpl.waitingBgUrl}`
    : 'Menggunakan background tema bawaan.';
  document.getElementById('tplWinnerMeta').textContent = tpl.winnerBgUrl
    ? `Terpasang: ${tpl.winnerBgMeta || tpl.winnerBgUrl}`
    : 'Menggunakan background tema bawaan.';
  document.getElementById('tplRosterMeta').textContent = tpl.rosterBgUrl
    ? `Terpasang: ${tpl.rosterBgMeta || tpl.rosterBgUrl}`
    : 'Menggunakan background arena bawaan.';

  // Stage image
  const img = document.getElementById('tplStageImg');
  const empty = document.getElementById('tplStageEmpty');
  if (tpl.ingameUrl) {
    if (img.dataset.src !== tpl.ingameUrl) {
      img.src = tpl.ingameUrl;
      img.dataset.src = tpl.ingameUrl;
    }
    img.style.display = 'block';
    empty.style.display = 'none';
  } else {
    img.style.display = 'none';
    empty.style.display = 'flex';
  }

  // Render draggable slots on 1920x1080 editor canvas
  const layer = document.getElementById('tplDragSlotsLayer');
  layer.innerHTML = SLOT_DEFS.map((def) => {
    const cfg = tpl.slots?.[def.key] || DEFAULT_CUSTOM_SLOTS[def.key];
    const hiddenCls = cfg.visible === false ? 'is-hidden' : '';
    const selCls = def.key === selectedSlotKey ? 'is-selected' : '';
    const sample = escapeHtml(getSlotSampleText(def.key));
    const justify = cfg.align === 'left' ? 'flex-start' : cfg.align === 'right' ? 'flex-end' : 'center';
    const fontStyle = cfg.italic ? 'italic' : 'normal';
    const defaultWeight = def.type === 'score' ? 800 : def.key === 'caster' ? 700 : 600;
    const fontWeight = Number(cfg.fontWeight) || defaultWeight;
    const sampleFamily = def.type === 'score' ? `'Chakra Petch', sans-serif` : def.key === 'caster' ? `'Plus Jakarta Sans', sans-serif` : `'Big Shoulders Display', 'Barlow Condensed', sans-serif`;
    const color = def.type === 'logo' ? '#ffffff' : cfg.color || '#ffffff';
    const fz = def.type === 'logo' ? 20 : Math.min(Number(cfg.fontSize) || 32, Number(cfg.h) || 44);
    const textShadow = cfg.shadow ? '0 2px 8px rgba(0,0,0,0.72), 0 1px 3px rgba(0,0,0,0.85)' : 'none';
    return `
      <div class="tpl-drag-slot ${hiddenCls} ${selCls}"
           data-slot-key="${def.key}"
           style="left:${Math.round(cfg.x)}px; top:${Math.round(cfg.y)}px; width:${Math.round(cfg.w)}px; height:${Math.round(cfg.h)}px; justify-content:${justify};">
        <span class="tpl-slot-tag">${escapeHtml(def.label)} (${Math.round(cfg.x)}, ${Math.round(cfg.y)})</span>
        <span class="tpl-slot-sample" style="color:${escapeHtml(color)}; font-family:${sampleFamily}; font-size:${fz}px; font-weight:${fontWeight}; font-style:${fontStyle}; text-shadow:${textShadow};">${sample}</span>
        <div class="tpl-resize-handle" data-resize-slot="${def.key}" title="Tarik untuk ubah ukuran"></div>
      </div>`;
  }).join('');

  renderSlotInspector();
  updateTemplateStageScale();
}

function hexToRgbAdmin(hex, fallback = [10, 9, 15]) {
  const clean = String(hex || '').trim().replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16)
    ];
  }
  return fallback;
}

function hslToHex(h, s, l) {
  const normH = ((h % 360) + 360) % 360;
  const sat = s / 100;
  const lig = l / 100;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n) => {
    const k = (n + normH / 30) % 12;
    const col = lig - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * col).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function renderThemeLivePreview(t) {
  const bar = document.getElementById('themeLivePreviewBar');
  if (!bar || !t) return;
  const mode = ['solid', 'gradient-2', 'gradient-3'].includes(t.accentMode) ? t.accentMode : 'gradient-2';
  const angle = Number(t.gradientAngle ?? 120);
  const op = Math.max(55, Math.min(100, Number(t.brSurfaceOpacity ?? 94))) / 100;
  const [sr, sg, sb] = hexToRgbAdmin(t.brSurface || '#0a090f');
  const [a1r, a1g, a1b] = hexToRgbAdmin(t.brAccent || '#e11d48', [225, 29, 72]);
  const [a2r, a2g, a2b] = hexToRgbAdmin(t.brAccent2 || t.brAccent || '#fb7185', [251, 113, 133]);
  const lum = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const aLum = 0.2126 * lum(a1r) + 0.7152 * lum(a1g) + 0.0722 * lum(a1b);
  const sLum = 0.2126 * lum(sr) + 0.7152 * lum(sg) + 0.0722 * lum(sb);
  const onAccent = aLum > 0.5 ? '#09080e' : '#ffffff';
  const border = sLum > 0.56 ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.15)';
  const accentFill = buildAccentFillCss({ ...t, accentMode: mode, gradientAngle: angle });
  const bg1 = t.brBg || '#08070d';
  const bg2 = t.brBg2 || bg1;
  bar.style.background = t.bgGradientEnabled !== false
    ? `radial-gradient(circle at 14% 25%, rgba(${a1r},${a1g},${a1b},0.28) 0%, transparent 52%), radial-gradient(circle at 86% 75%, rgba(${a2r},${a2g},${a2b},0.24) 0%, transparent 52%), linear-gradient(${angle}deg, ${bg1} 0%, ${bg2} 100%)`
    : bg1;
  bar.style.setProperty('--tlp-accent-fill', accentFill);
  bar.style.setProperty('--tlp-on-accent', onAccent);
  bar.style.setProperty('--tlp-surface', `rgba(${sr},${sg},${sb},${op.toFixed(2)})`);
  bar.style.setProperty('--tlp-border', border);
  bar.style.setProperty('--tlp-text', t.brText || '#ffffff');
  bar.style.setProperty('--tlp-muted', t.brMuted || '#a1a1aa');
  bar.style.setProperty('--tlp-side-a', t.brSideA || '#38bdf8');
  bar.style.setProperty('--tlp-side-b', t.brSideB || '#f43f5e');
}

function renderColorPickersInto(containerId, fields, themeObj) {
  const el = document.getElementById(containerId);
  if (!el || el.contains(document.activeElement)) return;
  const mode = themeObj.accentMode || 'gradient-2';
  el.innerHTML = fields.map((f) => {
    const val = String(themeObj[f.key] || '#ffffff');
    const isDimmed = (f.requiresMode === 'gradient' && mode === 'solid')
      || (f.requiresMode === 'gradient-3' && mode !== 'gradient-3');
    return `
      <label class="color-item ${isDimmed ? 'is-dimmed' : ''}">
        <span>${escapeHtml(f.label)}</span>
        <span class="color-item-right">
          <span class="color-item-hex">${escapeHtml(val.toUpperCase())}</span>
          <input type="color" data-theme-key="${f.key}" value="${escapeHtml(val)}" />
        </span>
      </label>`;
  }).join('');
}

function renderProfileEditor() {
  const p = appState.activeProfile;
  if (!p) return;
  setInputSafe('profName', p.name);
  setInputSafe('profEv1', p.eventLine1);
  setInputSafe('profEv2', p.eventLine2);
  setInputSafe('profEv3', p.eventLine3);
  setInputSafe('profSeasonTag', p.seasonTag);
  setInputSafe('profCenterTitle', p.centerTitle);
  setInputSafe('profCenterSub', p.centerSubtitle);

  const t = p.theme || {};
  const mode = ['solid', 'gradient-2', 'gradient-3'].includes(t.accentMode) ? t.accentMode : 'gradient-2';
  const presetGrid = document.getElementById('themePresetsGrid');
  if (presetGrid) {
    const visiblePresets = activeThemeCategory === 'all'
      ? BROADCAST_THEME_PRESETS
      : BROADCAST_THEME_PRESETS.filter((pr) => pr.category === activeThemeCategory);
    presetGrid.innerHTML = visiblePresets.map((pr) => {
      const active = t.presetId === pr.id;
      const accentBg = buildAccentFillCss(pr, 90);
      const modeTag = pr.category === 'light'
        ? 'TERANG'
        : pr.category === 'vibrant'
        ? 'WARNA'
        : pr.accentMode === 'gradient-3'
        ? '3 STOP'
        : pr.accentMode === 'solid'
        ? 'SOLID'
        : 'GELAP';
      return `
        <button type="button" class="theme-preset-card ${active ? 'is-active' : ''}" data-preset-id="${escapeHtml(pr.id)}">
          <div class="tp-swatch" style="background:linear-gradient(125deg, ${escapeHtml(pr.brBg)} 0%, ${escapeHtml(pr.brBg2)} 100%); border-color:${pr.category === 'light' ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.14)'};">
            <div class="tp-swatch-dots">
              <span style="background:${escapeHtml(pr.brSideA)};"></span>
              <span style="background:${escapeHtml(pr.brSideB)};"></span>
            </div>
            <div class="tp-swatch-accent" style="background:${escapeHtml(accentBg)};"></div>
          </div>
          <div class="tp-meta">
            <span class="tp-name">${escapeHtml(pr.name)}</span>
            <span class="tp-badge">${modeTag}</span>
          </div>
          <div class="tp-desc">${escapeHtml(pr.desc)}</div>
        </button>`;
    }).join('');
  }
  document.querySelectorAll('#themeCategoryTabs [data-theme-cat]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.themeCat === activeThemeCategory);
  });

  document.querySelectorAll('#themeModeGroup [data-theme-mode]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.themeMode === mode);
  });
  const angle = Number(t.gradientAngle ?? 120);
  setInputSafe('themeGradAngle', String(angle));
  const angleVal = document.getElementById('themeGradAngleVal');
  if (angleVal) angleVal.textContent = `${angle}°`;

  const op = Number(t.brSurfaceOpacity ?? 94);
  setInputSafe('themeSurfaceOpacity', String(op));
  const opVal = document.getElementById('themeSurfaceOpacityVal');
  if (opVal) opVal.textContent = `${op}%`;

  const bgGradToggle = document.getElementById('themeBgGradToggle');
  if (bgGradToggle) bgGradToggle.checked = t.bgGradientEnabled !== false;

  renderColorPickersInto('themeAccentColorsGrid', BROADCAST_ACCENT_FIELDS, t);
  renderColorPickersInto('themeSideColorsGrid', BROADCAST_SIDE_FIELDS, t);
  renderColorPickersInto('themeSurfaceColorsGrid', BROADCAST_SURFACE_FIELDS, t);
  renderThemeLivePreview(t);

  const colorGrid = document.getElementById('profileColorsGrid');
  // Avoid rebuilding if user is actively dragging a color picker
  if (colorGrid && !colorGrid.contains(document.activeElement)) {
    colorGrid.innerHTML = THEME_COLOR_FIELDS.map(
      (f) => `
      <label class="color-item">
        <span>${escapeHtml(f.label)}</span>
        <input type="color" data-theme-key="${f.key}" value="${escapeHtml(t[f.key] || '#ffffff')}" />
      </label>`
    ).join('');
  }
}

function getActiveLanUrl() {
  if (selectedObsBaseUrl && selectedObsBaseUrl !== networkInfo?.localUrl) {
    return selectedObsBaseUrl;
  }
  return networkInfo?.primaryLanUrl || window.location.origin;
}

function populateNetworkBaseSelect() {
  const sel = document.getElementById('obsBaseUrlSelect');
  if (!sel || !networkInfo) return;

  const opts = [];
  const seen = new Set();
  const pushOpt = (url, label) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    opts.push({ url, label });
  };

  for (const a of networkInfo.lanAddresses || []) {
    const tag = a.type === 'ethernet' ? 'LAN / Ethernet' : a.type === 'wifi' ? 'WiFi' : a.type === 'virtual' ? 'Virtual' : 'Jaringan';
    pushOpt(a.url, `${a.url} — ${tag} (${a.interface})`);
  }
  if (networkInfo.hostnameUrl) {
    pushOpt(networkInfo.hostnameUrl, `${networkInfo.hostnameUrl} — Hostname (${networkInfo.hostname})`);
  }
  if (networkInfo.localUrl) {
    pushOpt(networkInfo.localUrl, `${networkInfo.localUrl} — Hanya PC Server ini`);
  }

  // Default to the real LAN IP (never localhost when LAN addresses exist)
  if (!selectedObsBaseUrl || !seen.has(selectedObsBaseUrl)) {
    const originIsLan =
      window.location.origin.startsWith('http://') &&
      !window.location.hostname.match(/^(localhost|127\.0\.0\.1)$/i) &&
      seen.has(window.location.origin);
    selectedObsBaseUrl = originIsLan ? window.location.origin : networkInfo.primaryLanUrl || opts[0]?.url || window.location.origin;
  }

  const html = opts
    .map((o) => `<option value="${escapeHtml(o.url)}" ${o.url === selectedObsBaseUrl ? 'selected' : ''}>${escapeHtml(o.label)}</option>`)
    .join('');
  setSelectOptionsSafe('obsBaseUrlSelect', html);
}

function renderPortalSync() {
  const ps = appState?.portalSync || {};
  setInputSafe('portalBaseUrl', ps.baseUrl || '');
  setInputSafe('portalSlug', ps.slug || '');
  setInputSafe('portalApiKey', ps.apiKey || '');
  setInputSafe('portalAutoPush', Boolean(ps.autoPushScore));

  const badge = document.getElementById('portalSyncBadge');
  if (badge) {
    if (ps.lastError) {
      badge.textContent = '⚠️ Error Sync';
      badge.style.color = '#fb7185';
    } else if (ps.enabled && ps.baseUrl && ps.slug) {
      badge.textContent = `🟢 Terhubung: ${ps.lastTournamentName || ps.slug}`;
      badge.style.color = '#34d399';
    } else {
      badge.textContent = 'Belum terhubung';
      badge.style.color = '';
    }
  }

  const info = document.getElementById('portalSyncStatusText');
  if (info) {
    const parts = [];
    if (ps.lastPullAt) parts.push(`Terakhir Tarik: ${new Date(ps.lastPullAt).toLocaleString('id-ID')}`);
    if (ps.lastPushAt) parts.push(`Terakhir Push: ${new Date(ps.lastPushAt).toLocaleString('id-ID')}`);
    if (ps.lastError) parts.push(`Error: ${ps.lastError}`);
    info.textContent = parts.length > 0 ? parts.join(' • ') : 'Belum pernah sinkronisasi.';
  }
}

function renderObsUrlsAndQr() {
  populateNetworkBaseSelect();
  const base = selectedObsBaseUrl || networkInfo?.primaryLanUrl || window.location.origin;
  const overlays = [
    { name: 'In-Game Scoreboard (Utama)', path: '/overlay/ingame', desc: 'Header skor tim, logo, hari/babak, caster & frame kamera.' },
    { name: 'Waiting / Break Screen', path: '/overlay/waiting', desc: 'Countdown timer, animasi background, frame video 16:9 & jadwal.' },
    { name: 'Draft Pick / Banning Phase', path: '/overlay/draft', desc: 'Display 5 Pick & 5 Ban MLBB dengan Hero API eksternal, timer & alpha channel.' },
    { name: '5v5 Roster / Line-Up VS', path: '/overlay/roster', desc: 'Tampilan 5 foto pemain Tim Kiri vs Tim Kanan + skor live.' },
    { name: 'Match Result / Winner Screen', path: '/overlay/winner', desc: 'Pemenang match, skor akhir, MVP & teaser next match.' },
    { name: 'Lower Third, Ticker & Sponsor', path: '/overlay/lower-third', desc: 'Layer grafis transparan untuk semua scene OBS.' },
    { name: 'Master Switcher (All-in-One)', path: '/overlay/master', desc: '1 Browser Source untuk pindah In-Game / Waiting / Draft / Roster / Winner.' }
  ];

  document.getElementById('obsUrlsList').innerHTML = overlays
    .map((o) => {
      const fullUrl = `${base}${o.path}`;
      return `
      <div class="url-row">
        <div style="flex:1; min-width:200px;">
          <div style="font-weight:800; font-size:13.5px;">${escapeHtml(o.name)}</div>
          <div class="url-code">${escapeHtml(fullUrl)}</div>
          <div class="muted" style="font-size:11.5px;">${escapeHtml(o.desc)}</div>
        </div>
        <div class="btn-row">
          <button class="btn btn-sm btn-primary" data-copy-url="${escapeHtml(fullUrl)}">📋 Salin</button>
          <a href="${escapeHtml(fullUrl)}" target="_blank" class="btn btn-sm">↗ Buka</a>
        </div>
      </div>`;
    })
    .join('');

  const lanUrl = getActiveLanUrl();
  document.getElementById('setupLanUrlText').textContent = lanUrl;
  document.getElementById('modalLanUrlText').textContent = lanUrl;

  try {
    const svg = renderQrSvg(lanUrl, { margin: 2, darkColor: '#0f172a', lightColor: '#ffffff' });
    document.getElementById('setupQrBox').innerHTML = svg;
    document.getElementById('modalQrBox').innerHTML = svg;
  } catch (err) {
    document.getElementById('setupQrBox').textContent = err.message;
  }

  const extras = [];
  if (networkInfo?.hostnameUrl && networkInfo.hostnameUrl !== lanUrl) {
    extras.push(`Hostname: <code>${escapeHtml(networkInfo.hostnameUrl)}</code>`);
  }
  for (const a of networkInfo?.lanAddresses || []) {
    if (a.url !== lanUrl) {
      extras.push(`<code>${escapeHtml(a.url)}</code> (${escapeHtml(a.interface)})`);
    }
  }
  document.getElementById('extraLanList').innerHTML =
    extras.length > 0 ? `Alamat alternatif: ${extras.join(' • ')}` : '';
}

// =========================================================
// LIVE COUNTDOWN CLOCK IN ADMIN
// =========================================================
setInterval(() => {
  if (!appState) return;
  const t = appState.waiting?.timer || {};
  let left = Number(t.remainingSec) || 0;
  if (t.running && t.endAt) {
    left = Math.max(0, Math.ceil((t.endAt - (Date.now() + clockOffsetMs)) / 1000));
  }
  const formatted = formatCountdown(left);
  document.getElementById('liveAdminClock').textContent = formatted;
  document.getElementById('graphicsAdminClock').textContent = formatted;

  const dt = appState.draft?.timer || {};
  let dLeft = Number(dt.remainingSec) || 0;
  if (dt.running && dt.endAt) {
    dLeft = Math.max(0, Math.ceil((dt.endAt - (Date.now() + clockOffsetMs)) / 1000));
  }
  const draftClockEl = document.getElementById('draftAdminClock');
  if (draftClockEl) {
    draftClockEl.textContent = formatDraftClockShort(dLeft);
    draftClockEl.classList.toggle('is-urgent', Boolean(dt.running) && dLeft <= 10 && dLeft > 0);
  }

  // MLBB In-Game HUD Match Clock & Objective Respawn Timer
  const hud = appState.ingameHud;
  if (hud) {
    const mc = hud.matchClock || {};
    let elapsed = Math.max(0, Number(mc.elapsedSec) || 0);
    if (mc.running && mc.startedAt) {
      elapsed += Math.max(0, Math.floor((Date.now() + clockOffsetMs - mc.startedAt) / 1000));
    }
    const hudClk = document.getElementById('hudAdminMatchClock');
    if (hudClk) hudClk.textContent = formatHudMMSS(elapsed);

    const obj = hud.objectiveTimer || {};
    const objEl = document.getElementById('hudAdminObjTimer');
    if (objEl) {
      if (obj.running && obj.endAt) {
        const leftObj = Math.max(0, Math.ceil((obj.endAt - (Date.now() + clockOffsetMs)) / 1000));
        objEl.textContent = `${obj.type === 'lord' ? '👑 LORD' : '🐢 TURTLE'} ${formatHudMMSS(leftObj)}`;
      } else if (obj.spawnedAt) {
        objEl.textContent = `${obj.type === 'lord' ? '👑 LORD' : '🐢 TURTLE'} SPAWNED!`;
      } else {
        objEl.textContent = 'Tidak aktif';
      }
    }
  }
}, 300);

// =========================================================
// EVENT LISTENERS
// =========================================================
function bindEvents() {
  // Studio shell, navigation rail, docked monitor & internal sub-tabs
  const studioShell = document.getElementById('studioShell');
  const monitorDock = document.getElementById('liveMonitorDock');
  const previewFrame = document.getElementById('previewFrame');
  const previewSceneLabel = document.getElementById('previewActiveSceneLabel');
  const btnToggleMobilePreview = document.getElementById('btnToggleMobilePreview');
  const PREVIEW_SCENE_LABELS = {
    '/overlay/ingame': 'In-Game',
    '/overlay/waiting': 'Waiting',
    '/overlay/draft': 'Draft Pick',
    '/overlay/roster': 'Roster 5v5',
    '/overlay/winner': 'Winner',
    '/overlay/lower-third': 'Lower Third',
    '/overlay/master': 'Master'
  };
  let currentTab = 'live';
  let currentPreviewPath = '/overlay/ingame';
  let lastLivePreviewPath = '/overlay/ingame';
  let lastGraphicsPreviewPath = '/overlay/waiting';

  function setPreviewScene(targetPath, { remember = false } = {}) {
    if (!targetPath) return;
    if (remember) {
      if (currentTab === 'live') {
        lastLivePreviewPath = targetPath;
        saveLastView({ livePreview: targetPath });
      } else if (currentTab === 'graphics') {
        lastGraphicsPreviewPath = targetPath;
        saveLastView({ graphicsPreview: targetPath });
      }
    }
    document.querySelectorAll('[data-preview]').forEach((b) => {
      b.classList.toggle('active-pill', b.dataset.preview === targetPath);
    });
    if (previewSceneLabel) {
      previewSceneLabel.textContent = PREVIEW_SCENE_LABELS[targetPath] || 'Live';
    }
    const openLink = document.getElementById('previewOpenFullLink');
    if (openLink) openLink.href = targetPath;
    if (currentPreviewPath !== targetPath) {
      currentPreviewPath = targetPath;
      previewFrame.src = `${targetPath}?preview=1`;
    }
    if (updateOnAirContextFn) updateOnAirContextFn();
    if (updatePreviewHiddenHintFn) updatePreviewHiddenHintFn();
    requestAnimationFrame(updatePreviewScale);
  }

  // Context-aware Kontrol On-Air: only shows & controls layers that apply to the active overlay
  const onairContextBadge = document.getElementById('onairContextBadge');
  const onairVisGrid = document.getElementById('onairVisGrid');
  const onairEmptyHint = document.getElementById('onairEmptyHint');
  const onairShortcutsLine = document.getElementById('onairShortcutsLine');
  const VIS_BTN_IDS = {
    showScoreboard: 'visBtnScoreboard',
    showCasterBar: 'visBtnCaster',
    showCorners: 'visBtnCorners',
    waiting: 'visBtnWaiting',
    draft: 'visBtnDraft',
    roster: 'visBtnRoster',
    winner: 'visBtnWinner',
    lowerThird: 'visBtnLowerThird',
    ticker: 'visBtnTicker',
    sponsors: 'visBtnSponsors'
  };
  let lastOnAirShortcutsKey = '';

  updateOnAirContextFn = () => {
    const { key: ctxKey, isMaster } = resolveActiveOnAirContext(currentPreviewPath, appState);
    const cfg = ONAIR_CONTEXTS[ctxKey] || ONAIR_CONTEXTS.ingame;
    if (onairContextBadge) {
      onairContextBadge.textContent = isMaster ? `Master · ${cfg.label}` : cfg.label;
    }

    const allowedSet = new Set(cfg.buttons);
    for (const [visKey, btnId] of Object.entries(VIS_BTN_IDS)) {
      const btn = document.getElementById(btnId);
      if (!btn) continue;
      const shown = allowedSet.has(visKey);
      btn.hidden = !shown;
      btn.classList.toggle('vis-btn-wide', shown && cfg.wideKey === visKey);
    }
    if (onairVisGrid) {
      cfg.buttons.forEach((visKey) => {
        const btn = document.getElementById(VIS_BTN_IDS[visKey]);
        if (btn) onairVisGrid.appendChild(btn);
      });
      onairVisGrid.style.display = cfg.buttons.length > 0 ? 'grid' : 'none';
    }
    if (onairEmptyHint) {
      onairEmptyHint.style.display = cfg.buttons.length === 0 ? 'block' : 'none';
    }

    if (onairShortcutsLine) {
      const scKey = cfg.shortcuts.map((s) => `${s.tab}:${s.subtab}:${s.label}`).join('|');
      if (scKey !== lastOnAirShortcutsKey) {
        lastOnAirShortcutsKey = scKey;
        onairShortcutsLine.innerHTML = cfg.shortcuts
          .map(
            (s) =>
              `<button type="button" class="mini-link-btn" data-goto-tab="${escapeHtml(s.tab)}" data-goto-subtab="${escapeHtml(s.subtab)}">${escapeHtml(s.label)}</button>`
          )
          .join('');
      }
      onairShortcutsLine.style.display = cfg.shortcuts.length > 0 ? 'flex' : 'none';
    }

    if (!appState) return;
    const live = appState.live || {};
    const lt = appState.lowerThird || {};
    const tk = appState.ticker || {};
    const sp = appState.sponsors || {};
    const onStateMap = {
      showScoreboard: live.showScoreboard !== false,
      showCasterBar: live.showCasterBar !== false,
      showCorners: live.showCorners !== false && (live.cornerMode || 'off') !== 'off',
      waiting: appState.waiting?.visible !== false,
      draft: appState.draft?.visible !== false,
      roster: appState.roster?.visible !== false,
      winner: appState.winner?.visible !== false,
      lowerThird: ctxKey === 'ingame' ? Boolean(lt.visible) && live.showLowerThirdOnIngame !== false : Boolean(lt.visible),
      ticker: Boolean(tk.visible),
      sponsors:
        ctxKey === 'ingame'
          ? isSponsorShownOnIngame(appState)
          : ctxKey === 'draft'
          ? appState.draft?.showSponsorStrip !== false && sp.visible !== false
          : Boolean(sp.visible)
    };
    const titleMap = {
      sponsors:
        ctxKey === 'ingame'
          ? 'Tampil/sembunyikan sponsor khusus di overlay In-Game'
          : ctxKey === 'draft'
          ? 'Tampil/sembunyikan bar sponsor di bawah Draft Pick'
          : 'Tampil/sembunyikan Sponsor Rotator',
      lowerThird: ctxKey === 'ingame' ? 'Tampil/sembunyikan Lower Third di overlay In-Game' : 'Tampil/sembunyikan Lower Third'
    };
    for (const [visKey, btnId] of Object.entries(VIS_BTN_IDS)) {
      const btn = document.getElementById(btnId);
      if (!btn) continue;
      const isOn = Boolean(onStateMap[visKey]);
      btn.classList.toggle('is-on', isOn);
      const badge = btn.querySelector('.vis-state');
      if (badge) badge.textContent = isOn ? 'TAMPIL' : 'HIDE';
      if (titleMap[visKey]) btn.title = titleMap[visKey];
      else btn.removeAttribute('title');
    }
  };

  // Show helpful hint over Preview monitor if the previewed scene is currently HIDE
  const previewHiddenHint = document.getElementById('previewHiddenHint');
  const previewHiddenText = document.getElementById('previewHiddenText');
  const btnPreviewQuickShow = document.getElementById('btnPreviewQuickShow');
  let quickShowPayload = null;
  updatePreviewHiddenHintFn = () => {
    if (!previewHiddenHint || !appState) return;
    const live = appState.live || {};
    let isHidden = false;
    let msg = '';
    quickShowPayload = null;
    if (currentPreviewPath === '/overlay/ingame' && live.showScoreboard === false) {
      isHidden = true;
      msg = 'Scoreboard In-Game sedang disembunyikan (HIDE)';
      quickShowPayload = { showScoreboard: true };
    } else if (currentPreviewPath === '/overlay/waiting' && appState.waiting?.visible === false) {
      isHidden = true;
      msg = 'Scene Waiting sedang disembunyikan (HIDE)';
      quickShowPayload = { waiting: true };
    } else if (currentPreviewPath === '/overlay/draft' && appState.draft?.visible === false) {
      isHidden = true;
      msg = 'Scene Draft Pick sedang disembunyikan (HIDE)';
      quickShowPayload = { draft: true };
    } else if (currentPreviewPath === '/overlay/roster' && appState.roster?.visible === false) {
      isHidden = true;
      msg = 'Scene Roster 5v5 sedang disembunyikan (HIDE)';
      quickShowPayload = { roster: true };
    } else if (currentPreviewPath === '/overlay/winner' && appState.winner?.visible === false) {
      isHidden = true;
      msg = 'Scene Winner sedang disembunyikan (HIDE)';
      quickShowPayload = { winner: true };
    } else if (
      currentPreviewPath === '/overlay/lower-third' &&
      !appState.lowerThird?.visible &&
      !appState.ticker?.visible &&
      !appState.sponsors?.visible
    ) {
      isHidden = true;
      msg = 'Lower Third, Ticker & Sponsor sedang HIDE';
      quickShowPayload = { lowerThird: true };
    } else if (currentPreviewPath === '/overlay/master' && live.masterView === 'blank') {
      isHidden = true;
      msg = 'Master Switcher sedang di mode Kosong (Blank)';
      quickShowPayload = { __master: 'ingame' };
    }
    previewHiddenHint.style.display = isHidden ? 'flex' : 'none';
    if (previewHiddenText && msg) previewHiddenText.textContent = msg;
  };
  if (btnPreviewQuickShow) {
    btnPreviewQuickShow.onclick = async () => {
      if (!quickShowPayload) return;
      if (quickShowPayload.__master) {
        await api('/api/live', 'PATCH', { masterView: quickShowPayload.__master });
      } else {
        await api('/api/visibility', 'POST', quickShowPayload);
      }
      toast('Overlay ditampilkan kembali!');
    };
  }

  // Operator Quick Guide modal & 1-click disable Custom Template conflict
  const guideModal = document.getElementById('guideModal');
  document.getElementById('btnOpenGuideModal').onclick = () => guideModal.classList.add('open');
  document.getElementById('btnCloseGuideModal').onclick = () => guideModal.classList.remove('open');
  guideModal.addEventListener('click', (e) => {
    if (e.target === guideModal) guideModal.classList.remove('open');
  });
  document.getElementById('btnDisableCustomTplQuick').onclick = async () => {
    if (!appState?.activeProfileId) return;
    await api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', { customTemplate: { enabled: false } });
    toast('Custom Template dimatikan — HUD MLBB Pro kini aktif di In-Game!');
  };

  function closePreviewDrawer() {
    monitorDock.classList.remove('is-drawer-open');
  }

  function switchSubtab(group, subtabName, { syncPreview = true, persist = true } = {}) {
    const bar = document.querySelector(`[data-subtab-group="${group}"]`);
    if (!bar) return;
    let activeBtn = null;
    bar.querySelectorAll('[data-subtab]').forEach((btn) => {
      const isMatch = btn.dataset.subtab === subtabName;
      btn.classList.toggle('active', isMatch);
      if (isMatch) activeBtn = btn;
    });
    document.querySelectorAll(`[data-subtab-pane^="${group}:"]`).forEach((pane) => {
      pane.classList.toggle('active', pane.dataset.subtabPane === `${group}:${subtabName}`);
    });
    if (persist) {
      saveLastView({ subtabs: { [group]: subtabName } });
    }
    if (group === 'graphics' && activeBtn?.dataset.syncPreview) {
      lastGraphicsPreviewPath = activeBtn.dataset.syncPreview;
      if (persist) {
        saveLastView({ graphicsPreview: lastGraphicsPreviewPath });
      }
      if (syncPreview && currentTab === 'graphics') {
        setPreviewScene(lastGraphicsPreviewPath);
      }
    }
  }

  // Restore saved rail state (desktop)
  try {
    if (localStorage.getItem('obs_rail_collapsed') === '1') {
      studioShell.classList.add('is-rail-collapsed');
    }
  } catch {
    // ignore
  }
  document.getElementById('btnToggleRail').onclick = () => {
    const collapsed = studioShell.classList.toggle('is-rail-collapsed');
    try {
      localStorage.setItem('obs_rail_collapsed', collapsed ? '1' : '0');
    } catch {
      // ignore
    }
    setTimeout(() => {
      updatePreviewScale();
      updateTemplateStageScale();
    }, 180);
  };

  // Bind internal sub-tab switchers
  document.querySelectorAll('[data-subtab-group]').forEach((bar) => {
    const group = bar.dataset.subtabGroup;
    bar.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-subtab]');
      if (btn) switchSubtab(group, btn.dataset.subtab, { syncPreview: true, persist: true });
    });
  });

  // Navigation tabs (Left Rail / Mobile Bottom Bar)
  function switchTab(tabName, { persist = true } = {}) {
    if (!document.getElementById(`tab-${tabName}`)) return;
    currentTab = tabName;
    studioShell.dataset.activeTab = tabName;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
    if (persist) {
      saveLastView({ tab: tabName });
    }
    if (tabName === 'live' || tabName === 'graphics') {
      closePreviewDrawer();
      setPreviewScene(tabName === 'graphics' ? lastGraphicsPreviewPath : lastLivePreviewPath);
      requestAnimationFrame(updatePreviewScale);
    }
    if (tabName === 'template') {
      requestAnimationFrame(updateTemplateStageScale);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  document.getElementById('navTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (btn) switchTab(btn.dataset.tab);
  });

  document.body.addEventListener('click', (e) => {
    const gotoBtn = e.target.closest('[data-goto-tab]');
    if (!gotoBtn) return;
    const targetTab = gotoBtn.dataset.gotoTab;
    const targetSub = gotoBtn.dataset.gotoSubtab;
    if (targetSub) switchSubtab(targetTab, targetSub, { syncPreview: false });
    switchTab(targetTab);
  });

  // Mobile 1-tap preview collapse toggle
  btnToggleMobilePreview.onclick = () => {
    const collapsed = monitorDock.classList.toggle('is-mobile-collapsed');
    btnToggleMobilePreview.textContent = collapsed ? 'Buka ▾' : 'Tutup ▴';
    if (!collapsed) {
      updatePreviewScale();
      requestAnimationFrame(updatePreviewScale);
      setTimeout(updatePreviewScale, 60);
    }
  };

  // Floating preview drawer (for non-docked tabs like Jadwal/Tim/Template/Pengaturan)
  document.getElementById('btnTogglePreviewDrawer').onclick = () => {
    const opened = monitorDock.classList.toggle('is-drawer-open');
    if (opened) {
      monitorDock.classList.remove('is-mobile-collapsed');
      btnToggleMobilePreview.textContent = 'Tutup ▴';
      updatePreviewScale();
      requestAnimationFrame(updatePreviewScale);
      setTimeout(updatePreviewScale, 60);
    }
  };
  document.getElementById('btnClosePreviewDrawer').onclick = closePreviewDrawer;
  document.getElementById('previewDrawerBackdrop').onclick = closePreviewDrawer;

  // QR Modal
  const qrModal = document.getElementById('qrModal');
  document.getElementById('btnOpenQrModal').onclick = () => qrModal.classList.add('open');
  document.getElementById('btnCloseQrModal').onclick = () => qrModal.classList.remove('open');
  qrModal.addEventListener('click', (e) => {
    if (e.target === qrModal) qrModal.classList.remove('open');
  });
  document.getElementById('btnCopyLanUrl').onclick = () => copyText(getActiveLanUrl(), 'URL Jaringan');
  document.getElementById('btnCopyModalLanUrl').onclick = () => copyText(getActiveLanUrl(), 'URL Jaringan');
  document.getElementById('obsBaseUrlSelect').addEventListener('change', (e) => {
    selectedObsBaseUrl = e.target.value;
    renderObsUrlsAndQr();
  });
  document.getElementById('btnRefreshNetwork').onclick = async () => {
    selectedObsBaseUrl = '';
    await loadNetworkInfo();
    toast('Daftar IP jaringan diperbarui!');
  };

  // Header & setup profile switch
  const handleProfileSwitch = async (e) => {
    await api('/api/profiles/activate', 'POST', { id: e.target.value });
    toast('Profil turnamen diaktifkan!');
  };
  document.getElementById('headerProfileSelect').addEventListener('change', handleProfileSwitch);
  document.getElementById('setupProfileSelect').addEventListener('change', handleProfileSwitch);

  // Preview monitor controls
  const previewBox = document.getElementById('previewBox');
  if (typeof ResizeObserver !== 'undefined' && previewBox) {
    new ResizeObserver(updatePreviewScale).observe(previewBox);
  }
  window.addEventListener('resize', updatePreviewScale);
  updatePreviewScale();

  previewFrame.addEventListener('load', () => {
    updatePreviewScale();
    syncPreviewFrame();
  });

  window.addEventListener('message', (evt) => {
    if (evt.data?.type === 'OBS_PREVIEW_READY') {
      syncPreviewFrame();
      return;
    }
    if (evt.data?.type === 'OBS_PREVIEW_KEYDOWN' && evt.source === previewFrame?.contentWindow) {
      if (typeof window.__obsHandleShortcutEvent === 'function') {
        window.__obsHandleShortcutEvent(evt.data, true);
      }
    }
  });

  // SESSION LAST VIEW RESTORATION (runs AFTER preview load/message & ResizeObserver listeners are active)
  const savedView = loadLastView();
  ['graphics', 'matches', 'setup'].forEach((group) => {
    const sub = savedView.subtabs?.[group];
    if (sub && document.querySelector(`[data-subtab-pane="${group}:${sub}"]`)) {
      switchSubtab(group, sub, { syncPreview: false, persist: false });
    }
  });
  if (savedView.livePreview && PREVIEW_SCENE_LABELS[savedView.livePreview]) {
    lastLivePreviewPath = savedView.livePreview;
  }
  if (savedView.graphicsPreview && PREVIEW_SCENE_LABELS[savedView.graphicsPreview]) {
    lastGraphicsPreviewPath = savedView.graphicsPreview;
  }
  const checkerToggle = document.getElementById('previewCheckerToggle');
  if (typeof savedView.checker === 'boolean' && checkerToggle && previewBox) {
    checkerToggle.checked = savedView.checker;
    previewBox.classList.toggle('checker', savedView.checker);
  }
  ['ingameAdvancedAccordion', 'draftAdvancedAccordion', 'hudOcrAccordion', 'hudApiAccordion'].forEach(
    (accId) => {
      const det = document.getElementById(accId);
      if (!det) return;
      if (typeof savedView.accordions?.[accId] === 'boolean') {
        det.open = savedView.accordions[accId];
      }
      det.addEventListener('toggle', () => {
        saveLastView({ accordions: { [accId]: det.open } });
      });
    }
  );
  if (savedView.tab && document.getElementById(`tab-${savedView.tab}`)) {
    switchTab(savedView.tab, { persist: false });
  } else {
    setPreviewScene(lastLivePreviewPath);
  }

  document.querySelectorAll('[data-preview]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setPreviewScene(btn.dataset.preview, { remember: true });
    });
  });
  document.getElementById('previewCheckerToggle').addEventListener('change', (e) => {
    previewBox.classList.toggle('checker', e.target.checked);
    saveLastView({ checker: e.target.checked });
  });

  // Shared Master Switcher helper (used by clicks & keyboard shortcuts)
  async function switchMasterView(view) {
    await api('/api/live', 'PATCH', { masterView: view });
    if (view === 'ingame' && appState?.live?.showScoreboard === false) {
      await api('/api/visibility', 'POST', { showScoreboard: true });
    } else if (view === 'waiting' && appState?.waiting?.visible === false) {
      await api('/api/visibility', 'POST', { waiting: true });
    } else if (view === 'draft' && appState?.draft?.visible === false) {
      await api('/api/visibility', 'POST', { draft: true });
    } else if (view === 'roster' && appState?.roster?.visible === false) {
      await api('/api/visibility', 'POST', { roster: true });
    } else if (view === 'winner' && appState?.winner?.visible === false) {
      await api('/api/visibility', 'POST', { winner: true });
    }
    toast(`Master Scene → ${view.toUpperCase()}`);
  }

  // Master switcher (ensures target scene is marked visible so switching never hits a blank hidden scene)
  document.getElementById('masterViewBtns').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-master]');
    if (!btn) return;
    await switchMasterView(btn.dataset.master);
  });

  // Unified Show / Hide Overlay Controls
  async function toggleOnAirLayer(key, { fromShortcut = false } = {}) {
    if (!appState) return;
    const { key: ctxKey } = resolveActiveOnAirContext(currentPreviewPath, appState);
    if (key === 'ticker' && fromShortcut && !ONAIR_CONTEXTS[ctxKey]?.buttons.includes('ticker')) {
      toast(`Overlay ${ONAIR_CONTEXTS[ctxKey]?.label || ctxKey} tidak memakai Ticker — buka Waiting / Roster / Winner`, true);
      return;
    }
    if (key === 'showCorners') {
      const curMode = appState.live.cornerMode || 'off';
      if (curMode === 'off') {
        await api('/api/live', 'PATCH', { cornerMode: 'cam-frame', showCorners: true });
        toast('Kamera Sudut aktif (mode Frame Kamera Tim)');
        return;
      }
      const next = !(appState.live.showCorners !== false);
      await api('/api/visibility', 'POST', { showCorners: next });
      if (fromShortcut) toast(`Kamera Sudut: ${next ? 'TAMPIL' : 'HIDE'}`);
      return;
    }
    if (key === 'sponsors' && ctxKey === 'ingame') {
      const currentlyOn = isSponsorShownOnIngame(appState);
      if (currentlyOn) {
        await api('/api/live', 'PATCH', { showSponsorOnIngame: false });
        toast('Sponsor In-Game disembunyikan');
      } else {
        await api('/api/live', 'PATCH', { showSponsorOnIngame: true });
        if (appState.sponsors?.visible === false) {
          await api('/api/visibility', 'POST', { sponsors: true });
        }
        const activeCnt = (appState.sponsors?.items || []).filter((i) => i.active !== false).length;
        if (activeCnt === 0) {
          toast('Sponsor In-Game aktif, tapi daftar masih kosong — tambah logo/nama di Scene & Grafis → Ticker & Sponsor', true);
        } else {
          toast('Sponsor In-Game ditampilkan!');
        }
      }
      return;
    }
    if (key === 'sponsors' && ctxKey === 'draft') {
      await toggleDraftSponsorVisibility();
      return;
    }
    if (key === 'lowerThird' && ctxKey === 'ingame') {
      const currentlyOn = Boolean(appState.lowerThird?.visible) && appState.live?.showLowerThirdOnIngame !== false;
      if (!currentlyOn) {
        await api('/api/live', 'PATCH', { showLowerThirdOnIngame: true });
      }
      await api('/api/visibility', 'POST', { lowerThird: !currentlyOn });
      if (fromShortcut) toast(`Lower Third In-Game: ${!currentlyOn ? 'TAMPIL' : 'HIDE'}`);
      return;
    }
    const curMap = {
      showScoreboard: appState.live.showScoreboard !== false,
      showCasterBar: appState.live.showCasterBar !== false,
      waiting: appState.waiting?.visible !== false,
      draft: appState.draft?.visible !== false,
      roster: appState.roster?.visible !== false,
      winner: appState.winner?.visible !== false,
      lowerThird: Boolean(appState.lowerThird?.visible),
      ticker: Boolean(appState.ticker?.visible),
      sponsors: Boolean(appState.sponsors?.visible)
    };
    const nextVal = !curMap[key];
    await api('/api/visibility', 'POST', { [key]: nextVal });
    if (key === 'sponsors' && nextVal && (appState.sponsors?.items || []).length === 0) {
      toast('Sponsor diaktifkan, tapi daftar masih kosong — tambah logo/nama di Scene & Grafis → Ticker & Sponsor', true);
    } else if (fromShortcut) {
      const labelMap = {
        showScoreboard: 'Scoreboard',
        showCasterBar: 'Bar Caster',
        lowerThird: 'Lower Third',
        ticker: 'Ticker',
        sponsors: 'Sponsor'
      };
      toast(`${labelMap[key] || key}: ${nextVal ? 'TAMPIL' : 'HIDE'}`);
    }
  }

  document.getElementById('btnShowMainOverlays').onclick = async () => {
    await api('/api/visibility', 'POST', { action: 'show-main' });
    toast('Overlay utama ditampilkan!');
  };
  document.getElementById('btnHideAllOverlays').onclick = async () => {
    await api('/api/visibility', 'POST', { action: 'hide-all' });
    toast('Semua overlay disembunyikan (Clean Feed)');
  };
  document.querySelectorAll('[data-vis-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => toggleOnAirLayer(btn.dataset.visToggle));
  });

  // Score buttons
  document.getElementById('btnScoreAPlus').onclick = () => api('/api/live/score', 'POST', { side: 'A', delta: 1 });
  document.getElementById('btnScoreAMinus').onclick = () => api('/api/live/score', 'POST', { side: 'A', delta: -1 });
  document.getElementById('btnScoreBPlus').onclick = () => api('/api/live/score', 'POST', { side: 'B', delta: 1 });
  document.getElementById('btnScoreBMinus').onclick = () => api('/api/live/score', 'POST', { side: 'B', delta: -1 });
  document.getElementById('btnResetScores').onclick = () => api('/api/live/score', 'POST', { side: 'reset' });
  document.getElementById('btnSwapAll').onclick = () => api('/api/live/swap', 'POST', { includeScores: true });
  document.getElementById('btnSwapTeamsOnly').onclick = () => api('/api/live/swap', 'POST', { includeScores: false });
  document.getElementById('btnStartMatch').onclick = async () => {
    await api('/api/live/start', 'POST', {});
    toast('Pertandingan dimulai (LIVE) — Overlay In-Game ditampilkan!');
  };
  document.getElementById('btnFinishMatch').onclick = async () => {
    await api('/api/live/finish', 'POST', {});
    toast('Pertandingan selesai — Overlay In-Game otomatis disembunyikan (HIDE)');
  };
  document.getElementById('btnFinishNext').onclick = async () => {
    await api('/api/live/finish-next', 'POST', { loadNext: true });
    toast('Match selesai & In-Game HIDE — match berikutnya siap dimulai.');
  };

  // Team selectors & inline names
  document.getElementById('liveTeamASelect').addEventListener('change', (e) => {
    api('/api/live', 'PATCH', { teamAId: e.target.value });
  });
  document.getElementById('liveTeamBSelect').addEventListener('change', (e) => {
    api('/api/live', 'PATCH', { teamBId: e.target.value });
  });
  document.getElementById('liveTeamANameInput').addEventListener('change', (e) => {
    api('/api/live', 'PATCH', { teamAId: '', teamAName: e.target.value.trim() || 'TIM KIRI' });
  });
  document.getElementById('liveTeamBNameInput').addEventListener('change', (e) => {
    api('/api/live', 'PATCH', { teamBId: '', teamBName: e.target.value.trim() || 'TIM KANAN' });
  });

  // BO & Score style
  document.querySelectorAll('[data-bo]').forEach((btn) => {
    btn.addEventListener('click', () => api('/api/live', 'PATCH', { bestOf: Number(btn.dataset.bo) }));
  });
  document.getElementById('liveScoreStyle').addEventListener('change', (e) => {
    api('/api/live', 'PATCH', { scoreStyle: e.target.value });
  });

  // Day / Stage / Caster
  document.getElementById('btnDayMinus').onclick = () => {
    api('/api/live', 'PATCH', { day: Math.max(1, Number(appState.live.day || 1) - 1) });
  };
  document.getElementById('btnDayPlus').onclick = () => {
    api('/api/live', 'PATCH', { day: Number(appState.live.day || 1) + 1 });
  };
  document.getElementById('liveDayInput').addEventListener('change', (e) => {
    api('/api/live', 'PATCH', { day: Math.max(1, Number(e.target.value) || 1) });
  });
  document.getElementById('liveStagePrefixInput').addEventListener('change', (e) => {
    api('/api/live', 'PATCH', { stagePrefix: e.target.value.trim() });
  });
  document.getElementById('liveStageInput').addEventListener('change', (e) => {
    api('/api/live', 'PATCH', { stage: e.target.value.trim() });
  });
  document.getElementById('stagePresetChips').addEventListener('click', (e) => {
    const ch = e.target.closest('[data-stage]');
    if (ch) api('/api/live', 'PATCH', { stage: ch.dataset.stage });
  });
  document.getElementById('liveCasterInput').addEventListener('change', (e) => {
    api('/api/live', 'PATCH', { casterText: e.target.value.trim() });
  });
  document.getElementById('btnClearCaster').onclick = () => {
    api('/api/live', 'PATCH', { casterText: '' });
  };
  document.getElementById('btnQuickAddCaster').onclick = async () => {
    const res = await obsPrompt({
      title: 'Tambah Preset Caster',
      confirmLabel: 'Simpan Preset',
      fields: [
        { key: 'name', label: 'Nama Caster', value: '', placeholder: "Misal: Raka 'Vexa'" }
      ]
    });
    const name = res?.name?.trim();
    if (!name) return;
    await api('/api/casters', 'POST', { name });
    toast(`Preset caster "${name}" ditambahkan!`);
  };
  document.getElementById('casterQuickChips').addEventListener('click', (e) => {
    if (e.target.closest('[data-edit-caster], [data-del-caster]')) return;
    const ch = e.target.closest('[data-toggle-caster]');
    if (!ch) return;
    const picked = ch.dataset.toggleCaster;
    const current = (appState.live.casterText || '')
      .split('&')
      .map((s) => s.trim())
      .filter(Boolean);
    const existsIdx = current.findIndex((c) => c.toLowerCase() === picked.toLowerCase());
    if (existsIdx >= 0) current.splice(existsIdx, 1);
    else current.push(picked);
    api('/api/live', 'PATCH', { casterText: current.join(' & ') });
  });

  // In-Game routing switches & corners (main toggles live in Kontrol On-Air)
  document.getElementById('quickToggleTickerIngame').addEventListener('change', (e) => {
    api('/api/live', 'PATCH', { showTickerOnIngame: e.target.checked });
  });
  document.getElementById('quickToggleSponsorIngame').addEventListener('change', (e) => {
    api('/api/live', 'PATCH', { showSponsorOnIngame: e.target.checked });
  });
  document.getElementById('liveCornerMode').addEventListener('change', (e) => {
    const mode = e.target.value;
    api('/api/live', 'PATCH', mode === 'off' ? { cornerMode: 'off' } : { cornerMode: mode, showCorners: true });
  });
  document.getElementById('quickToggleCorners').addEventListener('change', (e) => {
    if (e.target.checked && (appState?.live?.cornerMode || 'off') === 'off') {
      api('/api/live', 'PATCH', { cornerMode: 'cam-frame', showCorners: true });
      toast('Kamera Sudut aktif (mode Frame Kamera Tim)');
      return;
    }
    api('/api/visibility', 'POST', { showCorners: e.target.checked });
  });
  document.getElementById('liveCornerLeftLabel').addEventListener('change', (e) => {
    api('/api/live', 'PATCH', { cornerLeftLabel: e.target.value.trim() });
  });
  document.getElementById('liveCornerRightLabel').addEventListener('change', (e) => {
    api('/api/live', 'PATCH', { cornerRightLabel: e.target.value.trim() });
  });

  // Countdown buttons (shared across Live & Graphics tabs)
  document.body.addEventListener('click', async (e) => {
    const actBtn = e.target.closest('[data-timer-action]');
    if (actBtn) {
      await api('/api/waiting/timer', 'POST', { action: actBtn.dataset.timerAction });
      return;
    }
    const setBtn = e.target.closest('[data-timer-set]');
    if (setBtn) {
      await api('/api/waiting/timer', 'POST', { action: 'set', seconds: Number(setBtn.dataset.timerSet) });
      toast(`Timer diset ke ${Math.round(Number(setBtn.dataset.timerSet) / 60)} menit`);
      return;
    }
    const addBtn = e.target.closest('[data-timer-add]');
    if (addBtn) {
      await api('/api/waiting/timer', 'POST', { action: 'add', seconds: Number(addBtn.dataset.timerAdd) });
      return;
    }
    const copyBtn = e.target.closest('[data-copy-url]');
    if (copyBtn) {
      copyText(copyBtn.dataset.copyUrl, 'URL OBS');
      return;
    }
    const loadMatchBtn = e.target.closest('[data-load-match]');
    if (loadMatchBtn) {
      await api(`/api/matches/${loadMatchBtn.dataset.loadMatch}/load`, 'POST');
      toast('Match dimuat ke Live Scoreboard!');
      return;
    }
    const moveMatchBtn = e.target.closest('[data-move-match]');
    if (moveMatchBtn) {
      await api(`/api/matches/${moveMatchBtn.dataset.moveMatch}/move`, 'POST', {
        direction: Number(moveMatchBtn.dataset.dir)
      });
      return;
    }
    const editMatchBtn = e.target.closest('[data-edit-match]');
    if (editMatchBtn) {
      openMatchEditModal(editMatchBtn.dataset.editMatch);
      return;
    }
    const delMatchBtn = e.target.closest('[data-del-match]');
    if (delMatchBtn) {
      if (await obsConfirm({ title: 'Hapus Pertandingan', message: 'Hapus match ini dari jadwal antrian OBS?', confirmLabel: 'Hapus', danger: true })) {
        await api(`/api/matches/${delMatchBtn.dataset.delMatch}`, 'DELETE');
      }
      return;
    }
    const delTeamBtn = e.target.closest('[data-del-team]');
    if (delTeamBtn) {
      if (await obsConfirm({ title: 'Hapus Tim', message: 'Hapus tim ini dari database lokal OBS?', confirmLabel: 'Hapus Tim', danger: true })) {
        await api(`/api/teams/${delTeamBtn.dataset.delTeam}`, 'DELETE');
        toast('Tim dihapus');
      }
      return;
    }
    const renameBtn = e.target.closest('[data-rename-team]');
    if (renameBtn) {
      const t = teamById(renameBtn.dataset.renameTeam);
      if (!t) return;
      const edited = await obsPrompt({
        title: 'Edit Nama & Tag Tim',
        confirmLabel: 'Simpan Perubahan',
        fields: [
          { key: 'name', label: 'Nama Sekolah / Tim', value: t.name, placeholder: 'Nama tim...' },
          { key: 'shortName', label: 'Singkatan / Tag', value: t.shortName || '', placeholder: 'Contoh: PGR-A' }
        ]
      });
      if (edited && edited.name && edited.name.trim()) {
        await api(`/api/teams/${t.id}`, 'PATCH', {
          name: edited.name.trim(),
          shortName: (edited.shortName || t.shortName || '').trim()
        });
        toast('Data tim diperbarui');
      }
      return;
    }
    const editCasterBtn = e.target.closest('[data-edit-caster]');
    if (editCasterBtn) {
      const c = (appState.casters || []).find((x) => x.id === editCasterBtn.dataset.editCaster);
      if (!c) return;
      const edited = await obsPrompt({
        title: 'Edit / Ganti Nama Caster',
        confirmLabel: 'Simpan Perubahan',
        fields: [
          { key: 'name', label: 'Nama Caster Baru', value: c.name, placeholder: "Misal: Dimas 'Kibo'" }
        ]
      });
      const nextName = edited?.name?.trim();
      if (nextName && nextName !== c.name) {
        await api(`/api/casters/${encodeURIComponent(c.id)}`, 'PATCH', { name: nextName });
        toast(`Caster diperbarui menjadi "${nextName}"`);
      }
      return;
    }
    const delCasterBtn = e.target.closest('[data-del-caster]');
    if (delCasterBtn) {
      const c = (appState.casters || []).find((x) => x.id === delCasterBtn.dataset.delCaster);
      if (!c) return;
      const ok = await obsConfirm({
        title: 'Hapus Preset Caster',
        message: `Hapus "${c.name}" dari preset caster? Jika sedang On-Air, nama ini juga otomatis diturunkan dari bar caster.`,
        confirmLabel: 'Hapus',
        danger: true
      });
      if (!ok) return;
      await api(`/api/casters/${encodeURIComponent(c.id)}`, 'DELETE');
      toast(`Preset caster "${c.name}" dihapus`);
      return;
    }
    const firePreset = e.target.closest('[data-fire-lt-preset]');
    if (firePreset) {
      const p = (appState.lowerThird.presets || []).find((x) => x.id === firePreset.dataset.fireLtPreset);
      if (p) {
        await api('/api/lower-third', 'PATCH', {
          badge: p.badge,
          title: p.title,
          subtitle: p.subtitle,
          visible: true
        });
        toast('Lower Third ditayangkan!');
      }
      return;
    }
    const delPreset = e.target.closest('[data-del-lt-preset]');
    if (delPreset) {
      await api(`/api/lower-third/presets/${delPreset.dataset.delLtPreset}`, 'DELETE');
      return;
    }
    const delSponsor = e.target.closest('[data-del-sponsor]');
    if (delSponsor) {
      await api(`/api/sponsors/items/${delSponsor.dataset.delSponsor}`, 'DELETE');
      return;
    }
    const editRosterBtn = e.target.closest('[data-edit-roster]');
    if (editRosterBtn) {
      openRosterModal(editRosterBtn.dataset.editRoster);
      return;
    }
  });

  // Upload replacement team logo directly from card
  document.body.addEventListener('change', async (e) => {
    const teamUpload = e.target.closest('[data-upload-team-logo]');
    if (teamUpload && teamUpload.files?.[0]) {
      const url = await uploadImageFile(teamUpload.files[0], 'logos');
      await api(`/api/teams/${teamUpload.dataset.uploadTeamLogo}`, 'PATCH', { logoUrl: url });
      toast('Logo tim diperbarui!');
    }
  });

  // Matches tab: Bulk VS import (Excel / Word / WhatsApp)
  const bulkMatchesText = document.getElementById('bulkMatchesText');
  bulkMatchesText.addEventListener('input', renderBulkMatchPreview);
  document.getElementById('bulkMatchStartTime').addEventListener('input', renderBulkMatchPreview);
  document.getElementById('bulkMatchInterval').addEventListener('input', renderBulkMatchPreview);
  document.getElementById('btnBulkMatchClear').onclick = () => {
    bulkMatchesText.value = '';
    renderBulkMatchPreview();
  };
  document.getElementById('bulkMatchDate').addEventListener('change', renderBulkMatchPreview);
  document.getElementById('btnBulkImportMatches').onclick = async () => {
    const text = bulkMatchesText.value.trim();
    if (!text) {
      toast('Paste tabel daftar pertandingan (TIM A VS TIM B) terlebih dahulu', true);
      return;
    }
    const res = await api('/api/matches/bulk', 'POST', {
      text,
      bestOf: Number(document.getElementById('bulkMatchBo').value) || 3,
      day: Number(document.getElementById('bulkMatchDay').value) || appState.live?.day || 1,
      stage: document.getElementById('bulkMatchStage').value.trim() || appState.live?.stage || '8 BESAR',
      scheduledDate: document.getElementById('bulkMatchDate').value || '',
      startTime: document.getElementById('bulkMatchStartTime').value.trim(),
      intervalMin: Number(document.getElementById('bulkMatchInterval').value) || 60,
      loadFirst: document.getElementById('bulkMatchLoadFirst').checked
    });
    const sum = res.importSummary || {};
    bulkMatchesText.value = '';
    document.getElementById('bulkMatchLoadFirst').checked = false;
    renderBulkMatchPreview();
    toast(`${sum.matchesCreated || 0} match ditambahkan (${sum.teamsCreated || 0} tim baru, ${sum.teamsReused || 0} tim sudah ada)!`);
  };

  // Schedule Mode switch (strictly isolated workspaces: Mode Database vs Mode Bebas)
  async function setScheduleMode(targetMode) {
    if (!appState || appState.scheduleMode === targetMode) return;
    await api('/api/schedule-mode', 'PATCH', { mode: targetMode });
    toast(
      targetMode === 'database'
        ? 'Mode Database aktif — hanya menampilkan data resmi Portal (data lokal tetap aman di Mode Bebas)'
        : 'Mode Bebas aktif — data lokal dipulihkan & terpisah dari Portal Turnamen'
    );
  }
  document.getElementById('scheduleModeSwitch')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-schedule-mode]');
    if (!btn) return;
    setScheduleMode(btn.dataset.scheduleMode);
  });

  // Matches tab: Sort, Edit modal, Add match & filter & CSV export
  const matchEditModal = document.getElementById('matchEditModal');
  const closeMatchEditModal = () => matchEditModal?.classList.remove('open');
  function openMatchEditModal(matchId) {
    const m = (appState?.matches || []).find((x) => x.id === matchId);
    if (!m || !matchEditModal) return;
    const isDbMode = appState.scheduleMode === 'database';
    const isPortalMatch = Boolean(m.externalId);
    document.getElementById('editMatchId').value = m.id;
    document.getElementById('editMatchModalTitle').textContent = isDbMode
      ? '🕒 Edit Waktu & Jadwal (Mode Database)'
      : '✏️ Edit Jadwal Pertandingan (Mode Bebas)';
    document.getElementById('editMatchModalSubtitle').textContent = isDbMode
      ? 'Tim & format BO dikunci agar sinkron dengan bagan — hanya waktu, tanggal, hari, babak & catatan yang dapat diubah.'
      : 'Mode Bebas aktif — bebas mengubah waktu, tanggal, tim, format, status & skor.';
    const banner = document.getElementById('editMatchModeBanner');
    banner.className = `match-mode-banner ${isDbMode ? 'is-portal' : 'is-free'}`;
    if (isDbMode) {
      banner.innerHTML =
        '🔒 <b>Mode Database Aktif (Terisolasi)</b> — Tim &amp; format BO dikunci agar sinkron dengan bagan Portal. Ganti tim lewat <b>Bagan Portal</b>, atau <button type="button" class="mini-link-btn" id="btnSwitchToFreeInModal">pindah ke workspace Mode Bebas →</button>';
      banner.querySelector('#btnSwitchToFreeInModal')?.addEventListener('click', async () => {
        closeMatchEditModal();
        await setScheduleMode('free');
      });
    } else if (isPortalMatch) {
      banner.innerHTML =
        '⚠️ <b>Mode Bebas (Match Asal Portal)</b> — Jika Anda mengubah tim atau format BO, match ini otomatis dilepas dari sinkron Portal agar bagan resmi tetap aman.';
    } else {
      banner.innerHTML =
        '✎ <b>Mode Bebas Aktif</b> — Seluruh data pertandingan (waktu, tanggal, tim, format BO, status, skor) bebas diubah.';
    }

    const teamsBox = document.getElementById('editMatchTeamsBox');
    teamsBox.classList.toggle('edit-locked-box', isDbMode);
    document.getElementById('editMatchTeamsLabel').textContent = isDbMode
      ? '🔒 Data Tim & Format (Dikunci — Mode Database)'
      : 'Data Tim & Hasil (Mode Bebas)';

    setSelectOptionsSafe('editMatchTeamA', renderTeamSelectOptions(m.teamAId, false));
    setSelectOptionsSafe('editMatchTeamB', renderTeamSelectOptions(m.teamBId, false));
    setInputSafe('editMatchStatus', m.status || 'upcoming');
    setInputSafe('editMatchBo', String(m.bestOf || 3));
    setInputSafe('editMatchDay', Number(m.day) || 1);
    setInputSafe('editMatchDate', m.scheduledDate || '');
    setInputSafe('editMatchTime', extractTimeHHMM(m.scheduledTime));
    setInputSafe('editMatchStage', m.stage || '');
    setInputSafe('editMatchScoreA', Number(m.scoreA) || 0);
    setInputSafe('editMatchScoreB', Number(m.scoreB) || 0);
    setInputSafe('editMatchNotes', m.notes || '');

    ['editMatchTeamA', 'editMatchTeamB', 'editMatchBo', 'editMatchStatus', 'editMatchScoreA', 'editMatchScoreB'].forEach((fid) => {
      const el = document.getElementById(fid);
      if (!el) return;
      el.disabled = isDbMode;
      if (el.tagName === 'SELECT') syncCustomSelects(el);
    });
    const delBtn = document.getElementById('btnDeleteMatchFromModal');
    if (delBtn) delBtn.style.display = isDbMode ? 'none' : '';
    matchEditModal.dataset.isDbMode = isDbMode ? '1' : '0';
    matchEditModal.classList.add('open');
  }
  document.getElementById('btnCloseMatchEditModal').onclick = closeMatchEditModal;
  document.getElementById('btnCancelMatchEditModal').onclick = closeMatchEditModal;
  matchEditModal.addEventListener('click', (e) => {
    if (e.target === matchEditModal) closeMatchEditModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && matchEditModal.classList.contains('open')) closeMatchEditModal();
  });
  document.getElementById('editMatchForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('editMatchId').value;
    if (!id) return;
    const isDbMode = matchEditModal.dataset.isDbMode === '1';
    const payload = {
      day: Number(document.getElementById('editMatchDay').value) || 1,
      scheduledDate: document.getElementById('editMatchDate').value || '',
      scheduledTime: document.getElementById('editMatchTime').value.trim(),
      stage: document.getElementById('editMatchStage').value.trim(),
      notes: document.getElementById('editMatchNotes').value.trim()
    };
    if (!isDbMode) {
      payload.teamAId = document.getElementById('editMatchTeamA').value;
      payload.teamBId = document.getElementById('editMatchTeamB').value;
      payload.status = document.getElementById('editMatchStatus').value;
      payload.bestOf = Number(document.getElementById('editMatchBo').value) || 3;
      payload.scoreA = Number(document.getElementById('editMatchScoreA').value) || 0;
      payload.scoreB = Number(document.getElementById('editMatchScoreB').value) || 0;
    }
    await api(`/api/matches/${encodeURIComponent(id)}`, 'PATCH', payload);
    closeMatchEditModal();
    toast(isDbMode ? 'Waktu & jadwal match diperbarui (tim dikunci)!' : 'Jadwal pertandingan diperbarui!');
  });
  document.getElementById('btnDeleteMatchFromModal').onclick = async () => {
    const id = document.getElementById('editMatchId').value;
    if (!id) return;
    const ok = await obsConfirm({
      title: 'Hapus Pertandingan',
      message: 'Hapus match ini dari jadwal antrian OBS?',
      confirmLabel: 'Hapus',
      danger: true
    });
    if (!ok) return;
    await api(`/api/matches/${encodeURIComponent(id)}`, 'DELETE');
    closeMatchEditModal();
    toast('Match dihapus dari jadwal');
  };
  document.getElementById('btnSortMatchesBySchedule').onclick = async () => {
    await api('/api/matches/sort', 'POST');
    toast('Jadwal diurutkan kronologis berdasarkan tanggal, hari & jam!');
  };

  document.getElementById('matchFilterSelect').addEventListener('change', renderMatchesTab);
  document.getElementById('addMatchForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await api('/api/matches', 'POST', {
      teamAId: document.getElementById('newMatchTeamA').value,
      teamBId: document.getElementById('newMatchTeamB').value,
      bestOf: Number(document.getElementById('newMatchBo').value),
      day: Number(document.getElementById('newMatchDay').value) || 1,
      scheduledDate: document.getElementById('newMatchDate').value || '',
      scheduledTime: document.getElementById('newMatchTime').value.trim(),
      stage: document.getElementById('newMatchStage').value.trim() || appState.live.stage,
      notes: document.getElementById('newMatchNotes').value.trim()
    });
    document.getElementById('newMatchNotes').value = '';
    toast('Match ditambahkan ke jadwal!');
  });

  document.getElementById('btnExportMatchesCsv').onclick = () => {
    const tz = (appState.waiting?.dockTimezone || '').trim();
    const rows = [['Status', 'Hari', 'Tanggal', 'Jam', 'Zona Waktu', 'Babak', 'Format', 'Tim Kiri', 'Skor Kiri', 'Skor Kanan', 'Tim Kanan', 'Catatan']];
    for (const m of appState.matches || []) {
      const a = teamById(m.teamAId)?.name || 'TBA';
      const b = teamById(m.teamBId)?.name || 'TBA';
      rows.push([m.status, m.day, m.scheduledDate || '', m.scheduledTime || '', tz, m.stage, `BO${m.bestOf}`, a, m.scoreA, m.scoreB, b, m.notes]);
    }
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `hasil-pertandingan-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
  };

  // Teams tab: Add team, bulk import, add caster
  document.getElementById('addTeamForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fileInput = document.getElementById('newTeamLogoFile');
    let logoUrl = '';
    if (fileInput.files?.[0]) {
      logoUrl = await uploadImageFile(fileInput.files[0], 'logos');
    }
    await api('/api/teams', 'POST', {
      name: document.getElementById('newTeamName').value.trim(),
      shortName: document.getElementById('newTeamShort').value.trim(),
      color: document.getElementById('newTeamColor').value,
      logoUrl
    });
    e.target.reset();
    toast('Tim baru ditambahkan!');
  });

  document.getElementById('btnBulkImportTeams').onclick = async () => {
    const text = document.getElementById('bulkTeamsText').value.trim();
    if (!text) return toast('Masukkan minimal 1 nama tim', true);
    await api('/api/teams/bulk', 'POST', { text });
    document.getElementById('bulkTeamsText').value = '';
    toast('Daftar tim berhasil diimport!');
  };

  document.getElementById('addCasterForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('newCasterName');
    await api('/api/casters', 'POST', { name: input.value.trim() });
    input.value = '';
    toast('Caster ditambahkan!');
  });

  // Graphics tab: Waiting (+ 1-Click Quick Templates)
  document.getElementById('waitPresetBar').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-wait-preset]');
    if (!btn) return;
    const preset = WAITING_QUICK_PRESETS[btn.dataset.waitPreset];
    if (!preset) return;
    await api('/api/waiting', 'PATCH', preset.patch);
    if (preset.timerSec) {
      await api('/api/waiting/timer', 'POST', { action: 'set', seconds: preset.timerSec });
    }
    toast(`Template Waiting "${preset.label}" diterapkan!`);
  });
  document.getElementById('btnToggleWaitingMain').onclick = () => {
    if (appState) api('/api/visibility', 'POST', { waiting: !(appState.waiting?.visible !== false) });
  };
  document.getElementById('waitHeadline').addEventListener('change', (e) => {
    const val = e.target.value;
    const patch = { headline: val };
    if (appState?.waiting?.layoutMode === 'broadcast-dock') {
      patch.dockLabel = val;
    }
    api('/api/waiting', 'PATCH', patch);
  });
  document.getElementById('waitSubheadline').addEventListener('change', (e) => api('/api/waiting', 'PATCH', { subheadline: e.target.value }));
  document.getElementById('waitBgAnimation').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { bgAnimation: e.target.value });
    toast(`Animasi Waiting → ${e.target.options[e.target.selectedIndex].text}`);
  });
  document.getElementById('waitLayoutMode').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { layoutMode: e.target.value });
  });
  document.getElementById('waitVideoSource').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { videoSource: e.target.value });
  });
  document.getElementById('waitVideoLabel').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { videoLabel: e.target.value.trim() });
  });
  document.getElementById('waitVideoUrlInput').addEventListener('change', (e) => {
    const val = e.target.value.trim();
    api('/api/waiting', 'PATCH', { videoUrl: val, videoMeta: val ? 'URL Eksternal' : '' });
  });
  document.getElementById('waitVideoFit').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { videoFit: e.target.value });
  });
  document.getElementById('waitVideoMuted').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { videoMuted: e.target.checked });
  });
  document.getElementById('waitDockLabel').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { dockLabel: e.target.value.trim() });
  });
  document.getElementById('waitDockTimezone').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { dockTimezone: e.target.value.trim() });
  });
  document.getElementById('waitDockStyle').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { dockStyle: e.target.value });
  });
  document.getElementById('waitDockNameMode').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { dockNameMode: e.target.value });
  });
  document.getElementById('waitDockScrim').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { dockScrim: e.target.checked });
  });
  document.getElementById('waitDockMaxCards').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { dockMaxCards: Number(e.target.value) || 3 });
  });
  document.getElementById('waitDockPromoEnabled').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { dockPromoEnabled: e.target.checked });
  });
  document.getElementById('waitDockPromoLabel').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { dockPromoLabel: e.target.value.trim() });
  });
  document.getElementById('waitDockPromoLabelChips').addEventListener('click', (e) => {
    const ch = e.target.closest('[data-promo-label]');
    if (!ch) return;
    api('/api/waiting', 'PATCH', { dockPromoLabel: ch.dataset.promoLabel });
  });
  document.getElementById('waitDockPromoTitle').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { dockPromoTitle: e.target.value.trim() });
  });
  document.getElementById('waitDockPromoDate').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { dockPromoDate: e.target.value || '' });
  });
  document.getElementById('waitDockPromoTime').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { dockPromoTime: e.target.value.trim() });
  });
  document.getElementById('waitDockPromoSubtitle').addEventListener('change', (e) => {
    api('/api/waiting', 'PATCH', { dockPromoSubtitle: e.target.value.trim() });
  });
  document.getElementById('waitVideoFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    toast(`Mengupload video ${file.name}...`);
    try {
      const res = await uploadVideoFile(file);
      await api('/api/waiting', 'PATCH', { videoUrl: res.url, videoMeta: res.meta, videoSource: 'upload' });
      toast(`Video Waiting terpasang! (${res.meta})`);
    } finally {
      e.target.value = '';
    }
  });
  document.getElementById('btnClearWaitingVideo').onclick = async () => {
    await api('/api/waiting', 'PATCH', { videoUrl: '', videoMeta: '' });
    toast('Video Waiting dihapus');
  };
  document.getElementById('waitHeadlineChips').addEventListener('click', (e) => {
    const ch = e.target.closest('[data-wait-hl]');
    if (!ch) return;
    const hl = ch.dataset.waitHl;
    const patch = { headline: hl };
    if (appState?.waiting?.layoutMode === 'broadcast-dock') {
      const dockMap = {
        'SEGERA DIMULAI': 'COMING UP',
        'ISTIRAHAT / BREAK': 'BREAK TIME',
        'PERSIAPAN MATCH': 'NEXT MATCH',
        'TECHNICAL PAUSE': 'TECHNICAL PAUSE'
      };
      patch.dockLabel = dockMap[hl] || hl;
    }
    api('/api/waiting', 'PATCH', patch);
  });
  document.getElementById('btnSetCustomTimer').onclick = () => {
    const mins = Math.max(1, Number(document.getElementById('waitCustomMinutes').value) || 5);
    api('/api/waiting/timer', 'POST', { action: 'set', seconds: mins * 60 });
    toast(`Timer diatur ke ${mins} menit`);
  };
  document.getElementById('waitShowNextMatch').addEventListener('change', (e) => api('/api/waiting', 'PATCH', { showNextMatch: e.target.checked }));
  document.getElementById('waitShowQueue').addEventListener('change', (e) => api('/api/waiting', 'PATCH', { showQueue: e.target.checked }));
  document.getElementById('waitTransparentBg').addEventListener('change', (e) => api('/api/waiting', 'PATCH', { transparentBg: e.target.checked }));

  // Graphics tab: Draft Pick / Banning Phase
  async function assignHeroToActiveSlot(heroObj) {
    if (!appState || !heroObj) return;
    const d = appState.draft || {};
    const heroPayload = {
      id: heroObj.id,
      name: heroObj.name,
      avatarUrl: heroObj.avatarUrl,
      portraitUrl: heroObj.portraitUrl,
      bannerUrl: heroObj.bannerUrl
    };

    // REVISE MODE: replace an existing filled/skipped slot without changing draft turn pointer
    if (draftReviseTarget) {
      const target = { ...draftReviseTarget };
      const res = await api('/api/draft/revise', 'POST', {
        ...target,
        hero: heroPayload
      });
      draftReviseTarget = null;
      const searchEl = document.getElementById('draftHeroSearch');
      if (searchEl && searchEl.value) searchEl.value = '';
      renderDraftTab();
      renderDraftHeroGrid(true);
      if (res.changed && res.revision) {
        const sLbl = res.revision.side === 'B' ? 'RED' : 'BLUE';
        toast(`Revisi: ${sLbl} ${res.revision.type.toUpperCase()} #${res.revision.index + 1} (${res.revision.from} → ${res.revision.to})`);
      } else {
        toast('Tidak ada perubahan pada slot tersebut.');
      }
      return;
    }

    const strict = d.strictRules !== false;
    if (strict) {
      if (d.phase === 'done') {
        toast('Draft sudah dikunci (READY). Klik Buka Swap atau Reset terlebih dahulu.', true);
        return;
      }
      const used = getDraftUsedHeroMap().get(String(heroObj.name || '').toLowerCase());
      if (used) {
        toast(`Hero ${heroObj.name} ${used.reason}!`, true);
        return;
      }
    }
    const side = d.activeSide === 'B' ? 'B' : d.activeSide === 'A' ? 'A' : '';
    const type = d.activeType === 'ban' ? 'ban' : d.activeType === 'pick' ? 'pick' : '';
    const index = Number(d.activeIndex);
    if (!side || !type || Number.isNaN(index) || index < 0 || index > 4) {
      toast(
        strict
          ? 'Semua Ban & Pick sudah lengkap (Fase Adjustment). Klik ✎ untuk Revisi, ⇄ untuk Tukar Hero, atau Kunci Draft.'
          : 'Pilih dulu slot Ban atau Pick di papan Draft (atau klik Reset Draft)',
        true
      );
      return;
    }
    await api('/api/draft/slot', 'POST', { side, type, index, hero: heroPayload });
    const searchEl = document.getElementById('draftHeroSearch');
    if (searchEl && searchEl.value) {
      searchEl.value = '';
      renderDraftHeroGrid(true);
    }
  }

  async function toggleDraftSponsorVisibility(forceTarget = null) {
    if (!appState) return;
    const currentlyOn = appState.draft?.showSponsorStrip !== false && appState.sponsors?.visible !== false;
    const wantOn = typeof forceTarget === 'boolean' ? forceTarget : !currentlyOn;
    if (wantOn) {
      await api('/api/draft', 'PATCH', { showSponsorStrip: true });
      await api('/api/visibility', 'POST', { sponsors: true });
      const activeCnt = (appState.sponsors?.items || []).filter((i) => i.active !== false).length;
      if (activeCnt === 0) {
        toast('Sponsor diaktifkan, tapi daftar sponsor masih kosong — tambah logo/nama di Ticker & Sponsor', true);
      } else {
        toast('Bar Sponsor Draft Pick ditampilkan!');
      }
    } else {
      await api('/api/draft', 'PATCH', { showSponsorStrip: false });
      toast('Bar Sponsor Draft Pick disembunyikan');
    }
  }

  document.getElementById('btnToggleDraftMain').onclick = () => {
    if (appState) api('/api/visibility', 'POST', { draft: !(appState.draft?.visible !== false) });
  };
  document.getElementById('btnToggleDraftSponsor').onclick = () => toggleDraftSponsorVisibility();
  document.getElementById('btnDraftSwapFirstPick').onclick = async () => {
    if (!appState) return;
    const cur = appState.draft?.firstPickSide === 'B' ? 'B' : 'A';
    const next = cur === 'A' ? 'B' : 'A';
    await api('/api/draft', 'PATCH', { firstPickSide: next });
    toast(`1st Pick → ${next === 'A' ? 'BLUE SIDE' : 'RED SIDE'}`);
  };
  document.getElementById('btnDraftUndo').onclick = async () => {
    draftSwapSource = null;
    draftReviseTarget = null;
    const res = await api('/api/draft/undo', 'POST', {});
    const u = res.undoneStep;
    if (u) {
      toast(`Undo: ${u.side === 'A' ? 'BLUE' : 'RED'} ${u.type.toUpperCase()} #${u.index + 1} dibatalkan`);
    }
  };
  document.getElementById('btnDraftSkipBan').onclick = async () => {
    draftSwapSource = null;
    draftReviseTarget = null;
    const res = await api('/api/draft/skip-ban', 'POST', {});
    const s = res.skippedStep;
    if (s) {
      toast(`${s.side === 'A' ? 'BLUE' : 'RED'} BAN #${s.index + 1} ditandai NO BAN`);
    }
  };
  document.getElementById('btnDraftFinalize').onclick = async () => {
    if (!appState) return;
    draftSwapSource = null;
    draftReviseTarget = null;
    const isDone = appState.draft?.phase === 'done';
    await api('/api/draft/finalize', 'POST', { reopen: isDone });
    toast(isDone ? 'Fase Adjustment dibuka kembali (Revisi & Tukar Hero aktif)' : 'Draft dikunci (READY)!');
  };
  document.getElementById('btnCancelDraftRevise').onclick = () => {
    draftReviseTarget = null;
    renderDraftTab();
    renderDraftHeroGrid(true);
  };
  document.getElementById('btnReviseToNoBan').onclick = async () => {
    if (!draftReviseTarget || draftReviseTarget.type !== 'ban') return;
    const target = { ...draftReviseTarget };
    const res = await api('/api/draft/revise', 'POST', { ...target, skip: true });
    draftReviseTarget = null;
    renderDraftTab();
    renderDraftHeroGrid(true);
    if (res.changed && res.revision) {
      const sLbl = res.revision.side === 'B' ? 'RED' : 'BLUE';
      toast(`Revisi: ${sLbl} BAN #${res.revision.index + 1} (${res.revision.from} → NO BAN)`);
    }
  };
  document.getElementById('btnClearDraftRevLog').onclick = async () => {
    await api('/api/draft', 'PATCH', { revisionLog: [] });
    toast('Riwayat revisi dibersihkan');
  };
  document.getElementById('btnDraftReset').onclick = async () => {
    if (
      !(await obsConfirm({
        title: 'Reset Draft Pick & Ban',
        message: 'Kosongkan semua slot Pick & Ban untuk memulai game baru? (Nama pemain / IGN tetap dipertahankan)',
        confirmLabel: 'Reset Draft',
        danger: true
      }))
    ) {
      return;
    }
    draftSwapSource = null;
    draftReviseTarget = null;
    await api('/api/draft/reset', 'POST', { keepPlayers: true });
    toast('Draft Pick & Ban direset!');
  };
  document.getElementById('btnDraftNextFearlessGame').onclick = async () => {
    if (
      !(await obsConfirm({
        title: 'Fearless Draft — Game Berikutnya',
        message: 'Simpan semua hero yang di-PICK pada game ini ke daftar Global Ban, lalu reset papan Draft untuk game berikutnya?',
        confirmLabel: 'Simpan & Game Berikutnya'
      }))
    ) {
      return;
    }
    draftSwapSource = null;
    draftReviseTarget = null;
    await api('/api/draft/reset', 'POST', { keepPlayers: true, archiveToGlobalBans: true });
    toast('Hero Pick disimpan ke Fearless Global Ban & papan Draft direset!');
  };
  document.getElementById('btnDraftClearGlobalBans').onclick = async () => {
    if (
      !(await obsConfirm({
        title: 'Kosongkan Global Ban',
        message: 'Hapus seluruh daftar hero terkunci Fearless Global Ban (biasanya saat mulai match seri baru)?',
        confirmLabel: 'Kosongkan',
        danger: true
      }))
    ) {
      return;
    }
    await api('/api/draft', 'PATCH', { globalBannedHeroes: [] });
    toast('Daftar Fearless Global Ban dikosongkan');
  };
  document.getElementById('btnCancelDraftSwap').onclick = () => {
    draftSwapSource = null;
    renderDraftTab();
  };

  document.getElementById('draftStrictRules').addEventListener('change', async (e) => {
    const wantStrict = e.target.checked;
    if (!wantStrict) {
      const ok = await obsConfirm({
        title: 'Matikan Mode Ketat Turnamen?',
        message:
          'Di Mode Bebas, validasi urutan giliran resmi & kunci duplikat hero dimatikan (khusus kondisi darurat / koreksi manual). Lanjutkan?',
        confirmLabel: 'Buka Mode Bebas'
      });
      if (!ok) {
        e.target.checked = true;
        return;
      }
    }
    draftSwapSource = null;
    draftReviseTarget = null;
    await api('/api/draft', 'PATCH', { strictRules: wantStrict });
    toast(wantStrict ? 'Mode Ketat Resmi AKTIF (urutan & anti-duplikat terkunci)' : 'Mode Bebas (Manual) diaktifkan');
  });
  document.getElementById('draftPhaseSelect').addEventListener('change', (e) => {
    const phase = e.target.value;
    const patch = { phase };
    if (phase === 'adjust' || phase === 'done' || phase === 'idle') {
      patch.activeSide = phase === 'adjust' ? 'both' : '';
      patch.activeType = '';
      patch.activeIndex = -1;
    }
    api('/api/draft', 'PATCH', patch);
  });
  document.getElementById('draftModeSelect').addEventListener('change', (e) => {
    api('/api/draft', 'PATCH', { mode: e.target.value });
  });
  document.getElementById('draftAccentStyle').addEventListener('change', (e) => {
    api('/api/draft', 'PATCH', { accentStyle: e.target.value });
  });
  document.getElementById('draftHeroMotionSelect').addEventListener('change', (e) => {
    api('/api/draft', 'PATCH', { heroMotion: e.target.value });
    toast(`Animasi Hero Pick → ${e.target.options[e.target.selectedIndex].text}`);
  });
  document.getElementById('draftAutoAdvance').addEventListener('change', (e) => {
    api('/api/draft', 'PATCH', { autoAdvance: e.target.checked });
  });
  document.getElementById('draftAutoSkipOnTimeout').addEventListener('change', (e) => {
    api('/api/draft', 'PATCH', { autoSkipOnTimeout: e.target.checked });
  });
  document.getElementById('draftFearlessEnabled').addEventListener('change', (e) => {
    api('/api/draft', 'PATCH', { fearlessEnabled: e.target.checked });
    toast(e.target.checked ? 'Fearless Draft (Global Ban) diaktifkan' : 'Fearless Draft dimatikan');
  });
  document.getElementById('draftSubtitleInput').addEventListener('change', (e) => {
    api('/api/draft', 'PATCH', { subtitle: e.target.value.trim() });
  });
  document.getElementById('draftPhaseLabelInput').addEventListener('change', (e) => {
    api('/api/draft', 'PATCH', { phaseLabel: e.target.value.trim() });
  });
  document.getElementById('draftShowPlayerNames').addEventListener('change', (e) => {
    api('/api/draft', 'PATCH', { showPlayerNames: e.target.checked });
  });
  document.getElementById('draftShowHeroNames').addEventListener('change', (e) => {
    api('/api/draft', 'PATCH', { showHeroNames: e.target.checked });
  });
  document.getElementById('draftShowSponsorStrip').addEventListener('change', (e) => {
    toggleDraftSponsorVisibility(e.target.checked);
  });
  document.getElementById('draftTransparentBg').addEventListener('change', (e) => {
    api('/api/draft', 'PATCH', { transparentBg: e.target.checked });
  });

  // Draft timer buttons
  document.body.addEventListener('click', async (e) => {
    const dtAct = e.target.closest('[data-draft-timer-action]');
    if (dtAct) {
      await api('/api/draft/timer', 'POST', { action: dtAct.dataset.draftTimerAction });
      return;
    }
    const dtSet = e.target.closest('[data-draft-timer-set]');
    if (dtSet) {
      const sec = Number(dtSet.dataset.draftTimerSet) || 45;
      await api('/api/draft/timer', 'POST', { action: 'set', seconds: sec });
      toast(`Timer Draft diset ke ${sec} detik`);
    }
  });

  // Interactive Draft Board clicks (select slot, clear slot, swap hero) & IGN edits
  const handleDraftBoardClick = async (e) => {
    if (e.target.closest('.draft-ign-input')) return;
    const strict = appState?.draft?.strictRules !== false;
    const revBtn = e.target.closest('[data-draft-revise-side]');
    if (revBtn) {
      e.stopPropagation();
      const side = revBtn.dataset.draftReviseSide;
      const type = revBtn.dataset.draftReviseType;
      const idx = Number(revBtn.dataset.draftReviseIndex);
      draftSwapSource = null;
      if (
        draftReviseTarget &&
        draftReviseTarget.side === side &&
        draftReviseTarget.type === type &&
        draftReviseTarget.index === idx
      ) {
        draftReviseTarget = null;
      } else {
        draftReviseTarget = { side, type, index: idx };
        const searchEl = document.getElementById('draftHeroSearch');
        if (searchEl) {
          searchEl.value = '';
          searchEl.focus();
        }
      }
      renderDraftTab();
      renderDraftHeroGrid(true);
      return;
    }
    const clearBtn = e.target.closest('[data-draft-clear-side]');
    if (clearBtn) {
      e.stopPropagation();
      draftSwapSource = null;
      await api('/api/draft/slot', 'POST', {
        side: clearBtn.dataset.draftClearSide,
        type: clearBtn.dataset.draftClearType,
        index: Number(clearBtn.dataset.draftClearIndex),
        clear: true
      });
      return;
    }
    const swapBtn = e.target.closest('[data-draft-swap-side]');
    if (swapBtn) {
      e.stopPropagation();
      const side = swapBtn.dataset.draftSwapSide;
      const idx = Number(swapBtn.dataset.draftSwapIndex);
      if (draftSwapSource && draftSwapSource.side === side && draftSwapSource.index !== idx) {
        await api('/api/draft/swap-slots', 'POST', {
          side,
          fromIndex: draftSwapSource.index,
          toIndex: idx
        });
        draftSwapSource = null;
        toast('Hero berhasil ditukar antar pemain!');
      } else if (draftSwapSource && draftSwapSource.side === side && draftSwapSource.index === idx) {
        draftSwapSource = null;
        renderDraftTab();
      } else {
        draftSwapSource = { side, index: idx };
        renderDraftTab();
      }
      return;
    }
    const targetEl = e.target.closest('[data-draft-target-side]');
    if (targetEl) {
      const side = targetEl.dataset.draftTargetSide;
      const type = targetEl.dataset.draftTargetType;
      const idx = Number(targetEl.dataset.draftTargetIndex);
      if (draftSwapSource && type === 'pick' && draftSwapSource.side === side) {
        if (draftSwapSource.index !== idx) {
          await api('/api/draft/swap-slots', 'POST', {
            side,
            fromIndex: draftSwapSource.index,
            toIndex: idx
          });
          toast('Hero berhasil ditukar antar pemain!');
        }
        draftSwapSource = null;
        renderDraftTab();
        return;
      }
      if (strict) {
        const d = appState?.draft || {};
        const isCurrent = d.activeSide === side && d.activeType === type && Number(d.activeIndex) === idx;
        if (!isCurrent) {
          if (d.phase === 'adjust') {
            toast('Fase Adjustment: gunakan tombol ⇄ untuk tukar hero, atau klik Kunci Draft.', true);
          } else if (d.phase === 'done') {
            toast('Draft sudah terkunci (READY).', true);
          } else {
            const sLbl = d.activeSide === 'B' ? 'RED SIDE' : 'BLUE SIDE';
            toast(
              `Mode Ketat: urutan sekarang adalah ${sLbl} ${(d.activeType || '').toUpperCase()} #${Number(d.activeIndex) + 1} (gunakan ↩ Undo untuk mundur).`,
              true
            );
          }
        }
        return;
      }
      draftSwapSource = null;
      await api('/api/draft', 'PATCH', {
        activeSide: side,
        activeType: type,
        activeIndex: idx,
        phase: type
      });
    }
  };
  const handleDraftIgnChange = async (e) => {
    const inp = e.target.closest('[data-draft-ign-side]');
    if (!inp) return;
    await api('/api/draft/slot', 'POST', {
      side: inp.dataset.draftIgnSide,
      type: 'pick',
      index: Number(inp.dataset.draftIgnIndex),
      playerName: inp.value.trim()
    });
  };
  const draftBoardBlue = document.getElementById('draftBoardBlue');
  const draftBoardRed = document.getElementById('draftBoardRed');
  draftBoardBlue.addEventListener('click', handleDraftBoardClick);
  draftBoardRed.addEventListener('click', handleDraftBoardClick);
  draftBoardBlue.addEventListener('change', handleDraftIgnChange);
  draftBoardRed.addEventListener('change', handleDraftIgnChange);

  // External Hero API Picker interactions
  document.getElementById('btnSyncHeroApi').onclick = () => loadHeroCatalog(true);
  document.getElementById('draftHideUsedHeroes').addEventListener('change', () => renderDraftHeroGrid(true));
  document.getElementById('btnClearHeroSearch').onclick = () => {
    const inp = document.getElementById('draftHeroSearch');
    inp.value = '';
    renderDraftHeroGrid(true);
    inp.focus();
  };
  document.getElementById('draftHeroSearch').addEventListener('input', () => renderDraftHeroGrid(true));
  document.getElementById('draftHeroSearch').addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const filtered = getFilteredHeroes();
    if (filtered.length === 0) return;
    const usedMap = getDraftUsedHeroMap();
    const strict = appState?.draft?.strictRules !== false;
    const isRevising = Boolean(draftReviseTarget);
    let revCurName = '';
    if (isRevising) {
      const arr = draftReviseTarget.type === 'ban'
        ? (draftReviseTarget.side === 'B' ? appState.draft.bansB : appState.draft.bansA)
        : (draftReviseTarget.side === 'B' ? appState.draft.picksB : appState.draft.picksA);
      revCurName = String(arr?.[draftReviseTarget.index]?.heroName || '').toLowerCase();
    }
    const available = filtered.find((h) => {
      const k = String(h.name || '').toLowerCase();
      return (isRevising && revCurName && k === revCurName) || !usedMap.has(k);
    });
    if (strict || isRevising) {
      if (!available) {
        const first = filtered[0];
        const info = usedMap.get(String(first.name || '').toLowerCase());
        toast(`Hero ${first.name} ${info?.reason || 'sudah terpakai'}!`, true);
        return;
      }
      await assignHeroToActiveSlot(available);
    } else {
      await assignHeroToActiveSlot(available || filtered[0]);
    }
  });
  document.getElementById('draftRoleFilterChips').addEventListener('click', (e) => {
    const ch = e.target.closest('[data-hero-role]');
    if (!ch) return;
    draftHeroRoleFilter = ch.dataset.heroRole || 'all';
    document.querySelectorAll('#draftRoleFilterChips .chip').forEach((b) => {
      b.classList.toggle('selected', b === ch);
    });
    renderDraftHeroGrid(true);
  });
  document.getElementById('draftHeroGrid').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-pick-hero-id]');
    if (!btn) return;
    const heroObj = (heroCatalogData.heroes || []).find((h) => String(h.id) === String(btn.dataset.pickHeroId));
    if (heroObj) {
      await assignHeroToActiveSlot(heroObj);
    }
  });
  document.getElementById('btnApplyCustomHeroApi').onclick = async () => {
    const customApiUrl = document.getElementById('draftCustomHeroApiUrl').value.trim();
    const statusEl = document.getElementById('draftHeroApiStatus');
    if (statusEl) statusEl.textContent = 'Menyinkronkan Custom API...';
    const res = await api('/api/heroes/sync', 'POST', { customApiUrl });
    heroCatalogData = res || { heroes: [] };
    renderDraftHeroGrid(true);
    toast(`Hero API diperbarui (${heroCatalogData.heroes?.length || 0} hero — ${heroCatalogData.source || 'API'})`);
  };
  document.getElementById('btnResetCustomHeroApi').onclick = async () => {
    document.getElementById('draftCustomHeroApiUrl').value = '';
    const res = await api('/api/heroes/sync', 'POST', { customApiUrl: '' });
    heroCatalogData = res || { heroes: [] };
    renderDraftHeroGrid(true);
    toast(`Kembali ke Hero API Default (${heroCatalogData.heroes?.length || 0} hero)`);
  };

  // Graphics tab: MLBB In-Game HUD & Telemetry API (Optional Draft Pick Extension)
  document.getElementById('hudEnabledToggle').addEventListener('change', async (e) => {
    await api('/api/ingame-hud', 'PATCH', { enabled: e.target.checked });
    toast(e.target.checked ? 'HUD Gameplay MLBB diaktifkan di /overlay/ingame!' : 'HUD Gameplay MLBB dimatikan (kembali ke Klasik)');
  });
  document.getElementById('hudLayoutMode').addEventListener('change', (e) => {
    api('/api/ingame-hud', 'PATCH', { layoutMode: e.target.value, enabled: e.target.value !== 'classic' });
  });
  document.getElementById('hudAccentStyle').addEventListener('change', (e) => {
    api('/api/ingame-hud', 'PATCH', { accentStyle: e.target.value });
  });
  document.getElementById('hudLogoLayout').addEventListener('change', (e) => {
    api('/api/ingame-hud', 'PATCH', { logoLayout: e.target.value });
  });

  // Detailed 42-Zone Per-Part Pro HUD Color Customization & Preset Manager
  const makeHudPalette = (ov = {}) => ({
    useGradient: false,
    gradientAngle: 120,
    slashOpacity: 18,
    accent: '#e5192d',
    accent2: '#f97316',
    accentBottom: '#e5192d',
    onAccent: '#ffffff',
    sideBlueAccent: '#e5192d',
    sideRedAccent: '#e5192d',
    sideBlueBottom: '#e5192d',
    sideRedBottom: '#e5192d',
    logoBg: '#070709',
    frameBorder: '#2a2c32',
    centerBg: '#070709',
    clockBg: '#e5192d',
    clockText: '#ffffff',
    telemetryBg: '#070709',
    goldText: '#ffffff',
    telemetryLabel: '#b8b8be',
    telemetryIcon: '#ffffff',
    wingBgTop: '#0d0e11',
    wingBgBottom: '#090a0c',
    slashColor: '#e5192d',
    teamNameColor: '#ffffff',
    killBg: '#141518',
    killText: '#ffffff',
    pipActive: '#ffffff',
    pipInactive: '#3a3b40',
    seasonBg: '#e5192d',
    seasonText: '#ffffff',
    stageBg: '#070709',
    dayText: '#b8b8be',
    stageText: '#ffffff',
    sponsorBg: '#070709',
    goldLeadBg: '#08090b',
    goldLeadText: '#ffffff',
    goldLeadValBg: '#e5192d',
    goldLeadValText: '#ffffff',
    metaBg: '#08090b',
    metaText: '#ffffff',
    liveDotColor: '#e5192d',
    casterTagBg: '#e5192d',
    casterTagText: '#ffffff',
    casterNameBg: '#08090b',
    casterNameText: '#ffffff',
    bgDeep: '#070709',
    bgSub: '#08090b',
    text: '#ffffff',
    muted: '#b8b8be',
    ...ov
  });
  const HUD_PRESET_PALETTES = {
    crimson: makeHudPalette(),
    gold: makeHudPalette({
      useGradient: true,
      accent: '#d97706',
      accent2: '#facc15',
      accentBottom: '#d97706',
      onAccent: '#111111',
      sideBlueAccent: '#d97706',
      sideRedAccent: '#d97706',
      sideBlueBottom: '#d97706',
      sideRedBottom: '#d97706',
      clockBg: '#d97706',
      clockText: '#111111',
      seasonBg: '#d97706',
      seasonText: '#111111',
      goldLeadValBg: '#d97706',
      goldLeadValText: '#111111',
      liveDotColor: '#facc15',
      casterTagBg: '#d97706',
      casterTagText: '#111111',
      wingBgTop: '#0e0d0b',
      wingBgBottom: '#090807',
      slashColor: '#f59e0b',
      frameBorder: '#3f341c',
      telemetryLabel: '#c5bfb0',
      dayText: '#c5bfb0',
      muted: '#c5bfb0',
      pipInactive: '#3c3a35'
    }),
    blueRed: makeHudPalette({
      accent: '#64748b',
      accentBottom: '#facc15',
      sideBlueAccent: '#0ea5e9',
      sideBlueBottom: '#0ea5e9',
      sideRedAccent: '#e11d48',
      sideRedBottom: '#e11d48',
      clockBg: '#e11d48',
      seasonBg: '#0ea5e9',
      goldLeadValBg: '#0ea5e9',
      casterTagBg: '#e11d48',
      liveDotColor: '#ef4444',
      frameBorder: '#334155',
      wingBgTop: '#0f172a',
      wingBgBottom: '#090d16',
      logoBg: '#090d16',
      centerBg: '#090d16',
      telemetryBg: '#090d16',
      stageBg: '#090d16',
      sponsorBg: '#090d16',
      bgDeep: '#090d16'
    })
  };
  let hudColorTimer = null;
  let hudColorPending = {};
  const queueHudColorPatch = (patch) => {
    hudColorPending = { ...hudColorPending, ...patch };
    clearTimeout(hudColorTimer);
    hudColorTimer = setTimeout(() => {
      const send = hudColorPending;
      hudColorPending = {};
      api('/api/ingame-hud', 'PATCH', { accentStyle: 'custom', customColors: send });
    }, 80);
  };
  document.querySelectorAll('[data-hud-color]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const key = inp.dataset.hudColor;
      const hexEl = document.querySelector(`[data-hud-hex="${key}"]`);
      if (hexEl) hexEl.textContent = inp.value;
      queueHudColorPatch({ [key]: inp.value });
    });
  });
  document.getElementById('hudColUseGradient').addEventListener('change', (e) => {
    api('/api/ingame-hud', 'PATCH', { accentStyle: 'custom', customColors: { useGradient: e.target.checked } });
  });
  document.getElementById('hudColGradientAngle').addEventListener('input', (e) => {
    const lbl = document.getElementById('hudColAngleVal');
    if (lbl) lbl.textContent = `${e.target.value}°`;
    queueHudColorPatch({ gradientAngle: Number(e.target.value) });
  });
  document.getElementById('hudColSlashOpacity').addEventListener('input', (e) => {
    const lbl = document.getElementById('hudColSlashVal');
    if (lbl) lbl.textContent = `${e.target.value}%`;
    queueHudColorPatch({ slashOpacity: Number(e.target.value) });
  });
  document.getElementById('btnHudCopyCrimson').onclick = async () => {
    await api('/api/ingame-hud', 'PATCH', { accentStyle: 'custom', customColors: HUD_PRESET_PALETTES.crimson });
    toast('Palet dasar disalin dari Pro Crimson');
  };
  document.getElementById('btnHudCopyGold').onclick = async () => {
    await api('/api/ingame-hud', 'PATCH', { accentStyle: 'custom', customColors: HUD_PRESET_PALETTES.gold });
    toast('Palet dasar disalin dari Championship Gold');
  };
  document.getElementById('btnHudCopyBlueRed').onclick = async () => {
    await api('/api/ingame-hud', 'PATCH', { accentStyle: 'custom', customColors: HUD_PRESET_PALETTES.blueRed });
    toast('Palet Blue vs Red diterapkan ke mode Kustom');
  };
  document.getElementById('btnHudCopyTheme').onclick = async () => {
    const tc = appState?.activeProfile?.colors || {};
    const acc = /^#[0-9a-fA-F]{6}$/.test(tc.brAccent || '') ? tc.brAccent : '#06b6d4';
    const acc2 = /^#[0-9a-fA-F]{6}$/.test(tc.brAccent2 || '') ? tc.brAccent2 : acc;
    await api('/api/ingame-hud', 'PATCH', {
      accentStyle: 'custom',
      customColors: makeHudPalette({
        useGradient: (tc.accentMode || 'solid') !== 'solid',
        gradientAngle: Number(tc.gradientAngle) || 120,
        accent: acc,
        accent2: acc2,
        accentBottom: acc,
        sideBlueAccent: acc,
        sideRedAccent: acc,
        sideBlueBottom: acc,
        sideRedBottom: acc,
        clockBg: acc,
        seasonBg: acc,
        goldLeadValBg: acc,
        liveDotColor: acc,
        casterTagBg: acc,
        slashColor: acc
      })
    });
    toast('Palet dasar disalin dari Tema Profil aktif');
  };
  document.getElementById('btnHudResetColors').onclick = async () => {
    await api('/api/ingame-hud', 'PATCH', { accentStyle: 'custom', customColors: HUD_PRESET_PALETTES.crimson });
    toast('Warna kustom Pro HUD direset ke default Crimson & Obsidian');
  };

  // Saved Color Preset CRUD
  document.getElementById('btnHudSavePreset').onclick = async () => {
    const inp = document.getElementById('hudPresetNameInput');
    const name = String(inp?.value || '').trim();
    if (!name) {
      toast('Masukkan nama preset terlebih dahulu');
      inp?.focus();
      return;
    }
    const res = await api('/api/ingame-hud/color-presets', 'POST', { name });
    if (res && inp) inp.value = '';
    if (res) toast(`Preset warna "${name}" disimpan!`);
  };
  document.getElementById('btnHudUpdatePreset').onclick = async () => {
    const id = appState?.ingameHud?.activeColorPresetId || '';
    const preset = (appState?.ingameHud?.colorPresets || []).find((p) => p.id === id);
    if (!id || !preset) return;
    const res = await api(`/api/ingame-hud/color-presets/${id}`, 'PATCH', { useCurrent: true });
    if (res) toast(`Preset "${preset.name}" diperbarui dengan warna saat ini`);
  };
  document.getElementById('hudColorPresetList').addEventListener('click', async (e) => {
    const applyBtn = e.target.closest('[data-hud-preset-apply]');
    if (applyBtn) {
      const id = applyBtn.dataset.hudPresetApply;
      const res = await api(`/api/ingame-hud/color-presets/${id}/apply`, 'POST', {});
      if (res) toast(`Preset "${applyBtn.textContent.trim()}" diterapkan`);
      return;
    }
    const renBtn = e.target.closest('[data-hud-preset-rename]');
    if (renBtn) {
      const id = renBtn.dataset.hudPresetRename;
      const cur = (appState?.ingameHud?.colorPresets || []).find((p) => p.id === id);
      if (!cur) return;
      const next = await obsPrompt({
        title: 'Ganti Nama Preset Warna',
        label: 'Nama Preset',
        defaultValue: cur.name,
        confirmLabel: 'Simpan'
      });
      if (next && next.trim()) {
        await api(`/api/ingame-hud/color-presets/${id}`, 'PATCH', { name: next.trim() });
        toast('Nama preset diperbarui');
      }
      return;
    }
    const delBtn = e.target.closest('[data-hud-preset-del]');
    if (delBtn) {
      const id = delBtn.dataset.hudPresetDel;
      const cur = (appState?.ingameHud?.colorPresets || []).find((p) => p.id === id);
      if (!cur) return;
      const ok = await obsConfirm({
        title: 'Hapus Preset Warna',
        message: `Hapus preset "${cur.name}" dari daftar? Warna aktif saat ini tetap aman.`,
        confirmLabel: 'Hapus',
        danger: true
      });
      if (ok) {
        await api(`/api/ingame-hud/color-presets/${id}`, 'DELETE');
        toast(`Preset "${cur.name}" dihapus`);
      }
    }
  });

  document.getElementById('hudShowGoldDiffBar').addEventListener('change', (e) => {
    api('/api/ingame-hud', 'PATCH', { showGoldDiffBar: e.target.checked });
  });
  document.getElementById('hudShowObjectiveTimers').addEventListener('change', (e) => {
    api('/api/ingame-hud', 'PATCH', { showObjectiveTimers: e.target.checked });
  });
  document.getElementById('hudShowEventPopups').addEventListener('change', (e) => {
    api('/api/ingame-hud', 'PATCH', { showEventPopups: e.target.checked });
  });
  document.getElementById('hudAutoDetectEvents').addEventListener('change', (e) => {
    api('/api/ingame-hud', 'PATCH', { autoDetectEvents: e.target.checked });
  });
  document.getElementById('hudSideHeroesEnabled').addEventListener('change', (e) => {
    api('/api/ingame-hud', 'PATCH', { sideHeroesEnabled: e.target.checked });
  });
  document.getElementById('hudSideHeroesMode').addEventListener('change', (e) => {
    api('/api/ingame-hud', 'PATCH', { sideHeroesMode: e.target.value });
  });
  document.getElementById('hudSideHeroesShowKda').addEventListener('change', (e) => {
    api('/api/ingame-hud', 'PATCH', { sideHeroesShowKda: e.target.checked });
  });
  const flankRangeEl = document.getElementById('hudSideHeroesTopPx');
  if (flankRangeEl) {
    flankRangeEl.addEventListener('input', (e) => {
      const lbl = document.getElementById('hudSideHeroesTopVal');
      if (lbl) lbl.textContent = e.target.value;
    });
    flankRangeEl.addEventListener('change', (e) => {
      api('/api/ingame-hud', 'PATCH', { sideHeroesTopPx: Number(e.target.value) });
    });
  }
  const resetHudStatsWithConfirm = async () => {
    if (
      !(await obsConfirm({
        title: 'Reset Statistik Gameplay MLBB',
        message: 'Reset Kill, Gold, Turret, Turtle/Lord, dan Match Clock kembali ke 0 untuk Game baru?',
        confirmLabel: 'Reset Stat',
        danger: true
      }))
    ) {
      return;
    }
    try {
      await api('/api/ingame-hud/reset', 'POST', {});
      if (ocrController) ocrController.resetSyncCache();
      clearOcrDiagState();
      toast('Statistik Gameplay MLBB direset ke 0!');
    } catch (err) {
      toast(err?.message || 'Gagal mereset statistik gameplay', true);
    }
  };
  document.getElementById('btnHudResetStats').onclick = resetHudStatsWithConfirm;
  document.getElementById('btnHudClockSet').onclick = async () => {
    const raw = document.getElementById('hudClockSetInput').value.trim();
    const m = raw.match(/^(\d{1,2})[:.](\d{2})$/);
    const secs = m ? Number(m[1]) * 60 + Number(m[2]) : Number(raw);
    if (!Number.isFinite(secs) || secs < 0) {
      toast('Format jam tidak valid (contoh: 12:30 atau 750)', true);
      return;
    }
    await api('/api/ingame-hud/timer', 'POST', { action: 'set', seconds: Math.round(secs) });
    toast(`Match Clock diatur ke ${formatHudMMSS(secs)}`);
  };
  document.getElementById('btnHudTogglePause').onclick = async () => {
    const nextPaused = !Boolean(appState?.ingameHud?.paused);
    await api('/api/ingame-hud', 'PATCH', { paused: nextPaused });
    toast(nextPaused ? 'Technical Pause aktif' : 'Match dilanjutkan');
  };
  document.getElementById('btnHudHidePopup').onclick = () => {
    api('/api/ingame-hud/event', 'POST', { action: 'hide' });
  };
  document.getElementById('btnCopyHudWebhookUrl').onclick = () => {
    copyText(document.getElementById('hudWebhookUrlCode').textContent, 'URL Telemetry API');
  };
  document.getElementById('btnSaveHudApiKey').onclick = async () => {
    await api('/api/ingame-hud', 'PATCH', { telemetryApiKey: document.getElementById('hudTelemetryApiKey').value.trim() });
    toast('HUD API Key disimpan!');
  };
  document.getElementById('btnTestHudTelemetry').onclick = async () => {
    await api('/api/ingame-hud', 'PATCH', { enabled: true });
    await api('/api/ingame-hud/telemetry', 'POST', {
      source: 'manual',
      gameTimeSec: 754,
      killsA: 12,
      killsB: 8,
      goldA: 42300,
      goldB: 38900,
      turretsA: 5,
      turretsB: 2,
      turtlesA: 2,
      turtlesB: 1,
      lordsA: 1,
      lordsB: 0
    });
    toast('Payload demo MLBB Gameplay dikirim ke /overlay/ingame!');
  };

  // Delegated HUD delta steppers, timers & 1-click gameplay events
  document.body.addEventListener('click', async (e) => {
    const deltaBtn = e.target.closest('[data-hud-delta-field]');
    if (deltaBtn) {
      const field = deltaBtn.dataset.hudDeltaField;
      const val = Number(deltaBtn.dataset.hudDeltaVal) || 0;
      await api('/api/ingame-hud/telemetry', 'POST', { source: 'manual', delta: { [field]: val } });
      return;
    }
    const timerBtn = e.target.closest('[data-hud-timer]');
    if (timerBtn) {
      await api('/api/ingame-hud/timer', 'POST', { action: timerBtn.dataset.hudTimer });
      return;
    }
    const evtBtn = e.target.closest('[data-hud-event]');
    if (evtBtn) {
      const type = evtBtn.dataset.hudEvent;
      const side = evtBtn.dataset.hudSide || 'A';
      const slotSel = document.getElementById(side === 'B' ? 'hudEventPlayerB' : 'hudEventPlayerA');
      const slotIndex = slotSel && slotSel.value !== '' ? Number(slotSel.value) : undefined;
      if (!appState?.ingameHud?.enabled) {
        await api('/api/ingame-hud', 'PATCH', { enabled: true });
      }
      await api('/api/ingame-hud/event', 'POST', { type, side, slotIndex });
      toast(`Event ${type.toUpperCase()} ditayangkan di OBS!`);
    }
  });

  // Browser Spectator Auto-Read OCR Controller & ROI Calibrator
  const ocrCanvas = document.getElementById('ocrCalibCanvas');
  const ocrStatusBadge = document.getElementById('ocrStatusBadge');
  const ocrReadingsGrid = document.getElementById('ocrReadingsGrid');
  const ocrDiagAlert = document.getElementById('ocrDiagAlert');
  const ocrDiagText = document.getElementById('ocrDiagText');
  const btnOcrDiagForce = document.getElementById('btnOcrDiagForce');
  const btnOcrDiagReset = document.getElementById('btnOcrDiagReset');
  const btnOcrDiagClose = document.getElementById('btnOcrDiagClose');
  const ocrInsecureWarn = document.getElementById('ocrInsecureWarn');
  const OCR_FIELD_LABELS = {
    lordsA: 'Lord Biru',
    turretsA: 'Turret Biru',
    goldA: 'Gold Biru',
    killsA: 'Kill Biru',
    gameTimeSec: 'Timer Match',
    killsB: 'Kill Merah',
    goldB: 'Gold Merah',
    turretsB: 'Turret Merah',
    lordsB: 'Lord Merah',
    turtlesA: 'Turtle Biru',
    turtlesB: 'Turtle Merah'
  };
  let ocrDismissedSig = '';
  if (ocrInsecureWarn) {
    const blocked = !window.isSecureContext || !navigator.mediaDevices;
    ocrInsecureWarn.classList.toggle('is-hidden', !blocked);
  }
  const showOcrDiag = (msg = '', { showActions = false, signature = '' } = {}) => {
    if (!ocrDiagAlert) return;
    if (msg && signature && signature === ocrDismissedSig) return;
    if (ocrDiagText) {
      ocrDiagText.textContent = msg;
    } else {
      ocrDiagAlert.textContent = msg;
    }
    if (btnOcrDiagForce) btnOcrDiagForce.classList.toggle('is-hidden', !msg || !showActions);
    if (btnOcrDiagReset) btnOcrDiagReset.classList.toggle('is-hidden', !msg || !showActions);
    ocrDiagAlert.classList.toggle('is-hidden', !msg);
  };
  function clearOcrDiagState() {
    ocrDismissedSig = '';
    showOcrDiag('');
  }
  if (btnOcrDiagClose) {
    btnOcrDiagClose.onclick = () => {
      ocrDismissedSig = ocrDiagAlert?.dataset?.sig || 'manual-dismiss';
      showOcrDiag('');
    };
  }
  if (btnOcrDiagReset) btnOcrDiagReset.onclick = resetHudStatsWithConfirm;
  const btnOcrResetStats = document.getElementById('btnOcrResetStats');
  if (btnOcrResetStats) btnOcrResetStats.onclick = resetHudStatsWithConfirm;
  const jumpBtn = document.getElementById('btnJumpToOcr');
  if (jumpBtn) {
    jumpBtn.onclick = () => {
      const acc = document.getElementById('hudOcrAccordion');
      if (acc) {
        acc.open = true;
        acc.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
  }

  const ocrCanvasWrap = document.getElementById('ocrCanvasWrap');
  const ocrSelFieldSelect = document.getElementById('ocrSelFieldSelect');
  const ocrBoxX = document.getElementById('ocrBoxX');
  const ocrBoxY = document.getElementById('ocrBoxY');
  const ocrBoxW = document.getElementById('ocrBoxW');
  const ocrBoxH = document.getElementById('ocrBoxH');
  const btnOcrZoomTop = document.getElementById('btnOcrZoomTop');
  const btnOcrZoomFull = document.getElementById('btnOcrZoomFull');
  const syncOcrFineTuneInputs = (key, r) => {
    if (!r || !ocrController) return;
    const ref = ocrController.getRefSize();
    if (ocrSelFieldSelect && ocrSelFieldSelect.value !== key) {
      ocrSelFieldSelect.value = key;
    }
    if (ocrBoxX && document.activeElement !== ocrBoxX) ocrBoxX.value = String(Math.round(r.x * ref.w));
    if (ocrBoxY && document.activeElement !== ocrBoxY) ocrBoxY.value = String(Math.round(r.y * ref.h));
    if (ocrBoxW && document.activeElement !== ocrBoxW) ocrBoxW.value = String(Math.round(r.w * ref.w));
    if (ocrBoxH && document.activeElement !== ocrBoxH) ocrBoxH.value = String(Math.round(r.h * ref.h));
  };

  let ocrRejectSig = '';
  let ocrRejectStreak = 0;
  ocrController = new MlbbSpectatorOcrController({
    canvasEl: ocrCanvas,
    onSelectionChanged: syncOcrFineTuneInputs,
    onRegionsChanged: async (regions) => {
      ocrLocalEditLockUntil = Date.now() + 2500;
      try {
        await api('/api/ingame-hud', 'PATCH', { ocrRegions: regions });
      } catch (err) {
        toast(`Gagal menyimpan kotak ROI: ${err?.message || 'error'}`, true);
      }
    },
    onReading: (readings) => {
      if (!ocrReadingsGrid) return;
      ocrReadingsGrid.innerHTML = OCR_FIELD_DEFS.map((def) => {
        const r = readings[def.key] || {};
        const pct = Math.round((r.confidence || 0) * 100);
        const cls = r.value !== null && r.value !== undefined
          ? (pct >= 55 ? 'is-ok' : 'is-warn')
          : 'is-bad';
        const displayVal = r.value !== null && r.value !== undefined ? r.text : (r.text ? `?${r.text}` : '—');
        const thumb = r.previewUrl
          ? `<img class="ocr-bin-thumb" src="${r.previewUrl}" alt="${escapeHtml(def.label)}" />`
          : '';
        return `
          <div class="ocr-read-chip ${cls}" style="border-left:3px solid ${def.color};">
            <span class="muted" style="font-size:10px;">${escapeHtml(def.label)} (${pct}%)</span>
            ${thumb}
            <b>${escapeHtml(displayVal)}</b>
            <span class="ocr-read-reason">${escapeHtml(r.reason || 'Menunggu sumber')}</span>
          </div>`;
      }).join('');
    },
    onTelemetryReady: async (payload) => {
      try {
        const res = await api('/api/ingame-hud/telemetry', 'POST', payload);
        const rej = res?.telemetryMeta?.rejectedFields || [];
        if (rej.length > 0 && !payload.forceSync) {
          // Never nag operator with an orange box! If the live game genuinely switched/seeked
          // (same fields rejected 3 times in a row from steady HUD frames), silently force-sync them.
          const sig = rej.slice().sort().join(',');
          if (sig === ocrRejectSig) {
            ocrRejectStreak += 1;
          } else {
            ocrRejectSig = sig;
            ocrRejectStreak = 1;
          }
          if (ocrRejectStreak >= 3) {
            ocrRejectSig = '';
            ocrRejectStreak = 0;
            const resyncPayload = { source: 'browser-ocr', forceSync: true };
            for (const f of rej) {
              if (payload[f] !== undefined) resyncPayload[f] = payload[f];
            }
            if (Object.keys(resyncPayload).length > 2) {
              await api('/api/ingame-hud/telemetry', 'POST', resyncPayload);
            }
          } else if (ocrController?.lastSentValues) {
            // Re-offer steady rejected fields on next frames so a real game switch/seek auto-resyncs in ~1.3s
            for (const f of rej) {
              const ocrKey = f === 'gameTimeSec' ? 'clock' : f;
              delete ocrController.lastSentValues[ocrKey];
            }
          }
        } else {
          ocrRejectSig = '';
          ocrRejectStreak = 0;
          clearOcrDiagState();
        }
      } catch (err) {
        showOcrDiag(`⚠️ Gagal mengirim hasil OCR: ${err?.message || 'error jaringan'}`);
      }
    },
    onStatus: (info) => {
      if (ocrStatusBadge) {
        if (!info.connected) {
          ocrStatusBadge.textContent = 'Belum tersambung';
        } else if (info.hudDetected === false) {
          ocrStatusBadge.textContent = `⏸ NON-GAME / LOBBY (Tidak Sinkron) • ${info.sourceLabel}`;
        } else if (info.mediaMode === 'image-file') {
          ocrStatusBadge.textContent = `🧪 TES GAMBAR (${info.hudDetected ? 'HUD OK' : 'NON-HUD'}) • ${info.sourceLabel}`;
        } else {
          ocrStatusBadge.textContent = `${info.autoSync ? '🟢 SYNC AKTIF' : '🟡 PREVIEW'} • ${info.sourceLabel}`;
        }
      }
    }
  });
  ocrController.drawPreview();
  syncOcrFineTuneInputs(ocrController.selectedKey, ocrController.regions[ocrController.selectedKey]);

  const setZoomUi = (mode) => {
    ocrController.setZoomMode(mode);
    const zoomed = mode !== 'full';
    if (ocrCanvasWrap) ocrCanvasWrap.classList.toggle('is-zoomed', zoomed);
    if (btnOcrZoomTop) btnOcrZoomTop.classList.toggle('btn-primary', zoomed);
    if (btnOcrZoomFull) btnOcrZoomFull.classList.toggle('btn-primary', !zoomed);
  };
  if (btnOcrZoomTop) btnOcrZoomTop.onclick = () => setZoomUi('top-bar');
  if (btnOcrZoomFull) btnOcrZoomFull.onclick = () => setZoomUi('full');
  if (ocrSelFieldSelect) {
    ocrSelFieldSelect.addEventListener('change', (e) => {
      ocrController.selectRegion(e.target.value);
    });
  }
  const applyFineTuneInput = () => {
    const key = ocrSelFieldSelect?.value || ocrController.selectedKey;
    ocrLocalEditLockUntil = Date.now() + 2500;
    ocrController.setRegionBoxPx(
      key,
      {
        x: Number(ocrBoxX?.value),
        y: Number(ocrBoxY?.value),
        w: Number(ocrBoxW?.value),
        h: Number(ocrBoxH?.value)
      },
      true
    );
  };
  [ocrBoxX, ocrBoxY, ocrBoxW, ocrBoxH].forEach((inp) => {
    if (inp) inp.addEventListener('change', applyFineTuneInput);
  });
  if (ocrCanvas) {
    ocrCanvas.tabIndex = 0;
    ocrCanvas.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      const key = ocrController.selectedKey;
      const r = ocrController.regions[key];
      if (!r) return;
      const ref = ocrController.getRefSize();
      const step = e.shiftKey ? 5 : 1;
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      ocrLocalEditLockUntil = Date.now() + 2500;
      ocrController.setRegionBoxPx(
        key,
        {
          x: Math.round(r.x * ref.w) + dx,
          y: Math.round(r.y * ref.h) + dy
        },
        true
      );
    });
  }

  const populateOcrCameras = async () => {
    const devs = await ocrController.listVideoDevices();
    const opts = ['<option value="">Default Video Input</option>'].concat(
      devs.map((d, i) => `<option value="${escapeHtml(d.deviceId)}">${escapeHtml(d.label || `Video Device ${i + 1}`)}</option>`)
    );
    setSelectOptionsSafe('ocrCameraSelect', opts.join(''));
  };
  populateOcrCameras();

  const enableAutoSyncOnConnect = async () => {
    const tgl = document.getElementById('ocrAutoSyncToggle');
    if (tgl && !tgl.checked) {
      tgl.checked = true;
      ocrController.setAutoSync(true);
    }
    if (!appState?.ingameHud?.enabled) {
      await api('/api/ingame-hud', 'PATCH', { enabled: true });
    }
  };

  document.getElementById('btnOcrStartScreen').onclick = async () => {
    try {
      await ocrController.startScreenCapture();
      await enableAutoSyncOnConnect();
      clearOcrDiagState();
      toast('Capture Layar/Window terhubung & Auto-Sync OCR aktif!');
    } catch (err) {
      showOcrDiag(`⚠️ ${err.message || 'Gagal membuka tangkapan layar'}`);
      toast(err.message || 'Gagal membuka tangkapan layar', true);
    }
  };
  document.getElementById('btnOcrStartCam').onclick = async () => {
    try {
      const devId = document.getElementById('ocrCameraSelect').value;
      await ocrController.startCameraCapture(devId);
      await populateOcrCameras();
      await enableAutoSyncOnConnect();
      clearOcrDiagState();
      toast('Virtual Cam / Capture Card terhubung & Auto-Sync OCR aktif!');
    } catch (err) {
      showOcrDiag(`⚠️ ${err.message || 'Gagal membuka Virtual Cam / Capture Card'}`);
      toast(err.message || 'Gagal membuka Virtual Cam / Capture Card', true);
    }
  };
  const ocrFileInp = document.getElementById('ocrTestFileInput');
  document.getElementById('btnOcrLoadFile').onclick = () => ocrFileInp?.click();
  if (ocrFileInp) {
    ocrFileInp.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        if (file.type.startsWith('video/')) {
          await ocrController.startVideoFile(file);
          await enableAutoSyncOnConnect();
        } else {
          await ocrController.startImageFile(file);
        }
        clearOcrDiagState();
        toast(`File dimuat untuk uji/kalibrasi OCR: ${file.name}`);
      } catch (err) {
        showOcrDiag(`⚠️ ${err.message || 'Gagal memuat file'}`);
        toast(err.message || 'Gagal memuat file', true);
      } finally {
        ocrFileInp.value = '';
      }
    });
  }
  const pushOcrNow = () => {
    try {
      const cnt = ocrController.forcePushNow();
      clearOcrDiagState();
      toast(`⚡ ${cnt} angka OCR dikirim ke scoreboard & jam!`);
    } catch (err) {
      showOcrDiag(`⚠️ ${err.message}`);
      toast(err.message, true);
    }
  };
  document.getElementById('btnOcrForcePush').onclick = pushOcrNow;
  if (btnOcrDiagForce) btnOcrDiagForce.onclick = pushOcrNow;
  document.getElementById('ocrPolaritySelect').addEventListener('change', (e) => {
    ocrController.setOptions({ polarity: e.target.value });
  });
  document.getElementById('ocrThresholdBias').addEventListener('input', (e) => {
    const lbl = document.getElementById('ocrThreshVal');
    if (lbl) lbl.textContent = e.target.value;
    ocrController.setOptions({ thresholdBias: Number(e.target.value) });
  });
  document.getElementById('btnOcrStop').onclick = () => {
    ocrController.stop();
    clearOcrDiagState();
    toast('Spectator Auto-Read dihentikan');
  };
  const applySelectedOcrPreset = async (presetKey) => {
    const preset = OCR_PRESETS[presetKey];
    if (!preset) return;
    ocrLocalEditLockUntil = Date.now() + 2500;
    ocrController.setRegions(preset.regions);
    await api('/api/ingame-hud', 'PATCH', { ocrRegions: preset.regions });
    clearOcrDiagState();
    toast(`Preset ROI diterapkan: ${preset.label}`);
  };
  document.getElementById('ocrPresetSelect').addEventListener('change', async (e) => {
    await applySelectedOcrPreset(e.target.value);
  });
  const btnOcrResetPreset = document.getElementById('btnOcrResetPreset');
  if (btnOcrResetPreset) {
    btnOcrResetPreset.onclick = async () => {
      const key = document.getElementById('ocrPresetSelect')?.value || 'mlbb-16-9';
      await applySelectedOcrPreset(key);
    };
  }
  document.getElementById('ocrAutoSyncToggle').addEventListener('change', async (e) => {
    ocrController.setAutoSync(e.target.checked);
    if (e.target.checked && !appState?.ingameHud?.enabled) {
      await api('/api/ingame-hud', 'PATCH', { enabled: true });
    }
    toast(e.target.checked ? 'Auto-Sync OCR → OBS aktif!' : 'Auto-Sync OCR dijeda');
  });

  // Graphics tab: Winner
  document.getElementById('btnToggleWinnerMain').onclick = () => {
    if (appState) api('/api/visibility', 'POST', { winner: !(appState.winner?.visible !== false) });
  };
  document.getElementById('winOverrideSide').addEventListener('change', (e) => api('/api/winner', 'PATCH', { overrideWinnerSide: e.target.value }));
  document.getElementById('winHeadline').addEventListener('change', (e) => api('/api/winner', 'PATCH', { headline: e.target.value }));
  document.getElementById('winVictoryLabel').addEventListener('change', (e) => api('/api/winner', 'PATCH', { victoryLabel: e.target.value }));
  document.getElementById('winMvpName').addEventListener('change', (e) => api('/api/winner', 'PATCH', { mvpName: e.target.value }));
  document.getElementById('winMvpHero').addEventListener('change', (e) => api('/api/winner', 'PATCH', { mvpHero: e.target.value }));
  document.getElementById('winMvpStat').addEventListener('change', (e) => api('/api/winner', 'PATCH', { mvpStat: e.target.value }));
  document.getElementById('winCustomNote').addEventListener('change', (e) => api('/api/winner', 'PATCH', { customNote: e.target.value }));
  document.getElementById('winShowNextTeaser').addEventListener('change', (e) => api('/api/winner', 'PATCH', { showNextTeaser: e.target.checked }));
  document.getElementById('winTransparentBg').addEventListener('change', (e) => api('/api/winner', 'PATCH', { transparentBg: e.target.checked }));

  // Graphics tab: 5v5 Roster VS Screen & Modal Roster Manager
  const rosterModal = document.getElementById('rosterModal');
  const rosterGrid = document.getElementById('rosterEditorGrid');

  function renderRosterModalGrid() {
    rosterGrid.innerHTML = rosterDraft
      .map((slot, idx) => {
        const previewHtml = slot.photoUrl
          ? `<img src="${escapeHtml(slot.photoUrl)}" alt="Player ${idx + 1}" />`
          : `<span>Slot ${idx + 1}<br/><small>Belum ada foto</small></span>`;
        return `
        <div class="roster-slot-card">
          <div class="roster-slot-preview">
            <span class="roster-slot-num">P${idx + 1}</span>
            ${previewHtml}
          </div>
          <div class="btn-row" style="justify-content:space-between;">
            <label class="btn btn-sm btn-primary" style="cursor:pointer; flex:1;">
              📷 Foto
              <input type="file" accept="image/*" data-roster-slot-file="${idx}" style="display:none;" />
            </label>
            ${
              slot.photoUrl
                ? `<button type="button" class="btn btn-sm btn-danger" data-roster-clear="${idx}" title="Hapus foto">✕</button>`
                : ''
            }
          </div>
          <div class="btn-row" style="justify-content:space-between;">
            <button type="button" class="btn btn-sm" data-roster-swap="${idx}" data-dir="-1" ${idx === 0 ? 'disabled' : ''} title="Geser kiri">←</button>
            <span class="muted" style="font-size:11px;">Urutan ${idx + 1}</span>
            <button type="button" class="btn btn-sm" data-roster-swap="${idx}" data-dir="1" ${idx === 4 ? 'disabled' : ''} title="Geser kanan">→</button>
          </div>
          <input type="text" class="input" data-roster-name="${idx}" value="${escapeHtml(slot.name)}" placeholder="Nama / IGN (opsional)" style="padding:6px 8px; font-size:12.5px;" />
          <input type="text" class="input" data-roster-role="${idx}" value="${escapeHtml(slot.role)}" placeholder="Role (EXP/Jungler/Mid...)" style="padding:6px 8px; font-size:12px;" />
        </div>`;
      })
      .join('');
  }

  function openRosterModal(teamId) {
    const team = teamById(teamId);
    if (!team) {
      toast('Tim harus dipilih dari Database Tim terlebih dahulu', true);
      return;
    }
    editingRosterTeamId = team.id;
    document.getElementById('rosterModalTeamName').textContent = team.name;
    rosterDraft = Array.from({ length: 5 }, (_, idx) => {
      const s = Array.isArray(team.roster) && team.roster[idx] ? team.roster[idx] : {};
      return {
        name: String(s.name || ''),
        role: String(s.role || ''),
        photoUrl: String(s.photoUrl || '')
      };
    });
    renderRosterModalGrid();
    rosterModal.classList.add('open');
  }

  async function saveRosterDraft(silent = false) {
    if (!editingRosterTeamId) return;
    await api(`/api/teams/${editingRosterTeamId}`, 'PATCH', { roster: rosterDraft });
    if (!silent) toast('Roster 5 pemain tersimpan & langsung tampil di OBS!');
  }

  document.getElementById('btnCloseRosterModal').onclick = () => rosterModal.classList.remove('open');
  document.getElementById('btnCancelRosterModal').onclick = () => rosterModal.classList.remove('open');
  rosterModal.addEventListener('click', (e) => {
    if (e.target === rosterModal) rosterModal.classList.remove('open');
  });
  document.getElementById('btnSaveRosterModal').onclick = async () => {
    await saveRosterDraft(false);
    rosterModal.classList.remove('open');
  };
  document.getElementById('btnClearTeamRoster').onclick = async () => {
    if (!(await obsConfirm({ title: 'Kosongkan Roster 5v5', message: 'Hapus semua 5 foto & nama pemain pada tim ini?', confirmLabel: 'Kosongkan', danger: true }))) return;
    rosterDraft = Array.from({ length: 5 }, () => ({ name: '', role: '', photoUrl: '' }));
    renderRosterModalGrid();
    await saveRosterDraft(true);
    toast('Roster tim dikosongkan');
  };

  // Multi-select upload up to 5 player photos at once
  document.getElementById('rosterBulkPhotosInput').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || [])
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      .slice(0, 5);
    if (files.length === 0) return;
    toast(`Mengupload ${files.length} foto pemain...`);
    try {
      for (let i = 0; i < files.length; i++) {
        const url = await uploadImageFile(files[i], 'players');
        rosterDraft[i].photoUrl = url;
        if (!rosterDraft[i].name) {
          rosterDraft[i].name = files[i].name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        }
      }
      renderRosterModalGrid();
      await saveRosterDraft(true);
      toast(`${files.length} foto pemain berhasil dipasang ke slot 1–${files.length}!`);
    } finally {
      e.target.value = '';
    }
  });

  // Per-slot photo upload, input edit, clear, reorder
  rosterGrid.addEventListener('change', async (e) => {
    const fileInp = e.target.closest('[data-roster-slot-file]');
    if (fileInp && fileInp.files?.[0]) {
      const idx = Number(fileInp.dataset.rosterSlotFile);
      const file = fileInp.files[0];
      toast(`Mengupload foto slot ${idx + 1}...`);
      const url = await uploadImageFile(file, 'players');
      rosterDraft[idx].photoUrl = url;
      if (!rosterDraft[idx].name) {
        rosterDraft[idx].name = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      }
      renderRosterModalGrid();
      await saveRosterDraft(true);
      toast(`Foto pemain ${idx + 1} diperbarui!`);
      return;
    }
  });

  rosterGrid.addEventListener('input', (e) => {
    const nameInp = e.target.closest('[data-roster-name]');
    if (nameInp) {
      rosterDraft[Number(nameInp.dataset.rosterName)].name = nameInp.value;
      return;
    }
    const roleInp = e.target.closest('[data-roster-role]');
    if (roleInp) {
      rosterDraft[Number(roleInp.dataset.rosterRole)].role = roleInp.value;
    }
  });

  rosterGrid.addEventListener('click', async (e) => {
    const clrBtn = e.target.closest('[data-roster-clear]');
    if (clrBtn) {
      const idx = Number(clrBtn.dataset.rosterClear);
      rosterDraft[idx].photoUrl = '';
      renderRosterModalGrid();
      await saveRosterDraft(true);
      return;
    }
    const swapBtn = e.target.closest('[data-roster-swap]');
    if (swapBtn) {
      const idx = Number(swapBtn.dataset.rosterSwap);
      const target = idx + Number(swapBtn.dataset.dir);
      if (target >= 0 && target < 5) {
        const tmp = rosterDraft[idx];
        rosterDraft[idx] = rosterDraft[target];
        rosterDraft[target] = tmp;
        renderRosterModalGrid();
        await saveRosterDraft(true);
      }
    }
  });

  // Tab 4 Roster VS Screen controls
  document.getElementById('btnToggleRosterMain').onclick = () => {
    if (appState) api('/api/visibility', 'POST', { roster: !(appState.roster?.visible !== false) });
  };
  document.getElementById('btnEditLiveRosterA').onclick = () => openRosterModal(appState?.live?.teamAId);
  document.getElementById('btnEditLiveRosterB').onclick = () => openRosterModal(appState?.live?.teamBId);
  document.getElementById('rosterCardTheme').addEventListener('change', (e) => api('/api/roster', 'PATCH', { cardTheme: e.target.value }));
  document.getElementById('rosterPhotoFit').addEventListener('change', (e) => api('/api/roster', 'PATCH', { photoFit: e.target.value }));
  document.getElementById('rosterBgAnimation').addEventListener('change', (e) => {
    api('/api/roster', 'PATCH', { bgAnimation: e.target.value });
    toast(`Animasi Roster → ${e.target.options[e.target.selectedIndex].text}`);
  });
  document.getElementById('rosterShowScore').addEventListener('change', (e) => api('/api/roster', 'PATCH', { showScore: e.target.checked }));
  document.getElementById('rosterShowPlayerNames').addEventListener('change', (e) => api('/api/roster', 'PATCH', { showPlayerNames: e.target.checked }));
  document.getElementById('rosterShowStageBadge').addEventListener('change', (e) => api('/api/roster', 'PATCH', { showStageBadge: e.target.checked }));
  document.getElementById('rosterTransparentBg').addEventListener('change', (e) => api('/api/roster', 'PATCH', { transparentBg: e.target.checked }));

  document.getElementById('rosterTopCrestFile').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = await uploadImageFile(f, 'events');
    await api('/api/roster', 'PATCH', { topCrestUrl: url });
    e.target.value = '';
    toast('Logo bulat atas Roster diperbarui!');
  });
  document.getElementById('btnResetRosterTopCrest').onclick = async () => {
    await api('/api/roster', 'PATCH', { topCrestUrl: '' });
    toast('Logo bulat atas dikembalikan ke default');
  };

  document.getElementById('rosterBottomBadgeFile').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = await uploadImageFile(f, 'events');
    await api('/api/roster', 'PATCH', { bottomBadgeUrl: url });
    e.target.value = '';
    toast('Logo bawah tengah Roster diperbarui!');
  });
  document.getElementById('btnResetRosterBottomBadge').onclick = async () => {
    await api('/api/roster', 'PATCH', { bottomBadgeUrl: '' });
    toast('Logo bawah tengah dikembalikan ke default');
  };

  // Graphics tab: Lower Third
  const getLtDraft = () => ({
    badge: document.getElementById('ltBadge').value.trim(),
    title: document.getElementById('ltTitle').value.trim(),
    subtitle: document.getElementById('ltSubtitle').value.trim(),
    position: document.getElementById('ltPosition').value,
    style: document.getElementById('ltStyle').value,
    animation: document.getElementById('ltAnimation').value,
    transparentBg: document.getElementById('ltTransparentBg').checked,
    autoHideSec: Number(document.getElementById('ltAutoHide').value) || 0
  });
  document.getElementById('ltPosition').addEventListener('change', (e) => {
    api('/api/lower-third', 'PATCH', { position: e.target.value });
  });
  document.getElementById('ltStyle').addEventListener('change', (e) => {
    api('/api/lower-third', 'PATCH', { style: e.target.value });
  });
  document.getElementById('ltAnimation').addEventListener('change', (e) => {
    api('/api/lower-third', 'PATCH', { animation: e.target.value });
  });
  document.getElementById('ltTransparentBg').addEventListener('change', (e) => {
    api('/api/lower-third', 'PATCH', { transparentBg: e.target.checked });
  });
  document.getElementById('ltAutoHide').addEventListener('change', (e) => {
    api('/api/lower-third', 'PATCH', { autoHideSec: Number(e.target.value) || 0 });
  });
  document.getElementById('btnToggleLtMain').onclick = () => {
    api('/api/lower-third', 'PATCH', { ...getLtDraft(), visible: !appState.lowerThird.visible });
  };
  document.getElementById('btnApplyLtShow').onclick = async () => {
    await api('/api/lower-third', 'PATCH', { ...getLtDraft(), visible: true });
    toast('Lower Third ditayangkan!');
  };
  document.getElementById('btnSaveLtPreset').onclick = async () => {
    await api('/api/lower-third/presets', 'POST', getLtDraft());
    toast('Preset Lower Third tersimpan!');
  };

  // Graphics tab: Ticker
  document.getElementById('tickerVisibleToggle').addEventListener('change', (e) => api('/api/ticker', 'PATCH', { visible: e.target.checked }));
  document.getElementById('tickerSize').addEventListener('change', (e) => {
    api('/api/ticker', 'PATCH', { size: e.target.value });
  });
  document.getElementById('tickerIncludeScore').addEventListener('change', (e) => api('/api/ticker', 'PATCH', { includeLiveScore: e.target.checked }));
  document.getElementById('tickerSpeed').addEventListener('input', (e) => {
    document.getElementById('tickerSpeedVal').textContent = e.target.value;
  });
  document.getElementById('btnSaveTicker').onclick = async () => {
    const items = document
      .getElementById('tickerItemsTextarea')
      .value.split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
    await api('/api/ticker', 'PATCH', {
      label: document.getElementById('tickerLabel').value.trim() || 'LIVE INFO',
      size: document.getElementById('tickerSize').value || 'normal',
      speed: Number(document.getElementById('tickerSpeed').value) || 70,
      items
    });
    toast('Running Ticker diperbarui!');
  };

  // Graphics tab: Sponsors
  document.getElementById('sponsorVisibleToggle').addEventListener('change', async (e) => {
    await api('/api/sponsors', 'PATCH', { visible: e.target.checked });
    if (e.target.checked && (appState?.sponsors?.items || []).length === 0) {
      toast('Tambahkan minimal 1 nama/logo sponsor di bawah agar tampil di OBS', true);
    }
  });
  document.getElementById('sponsorOnIngameToggle').addEventListener('change', (e) => {
    api('/api/live', 'PATCH', { showSponsorOnIngame: e.target.checked });
  });
  document.getElementById('sponsorLabel').addEventListener('change', (e) => api('/api/sponsors', 'PATCH', { label: e.target.value }));
  document.getElementById('sponsorPosition').addEventListener('change', (e) => api('/api/sponsors', 'PATCH', { position: e.target.value }));
  document.getElementById('sponsorInterval').addEventListener('change', (e) => api('/api/sponsors', 'PATCH', { intervalSec: Number(e.target.value) || 8 }));
  document.getElementById('addSponsorForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = document.getElementById('newSponsorLogoFile').files?.[0];
    let logoUrl = '';
    if (f) logoUrl = await uploadImageFile(f, 'sponsors');
    await api('/api/sponsors/items', 'POST', {
      name: document.getElementById('newSponsorName').value.trim(),
      logoUrl
    });
    e.target.reset();
    toast('Sponsor ditambahkan!');
  });

  // Setup tab: Profile CRUD & Colors & Logos
  document.getElementById('btnDuplicateProfile').onclick = async () => {
    const name = await obsPrompt({
      title: 'Duplikasi Profil Event',
      label: 'Nama Profil Turnamen Baru',
      defaultValue: `${appState.activeProfile.name} (Baru)`,
      confirmLabel: 'Buat Profil'
    });
    if (!name || !name.trim()) return;
    await api('/api/profiles', 'POST', { name: name.trim(), duplicateFromId: appState.activeProfileId });
    toast('Profil baru dibuat & diaktifkan!');
  };

  document.getElementById('btnDeleteProfile').onclick = async () => {
    if (!(await obsConfirm({ title: 'Hapus Profil Event', message: `Hapus profil "${appState.activeProfile.name}"?`, confirmLabel: 'Hapus Profil', danger: true }))) return;
    await api(`/api/profiles/${appState.activeProfileId}`, 'DELETE');
    toast('Profil dihapus');
  };

  document.getElementById('btnSaveProfile').onclick = async () => {
    const theme = {};
    document.querySelectorAll('#themeStudioPanel [data-theme-key]').forEach((inp) => {
      theme[inp.dataset.themeKey] = inp.value;
    });
    await api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', {
      name: document.getElementById('profName').value.trim(),
      eventLine1: document.getElementById('profEv1').value.trim(),
      eventLine2: document.getElementById('profEv2').value.trim(),
      eventLine3: document.getElementById('profEv3').value.trim(),
      seasonTag: document.getElementById('profSeasonTag').value.trim(),
      centerTitle: document.getElementById('profCenterTitle').value.trim(),
      centerSubtitle: document.getElementById('profCenterSub').value.trim(),
      theme
    });
    toast('Profil turnamen disimpan & langsung tampil di OBS!');
  };

  // Realtime Theme Studio interactions (presets, solid/2-color/3-color gradient, angle, opacity, random harmony)
  let themeSliderTimer = null;
  const patchThemeDebounced = (partial) => {
    const cur = appState?.activeProfile?.theme || {};
    renderThemeLivePreview({ ...cur, ...partial });
    clearTimeout(themeSliderTimer);
    themeSliderTimer = setTimeout(() => {
      api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', { theme: partial });
    }, 120);
  };

  document.getElementById('themeCategoryTabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-theme-cat]');
    if (!btn) return;
    activeThemeCategory = btn.dataset.themeCat || 'all';
    renderProfileEditor();
  });

  document.getElementById('themePresetsGrid')?.addEventListener('click', async (e) => {
    const card = e.target.closest('[data-preset-id]');
    if (!card) return;
    const pr = BROADCAST_THEME_PRESETS.find((x) => x.id === card.dataset.presetId);
    if (!pr) return;
    const { id, category, name, desc, ...tokens } = pr;
    await api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', {
      theme: { presetId: id, ...tokens, ribbonAccent: tokens.brAccent }
    });
    toast(`Tema "${name}" aktif di semua 6 overlay!`);
  });

  document.getElementById('themeModeGroup')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-theme-mode]');
    if (!btn) return;
    api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', {
      theme: { accentMode: btn.dataset.themeMode, presetId: 'custom' }
    });
  });

  document.getElementById('themeGradAngle')?.addEventListener('input', (e) => {
    const angle = Number(e.target.value) || 0;
    const valEl = document.getElementById('themeGradAngleVal');
    if (valEl) valEl.textContent = `${angle}°`;
    patchThemeDebounced({ gradientAngle: angle });
  });

  document.querySelectorAll('[data-angle-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const angle = Number(btn.dataset.anglePreset) || 120;
      setInputSafe('themeGradAngle', String(angle));
      const valEl = document.getElementById('themeGradAngleVal');
      if (valEl) valEl.textContent = `${angle}°`;
      api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', {
        theme: { gradientAngle: angle }
      });
    });
  });

  document.getElementById('themeSurfaceOpacity')?.addEventListener('input', (e) => {
    const op = Number(e.target.value) || 94;
    const valEl = document.getElementById('themeSurfaceOpacityVal');
    if (valEl) valEl.textContent = `${op}%`;
    patchThemeDebounced({ brSurfaceOpacity: op });
  });

  document.getElementById('themeBgGradToggle')?.addEventListener('change', (e) => {
    api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', {
      theme: { bgGradientEnabled: Boolean(e.target.checked) }
    });
  });

  const applyRandomMoodTheme = async (mood) => {
    const baseH = Math.floor(Math.random() * 360);
    const mode = Math.random() > 0.4 ? 'gradient-3' : 'gradient-2';
    const spread = mode === 'gradient-3' ? 46 : 40;
    const angle = [90, 115, 125, 135, 150][Math.floor(Math.random() * 5)];
    let brAccent, brAccent2, brAccent3, brBg, brBg2, brSurface, brText, brMuted, brSideA;
    if (mood === 'light') {
      brAccent = hslToHex(baseH, 78, 44);
      brAccent2 = hslToHex(baseH + spread, 80, 48);
      brAccent3 = hslToHex(baseH + spread * 2, 76, 46);
      brSideA = hslToHex(baseH + 190, 82, 42);
      brBg = hslToHex(baseH, 55, 97);
      brBg2 = hslToHex(baseH + spread, 50, 90);
      brSurface = '#ffffff';
      brText = hslToHex(baseH, 45, 14);
      brMuted = hslToHex(baseH, 16, 40);
    } else if (mood === 'vibrant') {
      brAccent = hslToHex(baseH + 145, 92, 60);
      brAccent2 = hslToHex(baseH + 185, 90, 62);
      brAccent3 = hslToHex(baseH + 55, 95, 65);
      brSideA = hslToHex(baseH + 185, 90, 62);
      brBg = hslToHex(baseH, 68, 22);
      brBg2 = hslToHex(baseH + 28, 72, 34);
      brSurface = hslToHex(baseH, 62, 16);
      brText = '#ffffff';
      brMuted = hslToHex(baseH, 42, 82);
    } else {
      brAccent = hslToHex(baseH, 86, 56);
      brAccent2 = hslToHex(baseH + spread, 88, 60);
      brAccent3 = hslToHex(baseH + spread * 2, 85, 62);
      brSideA = hslToHex(baseH + 185, 86, 58);
      brBg = hslToHex(baseH + 10, 42, 6);
      brBg2 = hslToHex(baseH + spread, 48, 12);
      brSurface = hslToHex(baseH + 8, 38, 8);
      brText = '#ffffff';
      brMuted = '#a8b0c0';
    }
    await api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', {
      theme: {
        presetId: 'custom',
        accentMode: mode,
        gradientAngle: angle,
        brAccent,
        brAccent2,
        brAccent3,
        brSideA,
        brSideB: brAccent,
        brBg,
        brBg2,
        brSurface,
        brSurfaceOpacity: mood === 'light' ? 96 : 93,
        brText,
        brMuted,
        bgGradientEnabled: true,
        ribbonAccent: brAccent
      }
    });
    const labelMood = mood === 'light' ? 'Terang' : mood === 'vibrant' ? 'Berwarna' : 'Gelap';
    toast(`Tema acak ${labelMood} (${mode === 'gradient-3' ? '3 warna' : '2 warna'}) diterapkan!`);
  };

  document.getElementById('btnRandomLightTheme')?.addEventListener('click', () => applyRandomMoodTheme('light'));
  document.getElementById('btnRandomVibrantTheme')?.addEventListener('click', () => applyRandomMoodTheme('vibrant'));
  document.getElementById('btnRandomHarmonyTheme')?.addEventListener('click', () => applyRandomMoodTheme('dark'));

  document.getElementById('btnResetBroadcastTheme')?.addEventListener('click', async () => {
    const def = BROADCAST_THEME_PRESETS.find((x) => x.id === 'crimson-obsidian') || BROADCAST_THEME_PRESETS[0];
    const { id, category, name, desc, ...tokens } = def;
    await api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', {
      theme: { presetId: id, ...tokens, ribbonAccent: tokens.brAccent }
    });
    toast(`Tema direset ke "${name}"`);
  });

  // Realtime theme color preview on any color picker in Theme Studio (modern + legacy)
  document.getElementById('themeStudioPanel')?.addEventListener('input', (e) => {
    const inp = e.target.closest('[data-theme-key]');
    if (!inp) return;
    const hexEl = inp.parentElement?.querySelector('.color-item-hex');
    if (hexEl) hexEl.textContent = inp.value.toUpperCase();
    const partial = { [inp.dataset.themeKey]: inp.value };
    if (inp.dataset.themeKey.startsWith('br')) partial.presetId = 'custom';
    patchThemeDebounced(partial);
  });
  document.getElementById('themeStudioPanel')?.addEventListener('change', (e) => {
    const inp = e.target.closest('[data-theme-key]');
    if (!inp) return;
    const partial = { [inp.dataset.themeKey]: inp.value };
    if (inp.dataset.themeKey.startsWith('br')) partial.presetId = 'custom';
    if (inp.dataset.themeKey === 'brAccent') partial.ribbonAccent = inp.value;
    clearTimeout(themeSliderTimer);
    api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', { theme: partial });
  });

  document.getElementById('profCenterLogoFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadImageFile(file, 'events');
    await api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', { centerLogoUrl: url });
    e.target.value = '';
    toast('Logo tengah turnamen diperbarui!');
  });
  document.getElementById('btnResetCenterLogo').onclick = async () => {
    await api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', { centerLogoUrl: '' });
    toast('Logo tengah dikembalikan ke SVG bawaan');
  };

  document.getElementById('profDefaultTeamLogoFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadImageFile(file, 'events');
    await api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', { defaultTeamLogoUrl: url });
    e.target.value = '';
    toast('Logo default tim diperbarui!');
  });
  document.getElementById('btnResetDefaultTeamLogo').onclick = async () => {
    await api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', { defaultTeamLogoUrl: '' });
    toast('Logo default tim dikembalikan ke SVG bawaan');
  };

  // =========================================================
  // CUSTOM TEMPLATE (PNG/SVG/PSD/AI) & DRAG-AND-DROP EDITOR
  // =========================================================
  const tplStageWrap = document.getElementById('tplStageWrap');
  if (typeof ResizeObserver !== 'undefined' && tplStageWrap) {
    new ResizeObserver(updateTemplateStageScale).observe(tplStageWrap);
  }
  window.addEventListener('resize', updateTemplateStageScale);

  const patchCustomTemplate = (payload) =>
    api(`/api/profiles/${appState.activeProfileId}`, 'PATCH', { customTemplate: payload });

  const patchSingleSlot = (slotKey, partial) =>
    patchCustomTemplate({ slots: { [slotKey]: partial } });

  document.getElementById('btnModeBuiltin').onclick = async () => {
    await patchCustomTemplate({ enabled: false });
    toast('Beralih ke Desain Bawaan (HTML/SVG)');
  };
  document.getElementById('btnModeCustom').onclick = async () => {
    const tpl = getActiveCustomTemplate();
    if (!tpl.ingameUrl) {
      toast('Upload dulu file template PNG / SVG / PSD Anda', true);
      return;
    }
    await patchCustomTemplate({ enabled: true });
    toast('Template Custom AKTIF di OBS!');
  };
  document.getElementById('tplEnabledToggle').addEventListener('change', async (e) => {
    const wantOn = e.target.checked;
    if (wantOn && !getActiveCustomTemplate().ingameUrl) {
      e.target.checked = false;
      toast('Upload dulu gambar template In-Game', true);
      return;
    }
    await patchCustomTemplate({ enabled: wantOn });
    toast(wantOn ? 'Template Custom AKTIF di OBS!' : 'Kembali ke Desain Bawaan');
  });
  document.getElementById('tplLayerMode').addEventListener('change', (e) => {
    patchCustomTemplate({ ingameLayerMode: e.target.value });
  });

  // Template Uploads (In-Game, Waiting, Winner)
  document.getElementById('tplIngameFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    toast(`Memproses ${file.name}...`);
    try {
      const res = await uploadTemplateFile(file);
      await patchCustomTemplate({ ingameUrl: res.url, ingameMeta: res.meta, enabled: true });
      toast(`Template In-Game aktif! (${res.meta})`);
    } finally {
      e.target.value = '';
    }
  });
  document.getElementById('btnClearIngameTpl').onclick = async () => {
    await patchCustomTemplate({ ingameUrl: '', ingameMeta: '', enabled: false });
    toast('Template In-Game dihapus (kembali ke desain bawaan)');
  };

  document.getElementById('tplWaitingFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    toast(`Memproses ${file.name}...`);
    try {
      const res = await uploadTemplateFile(file);
      await patchCustomTemplate({ waitingBgUrl: res.url, waitingBgMeta: res.meta });
      toast(`Background Waiting Screen terpasang!`);
    } finally {
      e.target.value = '';
    }
  });
  document.getElementById('btnClearWaitingTpl').onclick = async () => {
    await patchCustomTemplate({ waitingBgUrl: '', waitingBgMeta: '' });
    toast('Background Waiting dikembalikan ke bawaan');
  };

  document.getElementById('tplWinnerFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    toast(`Memproses ${file.name}...`);
    try {
      const res = await uploadTemplateFile(file);
      await patchCustomTemplate({ winnerBgUrl: res.url, winnerBgMeta: res.meta });
      toast(`Background Winner Screen terpasang!`);
    } finally {
      e.target.value = '';
    }
  });
  document.getElementById('btnClearWinnerTpl').onclick = async () => {
    await patchCustomTemplate({ winnerBgUrl: '', winnerBgMeta: '' });
    toast('Background Winner dikembalikan ke bawaan');
  };

  document.getElementById('tplRosterFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    toast(`Memproses ${file.name}...`);
    try {
      const res = await uploadTemplateFile(file);
      await patchCustomTemplate({ rosterBgUrl: res.url, rosterBgMeta: res.meta });
      toast('Background Roster 5v5 terpasang!');
    } finally {
      e.target.value = '';
    }
  });
  document.getElementById('btnClearRosterTpl').onclick = async () => {
    await patchCustomTemplate({ rosterBgUrl: '', rosterBgMeta: '' });
    toast('Background Roster dikembalikan ke bawaan');
  };

  // Zoom toggles
  document.getElementById('btnZoomTopBar').onclick = () => {
    tplStageWrap.classList.add('zoom-top');
    document.getElementById('btnZoomTopBar').classList.add('active-pill');
    document.getElementById('btnZoomFullCanvas').classList.remove('active-pill');
    updateTemplateStageScale();
  };
  document.getElementById('btnZoomFullCanvas').onclick = () => {
    tplStageWrap.classList.remove('zoom-top');
    document.getElementById('btnZoomFullCanvas').classList.add('active-pill');
    document.getElementById('btnZoomTopBar').classList.remove('active-pill');
    updateTemplateStageScale();
  };

  // Mirror Left -> Right symmetrically across 1920px canvas
  document.getElementById('btnMirrorLeftToRight').onclick = async () => {
    const s = getActiveCustomTemplate().slots || DEFAULT_CUSTOM_SLOTS;
    const mirrorBox = (src) => ({
      ...src,
      x: Math.max(0, Math.round(1920 - (Number(src.x) || 0) - (Number(src.w) || 80)))
    });
    const mirrorAlign = (a) => (a === 'left' ? 'right' : a === 'right' ? 'left' : 'center');
    const bName = mirrorBox(s.teamAName);
    bName.align = mirrorAlign(s.teamAName.align);
    await patchCustomTemplate({
      slots: {
        teamBLogo: mirrorBox(s.teamALogo),
        teamBName: bName,
        scoreB: mirrorBox(s.scoreA)
      }
    });
    toast('Posisi Tim Kanan dicerminkan simetris dari Tim Kiri!');
  };

  document.getElementById('btnResetSlots').onclick = async () => {
    await patchCustomTemplate({ slots: structuredClone(DEFAULT_CUSTOM_SLOTS) });
    toast('Posisi semua slot dikembalikan ke default');
  };

  // Slot picker chips
  document.getElementById('tplSlotPickerChips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-slot]');
    if (!btn) return;
    selectedSlotKey = btn.dataset.pickSlot;
    renderTemplateTab();
  });

  // Slot inspector inputs
  const bindSlotInput = (elId, prop, parser = (v) => v) => {
    document.getElementById(elId).addEventListener('change', (e) => {
      const val = e.target.type === 'checkbox' ? e.target.checked : parser(e.target.value);
      patchSingleSlot(selectedSlotKey, { [prop]: val });
    });
  };
  bindSlotInput('slotVisibleInput', 'visible');
  bindSlotInput('slotXInput', 'x', (v) => Math.max(0, Math.min(1920, Number(v) || 0)));
  bindSlotInput('slotYInput', 'y', (v) => Math.max(0, Math.min(1080, Number(v) || 0)));
  bindSlotInput('slotWInput', 'w', (v) => Math.max(20, Math.min(1920, Number(v) || 100)));
  bindSlotInput('slotHInput', 'h', (v) => Math.max(16, Math.min(1080, Number(v) || 40)));
  bindSlotInput('slotFontSizeInput', 'fontSize', (v) => Math.max(10, Math.min(160, Number(v) || 32)));
  bindSlotInput('slotFontWeightInput', 'fontWeight', (v) => Math.max(400, Math.min(900, Math.round((Number(v) || 600) / 100) * 100)));
  bindSlotInput('slotColorInput', 'color');
  bindSlotInput('slotAlignInput', 'align');
  bindSlotInput('slotPrefixInput', 'prefix');
  bindSlotInput('slotItalicInput', 'italic');
  bindSlotInput('slotShadowInput', 'shadow');

  // Pointer Drag & Resize directly on 1920x1080 canvas
  const dragLayer = document.getElementById('tplDragSlotsLayer');
  let dragCtx = null;

  dragLayer.addEventListener('pointerdown', (e) => {
    const resizeEl = e.target.closest('[data-resize-slot]');
    const slotEl = e.target.closest('[data-slot-key]');
    if (!slotEl) return;

    const key = slotEl.dataset.slotKey;
    selectedSlotKey = key;
    const tpl = getActiveCustomTemplate();
    const cfg = tpl.slots?.[key] || DEFAULT_CUSTOM_SLOTS[key];
    const scale = (tplStageWrap.clientWidth || 960) / 1920;

    isDraggingSlot = true;
    dragCtx = {
      key,
      mode: resizeEl ? 'resize' : 'move',
      el: slotEl,
      startX: e.clientX,
      startY: e.clientY,
      origX: Number(cfg.x) || 0,
      origY: Number(cfg.y) || 0,
      origW: Number(cfg.w) || 100,
      origH: Number(cfg.h) || 40,
      curX: Number(cfg.x) || 0,
      curY: Number(cfg.y) || 0,
      curW: Number(cfg.w) || 100,
      curH: Number(cfg.h) || 40,
      scale
    };

    dragLayer.querySelectorAll('.tpl-drag-slot').forEach((n) => n.classList.toggle('is-selected', n === slotEl));
    renderSlotInspector();
    slotEl.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  dragLayer.addEventListener('pointermove', (e) => {
    if (!dragCtx) return;
    const dx = Math.round((e.clientX - dragCtx.startX) / dragCtx.scale);
    const dy = Math.round((e.clientY - dragCtx.startY) / dragCtx.scale);

    if (dragCtx.mode === 'move') {
      dragCtx.curX = Math.max(0, Math.min(1920 - dragCtx.origW, dragCtx.origX + dx));
      dragCtx.curY = Math.max(0, Math.min(1080 - dragCtx.origH, dragCtx.origY + dy));
      dragCtx.el.style.left = `${dragCtx.curX}px`;
      dragCtx.el.style.top = `${dragCtx.curY}px`;
      document.getElementById('slotXInput').value = dragCtx.curX;
      document.getElementById('slotYInput').value = dragCtx.curY;
    } else {
      dragCtx.curW = Math.max(24, Math.min(1920 - dragCtx.origX, dragCtx.origW + dx));
      dragCtx.curH = Math.max(18, Math.min(1080 - dragCtx.origY, dragCtx.origH + dy));
      dragCtx.el.style.width = `${dragCtx.curW}px`;
      dragCtx.el.style.height = `${dragCtx.curH}px`;
      document.getElementById('slotWInput').value = dragCtx.curW;
      document.getElementById('slotHInput').value = dragCtx.curH;
    }

    const tag = dragCtx.el.querySelector('.tpl-slot-tag');
    const def = SLOT_DEFS.find((d) => d.key === dragCtx.key);
    if (tag && def) {
      tag.textContent = `${def.label} (${dragCtx.curX}, ${dragCtx.curY})`;
    }
  });

  const endDrag = async () => {
    if (!dragCtx) return;
    const done = dragCtx;
    dragCtx = null;
    isDraggingSlot = false;
    await patchSingleSlot(done.key, {
      x: done.curX,
      y: done.curY,
      w: done.curW,
      h: done.curH
    });
  };

  dragLayer.addEventListener('pointerup', endDrag);
  dragLayer.addEventListener('pointercancel', endDrag);

  // Backup / Restore / Reset
  const getPortalDraft = () => ({
    baseUrl: document.getElementById('portalBaseUrl').value.trim(),
    slug: document.getElementById('portalSlug').value.trim(),
    apiKey: document.getElementById('portalApiKey').value.trim(),
    autoPushScore: document.getElementById('portalAutoPush').checked,
    enabled: Boolean(document.getElementById('portalBaseUrl').value.trim() && document.getElementById('portalApiKey').value.trim())
  });

  document.getElementById('btnSavePortalConfig').onclick = async () => {
    await api('/api/portal/config', 'PATCH', getPortalDraft());
    toast('Konfigurasi Portal Turnamen disimpan!');
  };
  document.getElementById('portalAutoPush').addEventListener('change', (e) => {
    api('/api/portal/config', 'PATCH', { autoPushScore: e.target.checked });
  });
  async function quickPullFromWorkspace() {
    const ps = appState?.portalSync || {};
    if (!ps.baseUrl || !ps.slug) {
      document.querySelector('[data-goto-tab="setup"][data-goto-subtab="portal-sync"]')?.click();
      toast('Lengkapi URL Server & Slug Turnamen Portal terlebih dahulu.', true);
      return;
    }
    toast('Menarik data resmi tim, roster 5v5 & jadwal dari Portal...');
    const res = await api('/api/portal/pull', 'POST', {
      baseUrl: ps.baseUrl,
      slug: ps.slug,
      apiKey: ps.apiKey || '',
      replaceMatches: true
    });
    const s = res.syncSummary || {};
    toast(`Sinkron berhasil: ${s.teamsSynced || 0} tim & ${s.matchesSynced || 0} match resmi (Mode Database)!`);
  }
  document.getElementById('btnQuickPortalPullMatches')?.addEventListener('click', quickPullFromWorkspace);
  document.getElementById('btnQuickPortalPullTeams')?.addEventListener('click', quickPullFromWorkspace);
  document.getElementById('btnPortalPull').onclick = async () => {
    const draft = getPortalDraft();
    toast('Menarik data tim, roster 5v5 & jadwal dari Portal...');
    const res = await api('/api/portal/pull', 'POST', {
      ...draft,
      replaceMatches: document.getElementById('portalReplaceMatches').checked
    });
    const s = res.syncSummary || {};
    toast(`Sinkron berhasil: ${s.teamsSynced || 0} tim & ${s.matchesSynced || 0} match dari "${s.tournamentName || draft.slug}"!`);
  };
  document.getElementById('btnPortalPushLive').onclick = async () => {
    await api('/api/portal/push', 'POST', { status: 'live' });
    toast('Skor LIVE berhasil dikirim ke Bagan Publik Portal!');
  };
  document.getElementById('btnPortalPushFinish').onclick = async () => {
    if (
      !(await obsConfirm({
        title: 'Push Hasil Final ke Bagan',
        message: 'Kirim skor FINAL match aktif ke Portal & otomatis majukan pemenang di bagan publik?',
        confirmLabel: 'Push Final Sekarang'
      }))
    ) {
      return;
    }
    await api('/api/portal/push', 'POST', { status: 'finished' });
    toast('Skor FINAL dikirim — Bagan Publik otomatis diperbarui!');
  };
  document.getElementById('btnQuickPortalPush').onclick = async () => {
    await api('/api/portal/push', 'POST', { status: 'live' });
    toast('Skor LIVE dikirim ke Portal Turnamen!');
  };

  document.getElementById('restoreJsonFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      await api('/api/restore', 'POST', json);
      toast('Backup data berhasil dipulihkan!');
    } catch {
      toast('File JSON tidak valid', true);
    }
    e.target.value = '';
  });

  document.getElementById('btnResetFactory').onclick = async () => {
    if (
      !(await obsConfirm({
        title: 'Reset Data Default',
        message: 'Reset semua data lokal OBS kembali ke contoh default MLBB Semarak Aliyah?',
        confirmLabel: 'Ya, Reset Semua',
        danger: true
      }))
    ) {
      return;
    }
    await api('/api/reset', 'POST', {});
    toast('Data dikembalikan ke default');
  };

  const triggerObsServerRestart = async () => {
    if (
      !(await obsConfirm({
        title: 'Restart Server OBS',
        message:
          'Restart server OBS Live Admin sekarang?\nBrowser Admin & semua Overlay OBS di jaringan lokal akan otomatis tersambung kembali dalam ~2 detik.',
        confirmLabel: 'Restart Sekarang'
      }))
    ) {
      return;
    }
    toast('Me-restart server OBS... mohon tunggu ~2 detik');
    try {
      await api('/api/system/restart', 'POST', {});
    } catch {
      return;
    }
    const started = Date.now();
    await new Promise((r) => setTimeout(r, 1100));
    const poll = async () => {
      try {
        const r = await fetch('/api/health', { cache: 'no-store' });
        if (r.ok) {
          toast('Server OBS kembali online! Memuat ulang...');
          setTimeout(() => window.location.reload(), 400);
          return;
        }
      } catch {
        // still restarting
      }
      if (Date.now() - started > 20000) {
        toast('Server belum merespons. Periksa jendela terminal server.', true);
        return;
      }
      setTimeout(poll, 1000);
    };
    poll();
  };
  document.getElementById('btnRestartObsTop').onclick = triggerObsServerRestart;
  document.getElementById('btnRestartObsSetup').onclick = triggerObsServerRestart;
  document.getElementById('btnRestartOutdatedServer').onclick = triggerObsServerRestart;

  // =========================================================
  // STUDIO KEYBOARD SHORTCUT ENGINE (Per-PC, e.code, Iframe-safe)
  // =========================================================
  function openShortcutSettings() {
    document.getElementById('guideModal')?.classList.remove('open');
    switchTab('setup');
    switchSubtab('setup', 'shortcuts', { syncPreview: false, persist: true });
    document.getElementById('shortcutBindingsContainer')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function getShortcutLabel(actionId) {
    if (!shortcutConfig.enabled) return '';
    return formatShortcutCombo(shortcutConfig.bindings[actionId], shortcutConfig.mode);
  }

  async function runShortcutAction(actionId) {
    if (!appState) return;
    switch (actionId) {
      case 'scoreAPlus': {
        flashEl('#btnScoreAPlus');
        const res = await api('/api/live/score', 'POST', { side: 'A', delta: 1 });
        const lv = res?.state?.live || res?.live || appState.live || {};
        toast(`Skor Kiri +1 (${lv.scoreA ?? 0} – ${lv.scoreB ?? 0})`);
        break;
      }
      case 'scoreAMinus': {
        flashEl('#btnScoreAMinus');
        const res = await api('/api/live/score', 'POST', { side: 'A', delta: -1 });
        const lv = res?.state?.live || res?.live || appState.live || {};
        toast(`Skor Kiri −1 (${lv.scoreA ?? 0} – ${lv.scoreB ?? 0})`);
        break;
      }
      case 'scoreBPlus': {
        flashEl('#btnScoreBPlus');
        const res = await api('/api/live/score', 'POST', { side: 'B', delta: 1 });
        const lv = res?.state?.live || res?.live || appState.live || {};
        toast(`Skor Kanan +1 (${lv.scoreA ?? 0} – ${lv.scoreB ?? 0})`);
        break;
      }
      case 'scoreBMinus': {
        flashEl('#btnScoreBMinus');
        const res = await api('/api/live/score', 'POST', { side: 'B', delta: -1 });
        const lv = res?.state?.live || res?.live || appState.live || {};
        toast(`Skor Kanan −1 (${lv.scoreA ?? 0} – ${lv.scoreB ?? 0})`);
        break;
      }
      case 'swapAll':
        flashEl('#btnSwapAll');
        await api('/api/live/swap', 'POST', { includeScores: true });
        toast('Posisi tim & skor ditukar!');
        break;
      case 'sceneIngame':
        flashEl('#masterViewBtns [data-master="ingame"]');
        await switchMasterView('ingame');
        break;
      case 'sceneWaiting':
        flashEl('#masterViewBtns [data-master="waiting"]');
        await switchMasterView('waiting');
        break;
      case 'sceneDraft':
        flashEl('#masterViewBtns [data-master="draft"]');
        await switchMasterView('draft');
        break;
      case 'sceneRoster':
        flashEl('#masterViewBtns [data-master="roster"]');
        await switchMasterView('roster');
        break;
      case 'sceneWinner':
        flashEl('#masterViewBtns [data-master="winner"]');
        await switchMasterView('winner');
        break;
      case 'sceneBlank':
        flashEl('#masterViewBtns [data-master="blank"]');
        await switchMasterView('blank');
        break;
      case 'toggleScoreboard':
        flashEl('#visBtnScoreboard');
        await toggleOnAirLayer('showScoreboard', { fromShortcut: true });
        break;
      case 'toggleCaster':
        flashEl('#visBtnCaster');
        await toggleOnAirLayer('showCasterBar', { fromShortcut: true });
        break;
      case 'toggleLowerThird':
        flashEl('#visBtnLowerThird');
        await toggleOnAirLayer('lowerThird', { fromShortcut: true });
        break;
      case 'toggleSponsor':
        flashEl('#visBtnSponsors');
        await toggleOnAirLayer('sponsors', { fromShortcut: true });
        break;
      case 'toggleTicker':
        flashEl('#visBtnTicker');
        await toggleOnAirLayer('ticker', { fromShortcut: true });
        break;
      case 'showMain':
        flashEl('#btnShowMainOverlays');
        await api('/api/visibility', 'POST', { action: 'show-main' });
        toast('Overlay utama ditampilkan!');
        break;
      case 'hideAll':
        flashEl('#btnHideAllOverlays');
        await api('/api/visibility', 'POST', { action: 'hide-all' });
        toast('Semua overlay disembunyikan (Clean Feed)');
        break;
      case 'timerToggle': {
        const running = Boolean(appState.waiting?.timer?.running);
        const nextAct = running ? 'pause' : 'start';
        flashEl(running ? '[data-timer-action="pause"]' : '[data-timer-action="start"]');
        await api('/api/waiting/timer', 'POST', { action: nextAct });
        toast(running ? 'Timer Waiting dijeda (Pause)' : 'Timer Waiting dimulai (Start)');
        break;
      }
      default:
        break;
    }
  }

  function renderShortcutUi() {
    const { enabled, mode, bindings } = shortcutConfig;
    const modeName = mode === 'single' ? '1 Tombol Langsung' : mode === 'alt' ? 'Alt + Tombol' : 'Ctrl + Shift + Tombol';

    // Sync sidebar quick badge
    const railBtn = document.getElementById('btnRailShortcutConfig');
    if (railBtn) {
      railBtn.classList.toggle('is-off', !enabled);
      if (!enabled) {
        railBtn.textContent = 'Shortcut OFF';
      } else {
        const k1 = formatShortcutCombo(bindings.scoreAPlus, mode);
        const k2 = formatCodeLabel(bindings.scoreBPlus);
        const kS = formatCodeLabel(bindings.swapAll);
        const kX = formatCodeLabel(bindings.hideAll);
        railBtn.textContent = `${k1}/${k2} • ${kS} • ${kX}`;
      }
    }

    // Sync button tooltips so labels never go stale
    const tipMap = [
      ['#btnScoreAPlus', 'Tambah skor tim kiri', 'scoreAPlus'],
      ['#btnScoreAMinus', 'Kurangi skor tim kiri', 'scoreAMinus'],
      ['#btnScoreBPlus', 'Tambah skor tim kanan', 'scoreBPlus'],
      ['#btnScoreBMinus', 'Kurangi skor tim kanan', 'scoreBMinus'],
      ['#btnSwapAll', 'Tukar posisi tim beserta skornya', 'swapAll'],
      ['#btnHideAllOverlays', 'Sembunyikan semua overlay sekaligus', 'hideAll'],
      ['#btnShowMainOverlays', 'Tampilkan kembali overlay utama', 'showMain']
    ];
    for (const [sel, baseText, id] of tipMap) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const combo = getShortcutLabel(id);
      el.title = combo && combo !== '—' ? `${baseText} (${combo})` : baseText;
    }

    // Dynamic clickable strip on Live Desk
    const stripEl = document.getElementById('liveShortcutStrip');
    if (stripEl) {
      if (!enabled) {
        stripEl.innerHTML = `<span class="muted">Shortcut keyboard sedang nonaktif.</span><button type="button" class="shortcut-chip is-config" data-open-shortcut-cfg="1">⚙ Aktifkan / Atur</button>`;
      } else {
        const chips = SHORTCUT_DEFS.filter((d) => d.strip && bindings[d.id]).map((d) => {
          const combo = formatShortcutCombo(bindings[d.id], mode);
          return `<button type="button" class="shortcut-chip" data-run-shortcut="${escapeHtml(d.id)}" title="${escapeHtml(d.desc)} (klik atau tekan ${escapeHtml(combo)})"><span class="kbd">${escapeHtml(combo)}</span><span>${escapeHtml(d.short)}</span></button>`;
        });
        chips.push(`<button type="button" class="shortcut-chip is-config" data-open-shortcut-cfg="1" title="Ubah tombol, mode kombinasi, atau matikan shortcut">⚙ Atur (${escapeHtml(mode === 'single' ? '1-Tombol' : mode === 'alt' ? 'Alt' : 'Ctrl+Shift')})</button>`);
        stripEl.innerHTML = chips.join('');
      }
    }

    // Dynamic guide modal grid
    const guideGrid = document.getElementById('guideKbdGrid');
    if (guideGrid) {
      guideGrid.innerHTML = SHORTCUT_DEFS.map((d) => {
        const combo = enabled ? formatShortcutCombo(bindings[d.id], mode) : 'OFF';
        return `<div><span class="kbd">${escapeHtml(combo)}</span> ${escapeHtml(d.label)}</div>`;
      }).join('');
    }

    // Setup -> Shortcut panel controls
    const enabledToggle = document.getElementById('shortcutEnabledToggle');
    const modeSel = document.getElementById('shortcutModeSelect');
    const hintEl = document.getElementById('shortcutStatusHint');
    if (enabledToggle) enabledToggle.checked = enabled;
    if (modeSel) {
      modeSel.value = mode;
      syncCustomSelects(modeSel);
    }
    if (hintEl) {
      hintEl.textContent = recordingShortcutId
        ? `Sedang merekam "${SHORTCUT_DEFS.find((x) => x.id === recordingShortcutId)?.label || ''}" — tekan tombol yang diinginkan (Esc batal, Backspace kosongkan).`
        : enabled
        ? `Aktif (${modeName}) • Disimpan khusus di komputer ini.`
        : 'Shortcut sedang dinonaktifkan.';
    }

    const container = document.getElementById('shortcutBindingsContainer');
    if (container) {
      container.innerHTML = SHORTCUT_GROUPS.map((g) => {
        const rows = SHORTCUT_DEFS.filter((d) => d.group === g.id)
          .map((d) => {
            const isRec = recordingShortcutId === d.id;
            const code = bindings[d.id] || '';
            const label = isRec ? 'Tekan tombol...' : code ? formatShortcutCombo(code, mode) : 'Kosong';
            return `
              <div class="shortcut-row">
                <div>
                  <div class="shortcut-row-label">${escapeHtml(d.label)}</div>
                  <div class="shortcut-row-sub">${escapeHtml(d.desc)}</div>
                </div>
                <div class="shortcut-row-controls">
                  <button type="button" class="btn btn-xs" data-test-shortcut="${escapeHtml(d.id)}" title="Uji aksi ini sekarang">Uji</button>
                  <button type="button" class="btn btn-xs shortcut-key-btn ${isRec ? 'is-recording' : ''} ${!code && !isRec ? 'is-unbound' : ''}" data-record-shortcut="${escapeHtml(d.id)}" title="Klik lalu tekan tombol baru">${escapeHtml(label)}</button>
                </div>
              </div>`;
          })
          .join('');
        return `<div class="shortcut-group-card"><div class="guide-section-title">${escapeHtml(g.label)}</div>${rows}</div>`;
      }).join('');
    }
  }

  document.getElementById('btnRailShortcutConfig')?.addEventListener('click', openShortcutSettings);
  document.getElementById('btnGuideCustomizeShortcuts')?.addEventListener('click', openShortcutSettings);
  document.getElementById('liveShortcutStrip')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-shortcut-cfg]')) {
      openShortcutSettings();
      return;
    }
    const chip = e.target.closest('[data-run-shortcut]');
    if (chip) runShortcutAction(chip.dataset.runShortcut);
  });
  document.getElementById('shortcutEnabledToggle')?.addEventListener('change', (e) => {
    shortcutConfig.enabled = e.target.checked;
    saveShortcutConfig(shortcutConfig);
    renderShortcutUi();
    toast(shortcutConfig.enabled ? 'Shortcut keyboard diaktifkan' : 'Shortcut keyboard dinonaktifkan');
  });
  document.getElementById('shortcutModeSelect')?.addEventListener('change', (e) => {
    shortcutConfig.mode = ['single', 'alt', 'ctrlshift'].includes(e.target.value) ? e.target.value : 'single';
    recordingShortcutId = '';
    saveShortcutConfig(shortcutConfig);
    renderShortcutUi();
    toast(`Mode shortcut: ${shortcutConfig.mode === 'single' ? '1 Tombol Langsung' : shortcutConfig.mode === 'alt' ? 'Alt + Tombol' : 'Ctrl + Shift + Tombol'}`);
  });
  document.getElementById('btnResetShortcuts')?.addEventListener('click', () => {
    recordingShortcutId = '';
    shortcutConfig = buildDefaultShortcutConfig();
    saveShortcutConfig(shortcutConfig);
    renderShortcutUi();
    toast('Shortcut dikembalikan ke pengaturan default!');
  });
  document.getElementById('shortcutBindingsContainer')?.addEventListener('click', (e) => {
    const testBtn = e.target.closest('[data-test-shortcut]');
    if (testBtn) {
      runShortcutAction(testBtn.dataset.testShortcut);
      return;
    }
    const recBtn = e.target.closest('[data-record-shortcut]');
    if (recBtn) {
      const id = recBtn.dataset.recordShortcut;
      recordingShortcutId = recordingShortcutId === id ? '' : id;
      renderShortcutUi();
    }
  });

  function isTypingTarget(el) {
    if (!el || typeof el.closest !== 'function') return false;
    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if (el.isContentEditable) return true;
    if (el.closest('.cs-wrap.open, .dtp-popover.open')) return true;
    return false;
  }

  function handleShortcutEvent(e, fromPreviewIframe = false) {
    // Rebind recording mode (only on top window)
    if (!fromPreviewIframe && recordingShortcutId) {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      if (e.preventDefault) e.preventDefault();
      if (e.code === 'Escape' || e.key === 'Escape') {
        recordingShortcutId = '';
        renderShortcutUi();
        return;
      }
      if (e.code === 'Backspace' || e.code === 'Delete') {
        shortcutConfig.bindings[recordingShortcutId] = '';
        recordingShortcutId = '';
        saveShortcutConfig(shortcutConfig);
        renderShortcutUi();
        toast('Tombol shortcut dikosongkan');
        return;
      }
      const nextCode = e.code || '';
      if (!nextCode) return;
      // If another action already uses this key, clear it to avoid hidden collisions
      const dup = SHORTCUT_DEFS.find((d) => d.id !== recordingShortcutId && shortcutConfig.bindings[d.id] === nextCode);
      if (dup) {
        shortcutConfig.bindings[dup.id] = '';
      }
      shortcutConfig.bindings[recordingShortcutId] = nextCode;
      const doneDef = SHORTCUT_DEFS.find((d) => d.id === recordingShortcutId);
      recordingShortcutId = '';
      saveShortcutConfig(shortcutConfig);
      renderShortcutUi();
      const label = formatShortcutCombo(nextCode, shortcutConfig.mode);
      toast(
        dup
          ? `${doneDef?.label || 'Shortcut'} → ${label} (dipindah dari "${dup.label}")`
          : `${doneDef?.label || 'Shortcut'} diatur ke ${label}`
      );
      return;
    }

    if (e.key === 'Escape' || e.code === 'Escape') {
      document.getElementById('guideModal')?.classList.remove('open');
      document.getElementById('qrModal')?.classList.remove('open');
      return;
    }

    if (!shortcutConfig.enabled || e.repeat) return;
    if (document.querySelector('.modal-backdrop.open')) return;
    if (!fromPreviewIframe) {
      if (isTypingTarget(document.activeElement)) return;
      // Let Space / Enter activate focused buttons/links naturally
      if ((e.code === 'Space' || e.key === ' ') && document.activeElement?.closest?.('button, a, label, summary, [role="button"]')) {
        return;
      }
    }

    const mode = shortcutConfig.mode;
    const alt = Boolean(e.altKey);
    const ctrl = Boolean(e.ctrlKey);
    const shift = Boolean(e.shiftKey);
    const meta = Boolean(e.metaKey);

    if (mode === 'single') {
      if (alt || ctrl || meta || shift) return;
    } else if (mode === 'alt') {
      if (!alt || ctrl || meta) return;
    } else if (mode === 'ctrlshift') {
      if (!ctrl || !shift || alt || meta) return;
    }

    const code = e.code || '';
    if (!code) return;
    const matched = SHORTCUT_DEFS.find((d) => shortcutConfig.bindings[d.id] === code);
    if (!matched) return;
    if (e.preventDefault) e.preventDefault();
    runShortcutAction(matched.id);
  }

  window.__obsHandleShortcutEvent = handleShortcutEvent;
  window.addEventListener('keydown', (e) => handleShortcutEvent(e, false));
  renderShortcutUi();
}

// =========================================================
// INIT
// =========================================================
if (window.location.protocol === 'file:') {
  const warn = document.getElementById('fileProtocolWarn');
  if (warn) warn.style.display = 'block';
}
initCustomSelects();
initIndonesianDateTimePickers();
bindEvents();
connectRealtime();
loadNetworkInfo();
loadHeroCatalog(false);
