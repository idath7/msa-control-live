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

function snapshotLiveMatch(live = {}) {
  return {
    currentMatchId: String(live.currentMatchId || ''),
    teamAId: String(live.teamAId || ''),
    teamBId: String(live.teamBId || ''),
    teamAName: String(live.teamAName || 'TIM KIRI'),
    teamBName: String(live.teamBName || 'TIM KANAN'),
    teamALogo: String(live.teamALogo || ''),
    teamBLogo: String(live.teamBLogo || ''),
    scoreA: Number(live.scoreA) || 0,
    scoreB: Number(live.scoreB) || 0,
    bestOf: Number(live.bestOf) || 3,
    stage: String(live.stage || '8 BESAR'),
    day: Number(live.day) || 1,
    matchStatus: String(live.matchStatus || 'upcoming'),
    matchStartedAt: live.matchStartedAt || null,
    matchFinishedAt: live.matchFinishedAt || null
  };
}

function applyEmptyLiveMatch(live) {
  live.currentMatchId = '';
  live.teamAId = '';
  live.teamBId = '';
  live.teamAName = 'TIM KIRI';
  live.teamBName = 'TIM KANAN';
  live.teamALogo = '';
  live.teamBLogo = '';
  live.scoreA = 0;
  live.scoreB = 0;
  live.bestOf = 3;
  live.matchStatus = 'upcoming';
  live.matchStartedAt = null;
  live.matchFinishedAt = null;
}

function applyLiveMatchSnapshot(live, snap) {
  if (!snap || typeof snap !== 'object') {
    applyEmptyLiveMatch(live);
    return;
  }
  live.currentMatchId = String(snap.currentMatchId || '');
  live.teamAId = String(snap.teamAId || '');
  live.teamBId = String(snap.teamBId || '');
  live.teamAName = String(snap.teamAName || 'TIM KIRI');
  live.teamBName = String(snap.teamBName || 'TIM KANAN');
  live.teamALogo = String(snap.teamALogo || '');
  live.teamBLogo = String(snap.teamBLogo || '');
  live.scoreA = Number(snap.scoreA) || 0;
  live.scoreB = Number(snap.scoreB) || 0;
  live.bestOf = Number(snap.bestOf) || 3;
  if (snap.stage) live.stage = String(snap.stage);
  if (snap.day) live.day = Number(snap.day) || 1;
  live.matchStatus = ['upcoming', 'live', 'finished'].includes(snap.matchStatus) ? snap.matchStatus : 'upcoming';
  live.matchStartedAt = snap.matchStartedAt || null;
  live.matchFinishedAt = snap.matchFinishedAt || null;
}

function ensureModeSnapshots(s) {
  const prev = s.modeSnapshots && typeof s.modeSnapshots === 'object' ? s.modeSnapshots : {};
  const normSlot = (slot) => ({
    teams: Array.isArray(slot?.teams) ? slot.teams : [],
    matches: Array.isArray(slot?.matches) ? slot.matches : [],
    liveMatch: slot?.liveMatch && typeof slot.liveMatch === 'object' ? slot.liveMatch : null
  });
  s.modeSnapshots = {
    free: normSlot(prev.free),
    database: normSlot(prev.database)
  };
  return s.modeSnapshots;
}

function dedupePushById(targetArr, items) {
  const seen = new Set(targetArr.map((x) => x && x.id).filter(Boolean));
  for (const item of items) {
    if (!item || (item.id && seen.has(item.id))) continue;
    if (item.id) seen.add(item.id);
    targetArr.push(item);
  }
}

function partitionDatabaseOnly(teams, matches) {
  const dbTeams = [];
  const freeTeams = [];
  for (const t of Array.isArray(teams) ? teams : []) {
    if (t && t.externalId) dbTeams.push(t);
    else if (t) freeTeams.push(t);
  }
  const dbTeamIds = new Set(dbTeams.map((t) => t.id));
  const dbMatches = [];
  const freeMatches = [];
  for (const m of Array.isArray(matches) ? matches : []) {
    if (m && m.externalId && dbTeamIds.has(m.teamAId) && dbTeamIds.has(m.teamBId)) dbMatches.push(m);
    else if (m) freeMatches.push(m);
  }
  return { dbTeams, freeTeams, dbMatches, freeMatches };
}

