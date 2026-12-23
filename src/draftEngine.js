'use strict';

const { createDefaultDraftPicks, createDefaultDraftBans } = require('./defaultData');

function normalizeHeroKey(hero) {
  const name = String(hero?.heroName || hero?.name || '').trim().toLowerCase();
  const id = String(hero?.heroId || hero?.id || '').trim().toLowerCase();
  return { id, name };
}

function isSlotFilled(slot) {
  if (!slot) return false;
  return Boolean(slot.heroName || slot.skipped);
}

/**
 * Official MLBB Draft Turn Sequence:
 * - tournament-10 (20 steps):
 *     Ban Phase 1 (6):  F-B1, S-B1, F-B2, S-B2, F-B3, S-B3
 *     Pick Phase 1 (6): F-P1, S-P1, S-P2, F-P2, F-P3, S-P3
 *     Ban Phase 2 (4):  S-B4, F-B4, S-B5, F-B5
 *     Pick Phase 2 (4): S-P4, F-P4, F-P5, S-P5
 * - ranked-6 (16 steps):
 *     Ban Phase (6):    F-B1, S-B1, F-B2, S-B2, F-B3, S-B3
 *     Pick Phase (10):  F-P1, S-P1, S-P2, F-P2, F-P3, S-P3, S-P4, F-P4, F-P5, S-P5
 */
function buildDraftSequence(mode = 'tournament-10', firstPickSide = 'A') {
  const f = firstPickSide === 'B' ? 'B' : 'A';
  const s = f === 'A' ? 'B' : 'A';

  if (mode === 'ranked-6') {
    return [
      { step: 1, side: f, type: 'ban', index: 0, phase: 'ban', subPhase: 'BAN PHASE', stageKey: 'ban1' },
      { step: 2, side: s, type: 'ban', index: 0, phase: 'ban', subPhase: 'BAN PHASE', stageKey: 'ban1' },
      { step: 3, side: f, type: 'ban', index: 1, phase: 'ban', subPhase: 'BAN PHASE', stageKey: 'ban1' },
      { step: 4, side: s, type: 'ban', index: 1, phase: 'ban', subPhase: 'BAN PHASE', stageKey: 'ban1' },
      { step: 5, side: f, type: 'ban', index: 2, phase: 'ban', subPhase: 'BAN PHASE', stageKey: 'ban1' },
      { step: 6, side: s, type: 'ban', index: 2, phase: 'ban', subPhase: 'BAN PHASE', stageKey: 'ban1' },
      { step: 7, side: f, type: 'pick', index: 0, phase: 'pick', subPhase: 'PICK PHASE', stageKey: 'pick1' },
      { step: 8, side: s, type: 'pick', index: 0, phase: 'pick', subPhase: 'PICK PHASE', stageKey: 'pick1' },
      { step: 9, side: s, type: 'pick', index: 1, phase: 'pick', subPhase: 'PICK PHASE', stageKey: 'pick1' },
      { step: 10, side: f, type: 'pick', index: 1, phase: 'pick', subPhase: 'PICK PHASE', stageKey: 'pick1' },
      { step: 11, side: f, type: 'pick', index: 2, phase: 'pick', subPhase: 'PICK PHASE', stageKey: 'pick1' },
      { step: 12, side: s, type: 'pick', index: 2, phase: 'pick', subPhase: 'PICK PHASE', stageKey: 'pick1' },
      { step: 13, side: s, type: 'pick', index: 3, phase: 'pick', subPhase: 'PICK PHASE', stageKey: 'pick2' },
      { step: 14, side: f, type: 'pick', index: 3, phase: 'pick', subPhase: 'PICK PHASE', stageKey: 'pick2' },
      { step: 15, side: f, type: 'pick', index: 4, phase: 'pick', subPhase: 'PICK PHASE', stageKey: 'pick2' },
      { step: 16, side: s, type: 'pick', index: 4, phase: 'pick', subPhase: 'PICK PHASE', stageKey: 'pick2' }
    ];
  }

  return [
    { step: 1, side: f, type: 'ban', index: 0, phase: 'ban', subPhase: 'BAN PHASE 1', stageKey: 'ban1' },
    { step: 2, side: s, type: 'ban', index: 0, phase: 'ban', subPhase: 'BAN PHASE 1', stageKey: 'ban1' },
    { step: 3, side: f, type: 'ban', index: 1, phase: 'ban', subPhase: 'BAN PHASE 1', stageKey: 'ban1' },
    { step: 4, side: s, type: 'ban', index: 1, phase: 'ban', subPhase: 'BAN PHASE 1', stageKey: 'ban1' },
    { step: 5, side: f, type: 'ban', index: 2, phase: 'ban', subPhase: 'BAN PHASE 1', stageKey: 'ban1' },
    { step: 6, side: s, type: 'ban', index: 2, phase: 'ban', subPhase: 'BAN PHASE 1', stageKey: 'ban1' },
    { step: 7, side: f, type: 'pick', index: 0, phase: 'pick', subPhase: 'PICK PHASE 1', stageKey: 'pick1' },
    { step: 8, side: s, type: 'pick', index: 0, phase: 'pick', subPhase: 'PICK PHASE 1', stageKey: 'pick1' },
    { step: 9, side: s, type: 'pick', index: 1, phase: 'pick', subPhase: 'PICK PHASE 1', stageKey: 'pick1' },
    { step: 10, side: f, type: 'pick', index: 1, phase: 'pick', subPhase: 'PICK PHASE 1', stageKey: 'pick1' },
    { step: 11, side: f, type: 'pick', index: 2, phase: 'pick', subPhase: 'PICK PHASE 1', stageKey: 'pick1' },
    { step: 12, side: s, type: 'pick', index: 2, phase: 'pick', subPhase: 'PICK PHASE 1', stageKey: 'pick1' },
    { step: 13, side: s, type: 'ban', index: 3, phase: 'ban', subPhase: 'BAN PHASE 2', stageKey: 'ban2' },
    { step: 14, side: f, type: 'ban', index: 3, phase: 'ban', subPhase: 'BAN PHASE 2', stageKey: 'ban2' },
    { step: 15, side: s, type: 'ban', index: 4, phase: 'ban', subPhase: 'BAN PHASE 2', stageKey: 'ban2' },
    { step: 16, side: f, type: 'ban', index: 4, phase: 'ban', subPhase: 'BAN PHASE 2', stageKey: 'ban2' },
    { step: 17, side: s, type: 'pick', index: 3, phase: 'pick', subPhase: 'PICK PHASE 2', stageKey: 'pick2' },
    { step: 18, side: f, type: 'pick', index: 3, phase: 'pick', subPhase: 'PICK PHASE 2', stageKey: 'pick2' },
    { step: 19, side: f, type: 'pick', index: 4, phase: 'pick', subPhase: 'PICK PHASE 2', stageKey: 'pick2' },
    { step: 20, side: s, type: 'pick', index: 4, phase: 'pick', subPhase: 'PICK PHASE 2', stageKey: 'pick2' }
  ];
}

