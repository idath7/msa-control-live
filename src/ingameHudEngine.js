'use strict';

const crypto = require('crypto');
const { createDefaultIngameHud, createDefaultHudCustomColors } = require('./defaultData');

const VALID_LAYOUTS = new Set(['classic', 'classic-plus', 'mlbb-pro']);
const VALID_EVENTS = new Set([
  'turtle',
  'lord',
  'first-blood',
  'wipe-out',
  'maniac',
  'savage',
  'gold-lead',
  'pause',
  'custom'
]);

function clampInt(val, min, max, fallback = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampFloat(val, min, max, fallback = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function formatGoldShort(gold) {
  const g = Math.max(0, Number(gold) || 0);
  if (g >= 1000) return `${(g / 1000).toFixed(1)}K`;
  return String(Math.round(g));
}

function getLiveElapsedSec(hud) {
  const c = hud?.matchClock || {};
  const base = Math.max(0, Number(c.elapsedSec) || 0);
  if (c.running && c.startedAt) {
    return base + Math.max(0, Math.floor((Date.now() - c.startedAt) / 1000));
  }
  return base;
}

function normalizeOcrRegions(input) {
  const def = createDefaultIngameHud().ocrRegions;
  const out = {};
  for (const key of Object.keys(def)) {
    const src = input && input[key] && typeof input[key] === 'object' ? input[key] : def[key];
    const x = clampFloat(src.x, 0, 0.98, def[key].x);
    const y = clampFloat(src.y, 0, 0.98, def[key].y);
    const w = clampFloat(src.w, 0.008, 0.5, def[key].w);
    const h = clampFloat(src.h, 0.01, 0.3, def[key].h);
    out[key] = {
      x: Math.min(x, 1 - w),
      y: Math.min(y, 1 - h),
      w,
      h
    };
  }
  return out;
}

function resolveLordTierLabel(elapsedSec) {
  if (elapsedSec >= 18 * 60) return 'EVOLVED LORD SLAIN';
  if (elapsedSec >= 12 * 60) return 'ENHANCED LORD SLAIN';
  return 'LORD SLAIN';
}

function resolveTeamName(state, side) {
  if (side === 'A') return String(state?.live?.teamAName || 'BLUE SIDE').trim();
  if (side === 'B') return String(state?.live?.teamBName || 'RED SIDE').trim();
  return '';
}

function resolveDraftSlotMedia(state, side, slotIndex) {
  if (slotIndex === undefined || slotIndex === null || slotIndex === '') return null;
  const idx = Number(slotIndex);
  if (!Number.isInteger(idx) || idx < 0 || idx > 4) return null;
  const picks = side === 'B' ? state?.draft?.picksB : state?.draft?.picksA;
  const slot = picks?.[idx];
  const teamId = side === 'B' ? state?.live?.teamBId : state?.live?.teamAId;
  const team = (state?.teams || []).find((t) => t.id === teamId);
  const rosterName = team?.roster?.[idx]?.name || '';
  return {
    heroName: String(slot?.heroName || '').trim(),
    heroPortraitUrl: String(slot?.avatarUrl || slot?.portraitUrl || '').trim(),
    playerName: String(slot?.playerName || rosterName || `PLAYER ${idx + 1}`).trim()
  };
}

function startObjectiveRespawn(hud, type, side = '') {
  const sec = type === 'lord' ? 180 : 120;
  hud.objectiveTimer = {
    type,
    label: type === 'lord' ? 'LORD RESPAWN' : 'TURTLE RESPAWN',
    side: side === 'A' || side === 'B' ? side : '',
    remainingSec: sec,
    running: true,
    endAt: Date.now() + sec * 1000,
    spawnedAt: 0
  };
}

function setActivePopup(hud, opts = {}) {
  const now = Date.now();
  const isPause = opts.type === 'pause';
  hud.activePopup = {
    id: `evt-${now}-${Math.floor(Math.random() * 9999)}`,
    type: String(opts.type || 'custom'),
    side: opts.side === 'A' || opts.side === 'B' ? opts.side : 'neutral',
    title: String(opts.title || 'IN-GAME EVENT').trim().toUpperCase(),
    subtitle: String(opts.subtitle || '').trim(),
    heroName: String(opts.heroName || '').trim(),
    heroPortraitUrl: String(opts.heroPortraitUrl || '').trim(),
    playerName: String(opts.playerName || '').trim(),
    shownAt: now,
    durationSec: isPause ? 0 : clampInt(opts.durationSec, 2, 30, 5),
    visible: true
  };
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const HUD_COLOR_KEYS = [
  'accent',
  'accent2',
  'accentBottom',
  'onAccent',
  'sideBlueAccent',
  'sideRedAccent',
  'sideBlueBottom',
  'sideRedBottom',
  'logoBg',
  'frameBorder',
  'centerBg',
  'clockBg',
  'clockText',
  'telemetryBg',
  'goldText',
  'telemetryLabel',
  'telemetryIcon',
  'wingBgTop',
  'wingBgBottom',
  'slashColor',
  'teamNameColor',
  'killBg',
  'killText',
  'pipActive',
  'pipInactive',
  'seasonBg',
  'seasonText',
  'stageBg',
  'dayText',
  'stageText',
  'sponsorBg',
  'goldLeadBg',
  'goldLeadText',
  'goldLeadValBg',
  'goldLeadValText',
  'metaBg',
  'metaText',
  'liveDotColor',
  'casterTagBg',
  'casterTagText',
  'casterNameBg',
  'casterNameText',
  // Legacy aliases
  'bgDeep',
  'bgSub',
  'text',
  'muted'
];

function sanitizeHudColors(input, base = null) {
  const defaults = createDefaultHudCustomColors();
  const out = { ...defaults, ...(base && typeof base === 'object' ? base : {}) };
  if (!input || typeof input !== 'object') return out;
  if (typeof input.useGradient === 'boolean') out.useGradient = input.useGradient;
  if (input.gradientAngle !== undefined) {
    out.gradientAngle = clampInt(input.gradientAngle, 0, 360, out.gradientAngle ?? 120);
  }
  if (input.slashOpacity !== undefined) {
    out.slashOpacity = clampInt(input.slashOpacity, 0, 60, out.slashOpacity ?? 18);
  }
  for (const key of HUD_COLOR_KEYS) {
    if (typeof input[key] === 'string' && HEX_COLOR_RE.test(input[key].trim())) {
      out[key] = input[key].trim().toLowerCase();
    }
  }
  return out;
}

function ensureHudColorPresets(hud) {
  if (!Array.isArray(hud.colorPresets)) hud.colorPresets = [];
  if (typeof hud.activeColorPresetId !== 'string') hud.activeColorPresetId = '';
}

function saveHudColorPreset(hud, body = {}) {
  ensureHudColorPresets(hud);
  const name = String(body.name || '').trim().slice(0, 40);
  if (!name) throw new Error('Nama preset warna wajib diisi.');
  if (hud.colorPresets.length >= 30) throw new Error('Maksimal 30 preset warna Pro HUD tersimpan.');
  const dup = hud.colorPresets.find((p) => String(p.name || '').toLowerCase() === name.toLowerCase());
  if (dup) throw new Error(`Preset warna "${name}" sudah ada.`);

  const colors = sanitizeHudColors(body.colors, hud.customColors);
  const id = `hp-${crypto.randomBytes(4).toString('hex')}`;
  const preset = { id, name, updatedAt: Date.now(), colors };
  hud.colorPresets.push(preset);
  hud.customColors = { ...colors };
  hud.accentStyle = 'custom';
  hud.activeColorPresetId = id;
  return preset;
}

function updateHudColorPreset(hud, id, body = {}) {
  ensureHudColorPresets(hud);
  const preset = hud.colorPresets.find((p) => p.id === id);
  if (!preset) {
    const err = new Error('Preset warna tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }
  if (typeof body.name === 'string') {
    const nextName = body.name.trim().slice(0, 40);
    if (!nextName) throw new Error('Nama preset warna tidak boleh kosong.');
    const dup = hud.colorPresets.find(
      (p) => p.id !== id && String(p.name || '').toLowerCase() === nextName.toLowerCase()
    );
    if (dup) throw new Error(`Preset warna "${nextName}" sudah ada.`);
    preset.name = nextName;
  }
  if (body.useCurrent) {
    preset.colors = sanitizeHudColors(hud.customColors, preset.colors);
  } else if (body.colors && typeof body.colors === 'object') {
    preset.colors = sanitizeHudColors(body.colors, preset.colors);
  }
  preset.updatedAt = Date.now();
  return preset;
}

function applyHudColorPreset(hud, id) {
  ensureHudColorPresets(hud);
  const preset = hud.colorPresets.find((p) => p.id === id);
  if (!preset) {
    const err = new Error('Preset warna tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }
  hud.customColors = sanitizeHudColors(preset.colors);
  hud.accentStyle = 'custom';
  hud.activeColorPresetId = preset.id;
  return preset;
}

function deleteHudColorPreset(hud, id) {
  ensureHudColorPresets(hud);
  const idx = hud.colorPresets.findIndex((p) => p.id === id);
  if (idx < 0) {
    const err = new Error('Preset warna tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }
  const [removed] = hud.colorPresets.splice(idx, 1);
  if (hud.activeColorPresetId === id) {
    hud.activeColorPresetId = '';
  }
  return removed;
}

function applyIngameHudPatch(hud, body = {}) {
  ensureHudColorPresets(hud);
  if (typeof body.enabled === 'boolean') hud.enabled = body.enabled;
  if (typeof body.layoutMode === 'string' && VALID_LAYOUTS.has(body.layoutMode)) {
    hud.layoutMode = body.layoutMode;
  }
  if (typeof body.accentStyle === 'string' && ['esports-crimson', 'mpl-gold', 'theme', 'custom'].includes(body.accentStyle)) {
    hud.accentStyle = body.accentStyle;
    if (body.accentStyle !== 'custom') hud.activeColorPresetId = '';
  }
  if (typeof body.logoLayout === 'string' && ['oversized', 'inline'].includes(body.logoLayout)) {
    hud.logoLayout = body.logoLayout;
  }
  if (body.customColors && typeof body.customColors === 'object') {
    hud.customColors = sanitizeHudColors(body.customColors, hud.customColors);
  }
  if (typeof body.showDraftStrip === 'boolean') hud.showDraftStrip = body.showDraftStrip;
  if (typeof body.sideHeroesEnabled === 'boolean') hud.sideHeroesEnabled = body.sideHeroesEnabled;
  if (typeof body.sideHeroesMode === 'string' && ['hero-only', 'solid', 'frame'].includes(body.sideHeroesMode)) {
    hud.sideHeroesMode = body.sideHeroesMode;
  }
  if (typeof body.sideHeroesShowKda === 'boolean') hud.sideHeroesShowKda = body.sideHeroesShowKda;
  if (body.sideHeroesTopPx !== undefined) {
    hud.sideHeroesTopPx = clampInt(body.sideHeroesTopPx, 220, 480, hud.sideHeroesTopPx ?? 300);
  }
  if (typeof body.showGoldDiffBar === 'boolean') hud.showGoldDiffBar = body.showGoldDiffBar;
  if (typeof body.showObjectiveTimers === 'boolean') hud.showObjectiveTimers = body.showObjectiveTimers;
  if (typeof body.showEventPopups === 'boolean') hud.showEventPopups = body.showEventPopups;
  if (typeof body.autoDetectEvents === 'boolean') hud.autoDetectEvents = body.autoDetectEvents;
  if (typeof body.telemetryApiKey === 'string') hud.telemetryApiKey = body.telemetryApiKey.trim();
  if (typeof body.paused === 'boolean') {
    hud.paused = body.paused;
    if (body.paused) {
      if (hud.matchClock.running) {
        hud.matchClock.elapsedSec = getLiveElapsedSec(hud);
        hud.matchClock.running = false;
        hud.matchClock.startedAt = null;
      }
      setActivePopup(hud, {
        type: 'pause',
        side: 'neutral',
        title: 'TECHNICAL PAUSE',
        subtitle: 'PERTANDINGAN DIHENTIKAN SEMENTARA',
        durationSec: 0
      });
    } else if (hud.activePopup?.type === 'pause') {
      hud.activePopup.visible = false;
    }
  }
  if (body.ocrRegions && typeof body.ocrRegions === 'object') {
    hud.ocrRegions = normalizeOcrRegions({ ...hud.ocrRegions, ...body.ocrRegions });
  }
  return hud;
}

/**
 * Accepts live gameplay telemetry from Browser OCR, Operator Desk, or External LAN Webhook.
 * Applies anti-jitter guardrails for OCR frames and automatically triggers objective/milestone events.
 */
function applyIngameTelemetry(state, body = {}) {
  const hud = state.ingameHud;
  const source = ['browser-ocr', 'external-api', 'manual'].includes(body.source) ? body.source : 'external-api';
  const isOcr = source === 'browser-ocr' && !body.forceSync;
  const prev = { ...hud.stats };
  const rejectedFields = [];

  const applyNumeric = (field, rawVal, min, max, maxOcrJumpUp, maxOcrDropDown, maxOcrFromZero = null) => {
    if (rawVal === undefined || rawVal === null || rawVal === '') return;
    const next = clampInt(rawVal, min, max, null);
    if (next === null) return;
    const cur = Number(hud.stats[field]) || 0;
    if (isOcr) {
      if (cur > 0 && (next - cur > maxOcrJumpUp || cur - next > maxOcrDropDown)) {
        rejectedFields.push(field);
        return;
      }
      if (cur === 0 && maxOcrFromZero !== null && next > maxOcrFromZero) {
        rejectedFields.push(field);
        return;
      }
    }
    hud.stats[field] = next;
  };

  // Support optional shorthand delta updates for manual operators
  if (body.delta && typeof body.delta === 'object') {
    for (const [k, d] of Object.entries(body.delta)) {
      if (k in hud.stats) {
        const cur = Number(hud.stats[k]) || 0;
        const maxLim = k.startsWith('gold') ? 250000 : k.startsWith('turret') ? 9 : k.startsWith('kill') ? 200 : 20;
        hud.stats[k] = clampInt(cur + (Number(d) || 0), 0, maxLim, cur);
      }
    }
  }

  // Allow gold in thousands (goldAK: 42.3) or raw gold (goldA: 42300)
  const rawGoldA = body.goldA !== undefined ? body.goldA : body.goldAK !== undefined ? Math.round(Number(body.goldAK) * 1000) : undefined;
  const rawGoldB = body.goldB !== undefined ? body.goldB : body.goldBK !== undefined ? Math.round(Number(body.goldBK) * 1000) : undefined;

  applyNumeric('killsA', body.killsA, 0, 200, 5, 0);
  applyNumeric('killsB', body.killsB, 0, 200, 5, 0);
  applyNumeric('goldA', rawGoldA, 0, 250000, 12000, 0);
  applyNumeric('goldB', rawGoldB, 0, 250000, 12000, 0);
  applyNumeric('turretsA', body.turretsA, 0, 9, 2, 0);
  applyNumeric('turretsB', body.turretsB, 0, 9, 2, 0);
  applyNumeric('turtlesA', body.turtlesA, 0, 10, 1, 0, 2);
  applyNumeric('turtlesB', body.turtlesB, 0, 10, 1, 0, 2);
  applyNumeric('lordsA', body.lordsA, 0, 15, 1, 0, 2);
  applyNumeric('lordsB', body.lordsB, 0, 15, 1, 0, 2);

  // Optional per-player telemetry for Left/Right 5-Hero flank panels (via External API / CV scripts)
  const syncPlayers = (key, arr) => {
    if (!Array.isArray(arr)) return;
    if (!Array.isArray(hud[key]) || hud[key].length !== 5) {
      hud[key] = Array.from({ length: 5 }, () => ({ level: 0, kills: 0, deaths: 0, assists: 0 }));
    }
    for (let i = 0; i < 5; i++) {
      const p = arr[i];
      if (!p || typeof p !== 'object') continue;
      const cur = hud[key][i] || { level: 0, kills: 0, deaths: 0, assists: 0 };
      hud[key][i] = {
        level: p.level !== undefined ? clampInt(p.level, 0, 15, cur.level) : cur.level,
        kills: p.kills !== undefined ? clampInt(p.kills, 0, 99, cur.kills) : cur.kills,
        deaths: p.deaths !== undefined ? clampInt(p.deaths, 0, 99, cur.deaths) : cur.deaths,
        assists: p.assists !== undefined ? clampInt(p.assists, 0, 99, cur.assists) : cur.assists
      };
    }
  };
  syncPlayers('playersA', body.playersA);
  syncPlayers('playersB', body.playersB);

  if (body.gameTimeSec !== undefined && body.gameTimeSec !== null && body.gameTimeSec !== '') {
    const nextSec = clampInt(body.gameTimeSec, 0, 5400, null);
    if (nextSec !== null) {
      const curSec = getLiveElapsedSec(hud);
      const ocrBackwards = isOcr && curSec > 0 && nextSec < curSec;
      const ocrOutlier = isOcr && curSec > 10 && Math.abs(nextSec - curSec) > 45;
      if (ocrBackwards || ocrOutlier) {
        rejectedFields.push('gameTimeSec');
      } else {
        hud.matchClock.elapsedSec = nextSec;
        if (hud.matchClock.running) {
          hud.matchClock.startedAt = Date.now();
        }
      }
    }
  }

  if (typeof body.paused === 'boolean' && body.paused !== hud.paused) {
    applyIngameHudPatch(hud, { paused: body.paused });
  }

  hud.telemetrySource = source;
  hud.lastTelemetryAt = Date.now();

  const elapsedSec = getLiveElapsedSec(hud);
  const autoEvents = [];
  const calcGoldMilestoneKey = () => {
    const diff = hud.stats.goldA - hud.stats.goldB;
    const absDiff = Math.abs(diff);
    const milestone = absDiff >= 15000 ? 15000 : absDiff >= 10000 ? 10000 : absDiff >= 5000 ? 5000 : 0;
    const leadSide = diff > 0 ? 'A' : 'B';
    return { absDiff, leadSide, milestone, milestoneKey: milestone > 0 ? `${leadSide}-${milestone}` : '' };
  };

  // Never auto-trigger popups or respawn timers from forceSync OR browser-ocr (OCR only mirrors raw scoreboard numbers!)
  if (body.forceSync || source === 'browser-ocr') {
    hud.lastGoldMilestone = calcGoldMilestoneKey().milestoneKey;
  } else if (hud.autoDetectEvents === true && hud.showEventPopups !== false && !hud.paused) {
    // 1. Lord Slain (only on +1 step so joining a replay mid-game never fires a false popup)
    if (hud.stats.lordsA === prev.lordsA + 1) {
      const title = resolveLordTierLabel(elapsedSec);
      setActivePopup(hud, {
        type: 'lord',
        side: 'A',
        title,
        subtitle: `DIAMANKAN OLEH ${resolveTeamName(state, 'A')}`,
        durationSec: 6
      });
      startObjectiveRespawn(hud, 'lord', 'A');
      autoEvents.push({ type: 'lord', side: 'A', title });
    } else if (hud.stats.lordsB === prev.lordsB + 1) {
      const title = resolveLordTierLabel(elapsedSec);
      setActivePopup(hud, {
        type: 'lord',
        side: 'B',
        title,
        subtitle: `DIAMANKAN OLEH ${resolveTeamName(state, 'B')}`,
        durationSec: 6
      });
      startObjectiveRespawn(hud, 'lord', 'B');
      autoEvents.push({ type: 'lord', side: 'B', title });
    } else if (hud.stats.turtlesA === prev.turtlesA + 1) {
      // 2. Turtle Slain
      setActivePopup(hud, {
        type: 'turtle',
        side: 'A',
        title: 'TURTLE SLAIN',
        subtitle: `DIAMANKAN OLEH ${resolveTeamName(state, 'A')}`,
        durationSec: 5
      });
      if (elapsedSec < 8 * 60) startObjectiveRespawn(hud, 'turtle', 'A');
      autoEvents.push({ type: 'turtle', side: 'A' });
    } else if (hud.stats.turtlesB === prev.turtlesB + 1) {
      setActivePopup(hud, {
        type: 'turtle',
        side: 'B',
        title: 'TURTLE SLAIN',
        subtitle: `DIAMANKAN OLEH ${resolveTeamName(state, 'B')}`,
        durationSec: 5
      });
      if (elapsedSec < 8 * 60) startObjectiveRespawn(hud, 'turtle', 'B');
      autoEvents.push({ type: 'turtle', side: 'B' });
    } else if (
      prev.killsA + prev.killsB === 0 &&
      hud.stats.killsA + hud.stats.killsB >= 1 &&
      hud.stats.killsA + hud.stats.killsB <= 2
    ) {
      // 3. First Blood (only on 0 -> 1 or 0 -> 2, never when syncing mid-game 0 -> 30!)
      const fbSide = hud.stats.killsA > 0 ? 'A' : 'B';
      setActivePopup(hud, {
        type: 'first-blood',
        side: fbSide,
        title: 'FIRST BLOOD',
        subtitle: resolveTeamName(state, fbSide),
        durationSec: 5
      });
      autoEvents.push({ type: 'first-blood', side: fbSide });
    } else {
      // 4. Gold Lead Milestone (+5k / +10k / +15k)
      const { absDiff, leadSide, milestone, milestoneKey } = calcGoldMilestoneKey();
      if (milestone > 0 && milestoneKey !== hud.lastGoldMilestone) {
        hud.lastGoldMilestone = milestoneKey;
        setActivePopup(hud, {
          type: 'gold-lead',
          side: leadSide,
          title: `GOLD LEAD +${formatGoldShort(absDiff)}`,
          subtitle: `${resolveTeamName(state, leadSide)} UNGGUL EKONOMI`,
          durationSec: 5
        });
        autoEvents.push({ type: 'gold-lead', side: leadSide, diff: absDiff });
      }
    }
  }

  return { hud, rejectedFields, autoEvents };
}

function triggerIngameEvent(state, body = {}) {
  const hud = state.ingameHud;
  if (body.action === 'hide' || body.visible === false) {
    hud.activePopup.visible = false;
    if (hud.activePopup.type === 'pause') {
      hud.paused = false;
    }
    return hud;
  }

  const type = VALID_EVENTS.has(body.type) ? body.type : 'custom';
  const side = body.side === 'B' ? 'B' : body.side === 'A' ? 'A' : 'neutral';
  const teamName = resolveTeamName(state, side);
  const slotMedia = side !== 'neutral' ? resolveDraftSlotMedia(state, side, body.slotIndex) : null;
  const elapsedSec = getLiveElapsedSec(hud);

  const heroName = String(body.heroName || slotMedia?.heroName || '').trim();
  const heroPortraitUrl = String(body.heroPortraitUrl || slotMedia?.heroPortraitUrl || '').trim();
  const playerName = String(body.playerName || slotMedia?.playerName || '').trim();

  let defaultTitle = 'MOMEN PENTING';
  let defaultSub = teamName;
  let durationSec = clampInt(body.durationSec, 2, 30, 5);

  switch (type) {
    case 'turtle':
      defaultTitle = 'TURTLE SLAIN';
      defaultSub = teamName ? `DIAMANKAN OLEH ${teamName}` : 'OBJECTIVE SECURED';
      if (body.countObjective !== false && side === 'A') hud.stats.turtlesA = clampInt(hud.stats.turtlesA + 1, 0, 10);
      if (body.countObjective !== false && side === 'B') hud.stats.turtlesB = clampInt(hud.stats.turtlesB + 1, 0, 10);
      if (body.startRespawn !== false) startObjectiveRespawn(hud, 'turtle', side);
      break;
    case 'lord':
      defaultTitle = resolveLordTierLabel(elapsedSec);
      defaultSub = teamName ? `DIAMANKAN OLEH ${teamName}` : 'LORD SECURED';
      durationSec = clampInt(body.durationSec, 2, 30, 6);
      if (body.countObjective !== false && side === 'A') hud.stats.lordsA = clampInt(hud.stats.lordsA + 1, 0, 15);
      if (body.countObjective !== false && side === 'B') hud.stats.lordsB = clampInt(hud.stats.lordsB + 1, 0, 15);
      if (body.startRespawn !== false) startObjectiveRespawn(hud, 'lord', side);
      break;
    case 'first-blood':
      defaultTitle = 'FIRST BLOOD';
      defaultSub = playerName ? `${playerName}${heroName ? ` (${heroName})` : ''} • ${teamName}` : teamName;
      break;
    case 'wipe-out':
      defaultTitle = 'WIPE OUT';
      defaultSub = teamName ? `${teamName} MENYAPU BERSIH LAWAN!` : 'ALL ENEMIES ELIMINATED';
      durationSec = clampInt(body.durationSec, 2, 30, 6);
      break;
    case 'maniac':
      defaultTitle = 'MANIAC!';
      defaultSub = playerName ? `${playerName}${heroName ? ` • ${heroName}` : ''}` : teamName;
      durationSec = clampInt(body.durationSec, 2, 30, 6);
      break;
    case 'savage':
      defaultTitle = 'SAVAGE!';
      defaultSub = playerName ? `${playerName}${heroName ? ` • ${heroName}` : ''}` : teamName;
      durationSec = clampInt(body.durationSec, 2, 30, 7);
      break;
    case 'gold-lead': {
      const diff = hud.stats.goldA - hud.stats.goldB;
      const autoSide = side !== 'neutral' ? side : diff >= 0 ? 'A' : 'B';
      const leadAmt = Math.abs(diff);
      defaultTitle = leadAmt > 0 ? `GOLD LEAD +${formatGoldShort(leadAmt)}` : 'ECONOMIC ADVANTAGE';
      defaultSub = `${resolveTeamName(state, autoSide)} UNGGUL GOLD`;
      break;
    }
    case 'pause':
      hud.paused = true;
      if (hud.matchClock.running) {
        hud.matchClock.elapsedSec = getLiveElapsedSec(hud);
        hud.matchClock.running = false;
        hud.matchClock.startedAt = null;
      }
      defaultTitle = 'TECHNICAL PAUSE';
      defaultSub = 'PERTANDINGAN DIHENTIKAN SEMENTARA';
      durationSec = 0;
      break;
    default:
      break;
  }

  setActivePopup(hud, {
    type,
    side: type === 'gold-lead' && side === 'neutral' ? (hud.stats.goldA >= hud.stats.goldB ? 'A' : 'B') : side,
    title: body.title || defaultTitle,
    subtitle: body.subtitle || defaultSub,
    heroName,
    heroPortraitUrl,
    playerName,
    durationSec
  });

  return hud;
}

function applyIngameTimer(hud, body = {}) {
  const action = String(body.action || '').trim();
  const now = Date.now();

  if (action === 'start') {
    if (!hud.matchClock.running) {
      hud.matchClock.running = true;
      hud.matchClock.startedAt = now;
    }
    hud.paused = false;
    if (hud.activePopup?.type === 'pause') hud.activePopup.visible = false;
  } else if (action === 'pause') {
    if (hud.matchClock.running) {
      hud.matchClock.elapsedSec = getLiveElapsedSec(hud);
      hud.matchClock.running = false;
      hud.matchClock.startedAt = null;
    }
  } else if (action === 'reset') {
    hud.matchClock = { elapsedSec: 0, running: false, startedAt: null };
  } else if (action === 'set') {
    const sec = clampInt(body.seconds, 0, 5400, 0);
    hud.matchClock.elapsedSec = sec;
    if (hud.matchClock.running) hud.matchClock.startedAt = now;
  } else if (action === 'start-turtle') {
    startObjectiveRespawn(hud, 'turtle', body.side || '');
  } else if (action === 'start-lord') {
    startObjectiveRespawn(hud, 'lord', body.side || '');
  } else if (action === 'clear-objective') {
    hud.objectiveTimer = { type: '', label: '', side: '', remainingSec: 0, running: false, endAt: null, spawnedAt: 0 };
  }
  return hud;
}

function resetIngameHudStats(hud) {
  const def = createDefaultIngameHud();
  hud.stats = { ...def.stats };
  hud.matchClock = { ...def.matchClock };
  hud.objectiveTimer = { ...def.objectiveTimer };
  hud.activePopup = { ...def.activePopup };
  hud.paused = false;
  hud.lastGoldMilestone = '';
  hud.lastTelemetryAt = 0;
  hud.playersA = def.playersA.map((p) => ({ ...p }));
  hud.playersB = def.playersB.map((p) => ({ ...p }));
  return hud;
}

function tickIngameHud(hud) {
  if (!hud) return false;
  let changed = false;
  const now = Date.now();

  if (hud.activePopup?.visible && hud.activePopup.durationSec > 0 && hud.activePopup.shownAt > 0) {
    if (now - hud.activePopup.shownAt >= hud.activePopup.durationSec * 1000) {
      hud.activePopup.visible = false;
      changed = true;
    }
  }

  const obj = hud.objectiveTimer;
  if (obj?.running && obj.endAt) {
    const left = Math.max(0, Math.ceil((obj.endAt - now) / 1000));
    if (left <= 0) {
      obj.running = false;
      obj.remainingSec = 0;
      obj.endAt = null;
      obj.spawnedAt = now;
      obj.label = obj.type === 'lord' ? 'LORD SPAWNED' : 'TURTLE SPAWNED';
      changed = true;
    }
  } else if (obj?.spawnedAt && now - obj.spawnedAt >= 6500) {
    hud.objectiveTimer = { type: '', label: '', side: '', remainingSec: 0, running: false, endAt: null, spawnedAt: 0 };
    changed = true;
  }

  return changed;
}

module.exports = {
  normalizeOcrRegions,
  formatGoldShort,
  getLiveElapsedSec,
  applyIngameHudPatch,
  saveHudColorPreset,
  updateHudColorPreset,
  applyHudColorPreset,
  deleteHudColorPreset,
  applyIngameTelemetry,
  triggerIngameEvent,
  applyIngameTimer,
  resetIngameHudStats,
  tickIngameHud
};
