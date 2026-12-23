'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  createDefaultState,
  createDefaultBroadcastTheme,
  createDefaultCustomTemplate,
  createDefaultRoster,
  createDefaultDraft,
  createDefaultDraftPicks,
  createDefaultDraftBans,
  createDefaultIngameHud
} = require('./defaultData');

const DATA_DIR = process.env.OBS_DATA_DIR
  ? path.resolve(process.env.OBS_DATA_DIR)
  : path.join(__dirname, '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(path.join(UPLOADS_DIR, 'logos'), { recursive: true });
  fs.mkdirSync(path.join(UPLOADS_DIR, 'events'), { recursive: true });
  fs.mkdirSync(path.join(UPLOADS_DIR, 'sponsors'), { recursive: true });
  fs.mkdirSync(path.join(UPLOADS_DIR, 'templates'), { recursive: true });
  fs.mkdirSync(path.join(UPLOADS_DIR, 'videos'), { recursive: true });
  fs.mkdirSync(path.join(UPLOADS_DIR, 'players'), { recursive: true });
}

function deepMergeDefaults(defaults, saved) {
  if (saved === null || saved === undefined) return structuredClone(defaults);
  if (defaults === null || defaults === undefined) return structuredClone(saved);
  if (Array.isArray(defaults)) {
    return Array.isArray(saved) ? saved : structuredClone(defaults);
  }
  if (typeof defaults === 'object') {
    const savedObj = typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    const out = {};
    const keys = new Set([...Object.keys(defaults), ...Object.keys(savedObj)]);
    for (const k of keys) {
      if (k in defaults) {
        out[k] = deepMergeDefaults(defaults[k], savedObj[k]);
      } else {
        out[k] = savedObj[k];
      }
    }
    return out;
  }
  return typeof saved === typeof defaults ? saved : defaults;
}

class StateStore {
  constructor() {
    ensureDirs();
    this.state = this.load();
    this.syncIntegrity();
    this.listeners = new Set();
  }

  load() {
    const defaults = createDefaultState();
    try {
      if (fs.existsSync(STORE_PATH)) {
        const raw = fs.readFileSync(STORE_PATH, 'utf8');
        const parsed = JSON.parse(raw);
        return deepMergeDefaults(defaults, parsed);
      }
    } catch (err) {
      console.error('[Store] Gagal membaca store.json, menggunakan default:', err.message);
    }
    this.saveImmediate(defaults);
    return defaults;
  }