function getDraftSlotRef(draft, side, type, index) {
  const key = type === 'ban' ? (side === 'B' ? 'bansB' : 'bansA') : side === 'B' ? 'picksB' : 'picksA';
  return draft[key]?.[index] || null;
}

function getActiveBanCount(draft) {
  return draft?.mode === 'ranked-6' ? 3 : 5;
}

function getCompletedStepCount(draft) {
  const seq = buildDraftSequence(draft.mode, draft.firstPickSide);
  let count = 0;
  for (const st of seq) {
    if (isSlotFilled(getDraftSlotRef(draft, st.side, st.type, st.index))) {
      count += 1;
    }
  }
  return count;
}

function getNextOfficialStep(draft) {
  const seq = buildDraftSequence(draft.mode, draft.firstPickSide);
  for (const st of seq) {
    const slot = getDraftSlotRef(draft, st.side, st.type, st.index);
    if (!isSlotFilled(slot)) {
      return { ...st, totalSteps: seq.length };
    }
  }
  return null;
}

function getLastCompletedStep(draft) {
  const seq = buildDraftSequence(draft.mode, draft.firstPickSide);
  for (let i = seq.length - 1; i >= 0; i--) {
    const st = seq[i];
    const slot = getDraftSlotRef(draft, st.side, st.type, st.index);
    if (isSlotFilled(slot)) {
      return { ...st, totalSteps: seq.length };
    }
  }
  return null;
}

