'use strict';

function createDefaultCustomSlots() {
  return {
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
}

function createDefaultRoster() {
  return Array.from({ length: 5 }, () => ({ name: '', role: '', photoUrl: '' }));
}

function createDefaultDraftPicks() {
  return Array.from({ length: 5 }, () => ({
    heroId: '',
    heroName: '',
    portraitUrl: '',
    avatarUrl: '',
    playerName: '',
    revised: false,
    revisedFrom: '',
    revisedAt: 0
  }));
}

function createDefaultDraftBans() {
  return Array.from({ length: 5 }, () => ({
    heroId: '',
    heroName: '',
    bannerUrl: '',
    avatarUrl: '',
    skipped: false,
    revised: false,
    revisedFrom: '',
    revisedAt: 0
  }));
}

function createDefaultDraft() {
  return {
    visible: true,
    strictRules: true, // Official MLBB turn-order + no duplicate/banned hero enforcement
    autoSkipOnTimeout: true, // Auto mark NO BAN if ban timer reaches 0:00 in strict mode
    fearlessEnabled: false, // Optional BO3/BO5 Fearless Draft (Global Ban from earlier games)
    globalBannedHeroes: [], // [{ id, name, avatarUrl }]
    mode: 'tournament-10', // tournament-10 (5 bans/side) | ranked-6 (3 bans/side)
    firstPickSide: 'A', // A | B
    phase: 'ban', // idle | ban | pick | adjust | done
    subPhase: 'BAN PHASE 1',
    currentStep: 1,
    completedSteps: 0,
    totalSteps: 20,
    activeSide: 'A', // A | B | both | ''
    activeType: 'ban', // ban | pick | ''
    activeIndex: 0, // 0..4 | -1
    autoAdvance: true,
    phaseLabel: '',
    subtitle: '',
    accentStyle: 'esports-crimson', // esports-crimson | theme
    showPlayerNames: true,
    showHeroNames: false,
    showSponsorStrip: true,
    heroMotion: 'alive', // alive | zoom | sheen | off
    transparentBg: true,
    customHeroApiUrl: '',
    revisionLog: [],
    picksA: createDefaultDraftPicks(),
    picksB: createDefaultDraftPicks(),
    bansA: createDefaultDraftBans(),
    bansB: createDefaultDraftBans(),
    timer: {
      durationSec: 45,
      remainingSec: 45,
      running: false,
      endAt: null
    }
  };
}

function createDefaultHudCustomColors() {
  return {
    useGradient: false,
    gradientAngle: 120,
    slashOpacity: 18,
    // Grup 1: Aksen, Gradasi & Sisi
    accent: '#e5192d',
    accent2: '#f97316',
    accentBottom: '#e5192d',
    onAccent: '#ffffff',
    sideBlueAccent: '#e5192d',
    sideRedAccent: '#e5192d',
    sideBlueBottom: '#e5192d',
    sideRedBottom: '#e5192d',
    // Grup 2: Logo, Tengah & Jam
    logoBg: '#070709',
    frameBorder: '#2a2c32',
    centerBg: '#070709',
    clockBg: '#e5192d',
    clockText: '#ffffff',
    // Grup 3: Telemetri (Gold & Objektif)
    telemetryBg: '#070709',
    goldText: '#ffffff',
    telemetryLabel: '#b8b8be',
    telemetryIcon: '#ffffff',
    // Grup 4: Sayap Tim, Nama, Kill & Pips
    wingBgTop: '#0d0e11',
    wingBgBottom: '#090a0c',
    slashColor: '#e5192d',
    teamNameColor: '#ffffff',
    killBg: '#141518',
    killText: '#ffffff',
    pipActive: '#ffffff',
    pipInactive: '#3a3b40',
    // Grup 5: Season, Hari/Babak & Sponsor
    seasonBg: '#e5192d',
    seasonText: '#ffffff',
    stageBg: '#070709',
    dayText: '#b8b8be',
    stageText: '#ffffff',
    sponsorBg: '#070709',
    // Grup 6: Gold Lead, Meta & Casters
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
    // Legacy aliases (backwards compatibility)
    bgDeep: '#070709',
    bgSub: '#08090b',
    text: '#ffffff',
    muted: '#b8b8be'
  };
}

function createDefaultIngameHud() {
  return {
    enabled: false, // Opsi tambahan untuk Draft Pick (default OFF agar tampilan In-Game klasik tidak berubah)
    layoutMode: 'mlbb-pro', // 'mlbb-pro' (MPL Top Bar Penuh) | 'classic-plus' (Header MSA + Timer/Popup) | 'classic'
    accentStyle: 'esports-crimson', // 'esports-crimson' | 'mpl-gold' | 'theme' | 'custom'
    customColors: createDefaultHudCustomColors(),
    colorPresets: [], // [{ id, name, updatedAt, colors }]
    activeColorPresetId: '',
    logoLayout: 'oversized', // 'oversized' (Logo besar naik samping Gold) | 'inline' (Klasik di dalam sayap)
    showDraftStrip: false, // Default OFF (sesuai MPL asli: Spectator MLBB sudah menampilkan bar 5v5 hero di sisi kiri/kanan)
    sideHeroesEnabled: false, // Panel Hero 5v5 vertikal tepi kiri & kanan (sinkron dari Draft Pick + Roster)
    sideHeroesMode: 'hero-only', // 'hero-only' | 'solid' | 'frame'
    sideHeroesShowKda: false,
    sideHeroesTopPx: 300,
    playersA: Array.from({ length: 5 }, () => ({ level: 0, kills: 0, deaths: 0, assists: 0 })),
    playersB: Array.from({ length: 5 }, () => ({ level: 0, kills: 0, deaths: 0, assists: 0 })),
    showGoldDiffBar: true,
    showObjectiveTimers: true,
    showEventPopups: true,
    autoDetectEvents: false, // Default OFF agar OCR/replay tidak memicu popup/timer respawn palsu secara tiba-tiba
    telemetryApiKey: '',
    telemetrySource: 'manual', // 'manual' | 'browser-ocr' | 'external-api'
    lastTelemetryAt: 0,
    lastGoldMilestone: '',
    paused: false,
    stats: {
      killsA: 0,
      killsB: 0,
      goldA: 0,
      goldB: 0,
      turretsA: 0,
      turretsB: 0,
      turtlesA: 0,
      turtlesB: 0,
      lordsA: 0,
      lordsB: 0
    },
    matchClock: {
      elapsedSec: 0,
      running: false,
      startedAt: null
    },
    objectiveTimer: {
      type: '', // '' | 'turtle' | 'lord'
      label: '',
      side: '',
      remainingSec: 0,
      running: false,
      endAt: null,
      spawnedAt: 0
    },
    activePopup: {
      id: '',
      type: '',
      side: '',
      title: '',
      subtitle: '',
      heroName: '',
      heroPortraitUrl: '',
      playerName: '',
      shownAt: 0,
      durationSec: 5,
      visible: false
    },
    ocrRegions: {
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
  };
}

function createDefaultCustomTemplate() {
  return {
    enabled: false,
    ingameUrl: '',
    ingameMeta: '',
    ingameLayerMode: 'back', // 'back' (template di belakang logo/teks) | 'front' (template di depan logo, teks di atas)
    waitingBgUrl: '',
    waitingBgMeta: '',
    winnerBgUrl: '',
    winnerBgMeta: '',
    rosterBgUrl: '',
    rosterBgMeta: '',
    slots: createDefaultCustomSlots()
  };
}

function createDefaultBroadcastTheme(overrides = {}) {
  return {
    presetId: 'crimson-obsidian',
    accentMode: 'gradient-2', // 'solid' | 'gradient-2' | 'gradient-3'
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
    bgGradientEnabled: true,
    // Legacy Classic In-Game tokens (preserved for full backwards compatibility)
    wingTop: '#f3767b',
    wingBottom: '#382985',
    wingBorder: '#f7a600',
    ribbonBg: '#ffffff',
    ribbonText: '#0f5a02',
    ribbonAccent: '#e5137e',
    pipInactive: '#4c3489',
    pipActive: '#ffb800',
    stageBg: '#6c0e67',
    stageDayColor: '#ffffff',
    stageLabelColor: '#f6b731',
    eventTextColor: '#143536',
    casterBg: '#7d8285',
    casterText: '#ffffff',
    bgPrimary: '#130926',
    bgSecondary: '#2d1254',
    ...overrides
  };
}

function createDefaultState() {
  return {
    version: 1,
    activeProfileId: 'msa-s5',
    scheduleMode: 'free', // 'database' (isolated Portal DB only) | 'free' (isolated local editable workspace)
    modeSnapshots: {
      free: { teams: [], matches: [], liveMatch: null },
      database: { teams: [], matches: [], liveMatch: null }
    },
    profiles: [
      {
        id: 'msa-s5',
        name: 'MLBB Semarak Aliyah Season 5',
        eventLine1: 'MLBB',
        eventLine2: 'SEMARAK',
        eventLine3: 'ALIYAH',
        seasonTag: 'MSA SEASON 5',
        centerTitle: 'SEMARAK ALIYAH',
        centerSubtitle: 'SEASON 5',
        centerLogoUrl: '',
        defaultTeamLogoUrl: '',
        customTemplate: createDefaultCustomTemplate(),
        theme: createDefaultBroadcastTheme()
      },
      {
        id: 'esports-cyber',
        name: 'Esports Championship (Cyber Blue)',
        eventLine1: 'MLBB',
        eventLine2: 'PRO CUP',
        eventLine3: '2026',
        seasonTag: 'SEASON 1',
        centerTitle: 'PRO CUP',
        centerSubtitle: '2026',
        centerLogoUrl: '',
        defaultTeamLogoUrl: '',
        customTemplate: createDefaultCustomTemplate(),
        theme: createDefaultBroadcastTheme({
          presetId: 'cyber-cyan',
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
          wingTop: '#06b6d4',
          wingBottom: '#1e3a8a',
          wingBorder: '#38bdf8',
          ribbonBg: '#0f172a',
          ribbonText: '#f8fafc',
          ribbonAccent: '#06b6d4',
          pipInactive: '#334155',
          pipActive: '#38bdf8',
          stageBg: '#1d4ed8',
          stageDayColor: '#ffffff',
          stageLabelColor: '#7dd3fc',
          eventTextColor: '#0f172a',
          casterBg: '#1e293b',
          casterText: '#e2e8f0',
          bgPrimary: '#060d1f',
          bgSecondary: '#0f2547'
        })
      }
    ],
    teams: [
      { id: 'team-1', name: 'MTS MIFUL RAMBIPUJI', shortName: 'MFR', logoUrl: '', color: '#0ea5e9' },
      { id: 'team-2', name: 'SMPN 1 PUGER (A)', shortName: 'PGR-A', logoUrl: '', color: '#ef4444' },
      { id: 'team-3', name: 'MTS NEGERI 1 JEMBER', shortName: 'MTN1', logoUrl: '', color: '#22c55e' },
      { id: 'team-4', name: 'SMPN 2 TANGGUL', shortName: 'TGL2', logoUrl: '', color: '#f59e0b' },
      { id: 'team-5', name: 'MTS AL-QODIRI', shortName: 'ALQ', logoUrl: '', color: '#a855f7' },
      { id: 'team-6', name: 'SMPN 1 BALUNG', shortName: 'BLG1', logoUrl: '', color: '#ec4899' }
    ],
    casters: [
      { id: 'caster-1', name: "Raka 'Vexa'" },
      { id: 'caster-2', name: "Dimas 'Kibo'" },
      { id: 'caster-3', name: "Nadia 'Lylia'" }
    ],
    matches: [
      {
        id: 'match-1',
        teamAId: 'team-1',
        teamBId: 'team-2',
        scoreA: 0,
        scoreB: 0,
        bestOf: 3,
        stage: '8 BESAR',
        day: 9,
        scheduledDate: '',
        scheduledTime: '13:00',
        status: 'live',
        winnerId: '',
        notes: 'Quarter Final 1'
      },
      {
        id: 'match-2',
        teamAId: 'team-3',
        teamBId: 'team-4',
        scoreA: 0,
        scoreB: 0,
        bestOf: 3,
        stage: '8 BESAR',
        day: 9,
        scheduledDate: '',
        scheduledTime: '14:30',
        status: 'upcoming',
        winnerId: '',
        notes: 'Quarter Final 2'
      },
      {
        id: 'match-3',
        teamAId: 'team-5',
        teamBId: 'team-6',
        scoreA: 0,
        scoreB: 0,
        bestOf: 3,
        stage: '8 BESAR',
        day: 9,
        scheduledDate: '',
        scheduledTime: '16:00',
        status: 'upcoming',
        winnerId: '',
        notes: 'Quarter Final 3'
      }
    ],
    live: {
      currentMatchId: 'match-1',
      teamAId: 'team-1',
      teamBId: 'team-2',
      teamAName: 'MTS MIFUL RAMBIPUJI',
      teamBName: 'SMPN 1 PUGER (A)',
      teamALogo: '',
      teamBLogo: '',
      scoreA: 0,
      scoreB: 0,
      bestOf: 3,
      scoreStyle: 'pips',
      day: 9,
      stagePrefix: 'BABAK',
      stage: '8 BESAR',
      casterText: "Raka 'Vexa' & Dimas 'Kibo'",
      showCasterBar: true,
      showScoreboard: true,
      showCorners: true,
      cornerMode: 'off',
      cornerLeftLabel: 'BLUE SIDE CAM',
      cornerRightLabel: 'RED SIDE CAM',
      showTickerOnIngame: false,
      showLowerThirdOnIngame: true,
      showSponsorOnIngame: false,
      masterView: 'ingame',
      matchStatus: 'upcoming', // upcoming | live | finished
      matchStartedAt: null,
      matchFinishedAt: null,
      preFinishVisibility: null,
      lastScoreEvent: { side: null, ts: 0 }
    },
    waiting: {
      visible: true,
      headline: 'SEGERA DIMULAI',
      subheadline: 'PERTANDINGAN BERIKUTNYA',
      bgAnimation: 'aurora', // aurora | grid | particles | pulse | kenburns | static
      layoutMode: 'standard', // standard | video-frame | video-focus | broadcast-dock
      videoSource: 'obs-slot', // obs-slot | animated-bg | chroma | upload
      videoUrl: '',
      videoMeta: '',
      videoLabel: 'HIGHLIGHT / VIDEO FEED',
      videoMuted: true,
      videoFit: 'cover',
      dockLabel: 'COMING UP',
      dockTimezone: 'WIB',
      dockStyle: 'pro-crimson', // pro-crimson | gold-esports | light-clean | theme
      dockNameMode: 'full', // full | short
      dockScrim: true, // true = smooth lower gradient scrim | false = pure transparent alpha around dock
      dockMaxCards: 3,
      dockPromoEnabled: false,
      dockPromoLabel: 'SEGMEN KHUSUS',
      dockPromoTitle: 'SHOWMATCH / OPENING',
      dockPromoDate: '',
      dockPromoTime: '13:00',
      dockPromoSubtitle: 'BEST OF 3',
      showNextMatch: true,
      showQueue: true,
      transparentBg: false,
      timer: {
        durationSec: 300,
        remainingSec: 300,
        running: false,
        endAt: null
      }
    },
    winner: {
      visible: true,
      overrideWinnerSide: 'auto',
      headline: 'MATCH RESULT',
      victoryLabel: 'VICTORY',
      mvpName: '',
      mvpHero: '',
      mvpStat: '',
      customNote: '',
      showNextTeaser: true,
      transparentBg: false
    },
    roster: {
      visible: true,
      showScore: true,
      showPlayerNames: false,
      showStageBadge: false,
      cardTheme: 'gold', // gold | white | blue-red | team | theme | dark
      photoFit: 'cover-top', // cover-top | cutout | cover-center
      bgAnimation: 'esports-cyber', // esports-cyber | arena-sparks | versus-pulse | hex-matrix | static | light-white | light-motion
      topCrestUrl: '',
      bottomBadgeUrl: '',
      transparentBg: false
    },
    draft: createDefaultDraft(),
    ingameHud: createDefaultIngameHud(),
    lowerThird: {
      visible: false,
      badge: 'INFO MATCH',
      title: 'MTS MIFUL RAMBIPUJI vs SMPN 1 PUGER (A)',
      subtitle: 'Babak 8 Besar • Format Best of 3 • MLBB Semarak Aliyah Season 5',
      position: 'auto', // auto | bottom-left | bottom-center | bottom-right | top-left | top-right
      style: 'auto', // auto | editorial-dark | minimal-bar | light-clean | glass-frost
      transparentBg: false,
      animation: 'shutter', // shutter | slide | fade-rise | split-line | blur-fade
      autoHideSec: 0,
      shownAt: 0,
      presets: [
        {
          id: 'lt-1',
          badge: 'CASTER ON AIR',
          title: "Raka 'Vexa' & Dimas 'Kibo'",
          subtitle: 'Live Commentary • MLBB Semarak Aliyah Season 5'
        },
        {
          id: 'lt-2',
          badge: 'PENGUMUMAN',
          title: 'Jaga Sportivitas & Fair Play!',
          subtitle: 'Dukung tim favoritmu dengan komentar positif di live chat'
        },
        {
          id: 'lt-3',
          badge: 'JADWAL HARI 9',
          title: 'Babak 8 Besar Sedang Berlangsung',
          subtitle: 'Semua pertandingan menggunakan format Best of 3 (BO3)'
        }
      ]
    },
    ticker: {
      visible: false,
      speed: 70,
      size: 'normal', // compact (42px) | normal (50px) | large (58px)
      label: 'LIVE INFO',
      includeLiveScore: true,
      items: [
        'Selamat menyaksikan MLBB Semarak Aliyah Season 5 — Hari 9 Babak 8 Besar!',
        'Jangan lupa like, subscribe, dan dukung tim sekolah favoritmu di kolom live chat!',
        'Format pertandingan Babak 8 Besar menggunakan sistem Best of 3 (BO3).'
      ]
    },
    sponsors: {
      visible: false,
      position: 'bottom-right',
      intervalSec: 8,
      label: 'SUPPORTED BY',
      items: []
    },
    portalSync: {
      enabled: false,
      baseUrl: '',
      slug: '',
      apiKey: '',
      autoPushScore: false,
      lastPullAt: '',
      lastPushAt: '',
      lastTournamentName: '',
      lastError: ''
    }
  };
}

module.exports = {
  createDefaultState,
  createDefaultBroadcastTheme,
  createDefaultCustomTemplate,
  createDefaultCustomSlots,
  createDefaultRoster,
  createDefaultDraft,
  createDefaultDraftPicks,
  createDefaultDraftBans,
  createDefaultIngameHud,
  createDefaultHudCustomColors
};