  saveImmediate(stateObj = this.state) {
    ensureDirs();
    const tmpPath = `${STORE_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(stateObj, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  }

  getState() {
    return this.state;
  }

  getResolvedState() {
    const s = this.state;
    const activeProfile = s.profiles.find((p) => p.id === s.activeProfileId) || s.profiles[0];
    return {
      ...s,
      activeProfile,
      serverTime: Date.now(),
      serverVersion: '20261223-mode1'
    };
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    this.saveImmediate();
    const payload = this.getResolvedState();
    for (const fn of this.listeners) {
      try {
        fn(payload);
      } catch (err) {
        console.error('[Store] Listener error:', err.message);
      }
    }
  }

  mutate(mutatorFn) {
    mutatorFn(this.state);
    this.syncIntegrity();
    this.notify();
    return this.getResolvedState();
  }

  syncIntegrity() {
    const s = this.state;
    s.scheduleMode = s.scheduleMode === 'database' ? 'database' : 'free';
    if (!s.profiles || s.profiles.length === 0) {
      s.profiles = createDefaultState().profiles;
    }
    if (!s.profiles.some((p) => p.id === s.activeProfileId)) {
      s.activeProfileId = s.profiles[0].id;
    }

    // Ensure every profile has customTemplate & unified broadcast theme defaults (backwards compatible)
    const tplDefault = createDefaultCustomTemplate();
    const themeDefault = createDefaultBroadcastTheme();
    for (const p of s.profiles) {
      p.customTemplate = deepMergeDefaults(tplDefault, p.customTemplate);
      p.theme = deepMergeDefaults(themeDefault, p.theme);
    }

    // Ensure every team has a normalized 5-slot roster array
    for (const t of s.teams || []) {
      const existing = Array.isArray(t.roster) ? t.roster : [];
      t.roster = createDefaultRoster().map((def, idx) => {
        const slot = existing[idx] && typeof existing[idx] === 'object' ? existing[idx] : {};
        return {
          name: String(slot.name || '').trim(),
          role: String(slot.role || '').trim(),
          photoUrl: String(slot.photoUrl || '')
        };
      });
    }

    // Ensure draft pick state and fixed 5-slot pick/ban arrays are normalized
    s.draft = deepMergeDefaults(createDefaultDraft(), s.draft);
    const normPickArr = (arr) =>
      createDefaultDraftPicks().map((def, idx) => {
        const slot = Array.isArray(arr) && arr[idx] && typeof arr[idx] === 'object' ? arr[idx] : {};
        return {
          heroId: String(slot.heroId || ''),
          heroName: String(slot.heroName || ''),
          portraitUrl: String(slot.portraitUrl || ''),
          avatarUrl: String(slot.avatarUrl || ''),
          playerName: String(slot.playerName || ''),
          revised: Boolean(slot.revised),
          revisedFrom: String(slot.revisedFrom || ''),
          revisedAt: Number(slot.revisedAt) || 0
        };
      });
    const normBanArr = (arr) =>
      createDefaultDraftBans().map((def, idx) => {
        const slot = Array.isArray(arr) && arr[idx] && typeof arr[idx] === 'object' ? arr[idx] : {};
        return {
          heroId: String(slot.heroId || ''),
          heroName: String(slot.heroName || ''),
          bannerUrl: String(slot.bannerUrl || ''),
          avatarUrl: String(slot.avatarUrl || ''),
          skipped: Boolean(slot.skipped),
          revised: Boolean(slot.revised),
          revisedFrom: String(slot.revisedFrom || ''),
          revisedAt: Number(slot.revisedAt) || 0
        };
      });
    s.draft.picksA = normPickArr(s.draft.picksA);
    s.draft.picksB = normPickArr(s.draft.picksB);
    s.draft.bansA = normBanArr(s.draft.bansA);
    s.draft.bansB = normBanArr(s.draft.bansB);
    s.draft.revisionLog = Array.isArray(s.draft.revisionLog)
      ? s.draft.revisionLog
          .filter((item) => item && typeof item === 'object')
          .slice(-20)
          .map((item) => ({
            id: String(item.id || ''),
            ts: Number(item.ts) || 0,
            side: item.side === 'B' ? 'B' : 'A',
            type: item.type === 'ban' ? 'ban' : 'pick',
            index: Math.max(0, Math.min(4, Number(item.index) || 0)),
            from: String(item.from || ''),
            to: String(item.to || ''),
            note: String(item.note || '').trim()
          }))
      : [];
    s.draft.globalBannedHeroes = Array.isArray(s.draft.globalBannedHeroes)
      ? s.draft.globalBannedHeroes
          .map((g) => ({
            id: String(g?.id || ''),
            name: String(g?.name || '').trim(),
            avatarUrl: String(g?.avatarUrl || '')
          }))
          .filter((g) => g.name)
      : [];
    const expectedTotal = s.draft.mode === 'ranked-6' ? 16 : 20;
    s.draft.totalSteps = expectedTotal;

    // Normalize optional MLBB In-Game HUD & Telemetry state (backwards compatible)
    s.ingameHud = deepMergeDefaults(createDefaultIngameHud(), s.ingameHud);
    const st = s.ingameHud.stats || {};
    st.killsA = Math.max(0, Math.min(200, Number(st.killsA) || 0));
    st.killsB = Math.max(0, Math.min(200, Number(st.killsB) || 0));
    st.goldA = Math.max(0, Math.min(250000, Number(st.goldA) || 0));
    st.goldB = Math.max(0, Math.min(250000, Number(st.goldB) || 0));
    st.turretsA = Math.max(0, Math.min(9, Number(st.turretsA) || 0));
    st.turretsB = Math.max(0, Math.min(9, Number(st.turretsB) || 0));
    st.turtlesA = Math.max(0, Math.min(10, Number(st.turtlesA) || 0));
    st.turtlesB = Math.max(0, Math.min(10, Number(st.turtlesB) || 0));
    st.lordsA = Math.max(0, Math.min(15, Number(st.lordsA) || 0));
    st.lordsB = Math.max(0, Math.min(15, Number(st.lordsB) || 0));
    s.ingameHud.stats = st;

    // Clamp scores to valid range based on bestOf
    const maxWins = Math.ceil((Number(s.live.bestOf) || 3) / 2);
    s.live.scoreA = Math.max(0, Math.min(maxWins, Number(s.live.scoreA) || 0));
    s.live.scoreB = Math.max(0, Math.min(maxWins, Number(s.live.scoreB) || 0));

    // Sync live team metadata if linked to team DB
    if (s.live.teamAId) {
      const teamA = s.teams.find((t) => t.id === s.live.teamAId);
      if (teamA) {
        s.live.teamAName = teamA.name;
        s.live.teamALogo = teamA.logoUrl || '';
      }
    }
    if (s.live.teamBId) {
      const teamB = s.teams.find((t) => t.id === s.live.teamBId);
      if (teamB) {
        s.live.teamBName = teamB.name;
        s.live.teamBLogo = teamB.logoUrl || '';
      }
    }

    // Sync live score/stage back to currentMatch if linked
    if (s.live.currentMatchId) {
      const match = s.matches.find((m) => m.id === s.live.currentMatchId);
      if (match) {
        match.teamAId = s.live.teamAId;
        match.teamBId = s.live.teamBId;
        match.scoreA = s.live.scoreA;
        match.scoreB = s.live.scoreB;
        match.bestOf = s.live.bestOf;
        match.stage = s.live.stage;
        match.day = s.live.day;
      }
    }
  }

  replaceAll(newState) {
    const defaults = createDefaultState();
    this.state = deepMergeDefaults(defaults, newState);
    this.syncIntegrity();
    this.notify();
    return this.getResolvedState();
  }

  resetDefaults() {
    this.state = createDefaultState();
    this.notify();
    return this.getResolvedState();
  }
}

module.exports = { StateStore, DATA_DIR, UPLOADS_DIR };