function syncDraftTurnState(draft, { preserveDone = true } = {}) {
  const seq = buildDraftSequence(draft.mode, draft.firstPickSide);
  const completed = getCompletedStepCount(draft);
  const next = getNextOfficialStep(draft);

  draft.totalSteps = seq.length;
  draft.completedSteps = completed;

  if (!next) {
    if (preserveDone && draft.phase === 'done') {
      draft.activeSide = '';
      draft.activeType = '';
      draft.activeIndex = -1;
      draft.currentStep = seq.length;
      draft.subPhase = 'READY';
    } else {
      draft.phase = 'adjust';
      draft.activeSide = 'both';
      draft.activeType = '';
      draft.activeIndex = -1;
      draft.currentStep = seq.length;
      draft.subPhase = 'ADJUSTMENT';
    }
    return null;
  }

  draft.phase = next.phase;
  draft.activeSide = next.side;
  draft.activeType = next.type;
  draft.activeIndex = next.index;
  draft.currentStep = next.step;
  draft.subPhase = next.subPhase;
  return next;
}

/**
 * Find whether a hero is already banned, picked, or global-banned in the current draft.
 */
function findHeroConflict(draft, hero, excludeSlot = null) {
  const target = normalizeHeroKey(hero);
  if (!target.name) return { reason: 'Nama hero tidak valid.' };

  const sameHero = (item) => {
    if (!item || !item.heroName) return false;
    const k = normalizeHeroKey(item);
    if (target.id && k.id && target.id === k.id) return true;
    return target.name === k.name;
  };

  const banCount = getActiveBanCount(draft);
  const checkSlots = [
    { arr: (draft.bansA || []).slice(0, banCount), side: 'A', type: 'ban', label: 'BLUE Ban' },
    { arr: (draft.bansB || []).slice(0, banCount), side: 'B', type: 'ban', label: 'RED Ban' },
    { arr: draft.picksA || [], side: 'A', type: 'pick', label: 'BLUE Pick' },
    { arr: draft.picksB || [], side: 'B', type: 'pick', label: 'RED Pick' }
  ];

  for (const grp of checkSlots) {
    for (let i = 0; i < grp.arr.length; i++) {
      if (
        excludeSlot &&
        excludeSlot.side === grp.side &&
        excludeSlot.type === grp.type &&
        Number(excludeSlot.index) === i
      ) {
        continue;
      }
      if (sameHero(grp.arr[i])) {
        const displayName = hero.name || hero.heroName || grp.arr[i].heroName;
        const actionWord = grp.type === 'ban' ? 'di-BAN' : 'di-PICK';
        return {
          code: grp.type === 'ban' ? 'ALREADY_BANNED' : 'ALREADY_PICKED',
          reason: `Hero ${displayName} sudah ${actionWord} (${grp.label} #${i + 1}) — tidak dapat dipilih atau di-ban ulang!`
        };
      }
    }
  }

  // Fearless Draft (Global Ban from earlier games in BO3/BO5 series)
  if (draft.fearlessEnabled && Array.isArray(draft.globalBannedHeroes)) {
    const matchedGlobal = draft.globalBannedHeroes.find((g) => {
      const k = normalizeHeroKey(g);
      if (target.id && k.id && target.id === k.id) return true;
      return target.name === k.name;
    });
    if (matchedGlobal) {
      const displayName = hero.name || hero.heroName || matchedGlobal.name;
      return {
        code: 'GLOBAL_BANNED',
        reason: `Hero ${displayName} terkunci Global Ban (Fearless Draft — sudah dipakai pada game sebelumnya)!`
      };
    }
  }

  return null;
}

function sideTitle(side) {
  return side === 'B' ? 'RED SIDE' : 'BLUE SIDE';
}

function restartTimerIfRunning(draft, customDuration = null) {
  if (!draft.timer?.running) return;
  const sec = Math.max(5, Number(customDuration || draft.timer.durationSec) || 45);
  draft.timer.remainingSec = sec;
  draft.timer.endAt = Date.now() + sec * 1000;
}