function switchScheduleModeWorkspace(s, targetMode) {
  const snaps = ensureModeSnapshots(s);
  const curMode = s.scheduleMode === 'database' ? 'database' : 'free';
  const nextMode = targetMode === 'database' ? 'database' : 'free';
  if (curMode === nextMode) return;

  if (curMode === 'free') {
    snaps.free = {
      teams: structuredClone(Array.isArray(s.teams) ? s.teams : []),
      matches: structuredClone(Array.isArray(s.matches) ? s.matches : []),
      liveMatch: snapshotLiveMatch(s.live)
    };
    const { dbTeams, dbMatches } = partitionDatabaseOnly(snaps.database.teams, snaps.database.matches);
    s.teams = structuredClone(dbTeams);
    s.matches = structuredClone(dbMatches);
    if (snaps.database.liveMatch && (s.matches.some((m) => m.id === snaps.database.liveMatch.currentMatchId) || s.teams.length > 0)) {
      applyLiveMatchSnapshot(s.live, snaps.database.liveMatch);
    } else if (s.matches.length > 0) {
      const pick = s.matches.find((m) => m.status === 'live') || s.matches.find((m) => m.status === 'upcoming') || s.matches[0];
      s.live.currentMatchId = pick.id;
      s.live.teamAId = pick.teamAId;
      s.live.teamBId = pick.teamBId;
      s.live.scoreA = Number(pick.scoreA) || 0;
      s.live.scoreB = Number(pick.scoreB) || 0;
      s.live.bestOf = Number(pick.bestOf) || 3;
      if (pick.stage) s.live.stage = pick.stage;
      if (pick.day) s.live.day = Number(pick.day) || 1;
    } else {
      applyEmptyLiveMatch(s.live);
    }
  } else {
    const { dbTeams, dbMatches, freeTeams, freeMatches } = partitionDatabaseOnly(s.teams, s.matches);
    dedupePushById(snaps.free.teams, freeTeams);
    dedupePushById(snaps.free.matches, freeMatches);
    snaps.database = {
      teams: structuredClone(dbTeams),
      matches: structuredClone(dbMatches),
      liveMatch: snapshotLiveMatch(s.live)
    };
    s.teams = structuredClone(Array.isArray(snaps.free.teams) ? snaps.free.teams : []);
    s.matches = structuredClone(Array.isArray(snaps.free.matches) ? snaps.free.matches : []);
    if (snaps.free.liveMatch) {
      applyLiveMatchSnapshot(s.live, snaps.free.liveMatch);
    } else if (s.matches.length > 0) {
      const pick = s.matches.find((m) => m.status === 'live') || s.matches.find((m) => m.status === 'upcoming') || s.matches[0];
      s.live.currentMatchId = pick.id;
      s.live.teamAId = pick.teamAId;
      s.live.teamBId = pick.teamBId;
      s.live.scoreA = Number(pick.scoreA) || 0;
      s.live.scoreB = Number(pick.scoreB) || 0;
      s.live.bestOf = Number(pick.bestOf) || 3;
      if (pick.stage) s.live.stage = pick.stage;
      if (pick.day) s.live.day = Number(pick.day) || 1;
    } else {
      applyEmptyLiveMatch(s.live);
    }
  }
  s.scheduleMode = nextMode;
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
    const snaps = ensureModeSnapshots(s);
    const activeProfile = s.profiles.find((p) => p.id === s.activeProfileId) || s.profiles[0];
    const modeCounts =
      s.scheduleMode === 'database'
        ? {
            databaseTeams: (s.teams || []).length,
            databaseMatches: (s.matches || []).length,
            freeTeams: snaps.free.teams.length,
            freeMatches: snaps.free.matches.length
          }
        : {
            freeTeams: (s.teams || []).length,
            freeMatches: (s.matches || []).length,
            databaseTeams: snaps.database.teams.length,
            databaseMatches: snaps.database.matches.length
          };
    return {
      ...s,
      activeProfile,
      modeCounts,
      serverTime: Date.now(),
      serverVersion: '20261224-matchctl1'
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
    const snaps = ensureModeSnapshots(s);
    if (s.scheduleMode === 'database') {
      // Hard isolation invariant: Mode Database can NEVER hold non-Portal teams or matches
      const { dbTeams, freeTeams, dbMatches, freeMatches } = partitionDatabaseOnly(s.teams, s.matches);
      if (freeTeams.length > 0 || freeMatches.length > 0) {
        dedupePushById(snaps.free.teams, freeTeams);
        dedupePushById(snaps.free.matches, freeMatches);
        s.teams = dbTeams;
        s.matches = dbMatches;
      }
      const dbSnapPart = partitionDatabaseOnly(snaps.database.teams, snaps.database.matches);
      snaps.database.teams = dbSnapPart.dbTeams;
      snaps.database.matches = dbSnapPart.dbMatches;
      if (s.live.currentMatchId && !s.matches.some((m) => m.id === s.live.currentMatchId)) {
        const pick = s.matches.find((m) => m.status === 'live') || s.matches.find((m) => m.status === 'upcoming') || s.matches[0];
        if (pick) {
          s.live.currentMatchId = pick.id;
          s.live.teamAId = pick.teamAId;
          s.live.teamBId = pick.teamBId;
          s.live.scoreA = Number(pick.scoreA) || 0;
          s.live.scoreB = Number(pick.scoreB) || 0;
          s.live.bestOf = Number(pick.bestOf) || 3;
          if (pick.stage) s.live.stage = pick.stage;
          if (pick.day) s.live.day = Number(pick.day) || 1;
        } else {
          applyEmptyLiveMatch(s.live);
        }
      } else if (!s.teams.length) {
        applyEmptyLiveMatch(s.live);
      } else {
        if (s.live.teamAId && !s.teams.some((t) => t.id === s.live.teamAId)) s.live.teamAId = '';
        if (s.live.teamBId && !s.teams.some((t) => t.id === s.live.teamBId)) s.live.teamBId = '';
      }
    }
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

module.exports = {
  StateStore,
  DATA_DIR,
  UPLOADS_DIR,
  snapshotLiveMatch,
  applyEmptyLiveMatch,
  ensureModeSnapshots,
  partitionDatabaseOnly,
  switchScheduleModeWorkspace
};