function applyDraftPatch(draft, body = {}) {
  const completed = getCompletedStepCount(draft);
  const effectiveStrict =
    typeof body.strictRules === 'boolean' ? body.strictRules : draft.strictRules !== false;

  // Validate everything BEFORE mutating draft so rejected requests leave state untouched
  if (effectiveStrict && completed > 0) {
    if (body.mode !== undefined && body.mode !== draft.mode) {
      throw new Error('Mode Ketat: tidak bisa mengganti format Ban (10 Ban / 6 Ban) saat draft sudah berjalan. Reset Draft terlebih dahulu.');
    }
    if (body.firstPickSide !== undefined && body.firstPickSide !== draft.firstPickSide) {
      throw new Error('Mode Ketat: tidak bisa menukar 1st Pick (Blue/Red) saat draft sudah berjalan. Reset Draft terlebih dahulu.');
    }
  }

  if (effectiveStrict) {
    const tryingManualTarget =
      body.activeSide !== undefined ||
      body.activeType !== undefined ||
      body.activeIndex !== undefined;
    if (tryingManualTarget) {
      const expected = getNextOfficialStep(draft);
      const matchesExpected =
        expected &&
        (body.activeSide === undefined || body.activeSide === expected.side) &&
        (body.activeType === undefined || body.activeType === expected.type) &&
        (body.activeIndex === undefined || Number(body.activeIndex) === expected.index);
      if (!matchesExpected) {
        if (!expected) {
          throw new Error('Mode Ketat: semua slot Ban & Pick sudah penuh. Gunakan Tukar Hero, Undo, atau Kunci Draft.');
        }
        throw new Error(
          `Mode Ketat: urutan giliran terkunci pada ${sideTitle(expected.side)} ${expected.type.toUpperCase()} #${expected.index + 1} (Langkah ${expected.step}/${expected.totalSteps}).`
        );
      }
    }

    if (body.phase !== undefined && body.phase !== draft.phase) {
      const expected = getNextOfficialStep(draft);
      if (expected && body.phase !== expected.phase) {
        throw new Error(
          `Mode Ketat: fase tidak dapat diubah manual. Lengkapi ${expected.subPhase} terlebih dahulu atau matikan Mode Ketat.`
        );
      }
      if (!expected && !['adjust', 'done'].includes(body.phase)) {
        throw new Error('Mode Ketat: semua Ban & Pick selesai — fase hanya boleh ADJUSTMENT atau READY.');
      }
    }
  }

  const { timer, globalBannedHeroes, ...rest } = body;
  Object.assign(draft, rest);
  draft.strictRules = effectiveStrict;

  if (Array.isArray(globalBannedHeroes)) {
    draft.globalBannedHeroes = globalBannedHeroes
      .map((g) => ({
        id: String(g?.id || g?.heroId || ''),
        name: String(g?.name || g?.heroName || '').trim(),
        avatarUrl: String(g?.avatarUrl || '')
      }))
      .filter((g) => g.name);
  }

  if (timer && typeof timer === 'object') {
    Object.assign(draft.timer, timer);
  }

  // If strict mode was just enabled OR mode/firstPickSide changed while empty, re-align turn state
  if (effectiveStrict || (completed === 0 && (body.mode !== undefined || body.firstPickSide !== undefined))) {
    syncDraftTurnState(draft, { preserveDone: true });
  } else {
    draft.totalSteps = buildDraftSequence(draft.mode, draft.firstPickSide).length;
    draft.completedSteps = getCompletedStepCount(draft);
  }

  return draft;
}

function applyDraftSlotAction(draft, body = {}) {
  const side = body.side === 'B' ? 'B' : 'A';
  const type = body.type === 'ban' ? 'ban' : 'pick';
  const maxBanIdx = getActiveBanCount(draft) - 1;
  const rawIdx = Number(body.index);
  if (!Number.isInteger(rawIdx) || rawIdx < 0 || rawIdx > (type === 'ban' ? maxBanIdx : 4)) {
    throw new Error(`Indeks slot ${type.toUpperCase()} tidak valid.`);
  }
  const index = rawIdx;
  const slot = getDraftSlotRef(draft, side, type, index);
  if (!slot) throw new Error('Slot draft tidak ditemukan.');

  // Player IGN-only update is always allowed (doesn't violate hero rules)
  if (!body.clear && !body.hero && typeof body.playerName === 'string' && type === 'pick') {
    slot.playerName = body.playerName.trim();
    return draft;
  }

  const strict = draft.strictRules !== false;

  if (strict && draft.phase === 'done') {
    throw new Error('Draft sudah dikunci (READY). Buka Fase Adjustment atau Reset Draft untuk mengubah.');
  }

  // Clear slot
  if (body.clear || !body.hero) {
    if (strict) {
      const last = getLastCompletedStep(draft);
      if (!last || last.side !== side || last.type !== type || last.index !== index) {
        throw new Error(
          'Mode Ketat: hanya langkah terakhir yang boleh dibatalkan agar urutan draft tetap sah. Gunakan tombol Undo.'
        );
      }
    }
    slot.heroId = '';
    slot.heroName = '';
    slot.skipped = false;
    slot.revised = false;
    slot.revisedFrom = '';
    slot.revisedAt = 0;
    slot.avatarUrl = '';
    if (type === 'ban') slot.bannerUrl = '';
    else slot.portraitUrl = '';
    if (typeof body.playerName === 'string' && type === 'pick') {
      slot.playerName = body.playerName.trim();
    }
    if (strict) {
      syncDraftTurnState(draft, { preserveDone: false });
    } else {
      draft.activeSide = side;
      draft.activeType = type;
      draft.activeIndex = index;
      draft.phase = type;
      draft.completedSteps = getCompletedStepCount(draft);
    }
    return draft;
  }

  // Assigning a Hero
  const h = body.hero;
  const heroName = String(h.name || h.heroName || '').trim();
  if (!heroName) {
    throw new Error('Data hero tidak valid (nama hero kosong).');
  }

  if (strict) {
    const expected = getNextOfficialStep(draft);
    if (!expected) {
      throw new Error('Mode Ketat: semua 5 Ban & 5 Pick sudah terisi (Fase Adjustment). Gunakan Tukar Hero atau Undo.');
    }
    if (expected.side !== side || expected.type !== type || expected.index !== index) {
      throw new Error(
        `Urutan Draft Ketat: sekarang giliran ${sideTitle(expected.side)} ${expected.type.toUpperCase()} #${expected.index + 1} (Langkah ${expected.step}/${expected.totalSteps})!`
      );
    }
  }

  // Check duplicate / banned / fearless conflict (strict mode always enforces; non-strict can also pass enforceUnique)
  if (strict || body.enforceUnique === true) {
    const conflict = findHeroConflict(draft, h, { side, type, index });
    if (conflict) {
      throw new Error(conflict.reason);
    }
  }

  slot.heroId = String(h.id || h.heroId || '');
  slot.heroName = heroName;
  slot.skipped = false;
  slot.avatarUrl = String(h.avatarUrl || '');
  if (type === 'ban') {
    slot.bannerUrl = String(h.bannerUrl || h.avatarUrl || h.portraitUrl || '');
  } else {
    slot.portraitUrl = String(h.portraitUrl || h.bannerUrl || h.avatarUrl || '');
    if (typeof body.playerName === 'string') {
      slot.playerName = body.playerName.trim();
    }
  }

  const shouldAdvance = strict ? true : body.autoAdvance !== undefined ? Boolean(body.autoAdvance) : draft.autoAdvance !== false;
  if (shouldAdvance) {
    const next = syncDraftTurnState(draft, { preserveDone: false });
    if (next) {
      restartTimerIfRunning(draft);
    } else {
      // Entered Adjustment phase after final pick
      restartTimerIfRunning(draft, Math.min(Number(draft.timer?.durationSec) || 45, 30));
    }
  } else {
    draft.completedSteps = getCompletedStepCount(draft);
  }

  return draft;
}

function normalizeDraftRevisionLog(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && typeof item === 'object')
    .slice(-20)
    .map((item) => ({
      id: String(item.id || ''),
      ts: Number(item.ts) || Date.now(),
      side: item.side === 'B' ? 'B' : 'A',
      type: item.type === 'ban' ? 'ban' : 'pick',
      index: Math.max(0, Math.min(4, Number(item.index) || 0)),
      from: String(item.from || ''),
      to: String(item.to || ''),
      note: String(item.note || '').trim()
    }));
}

function recordRevision(draft, entry) {
  const log = normalizeDraftRevisionLog(draft.revisionLog);
  log.push({
    id: `rev-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
    ts: Date.now(),
    side: entry.side,
    type: entry.type,
    index: entry.index,
    from: entry.from,
    to: entry.to,
    note: String(entry.note || '').trim()
  });
  draft.revisionLog = log.slice(-20);
  return draft.revisionLog[draft.revisionLog.length - 1];
}

function reviseDraftSlot(draft, body = {}) {
  const side = body.side === 'B' ? 'B' : 'A';
  const type = body.type === 'ban' ? 'ban' : 'pick';
  const maxBanIdx = getActiveBanCount(draft) - 1;
  const rawIdx = Number(body.index);
  if (!Number.isInteger(rawIdx) || rawIdx < 0 || rawIdx > (type === 'ban' ? maxBanIdx : 4)) {
    throw new Error(`Indeks slot ${type.toUpperCase()} tidak valid.`);
  }
  const index = rawIdx;
  const slot = getDraftSlotRef(draft, side, type, index);
  if (!slot) throw new Error('Slot draft tidak ditemukan.');

  const strict = draft.strictRules !== false;
  if (strict && draft.phase === 'done') {
    throw new Error('Draft sudah dikunci (READY). Klik Buka Swap terlebih dahulu untuk melakukan revisi.');
  }

  if (strict && !isSlotFilled(slot)) {
    throw new Error(
      'Mode Ketat: slot ini masih kosong sehingga belum dapat direvisi. Isi sesuai urutan giliran terlebih dahulu.'
    );
  }

  const prevLabel = slot.heroName ? String(slot.heroName) : slot.skipped ? 'NO BAN' : 'KOSONG';

  // Option A: Revise a Ban slot to NO BAN
  if (body.skip === true) {
    if (type !== 'ban') {
      throw new Error('NO BAN hanya berlaku pada slot BAN.');
    }
    if (slot.skipped && !slot.heroName) {
      return { draft, changed: false, revision: null };
    }
    slot.heroId = '';
    slot.heroName = '';
    slot.bannerUrl = '';
    slot.avatarUrl = '';
    slot.skipped = true;
    slot.revised = true;
    slot.revisedFrom = prevLabel;
    slot.revisedAt = Date.now();
    draft.completedSteps = getCompletedStepCount(draft);
    const revision = recordRevision(draft, {
      side,
      type,
      index,
      from: prevLabel,
      to: 'NO BAN',
      note: body.note
    });
    return { draft, changed: true, revision };
  }

  // Option B: Revise slot with a replacement hero
  const h = body.hero;
  const heroName = String(h?.name || h?.heroName || '').trim();
  if (!heroName) {
    throw new Error('Pilih hero pengganti yang valid untuk revisi.');
  }

  const prevKey = normalizeHeroKey(slot);
  const nextKey = normalizeHeroKey(h);
  const sameAsCurrent =
    Boolean(slot.heroName) &&
    ((prevKey.id && nextKey.id && prevKey.id === nextKey.id) || prevKey.name === nextKey.name);
  if (sameAsCurrent) {
    return { draft, changed: false, revision: null };
  }

  if (strict || body.enforceUnique === true) {
    const conflict = findHeroConflict(draft, h, { side, type, index });
    if (conflict) {
      throw new Error(conflict.reason);
    }
  }

  slot.heroId = String(h.id || h.heroId || '');
  slot.heroName = heroName;
  slot.skipped = false;
  slot.avatarUrl = String(h.avatarUrl || '');
  if (type === 'ban') {
    slot.bannerUrl = String(h.bannerUrl || h.avatarUrl || h.portraitUrl || '');
  } else {
    slot.portraitUrl = String(h.portraitUrl || h.bannerUrl || h.avatarUrl || '');
    if (typeof body.playerName === 'string') {
      slot.playerName = body.playerName.trim();
    }
  }
  slot.revised = true;
  slot.revisedFrom = prevLabel;
  slot.revisedAt = Date.now();

  // Strictly preserve current draft turn pointer (activeSide / activeType / activeIndex / phase)
  draft.completedSteps = getCompletedStepCount(draft);
  const revision = recordRevision(draft, {
    side,
    type,
    index,
    from: prevLabel,
    to: heroName,
    note: body.note
  });
  return { draft, changed: true, revision };
}

function undoLastDraftStep(draft) {
  const last = getLastCompletedStep(draft);
  if (!last) {
    throw new Error('Belum ada langkah Ban/Pick yang bisa di-Undo.');
  }
  const slot = getDraftSlotRef(draft, last.side, last.type, last.index);
  if (slot) {
    slot.heroId = '';
    slot.heroName = '';
    slot.skipped = false;
    slot.revised = false;
    slot.revisedFrom = '';
    slot.revisedAt = 0;
    slot.avatarUrl = '';
    if (last.type === 'ban') slot.bannerUrl = '';
    else slot.portraitUrl = '';
  }
  syncDraftTurnState(draft, { preserveDone: false });
  restartTimerIfRunning(draft);
  return { draft, undoneStep: last };
}

function skipCurrentBanTurn(draft) {
  const strict = draft.strictRules !== false;
  if (strict && draft.phase === 'done') {
    throw new Error('Draft sudah dikunci (READY).');
  }

  let target = null;
  if (strict) {
    const expected = getNextOfficialStep(draft);
    if (!expected || expected.type !== 'ban') {
      throw new Error('Skip / No Ban hanya boleh digunakan pada giliran BAN!');
    }
    target = expected;
  } else {
    if (draft.activeType !== 'ban' || (draft.activeSide !== 'A' && draft.activeSide !== 'B')) {
      throw new Error('Pilih slot BAN terlebih dahulu untuk menandai NO BAN.');
    }
    const idx = Number(draft.activeIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= getActiveBanCount(draft)) {
      throw new Error('Slot BAN aktif tidak valid.');
    }
    target = { side: draft.activeSide, type: 'ban', index: idx };
  }

  const slot = getDraftSlotRef(draft, target.side, 'ban', target.index);
  if (!slot) throw new Error('Slot BAN tidak ditemukan.');
  slot.heroId = '';
  slot.heroName = '';
  slot.bannerUrl = '';
  slot.avatarUrl = '';
  slot.skipped = true;

  const next = syncDraftTurnState(draft, { preserveDone: false });
  if (next) {
    restartTimerIfRunning(draft);
  }
  return { draft, skippedStep: target };
}

function swapDraftPickSlots(draft, body = {}) {
  const strict = draft.strictRules !== false;
  if (strict && draft.phase === 'done') {
    throw new Error('Draft sudah dikunci (READY). Buka Adjustment terlebih dahulu untuk menukar hero.');
  }

  const side = body.side === 'B' ? 'B' : 'A';
  const fromIndex = Number(body.fromIndex);
  const toIndex = Number(body.toIndex);
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    fromIndex > 4 ||
    toIndex < 0 ||
    toIndex > 4
  ) {
    throw new Error('Indeks slot Pick untuk tukar hero tidak valid.');
  }
  if (fromIndex === toIndex) return draft;

  const arr = side === 'B' ? draft.picksB : draft.picksA;
  const a = arr[fromIndex];
  const b = arr[toIndex];
  if (!a || !b) throw new Error('Slot Pick tidak ditemukan.');

  if (strict && (!a.heroName || !b.heroName)) {
    throw new Error('Mode Ketat: tukar hero hanya boleh dilakukan antara 2 slot Pick yang keduanya sudah terisi hero.');
  }

  // Swap hero only — strictly keep player seats / IGNs fixed!
  const tmp = { heroId: a.heroId, heroName: a.heroName, portraitUrl: a.portraitUrl, avatarUrl: a.avatarUrl };
  a.heroId = b.heroId;
  a.heroName = b.heroName;
  a.portraitUrl = b.portraitUrl;
  a.avatarUrl = b.avatarUrl;
  b.heroId = tmp.heroId;
  b.heroName = tmp.heroName;
  b.portraitUrl = tmp.portraitUrl;
  b.avatarUrl = tmp.avatarUrl;
  return draft;
}

function finalizeDraft(draft, { reopen = false } = {}) {
  const strict = draft.strictRules !== false;
  if (reopen) {
    const next = getNextOfficialStep(draft);
    if (next) {
      syncDraftTurnState(draft, { preserveDone: false });
    } else {
      draft.phase = 'adjust';
      draft.activeSide = 'both';
      draft.activeType = '';
      draft.activeIndex = -1;
      draft.subPhase = 'ADJUSTMENT';
    }
    return draft;
  }

  const next = getNextOfficialStep(draft);
  if (strict && next) {
    throw new Error(
      `Mode Ketat: draft belum lengkap (baru ${getCompletedStepCount(draft)}/${next.totalSteps} langkah). Selesaikan semua Ban & Pick sebelum mengunci Draft.`
    );
  }

  draft.phase = 'done';
  draft.activeSide = '';
  draft.activeType = '';
  draft.activeIndex = -1;
  draft.subPhase = 'READY';
  if (draft.timer) {
    draft.timer.running = false;
    draft.timer.endAt = null;
  }
  return draft;
}

function resetDraftBoard(draft, { keepPlayers = true, archiveToGlobalBans = false, clearGlobalBans = false } = {}) {
  if (archiveToGlobalBans) {
    const existing = Array.isArray(draft.globalBannedHeroes) ? [...draft.globalBannedHeroes] : [];
    const seen = new Set(existing.map((g) => String(g.name || '').toLowerCase()));
    for (const s of [...(draft.picksA || []), ...(draft.picksB || [])]) {
      if (s?.heroName && !seen.has(s.heroName.toLowerCase())) {
        seen.add(s.heroName.toLowerCase());
        existing.push({
          id: String(s.heroId || ''),
          name: String(s.heroName),
          avatarUrl: String(s.avatarUrl || '')
        });
      }
    }
    draft.globalBannedHeroes = existing;
  }
  if (clearGlobalBans) {
    draft.globalBannedHeroes = [];
  }

  const oldA = draft.picksA || [];
  const oldB = draft.picksB || [];
  draft.picksA = createDefaultDraftPicks().map((slot, i) => ({
    ...slot,
    playerName: keepPlayers ? oldA[i]?.playerName || '' : ''
  }));
  draft.picksB = createDefaultDraftPicks().map((slot, i) => ({
    ...slot,
    playerName: keepPlayers ? oldB[i]?.playerName || '' : ''
  }));
  draft.bansA = createDefaultDraftBans();
  draft.bansB = createDefaultDraftBans();
  draft.revisionLog = [];

  const dur = Math.max(5, Number(draft.timer?.durationSec) || 45);
  draft.timer = { durationSec: dur, remainingSec: dur, running: false, endAt: null };
  syncDraftTurnState(draft, { preserveDone: false });
  return draft;
}

function handleDraftTimerExpired(draft) {
  if (!draft?.timer) return false;
  draft.timer.running = false;
  draft.timer.remainingSec = 0;
  draft.timer.endAt = null;

  const strict = draft.strictRules !== false;
  if (draft.phase === 'adjust' && strict) {
    finalizeDraft(draft, { reopen: false });
    return true;
  }
  if (strict && draft.autoSkipOnTimeout !== false && draft.activeType === 'ban') {
    const expected = getNextOfficialStep(draft);
    if (expected && expected.type === 'ban') {
      const slot = getDraftSlotRef(draft, expected.side, 'ban', expected.index);
      if (slot && !isSlotFilled(slot)) {
        slot.heroId = '';
        slot.heroName = '';
        slot.bannerUrl = '';
        slot.avatarUrl = '';
        slot.skipped = true;
        const next = syncDraftTurnState(draft, { preserveDone: false });
        if (next) {
          const sec = Math.max(5, Number(draft.timer.durationSec) || 45);
          draft.timer.remainingSec = sec;
          draft.timer.running = true;
          draft.timer.endAt = Date.now() + sec * 1000;
        }
      }
    }
  }
  return true;
}

module.exports = {
  buildDraftSequence,
  getDraftSlotRef,
  getActiveBanCount,
  getCompletedStepCount,
  getNextOfficialStep,
  getLastCompletedStep,
  syncDraftTurnState,
  findHeroConflict,
  applyDraftPatch,
  applyDraftSlotAction,
  reviseDraftSlot,
  undoLastDraftStep,
  skipCurrentBanTurn,
  swapDraftPickSlots,
  finalizeDraft,
  resetDraftBoard,
  handleDraftTimerExpired
};
