'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { URL } = require('url');
const {
  StateStore,
  DATA_DIR,
  UPLOADS_DIR,
  snapshotLiveMatch,
  applyEmptyLiveMatch,
  ensureModeSnapshots,
  partitionDatabaseOnly,
  switchScheduleModeWorkspace
} = require('./src/store');
const { processTemplateUpload } = require('./src/templateConverter');
const { HeroCatalogService } = require('./src/heroApi');
const {
  applyDraftPatch,
  applyDraftSlotAction,
  reviseDraftSlot,
  undoLastDraftStep,
  skipCurrentBanTurn,
  swapDraftPickSlots,
  finalizeDraft,
  resetDraftBoard,
  handleDraftTimerExpired
} = require('./src/draftEngine');
const {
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
} = require('./src/ingameHudEngine');

const SERVER_VERSION = '20261224-flank1';

const PORT = Number(process.env.PORT) || 3456;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogg': 'video/ogg'
};

const PAGE_ROUTES = {
  '/': 'admin.html',
  '/admin': 'admin.html',
  '/overlay/ingame': 'overlay-ingame.html',
  '/overlay/waiting': 'overlay-waiting.html',
  '/overlay/winner': 'overlay-winner.html',
  '/overlay/roster': 'overlay-roster.html',
  '/overlay/draft': 'overlay-draft.html',
  '/overlay/lower-third': 'overlay-lower-third.html',
  '/overlay/master': 'overlay-master.html'
};

const store = new StateStore();
const heroCatalog = new HeroCatalogService(DATA_DIR);
const sseClients = new Map(); // id -> { res, role, view, connectedAt }

function makeId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

function isPrivateLanIpv4(ip) {
  return (
    ip.startsWith('192.168.') ||
    ip.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)
  );
}

function getNetworkInfo(port) {
  const hostname = os.hostname();
  const interfaces = os.networkInterfaces();
  const lanAddresses = [];
  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    for (const info of addrs) {
      if (info.family === 'IPv4' && !info.internal) {
        if (info.address.startsWith('169.254.')) continue; // Skip link-local APIPA
        const lower = name.toLowerCase();
        const isVirtual =
          lower.includes('virtual') ||
          lower.includes('vmware') ||
          lower.includes('vbox') ||
          lower.includes('wsl') ||
          lower.includes('hyper-v') ||
          lower.includes('docker') ||
          lower.includes('vethernet') ||
          lower.includes('loopback');
        const isPrivate = isPrivateLanIpv4(info.address);
        const isEthernet =
          lower.includes('ethernet') || lower.includes('eth') || lower.includes('lan');
        const isWifi =
          lower.includes('wi-fi') || lower.includes('wifi') || lower.includes('wlan') || lower.includes('wireless');

        let priority = 3;
        if (!isVirtual && isPrivate && isEthernet) priority = 0;
        else if (!isVirtual && isPrivate && isWifi) priority = 1;
        else if (!isVirtual && isPrivate) priority = 2;
        else if (isVirtual) priority = 4;

        lanAddresses.push({
          interface: name,
          address: info.address,
          url: `http://${info.address}:${port}`,
          type: isVirtual ? 'virtual' : isEthernet ? 'ethernet' : isWifi ? 'wifi' : 'other',
          priority
        });
      }
    }
  }
  lanAddresses.sort((a, b) => a.priority - b.priority || a.address.localeCompare(b.address));
  const localUrl = `http://localhost:${port}`;
  const hostnameUrl = `http://${hostname}:${port}`;
  return {
    port,
    hostname,
    hostnameUrl,
    localUrl,
    primaryLanUrl: lanAddresses.length > 0 ? lanAddresses[0].url : hostnameUrl,
    lanAddresses
  };
}

function getClientStats() {
  let admins = 0;
  let overlays = 0;
  const views = {};
  for (const c of sseClients.values()) {
    if (c.role === 'overlay') {
      overlays += 1;
      views[c.view] = (views[c.view] || 0) + 1;
    } else {
      admins += 1;
    }
  }
  return { total: sseClients.size, admins, overlays, views };
}

function sendSse(res, eventName, data) {
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    // Ignore closed socket errors; cleanup happens on close event
  }
}

function broadcastEvent(eventName, data) {
  for (const client of sseClients.values()) {
    sendSse(client.res, eventName, data);
  }
}

store.subscribe((resolvedState) => {
  broadcastEvent('state', resolvedState);
});

// Heartbeat every 15s to keep OBS & mobile SSE connections alive
const heartbeatTimer = setInterval(() => {
  for (const client of sseClients.values()) {
    try {
      client.res.write(': ping\n\n');
    } catch {
      // Ignore
    }
  }
}, 15000);
heartbeatTimer.unref();

// Auto-hide lower third check & countdown expiry check every second
const serverTick = setInterval(() => {
  const s = store.getState();
  let changed = false;

  if (s.lowerThird.visible && s.lowerThird.autoHideSec > 0 && s.lowerThird.shownAt > 0) {
    if (Date.now() - s.lowerThird.shownAt >= s.lowerThird.autoHideSec * 1000) {
      s.lowerThird.visible = false;
      changed = true;
    }
  }

  if (s.waiting.timer.running && s.waiting.timer.endAt) {
    const left = Math.max(0, Math.ceil((s.waiting.timer.endAt - Date.now()) / 1000));
    if (left <= 0) {
      s.waiting.timer.running = false;
      s.waiting.timer.remainingSec = 0;
      s.waiting.timer.endAt = null;
      changed = true;
    }
  }

  if (s.draft?.timer?.running && s.draft.timer.endAt) {
    const left = Math.max(0, Math.ceil((s.draft.timer.endAt - Date.now()) / 1000));
    if (left <= 0) {
      if (handleDraftTimerExpired(s.draft)) {
        changed = true;
      }
    }
  }

  if (tickIngameHud(s.ingameHud)) {
    changed = true;
  }

  if (changed) {
    store.notify();
  }
}, 1000);
serverTick.unref();

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readRawBody(req, maxBytes = 60 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Ukuran file template maksimal 60MB'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function readJsonBody(req, maxBytes = 18 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload terlalu besar (maksimal 18MB)'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('Format JSON tidak valid'));
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(req, res, filePath) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    const isVideo = mime.startsWith('video/');
    const isCodeAsset = ext === '.html' || ext === '.css' || ext === '.js';
    const cacheCtrl = isCodeAsset ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600';

    if (isVideo && req.headers.range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (m) {
        const start = m[1] ? Number(m[1]) : 0;
        const end = m[2] ? Math.min(stat.size - 1, Number(m[2])) : stat.size - 1;
        if (start >= 0 && start <= end && end < stat.size) {
          res.writeHead(206, {
            'Content-Type': mime,
            'Content-Range': `bytes ${start}-${end}/${stat.size}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
            'Cache-Control': cacheCtrl
          });
          fs.createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }

    const headers = {
      'Content-Type': mime,
      'Content-Length': stat.size,
      'Cache-Control': cacheCtrl
    };
    if (isVideo) headers['Accept-Ranges'] = 'bytes';
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
}

function streamVideoUpload(req, filename, maxBytes = 200 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const ext = path.extname(String(filename || '')).toLowerCase();
    const allowed = new Set(['.mp4', '.webm', '.mov', '.ogg']);
    if (!allowed.has(ext)) {
      req.resume();
      reject(new Error('Format video harus MP4, WebM, MOV, atau OGG'));
      return;
    }
    const baseClean =
      path
        .basename(String(filename || 'video'), ext)
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 32) || 'video';
    const finalName = `${baseClean}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}${ext}`;
    const targetDir = path.join(UPLOADS_DIR, 'videos');
    fs.mkdirSync(targetDir, { recursive: true });
    const targetPath = path.join(targetDir, finalName);

    const out = fs.createWriteStream(targetPath);
    let total = 0;
    let failed = false;

    const fail = (err) => {
      if (failed) return;
      failed = true;
      out.destroy();
      if (fs.existsSync(targetPath)) {
        try {
          fs.unlinkSync(targetPath);
        } catch {
          // Ignore cleanup errors
        }
      }
      reject(err);
    };

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.unpipe(out);
        req.destroy();
        fail(new Error('Ukuran video maksimal 200MB'));
      }
    });
    req.on('error', fail);
    out.on('error', fail);
    out.on('finish', () => {
      if (failed) return;
      if (total === 0) {
        fail(new Error('File video kosong'));
        return;
      }
      resolve({
        url: `/uploads/videos/${finalName}`,
        filename: finalName,
        size: total,
        meta: `${filename} (${(total / (1024 * 1024)).toFixed(1)} MB)`
      });
    });

    req.pipe(out);
  });
}

function handleUpload(body) {
  const { dataUrl, category = 'logos', filename = 'image.png' } = body || {};
  const allowedCategories = new Set(['logos', 'events', 'sponsors', 'players']);
  const safeCat = allowedCategories.has(category) ? category : 'logos';

  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw new Error('File harus berupa gambar (PNG, JPG, WebP, atau SVG)');
  }

  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,(.+)$/i);
  if (!match) {
    throw new Error('Format data gambar tidak didukung');
  }

  const rawType = match[1].toLowerCase();
  const ext = rawType === 'jpeg' ? 'jpg' : rawType === 'svg+xml' ? 'svg' : rawType;
  const buffer = Buffer.from(match[2], 'base64');
  const maxImgBytes = safeCat === 'players' ? 12 * 1024 * 1024 : 8 * 1024 * 1024;
  if (buffer.length > maxImgBytes) {
    throw new Error(`Ukuran file gambar maksimal ${Math.round(maxImgBytes / (1024 * 1024))}MB`);
  }

  const baseClean = path
    .basename(String(filename), path.extname(String(filename)))
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 32) || 'img';
  const finalName = `${baseClean}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
  const targetDir = path.join(UPLOADS_DIR, safeCat);
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(path.join(targetDir, finalName), buffer);

  return { url: `/uploads/${safeCat}/${finalName}`, filename: finalName, size: buffer.length };
}

function normalizeTeamName(name) {
  return String(name || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function generateShortTag(name) {
  const clean = normalizeTeamName(name).replace(/[()]/g, ' ');
  const tokens = clean.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 'TM';

  // Keep suffix like A/B if present (e.g. SMPN 1 PUGER A -> S1PA)
  let suffix = '';
  if (tokens.length >= 2 && /^[A-Z0-9]{1}$/.test(tokens[tokens.length - 1]) && isNaN(tokens[tokens.length - 1])) {
    suffix = tokens.pop();
  }

  let base = '';
  for (const tk of tokens) {
    if (tk === 'MTS' || tk === 'MTSN') base += 'M';
    else if (tk === 'SMP' || tk === 'SMPN') base += 'S';
    else if (tk === 'SMA' || tk === 'SMAN') base += 'A';
    else if (tk === 'SMK' || tk === 'SMKN') base += 'K';
    else if (tk === 'MAN' || tk === 'MA') base += 'M';
    else if (/^\d+$/.test(tk)) base += tk;
    else {
      const sub = tk.replace(/[^A-Z0-9]/g, '');
      if (sub) base += sub[0];
    }
  }
  const combined = (base + suffix).replace(/[^A-Z0-9]/g, '');
  if (combined.length >= 2) return combined.slice(0, 6);
  return clean.replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'TM';
}

function parseMatchupLine(rawLine) {
  const line = String(rawLine || '').trim();
  if (!line) return null;

  let scheduledTime = '';
  let body = line;

  // Support optional leading time like "13:00 | TIM A VS TIM B" or "13:00\tTIM A\tVS\tTIM B"
  const timePipe = body.match(/^(\d{1,2}[:.]\d{2})\s*[|\t]\s*(.+)$/);
  if (timePipe) {
    scheduledTime = timePipe[1].replace('.', ':');
    body = timePipe[2].trim();
  }

  let teamA = '';
  let teamB = '';

  // 1. Tab-separated (direct copy-paste from Excel / Google Sheets / Word table)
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

  // 2. Pipe-separated: "TIM A | VS | TIM B" or "TIM A | TIM B"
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

  // 3. Plain text with "VS" / "vs." / "v.s."
  if (!teamA) {
    const vsSplit = body.split(/\s+(?:vs\.?|v\.s\.?)\s+/i);
    if (vsSplit.length >= 2) {
      teamA = vsSplit[0];
      teamB = vsSplit.slice(1).join(' ');
    }
  }

  teamA = normalizeTeamName(teamA);
  teamB = normalizeTeamName(teamB);
  if (!teamA || !teamB) return null;
  // Ignore table header rows like "TIM A VS TIM B" or "SEKOLAH A VS SEKOLAH B"
  if (/^(TIM|TEAM|NAMA|PESERTA)\s*(A|1|KIRI)?$/i.test(teamA) && /^(TIM|TEAM|NAMA|PESERTA)\s*(B|2|KANAN)?$/i.test(teamB)) {
    return null;
  }

  return { teamA, teamB, scheduledTime };
}

const ALLOWED_TIMEZONES = new Set(['WIB', 'WITA', 'WIT', 'SGT', 'UTC', 'GMT+7', 'GMT+8', 'GMT+9', '']);

function normalizeTimeHHMM(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = /(\d{1,2})[:.](\d{2})/.exec(s);
  if (!m) return '';
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function normalizeDateISO(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return '';
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function addMinutesToTime(hhmm, addMin) {
  const clean = normalizeTimeHHMM(hhmm);
  if (!clean) return '';
  const [h, m] = clean.split(':').map(Number);
  const total = ((h * 60 + m + addMin) % (24 * 60) + 24 * 60) % (24 * 60);
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

async function pushMatchToPortal(match, { statusOverride, mvpName = '', mvpHero = '' } = {}) {
  const s = store.getState();
  const cfg = s.portalSync || {};
  if (!cfg.baseUrl || !cfg.apiKey) {
    throw new Error('Konfigurasi Portal Sync (Base URL & OBS API Key) belum lengkap.');
  }
  if (!match || !match.externalId) {
    throw new Error('Match ini tidak memiliki ID Portal (externalId).');
  }
  const teamA = s.teams.find((t) => t.id === match.teamAId);
  const teamB = s.teams.find((t) => t.id === match.teamBId);
  const scoreA = Number(match.scoreA) || 0;
  const scoreB = Number(match.scoreB) || 0;
  const winnerExternalId =
    scoreA > scoreB ? teamA?.externalId || '' : scoreB > scoreA ? teamB?.externalId || '' : '';

  const url = `${cfg.baseUrl.replace(/\/+$/, '')}/api/obs/matches/${encodeURIComponent(match.externalId)}/result`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-OBS-API-Key': cfg.apiKey
    },
    body: JSON.stringify({
      scoreA,
      scoreB,
      status: statusOverride || match.status || 'live',
      winnerExternalId: winnerExternalId || undefined,
      mvpName,
      mvpHero
    })
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const msg = data.error || `Gagal mengirim skor ke Portal (HTTP ${resp.status})`;
    store.mutate((st) => {
      st.portalSync = { ...(st.portalSync || {}), lastError: msg };
    });
    throw new Error(msg);
  }
  store.mutate((st) => {
    st.portalSync = {
      ...(st.portalSync || {}),
      lastPushAt: new Date().toISOString(),
      lastError: ''
    };
  });
  return data;
}

function maybeAutoPushToPortal(statusOverride = 'live', explicitMatch = null) {
  const s = store.getState();
  const cfg = s.portalSync || {};
  if (!cfg.enabled || !cfg.autoPushScore || !cfg.baseUrl || !cfg.apiKey) return;
  const target = explicitMatch || s.matches.find((m) => m.id === s.live.currentMatchId);
  if (!target || !target.externalId) return;
  pushMatchToPortal(target, {
    statusOverride,
    mvpName: s.winner?.mvpName || '',
    mvpHero: s.winner?.mvpHero || ''
  }).catch((err) => {
    console.warn('[Portal Auto-Push]', err.message);
  });
}

function loadMatchIntoLive(state, matchId) {
  const match = state.matches.find((m) => m.id === matchId);
  if (!match) throw new Error('Match tidak ditemukan');

  // Mark any previously live match as upcoming if not finished
  for (const m of state.matches) {
    if (m.status === 'live' && m.id !== match.id) {
      const maxWins = Math.ceil((Number(m.bestOf) || 3) / 2);
      if (m.scoreA >= maxWins || m.scoreB >= maxWins) {
        m.status = 'finished';
        m.winnerId = m.scoreA >= m.scoreB ? m.teamAId : m.teamBId;
      } else {
        m.status = 'upcoming';
      }
    }
  }

  match.status = 'live';
  const teamA = state.teams.find((t) => t.id === match.teamAId);
  const teamB = state.teams.find((t) => t.id === match.teamBId);

  state.live.currentMatchId = match.id;
  state.live.teamAId = match.teamAId || '';
  state.live.teamBId = match.teamBId || '';
  state.live.teamAName = teamA ? teamA.name : 'TIM KIRI';
  state.live.teamBName = teamB ? teamB.name : 'TIM KANAN';
  state.live.teamALogo = teamA ? teamA.logoUrl || '' : '';
  state.live.teamBLogo = teamB ? teamB.logoUrl || '' : '';
  state.live.scoreA = Number(match.scoreA) || 0;
  state.live.scoreB = Number(match.scoreB) || 0;
  state.live.bestOf = Number(match.bestOf) || 3;
  state.live.matchStatus = 'live';
  state.live.matchStartedAt = Date.now();
  state.live.matchFinishedAt = null;
  if (match.stage) state.live.stage = match.stage;
  if (match.day) state.live.day = Number(match.day);
  state.winner.overrideWinnerSide = 'auto';
}

function finishActiveMatch(s, { hideIngame = true } = {}) {
  if (s.live.currentMatchId) {
    const cur = s.matches.find((m) => m.id === s.live.currentMatchId);
    if (cur) {
      cur.status = 'finished';
      cur.scoreA = s.live.scoreA;
      cur.scoreB = s.live.scoreB;
      cur.winnerId =
        s.live.scoreA > s.live.scoreB
          ? cur.teamAId
          : s.live.scoreB > s.live.scoreA
          ? cur.teamBId
          : '';
    }
  }
  s.live.matchStatus = 'finished';
  s.live.matchFinishedAt = Date.now();
  if (hideIngame) {
    // Remember current In-Game layer states once so Mulai Pertandingan restores them cleanly
    if (
      s.live.showScoreboard !== false ||
      s.live.showCasterBar !== false ||
      s.live.showCorners !== false
    ) {
      s.live.preFinishVisibility = {
        showScoreboard: s.live.showScoreboard !== false,
        showCasterBar: s.live.showCasterBar !== false,
        showCorners: s.live.showCorners !== false
      };
    }
    s.live.showScoreboard = false;
    s.live.showCasterBar = false;
    s.live.showCorners = false;
    if (s.ingameHud?.activePopup) {
      s.ingameHud.activePopup.visible = false;
    }
  }
}

async function handleApi(req, res, parsedUrl) {
  const pathname = parsedUrl.pathname;
  const method = req.method.toUpperCase();

  // SSE stream
  if (pathname === '/api/events' && method === 'GET') {
    const role = parsedUrl.searchParams.get('role') || 'admin';
    const view = parsedUrl.searchParams.get('view') || 'dashboard';
    const clientId = makeId('cli');

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });

    sseClients.set(clientId, { res, role, view, connectedAt: Date.now() });
    sendSse(res, 'state', store.getResolvedState());
    broadcastEvent('clients', getClientStats());

    req.on('close', () => {
      sseClients.delete(clientId);
      broadcastEvent('clients', getClientStats());
    });
    return;
  }

  if (pathname === '/api/health' && method === 'GET') {
    sendJson(res, 200, { ok: true, serverVersion: SERVER_VERSION, clients: getClientStats(), time: Date.now() });
    return;
  }

  if (pathname === '/api/network' && method === 'GET') {
    const actualPort = server.address() ? server.address().port : PORT;
    sendJson(res, 200, getNetworkInfo(actualPort));
    return;
  }

  if (pathname === '/api/state' && method === 'GET') {
    sendJson(res, 200, store.getResolvedState());
    return;
  }

  // External MLBB Hero catalog (cached locally for offline LAN resilience)
  if (pathname === '/api/heroes' && method === 'GET') {
    const forceRefresh = parsedUrl.searchParams.get('refresh') === '1';
    const customApiUrl = store.getState().draft?.customHeroApiUrl || '';
    const catalog = await heroCatalog.getCatalog({ forceRefresh, customApiUrl });
    sendJson(res, 200, catalog);
    return;
  }

  if (pathname === '/api/backup' && method === 'GET') {
    const data = JSON.stringify(store.getState(), null, 2);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="obs-admin-backup-${new Date().toISOString().slice(0, 10)}.json"`
    });
    res.end(data);
    return;
  }

  // Binary template upload (supports large PNG, SVG, PSD, AI up to 60MB)
  if (pathname === '/api/upload-template' && method === 'POST') {
    const filename = parsedUrl.searchParams.get('filename') || 'template.png';
    const rawBuf = await readRawBody(req, 60 * 1024 * 1024);
    const result = processTemplateUpload(rawBuf, filename, path.join(UPLOADS_DIR, 'templates'));
    sendJson(res, 200, result);
    return;
  }

  // Streaming video upload for Waiting Screen video frame (MP4/WebM/MOV/OGG up to 200MB)
  if (pathname === '/api/upload-video' && method === 'POST') {
    const filename = parsedUrl.searchParams.get('filename') || 'video.mp4';
    const result = await streamVideoUpload(req, filename, 200 * 1024 * 1024);
    sendJson(res, 200, result);
    return;
  }

  // Parse JSON body for POST/PUT/PATCH/DELETE
  let body = {};
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    body = await readJsonBody(req);
  }

  // Upload image
  if (pathname === '/api/upload' && method === 'POST') {
    const result = handleUpload(body);
    sendJson(res, 200, result);
    return;
  }

  // Atomic batch visibility control (Show main / Hide all clean feed)
  if (pathname === '/api/visibility' && method === 'POST') {
    const state = store.mutate((s) => {
      if (body.action === 'hide-all') {
        s.live.showScoreboard = false;
        s.live.showCasterBar = false;
        s.live.showCorners = false;
        s.waiting.visible = false;
        s.winner.visible = false;
        s.roster.visible = false;
        s.draft.visible = false;
        if (s.ingameHud?.activePopup) s.ingameHud.activePopup.visible = false;
        s.lowerThird.visible = false;
        s.ticker.visible = false;
        s.sponsors.visible = false;
        return;
      }
      if (body.action === 'show-main') {
        s.live.showScoreboard = true;
        s.live.showCasterBar = true;
        s.live.showCorners = true;
        s.waiting.visible = true;
        s.winner.visible = true;
        s.roster.visible = true;
        s.draft.visible = true;
        return;
      }
      if (typeof body.showScoreboard === 'boolean') s.live.showScoreboard = body.showScoreboard;
      if (typeof body.showCasterBar === 'boolean') s.live.showCasterBar = body.showCasterBar;
      if (typeof body.showCorners === 'boolean') s.live.showCorners = body.showCorners;
      if (typeof body.waiting === 'boolean') s.waiting.visible = body.waiting;
      if (typeof body.winner === 'boolean') s.winner.visible = body.winner;
      if (typeof body.roster === 'boolean') s.roster.visible = body.roster;
      if (typeof body.draft === 'boolean') s.draft.visible = body.draft;
      if (typeof body.lowerThird === 'boolean') {
        s.lowerThird.visible = body.lowerThird;
        if (body.lowerThird) s.lowerThird.shownAt = Date.now();
      }
      if (typeof body.ticker === 'boolean') s.ticker.visible = body.ticker;
      if (typeof body.sponsors === 'boolean') s.sponsors.visible = body.sponsors;
    });
    sendJson(res, 200, state);
    return;
  }

  // Update live match state
  if (pathname === '/api/live' && method === 'PATCH') {
    const state = store.mutate((s) => {
      if (s.scheduleMode === 'database') {
        if (body.teamAId !== undefined && (!body.teamAId || !s.teams.some((t) => t.id === body.teamAId))) {
          throw new Error('Mode Database aktif: hanya tim resmi Portal Database yang dapat dipilih.');
        }
        if (body.teamBId !== undefined && (!body.teamBId || !s.teams.some((t) => t.id === body.teamBId))) {
          throw new Error('Mode Database aktif: hanya tim resmi Portal Database yang dapat dipilih.');
        }
        if (body.teamAName !== undefined || body.teamBName !== undefined) {
          throw new Error('Mode Database aktif: nama tim mengikuti database Portal dan tidak dapat diketik manual.');
        }
      }
      const prevA = s.live.scoreA;
      const prevB = s.live.scoreB;
      Object.assign(s.live, body);
      if (typeof body.teamAId === 'string') {
        const t = s.teams.find((x) => x.id === body.teamAId);
        if (t) {
          s.live.teamAName = t.name;
          s.live.teamALogo = t.logoUrl || '';
        }
      }
      if (typeof body.teamBId === 'string') {
        const t = s.teams.find((x) => x.id === body.teamBId);
        if (t) {
          s.live.teamBName = t.name;
          s.live.teamBLogo = t.logoUrl || '';
        }
      }
      if (s.live.scoreA !== prevA) {
        s.live.lastScoreEvent = { side: 'A', ts: Date.now() };
      } else if (s.live.scoreB !== prevB) {
        s.live.lastScoreEvent = { side: 'B', ts: Date.now() };
      }
    });
    sendJson(res, 200, state);
    return;
  }

  // Score increment/decrement
  if (pathname === '/api/live/score' && method === 'POST') {
    const { side, delta = 0, value } = body;
    const state = store.mutate((s) => {
      const maxWins = Math.ceil((Number(s.live.bestOf) || 3) / 2);
      if (side === 'reset') {
        s.live.scoreA = 0;
        s.live.scoreB = 0;
        s.live.lastScoreEvent = { side: null, ts: Date.now() };
        return;
      }
      if (side === 'A') {
        const next = typeof value === 'number' ? value : s.live.scoreA + Number(delta);
        s.live.scoreA = Math.max(0, Math.min(maxWins, next));
        s.live.lastScoreEvent = { side: 'A', ts: Date.now() };
      } else if (side === 'B') {
        const next = typeof value === 'number' ? value : s.live.scoreB + Number(delta);
        s.live.scoreB = Math.max(0, Math.min(maxWins, next));
        s.live.lastScoreEvent = { side: 'B', ts: Date.now() };
      }
    });
    maybeAutoPushToPortal('live');
    sendJson(res, 200, state);
    return;
  }

  // Swap sides
  if (pathname === '/api/live/swap' && method === 'POST') {
    const { includeScores = true } = body;
    const state = store.mutate((s) => {
      const { teamAId, teamAName, teamALogo, scoreA } = s.live;
      s.live.teamAId = s.live.teamBId;
      s.live.teamAName = s.live.teamBName;
      s.live.teamALogo = s.live.teamBLogo;
      s.live.teamBId = teamAId;
      s.live.teamBName = teamAName;
      s.live.teamBLogo = teamALogo;
      if (includeScores) {
        s.live.scoreA = s.live.scoreB;
        s.live.scoreB = scoreA;
      }
    });
    sendJson(res, 200, state);
    return;
  }

  // Start active match & show In-Game overlay
  if (pathname === '/api/live/start' && method === 'POST') {
    const startedSnapshot = (() => {
      const s = store.getState();
      const cur = s.live.currentMatchId ? s.matches.find((m) => m.id === s.live.currentMatchId) : null;
      return cur ? { ...cur, scoreA: s.live.scoreA, scoreB: s.live.scoreB } : null;
    })();
    const state = store.mutate((s) => {
      s.live.matchStatus = 'live';
      s.live.matchStartedAt = Date.now();
      s.live.matchFinishedAt = null;
      if (s.live.currentMatchId) {
        const cur = s.matches.find((m) => m.id === s.live.currentMatchId);
        if (cur) {
          cur.status = 'live';
          cur.scoreA = s.live.scoreA;
          cur.scoreB = s.live.scoreB;
        }
      }
      // Show In-Game overlay & restore previously saved caster/corners toggles if auto-hidden by Finish
      s.live.showScoreboard = true;
      const savedVis = s.live.preFinishVisibility;
      if (savedVis && typeof savedVis === 'object') {
        s.live.showCasterBar = savedVis.showCasterBar !== false;
        s.live.showCorners = savedVis.showCorners !== false;
        s.live.preFinishVisibility = null;
      }
    });
    if (startedSnapshot && startedSnapshot.externalId) {
      maybeAutoPushToPortal('live', startedSnapshot);
    }
    sendJson(res, 200, state);
    return;
  }

  // Finish active match & automatically hide In-Game overlay (keeps final score for Winner screen)
  if (pathname === '/api/live/finish' && method === 'POST') {
    const finishedSnapshot = (() => {
      const s = store.getState();
      const cur = s.live.currentMatchId ? s.matches.find((m) => m.id === s.live.currentMatchId) : null;
      return cur ? { ...cur, scoreA: s.live.scoreA, scoreB: s.live.scoreB } : null;
    })();
    const state = store.mutate((s) => {
      finishActiveMatch(s, { hideIngame: true });
    });
    if (finishedSnapshot && finishedSnapshot.externalId) {
      maybeAutoPushToPortal('finished', finishedSnapshot);
    }
    sendJson(res, 200, state);
    return;
  }

  // Finish current match & optionally load next upcoming match
  if (pathname === '/api/live/finish-next' && method === 'POST') {
    const { loadNext = true } = body;
    const finishedSnapshot = (() => {
      const s = store.getState();
      const cur = s.live.currentMatchId ? s.matches.find((m) => m.id === s.live.currentMatchId) : null;
      return cur ? { ...cur, scoreA: s.live.scoreA, scoreB: s.live.scoreB } : null;
    })();
    const state = store.mutate((s) => {
      finishActiveMatch(s, { hideIngame: true });
      if (loadNext) {
        const nextMatch = s.matches.find((m) => m.status === 'upcoming');
        if (nextMatch) {
          loadMatchIntoLive(s, nextMatch.id);
          // Loaded next match stays ready with In-Game hidden until operator presses Mulai Pertandingan
          s.live.matchStatus = 'upcoming';
          nextMatch.status = 'upcoming';
        }
      }
    });
    if (finishedSnapshot && finishedSnapshot.externalId) {
      maybeAutoPushToPortal('finished', finishedSnapshot);
    }
    sendJson(res, 200, state);
    return;
  }

  // Waiting & Countdown controls
  if (pathname === '/api/waiting' && method === 'PATCH') {
    const state = store.mutate((s) => {
      const { timer, ...rest } = body;
      if (rest.dockMaxCards !== undefined) {
        rest.dockMaxCards = Math.max(1, Math.min(4, Math.round(Number(rest.dockMaxCards) || 3)));
      }
      if (rest.dockTimezone !== undefined) {
        const tz = String(rest.dockTimezone || '').trim().toUpperCase();
        rest.dockTimezone = ALLOWED_TIMEZONES.has(tz) ? tz : 'WIB';
      }
      if (rest.dockPromoDate !== undefined) {
        rest.dockPromoDate = normalizeDateISO(rest.dockPromoDate);
      }
      if (rest.dockPromoTime !== undefined) {
        rest.dockPromoTime = normalizeTimeHHMM(rest.dockPromoTime);
      }
      Object.assign(s.waiting, rest);
      if (timer && typeof timer === 'object') {
        Object.assign(s.waiting.timer, timer);
      }
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/waiting/timer' && method === 'POST') {
    const { action, seconds } = body;
    const state = store.mutate((s) => {
      const t = s.waiting.timer;
      if (action === 'set') {
        const sec = Math.max(0, Math.min(86400, Number(seconds) || 0));
        t.durationSec = sec;
        t.remainingSec = sec;
        t.running = false;
        t.endAt = null;
      } else if (action === 'start') {
        if (t.remainingSec <= 0) t.remainingSec = t.durationSec || 300;
        t.running = true;
        t.endAt = Date.now() + t.remainingSec * 1000;
      } else if (action === 'pause') {
        if (t.running && t.endAt) {
          t.remainingSec = Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000));
        }
        t.running = false;
        t.endAt = null;
      } else if (action === 'reset') {
        t.remainingSec = t.durationSec || 300;
        t.running = false;
        t.endAt = null;
      } else if (action === 'add') {
        const addSec = Number(seconds) || 60;
        if (t.running && t.endAt) {
          t.endAt = Math.max(Date.now(), t.endAt + addSec * 1000);
          t.remainingSec = Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000));
        } else {
          t.remainingSec = Math.max(0, (t.remainingSec || 0) + addSec);
        }
      }
    });
    sendJson(res, 200, state);
    return;
  }

  // Winner screen
  if (pathname === '/api/winner' && method === 'PATCH') {
    const state = store.mutate((s) => {
      Object.assign(s.winner, body);
    });
    sendJson(res, 200, state);
    return;
  }

  // 5v5 Roster VS screen
  if (pathname === '/api/roster' && method === 'PATCH') {
    const state = store.mutate((s) => {
      Object.assign(s.roster, body);
    });
    sendJson(res, 200, state);
    return;
  }

  // Force sync external MLBB Hero catalog
  if (pathname === '/api/heroes/sync' && method === 'POST') {
    const customApiUrl =
      typeof body.customApiUrl === 'string'
        ? body.customApiUrl.trim()
        : store.getState().draft?.customHeroApiUrl || '';
    if (typeof body.customApiUrl === 'string') {
      store.mutate((s) => {
        s.draft.customHeroApiUrl = customApiUrl;
      });
    }
    const catalog = await heroCatalog.syncFromExternal({ customApiUrl });
    sendJson(res, 200, catalog);
    return;
  }

  // Draft Pick / Banning Phase controls (strict MLBB state machine via src/draftEngine.js)
  if (pathname === '/api/draft' && method === 'PATCH') {
    const state = store.mutate((s) => {
      applyDraftPatch(s.draft, body);
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/draft/slot' && method === 'POST') {
    const state = store.mutate((s) => {
      applyDraftSlotAction(s.draft, body);
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/draft/revise' && method === 'POST') {
    let result = { changed: false, revision: null };
    const state = store.mutate((s) => {
      const r = reviseDraftSlot(s.draft, body);
      result = { changed: r.changed, revision: r.revision };
    });
    sendJson(res, 200, { ...state, ...result });
    return;
  }

  if (pathname === '/api/draft/undo' && method === 'POST') {
    let undoneStep = null;
    const state = store.mutate((s) => {
      const r = undoLastDraftStep(s.draft);
      undoneStep = r.undoneStep;
    });
    sendJson(res, 200, { ...state, undoneStep });
    return;
  }

  if (pathname === '/api/draft/skip-ban' && method === 'POST') {
    let skippedStep = null;
    const state = store.mutate((s) => {
      const r = skipCurrentBanTurn(s.draft);
      skippedStep = r.skippedStep;
    });
    sendJson(res, 200, { ...state, skippedStep });
    return;
  }

  if (pathname === '/api/draft/swap-slots' && method === 'POST') {
    const state = store.mutate((s) => {
      swapDraftPickSlots(s.draft, body);
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/draft/finalize' && method === 'POST') {
    const state = store.mutate((s) => {
      finalizeDraft(s.draft, { reopen: Boolean(body.reopen) });
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/draft/reset' && method === 'POST') {
    const state = store.mutate((s) => {
      resetDraftBoard(s.draft, {
        keepPlayers: body.keepPlayers !== false,
        archiveToGlobalBans: Boolean(body.archiveToGlobalBans),
        clearGlobalBans: Boolean(body.clearGlobalBans)
      });
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/draft/timer' && method === 'POST') {
    const { action, seconds } = body;
    const state = store.mutate((s) => {
      const t = s.draft.timer;
      if (action === 'set') {
        const sec = Math.max(5, Math.min(600, Number(seconds) || 45));
        t.durationSec = sec;
        t.remainingSec = sec;
        t.running = false;
        t.endAt = null;
      } else if (action === 'start') {
        if (t.remainingSec <= 0) t.remainingSec = t.durationSec || 45;
        t.running = true;
        t.endAt = Date.now() + t.remainingSec * 1000;
      } else if (action === 'pause') {
        if (t.running && t.endAt) {
          t.remainingSec = Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000));
        }
        t.running = false;
        t.endAt = null;
      } else if (action === 'reset') {
        t.remainingSec = t.durationSec || 45;
        t.running = false;
        t.endAt = null;
      } else if (action === 'add') {
        const addSec = Number(seconds) || 10;
        if (t.running && t.endAt) {
          t.endAt = Math.max(Date.now(), t.endAt + addSec * 1000);
          t.remainingSec = Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000));
        } else {
          t.remainingSec = Math.max(0, (t.remainingSec || 0) + addSec);
        }
      }
    });
    sendJson(res, 200, state);
    return;
  }

  // MLBB In-Game Gameplay HUD & Live Telemetry API (Optional companion to Draft Pick)
  if (pathname === '/api/ingame-hud' && method === 'PATCH') {
    const state = store.mutate((s) => {
      applyIngameHudPatch(s.ingameHud, body);
    });
    sendJson(res, 200, state);
    return;
  }

  // Pro HUD Saved Color Presets (Save / Update / Apply / Delete)
  if (pathname === '/api/ingame-hud/color-presets' && method === 'POST') {
    let preset = null;
    try {
      const state = store.mutate((s) => {
        preset = saveHudColorPreset(s.ingameHud, body);
      });
      sendJson(res, 201, { ...state, createdPreset: preset });
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message });
    }
    return;
  }

  const hudPresetApplyMatch = pathname.match(/^\/api\/ingame-hud\/color-presets\/([a-zA-Z0-9_-]+)\/apply$/);
  if (hudPresetApplyMatch && method === 'POST') {
    try {
      const state = store.mutate((s) => {
        applyHudColorPreset(s.ingameHud, hudPresetApplyMatch[1]);
      });
      sendJson(res, 200, state);
    } catch (err) {
      sendJson(res, err.statusCode || 404, { error: err.message });
    }
    return;
  }

  const hudPresetMatch = pathname.match(/^\/api\/ingame-hud\/color-presets\/([a-zA-Z0-9_-]+)$/);
  if (hudPresetMatch && method === 'PATCH') {
    try {
      const state = store.mutate((s) => {
        updateHudColorPreset(s.ingameHud, hudPresetMatch[1], body);
      });
      sendJson(res, 200, state);
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message });
    }
    return;
  }

  if (hudPresetMatch && method === 'DELETE') {
    try {
      const state = store.mutate((s) => {
        deleteHudColorPreset(s.ingameHud, hudPresetMatch[1]);
      });
      sendJson(res, 200, state);
    } catch (err) {
      sendJson(res, err.statusCode || 404, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/ingame-hud/telemetry' && method === 'POST') {
    const curKey = store.getState().ingameHud?.telemetryApiKey || '';
    if (curKey && body.source !== 'manual' && body.source !== 'browser-ocr') {
      const provided = String(req.headers['x-hud-api-key'] || body.apiKey || '').trim();
      if (provided !== curKey) {
        sendJson(res, 401, { error: 'Header X-HUD-API-Key tidak valid atau kosong.' });
        return;
      }
    }
    let meta = { rejectedFields: [], autoEvents: [] };
    const state = store.mutate((s) => {
      const r = applyIngameTelemetry(s, body);
      meta = { rejectedFields: r.rejectedFields, autoEvents: r.autoEvents };
    });
    sendJson(res, 200, { ...state, telemetryMeta: meta });
    return;
  }

  if (pathname === '/api/ingame-hud/event' && method === 'POST') {
    const state = store.mutate((s) => {
      triggerIngameEvent(s, body);
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/ingame-hud/timer' && method === 'POST') {
    const state = store.mutate((s) => {
      applyIngameTimer(s.ingameHud, body);
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/ingame-hud/reset' && method === 'POST') {
    const state = store.mutate((s) => {
      resetIngameHudStats(s.ingameHud);
    });
    sendJson(res, 200, state);
    return;
  }

  // Lower Third
  if (pathname === '/api/lower-third' && method === 'PATCH') {
    const state = store.mutate((s) => {
      const becomingVisible = body.visible === true;
      Object.assign(s.lowerThird, body);
      if (becomingVisible) {
        s.lowerThird.shownAt = Date.now();
      }
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/lower-third/presets' && method === 'POST') {
    const state = store.mutate((s) => {
      s.lowerThird.presets.push({
        id: makeId('lt'),
        badge: String(body.badge || 'INFO').trim(),
        title: String(body.title || 'Judul Pengumuman').trim(),
        subtitle: String(body.subtitle || '').trim()
      });
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname.startsWith('/api/lower-third/presets/') && method === 'DELETE') {
    const id = pathname.split('/').pop();
    const state = store.mutate((s) => {
      s.lowerThird.presets = s.lowerThird.presets.filter((p) => p.id !== id);
    });
    sendJson(res, 200, state);
    return;
  }

  // Ticker
  if (pathname === '/api/ticker' && method === 'PATCH') {
    const state = store.mutate((s) => {
      Object.assign(s.ticker, body);
    });
    sendJson(res, 200, state);
    return;
  }

  // Sponsors
  if (pathname === '/api/sponsors' && method === 'PATCH') {
    const state = store.mutate((s) => {
      Object.assign(s.sponsors, body);
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/sponsors/items' && method === 'POST') {
    const state = store.mutate((s) => {
      s.sponsors.items.push({
        id: makeId('sp'),
        name: String(body.name || 'Sponsor').trim(),
        logoUrl: String(body.logoUrl || ''),
        active: body.active !== false
      });
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname.startsWith('/api/sponsors/items/') && method === 'DELETE') {
    const id = pathname.split('/').pop();
    const state = store.mutate((s) => {
      s.sponsors.items = s.sponsors.items.filter((i) => i.id !== id);
    });
    sendJson(res, 200, state);
    return;
  }

  // Teams CRUD + Bulk Import (strictly locked in Mode Database)
  if (pathname === '/api/teams' && method === 'POST') {
    if (store.getState().scheduleMode === 'database') {
      throw new Error('Mode Database aktif: tidak dapat menambah tim lokal di luar database Portal. Pindah ke Mode Bebas untuk tim bebas.');
    }
    const name = String(body.name || '').trim();
    if (!name) throw new Error('Nama tim wajib diisi');
    const state = store.mutate((s) => {
      s.teams.push({
        id: makeId('team'),
        name,
        shortName: String(body.shortName || name.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase()),
        logoUrl: String(body.logoUrl || ''),
        color: String(body.color || '#f59e0b')
      });
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/teams/bulk' && method === 'POST') {
    if (store.getState().scheduleMode === 'database') {
      throw new Error('Mode Database aktif: tidak dapat import tim lokal di luar database Portal. Pindah ke Mode Bebas untuk tim bebas.');
    }
    const lines = String(body.text || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) throw new Error('Daftar tim kosong');
    const palette = ['#0ea5e9', '#ef4444', '#22c55e', '#f59e0b', '#a855f7', '#ec4899', '#14b8a6'];
    const state = store.mutate((s) => {
      lines.forEach((line, idx) => {
        const [rawName, rawShort] = line.split('|').map((x) => x.trim());
        if (!rawName) return;
        const exists = s.teams.some((t) => t.name.toLowerCase() === rawName.toLowerCase());
        if (exists) return;
        s.teams.push({
          id: makeId('team'),
          name: rawName.toUpperCase(),
          shortName: (rawShort || rawName.replace(/[^A-Za-z0-9]/g, '').slice(0, 4)).toUpperCase(),
          logoUrl: '',
          color: palette[(s.teams.length + idx) % palette.length]
        });
      });
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname.startsWith('/api/teams/') && method === 'PATCH') {
    const id = pathname.split('/').pop();
    const state = store.mutate((s) => {
      const team = s.teams.find((t) => t.id === id);
      if (!team) throw new Error('Tim tidak ditemukan');
      if (s.scheduleMode === 'database') {
        if (body.name !== undefined && String(body.name).trim() !== team.name) {
          throw new Error('Mode Database aktif: nama tim resmi dikunci. Ubah di Portal Turnamen lalu klik Pull Data.');
        }
        if (body.shortName !== undefined && String(body.shortName).trim().toUpperCase() !== String(team.shortName || '').toUpperCase()) {
          throw new Error('Mode Database aktif: tag/singkatan tim resmi dikunci. Ubah di Portal Turnamen lalu klik Pull Data.');
        }
      } else {
        if (body.name !== undefined) team.name = String(body.name).trim();
        if (body.shortName !== undefined) team.shortName = String(body.shortName).trim();
        if (body.color !== undefined) team.color = String(body.color);
      }
      if (body.logoUrl !== undefined) team.logoUrl = String(body.logoUrl);
      if (Array.isArray(body.roster)) {
        team.roster = Array.from({ length: 5 }, (_, idx) => {
          const slot = body.roster[idx] && typeof body.roster[idx] === 'object' ? body.roster[idx] : {};
          return {
            name: String(slot.name || '').trim(),
            role: String(slot.role || '').trim(),
            photoUrl: String(slot.photoUrl || '')
          };
        });
      }
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname.startsWith('/api/teams/') && method === 'DELETE') {
    if (store.getState().scheduleMode === 'database') {
      throw new Error('Mode Database aktif: tidak dapat menghapus tim resmi dari OBS. Hapus dari Portal Turnamen lalu Pull Data.');
    }
    const id = pathname.split('/').pop();
    const state = store.mutate((s) => {
      s.teams = s.teams.filter((t) => t.id !== id);
      if (s.live.teamAId === id) s.live.teamAId = '';
      if (s.live.teamBId === id) s.live.teamBId = '';
    });
    sendJson(res, 200, state);
    return;
  }

  // Casters CRUD (create, rename/replace with live sync, delete with live cleanup)
  if (pathname === '/api/casters' && method === 'POST') {
    const name = String(body.name || '').trim();
    if (!name) throw new Error('Nama caster wajib diisi');
    const state = store.mutate((s) => {
      const dup = s.casters.find((c) => c.name.trim().toLowerCase() === name.toLowerCase());
      if (dup) throw new Error(`Preset caster "${dup.name}" sudah ada`);
      s.casters.push({ id: makeId('caster'), name });
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname.startsWith('/api/casters/') && method === 'PATCH') {
    const id = decodeURIComponent(pathname.split('/').pop() || '');
    const name = String(body.name || '').trim();
    if (!name) throw new Error('Nama caster wajib diisi');
    const state = store.mutate((s) => {
      const target = s.casters.find((c) => c.id === id);
      if (!target) throw new Error('Preset caster tidak ditemukan');
      const dup = s.casters.find((c) => c.id !== id && c.name.trim().toLowerCase() === name.toLowerCase());
      if (dup) throw new Error(`Preset caster "${dup.name}" sudah ada`);
      const oldName = target.name.trim().toLowerCase();
      target.name = name;
      if (typeof s.live?.casterText === 'string' && s.live.casterText.trim()) {
        const parts = s.live.casterText
          .split('&')
          .map((p) => p.trim())
          .filter(Boolean);
        let changed = false;
        const nextParts = parts.map((p) => {
          if (p.toLowerCase() === oldName) {
            changed = true;
            return name;
          }
          return p;
        });
        if (changed) s.live.casterText = nextParts.join(' & ');
      }
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname.startsWith('/api/casters/') && method === 'DELETE') {
    const id = decodeURIComponent(pathname.split('/').pop() || '');
    const state = store.mutate((s) => {
      const target = s.casters.find((c) => c.id === id);
      if (!target) return;
      const oldName = target.name.trim().toLowerCase();
      s.casters = s.casters.filter((c) => c.id !== id);
      if (typeof s.live?.casterText === 'string' && s.live.casterText.trim()) {
        const nextParts = s.live.casterText
          .split('&')
          .map((p) => p.trim())
          .filter((p) => p && p.toLowerCase() !== oldName);
        s.live.casterText = nextParts.join(' & ');
      }
    });
    sendJson(res, 200, state);
    return;
  }

  // Matches CRUD + Bulk VS Import + Load + Reorder (strictly isolated in Mode Database)
  if (pathname === '/api/matches/bulk' && method === 'POST') {
    if (store.getState().scheduleMode === 'database') {
      throw new Error('Mode Database aktif: tidak dapat import jadwal lokal di luar database Portal. Pindah ke Mode Bebas terlebih dahulu.');
    }
    const rawLines = String(body.text || '').split(/\r?\n/);
    const parsedPairs = [];
    let skippedLines = 0;

    for (const raw of rawLines) {
      if (!raw.trim()) continue;
      const p = parseMatchupLine(raw);
      if (p) parsedPairs.push(p);
      else skippedLines += 1;
    }

    if (parsedPairs.length === 0) {
      throw new Error('Tidak ada pasangan pertandingan valid. Gunakan format: TIM KIRI VS TIM KANAN (atau paste langsung tabel dari Excel/Word).');
    }

    const bestOf = [1, 3, 5].includes(Number(body.bestOf)) ? Number(body.bestOf) : 3;
    const day = Number(body.day) || store.getState().live.day || 1;
    const stage = String(body.stage || store.getState().live.stage || '8 BESAR').trim();
    const scheduledDate = normalizeDateISO(body.scheduledDate);
    const startTime = normalizeTimeHHMM(body.startTime);
    const intervalMin = Math.max(5, Math.min(360, Number(body.intervalMin) || 60));
    const loadFirst = Boolean(body.loadFirst);
    const palette = ['#0ea5e9', '#ef4444', '#22c55e', '#f59e0b', '#a855f7', '#ec4899', '#14b8a6'];

    let teamsCreated = 0;
    let teamsReused = 0;
    let firstMatchId = '';

    const state = store.mutate((s) => {
      const findOrCreateTeam = (teamName) => {
        const norm = normalizeTeamName(teamName);
        const existing = s.teams.find((t) => normalizeTeamName(t.name) === norm);
        if (existing) {
          teamsReused += 1;
          return existing;
        }
        const created = {
          id: makeId('team'),
          name: norm,
          shortName: generateShortTag(norm),
          logoUrl: '',
          color: palette[s.teams.length % palette.length]
        };
        s.teams.push(created);
        teamsCreated += 1;
        return created;
      };

      parsedPairs.forEach((pair, idx) => {
        const tA = findOrCreateTeam(pair.teamA);
        const tB = findOrCreateTeam(pair.teamB);
        const autoTime = normalizeTimeHHMM(pair.scheduledTime) || (startTime ? addMinutesToTime(startTime, idx * intervalMin) : '');
        const matchId = makeId('match');
        if (idx === 0) firstMatchId = matchId;
        s.matches.push({
          id: matchId,
          teamAId: tA.id,
          teamBId: tB.id,
          scoreA: 0,
          scoreB: 0,
          bestOf,
          stage,
          day,
          scheduledDate,
          scheduledTime: autoTime,
          status: 'upcoming',
          winnerId: '',
          notes: ''
        });
      });

      if (loadFirst && firstMatchId) {
        loadMatchIntoLive(s, firstMatchId);
      }
    });

    sendJson(res, 200, {
      ...state,
      importSummary: {
        teamsCreated,
        teamsReused,
        matchesCreated: parsedPairs.length,
        skippedLines
      }
    });
    return;
  }

  if (pathname === '/api/matches' && method === 'POST') {
    if (store.getState().scheduleMode === 'database') {
      throw new Error('Mode Database aktif: tidak dapat menambah match lokal di luar database Portal. Pindah ke Mode Bebas terlebih dahulu.');
    }
    const state = store.mutate((s) => {
      const bestOf = [1, 3, 5].includes(Number(body.bestOf)) ? Number(body.bestOf) : 3;
      const maxWins = Math.ceil(bestOf / 2);
      s.matches.push({
        id: makeId('match'),
        teamAId: String(body.teamAId || (s.teams[0] ? s.teams[0].id : '')),
        teamBId: String(body.teamBId || (s.teams[1] ? s.teams[1].id : '')),
        scoreA: Math.max(0, Math.min(maxWins, Number(body.scoreA) || 0)),
        scoreB: Math.max(0, Math.min(maxWins, Number(body.scoreB) || 0)),
        bestOf,
        stage: String(body.stage || s.live.stage || '8 BESAR').trim(),
        day: Math.max(1, Number(body.day) || s.live.day || 1),
        scheduledDate: normalizeDateISO(body.scheduledDate),
        scheduledTime: normalizeTimeHHMM(body.scheduledTime),
        status: ['upcoming', 'live', 'finished'].includes(body.status) ? body.status : 'upcoming',
        winnerId: '',
        notes: String(body.notes || '').trim()
      });
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/matches/sort' && method === 'POST') {
    const state = store.mutate((s) => {
      const sortKey = (m) => {
        const d = normalizeDateISO(m.scheduledDate) || '9999-99-99';
        const t = normalizeTimeHHMM(m.scheduledTime) || '99:99';
        const dayPad = String(Number(m.day) || 999).padStart(4, '0');
        return `${d} ${dayPad} ${t}`;
      };
      s.matches.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname.match(/^\/api\/matches\/[^/]+\/load$/) && method === 'POST') {
    const id = pathname.split('/')[3];
    const state = store.mutate((s) => {
      loadMatchIntoLive(s, id);
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname.match(/^\/api\/matches\/[^/]+\/move$/) && method === 'POST') {
    const id = pathname.split('/')[3];
    const dir = Number(body.direction) || 0;
    const state = store.mutate((s) => {
      const idx = s.matches.findIndex((m) => m.id === id);
      const target = idx + dir;
      if (idx >= 0 && target >= 0 && target < s.matches.length) {
        const [item] = s.matches.splice(idx, 1);
        s.matches.splice(target, 0, item);
      }
    });
    sendJson(res, 200, state);
    return;
  }

  // Schedule Mode switch: isolated workspace swap ('database' <-> 'free')
  if (pathname === '/api/schedule-mode' && method === 'PATCH') {
    const mode = body.mode === 'database' ? 'database' : body.mode === 'free' ? 'free' : '';
    if (!mode) throw new Error('Mode jadwal tidak valid. Pilih "database" atau "free".');
    const state = store.mutate((s) => {
      switchScheduleModeWorkspace(s, mode);
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname.startsWith('/api/matches/') && method === 'PATCH') {
    const id = decodeURIComponent(pathname.split('/').pop() || '');
    const state = store.mutate((s) => {
      const m = s.matches.find((x) => x.id === id);
      if (!m) throw new Error('Match tidak ditemukan');
      const isDatabaseMode = s.scheduleMode === 'database';
      const patch = { ...body };
      delete patch.externalId;
      delete patch.id;

      if (isDatabaseMode) {
        if (patch.teamAId !== undefined && patch.teamAId !== m.teamAId) {
          throw new Error('Mode Database aktif: tim dikunci agar sinkron dengan bagan. Ganti tim di Bagan Portal, atau pindah ke Mode Bebas untuk edit manual.');
        }
        if (patch.teamBId !== undefined && patch.teamBId !== m.teamBId) {
          throw new Error('Mode Database aktif: tim dikunci agar sinkron dengan bagan. Ganti tim di Bagan Portal, atau pindah ke Mode Bebas untuk edit manual.');
        }
        if (patch.bestOf !== undefined && Number(patch.bestOf) !== Number(m.bestOf)) {
          throw new Error('Mode Database aktif: format BO dikunci agar sinkron dengan bagan.');
        }
      }

      const teamOrFormatChanged =
        (patch.teamAId !== undefined && patch.teamAId !== m.teamAId) ||
        (patch.teamBId !== undefined && patch.teamBId !== m.teamBId) ||
        (patch.bestOf !== undefined && Number(patch.bestOf) !== Number(m.bestOf));

      if (patch.bestOf !== undefined) {
        patch.bestOf = [1, 3, 5].includes(Number(patch.bestOf)) ? Number(patch.bestOf) : m.bestOf || 3;
      }
      const maxWins = Math.ceil((patch.bestOf || m.bestOf || 3) / 2);
      if (patch.scoreA !== undefined) patch.scoreA = Math.max(0, Math.min(maxWins, Number(patch.scoreA) || 0));
      if (patch.scoreB !== undefined) patch.scoreB = Math.max(0, Math.min(maxWins, Number(patch.scoreB) || 0));
      if (patch.day !== undefined) patch.day = Math.max(1, Number(patch.day) || 1);
      if (patch.stage !== undefined) patch.stage = String(patch.stage || '').trim();
      if (patch.notes !== undefined) patch.notes = String(patch.notes || '').trim();
      if (patch.scheduledDate !== undefined) patch.scheduledDate = normalizeDateISO(patch.scheduledDate);
      if (patch.scheduledTime !== undefined) patch.scheduledTime = normalizeTimeHHMM(patch.scheduledTime);
      if (patch.status !== undefined) {
        patch.status = ['upcoming', 'live', 'finished'].includes(patch.status) ? patch.status : m.status;
      }
      Object.assign(m, patch);
      if (!isDatabaseMode && teamOrFormatChanged && m.externalId) {
        // Detach from Portal bracket when teams/format are manually overridden in Mode Bebas
        m.externalId = '';
      }
      if (m.status === 'finished') {
        m.winnerId = m.scoreA > m.scoreB ? m.teamAId : m.scoreB > m.scoreA ? m.teamBId : m.winnerId || '';
      } else {
        m.winnerId = '';
      }
      if (s.live.currentMatchId === id && m.status === 'live') {
        loadMatchIntoLive(s, id);
      }
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname.startsWith('/api/matches/') && method === 'DELETE') {
    if (store.getState().scheduleMode === 'database') {
      throw new Error('Mode Database aktif: tidak dapat menghapus match resmi dari OBS. Kelola di Portal Turnamen lalu Pull Data.');
    }
    const id = pathname.split('/').pop();
    const state = store.mutate((s) => {
      s.matches = s.matches.filter((m) => m.id !== id);
      if (s.live.currentMatchId === id) {
        s.live.currentMatchId = '';
      }
    });
    sendJson(res, 200, state);
    return;
  }

  // Event Profiles CRUD + Activate + Duplicate
  if (pathname === '/api/profiles/activate' && method === 'POST') {
    const { id } = body;
    const state = store.mutate((s) => {
      if (!s.profiles.some((p) => p.id === id)) throw new Error('Profil tidak ditemukan');
      s.activeProfileId = id;
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/profiles' && method === 'POST') {
    const state = store.mutate((s) => {
      const base = s.profiles.find((p) => p.id === body.duplicateFromId) || s.profiles[0];
      const cloned = structuredClone(base);
      const newProfile = {
        ...cloned,
        ...body,
        id: makeId('prof'),
        name: String(body.name || `${base.name} (Copy)`).trim(),
        theme: { ...cloned.theme, ...(body.theme || {}) }
      };
      delete newProfile.duplicateFromId;
      s.profiles.push(newProfile);
      s.activeProfileId = newProfile.id;
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname.startsWith('/api/profiles/') && method === 'PATCH') {
    const id = pathname.split('/').pop();
    const state = store.mutate((s) => {
      const p = s.profiles.find((x) => x.id === id);
      if (!p) throw new Error('Profil tidak ditemukan');
      const { theme, customTemplate, ...rest } = body;
      Object.assign(p, rest);
      if (theme && typeof theme === 'object') {
        p.theme = { ...p.theme, ...theme };
      }
      if (customTemplate && typeof customTemplate === 'object') {
        const { slots, ...tplRest } = customTemplate;
        p.customTemplate = { ...(p.customTemplate || {}), ...tplRest };
        if (slots && typeof slots === 'object') {
          p.customTemplate.slots = { ...(p.customTemplate.slots || {}) };
          for (const [k, v] of Object.entries(slots)) {
            if (v && typeof v === 'object') {
              const sanitized = { ...v };
              if (sanitized.fontWeight !== undefined) {
                const fw = Number(sanitized.fontWeight);
                sanitized.fontWeight = Number.isFinite(fw)
                  ? Math.max(400, Math.min(900, Math.round(fw / 100) * 100))
                  : 600;
              }
              p.customTemplate.slots[k] = { ...(p.customTemplate.slots[k] || {}), ...sanitized };
            }
          }
        }
      }
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname.startsWith('/api/profiles/') && method === 'DELETE') {
    const id = pathname.split('/').pop();
    const state = store.mutate((s) => {
      if (s.profiles.length <= 1) throw new Error('Minimal harus ada 1 profil event');
      s.profiles = s.profiles.filter((p) => p.id !== id);
      if (s.activeProfileId === id) {
        s.activeProfileId = s.profiles[0].id;
      }
    });
    sendJson(res, 200, state);
    return;
  }

  // Portal Turnamen (App 1 PostgreSQL) 2-Way Sync
  if (pathname === '/api/portal/config' && method === 'PATCH') {
    const state = store.mutate((s) => {
      s.portalSync = {
        ...(s.portalSync || {}),
        ...(body.enabled !== undefined ? { enabled: Boolean(body.enabled) } : {}),
        ...(body.baseUrl !== undefined ? { baseUrl: String(body.baseUrl).trim().replace(/\/+$/, '') } : {}),
        ...(body.slug !== undefined ? { slug: String(body.slug).trim().toLowerCase() } : {}),
        ...(body.apiKey !== undefined ? { apiKey: String(body.apiKey).trim() } : {}),
        ...(body.autoPushScore !== undefined ? { autoPushScore: Boolean(body.autoPushScore) } : {}),
        lastError: ''
      };
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/portal/pull' && method === 'POST') {
    const curCfg = store.getState().portalSync || {};
    const baseUrl = String(body.baseUrl ?? curCfg.baseUrl ?? '').trim().replace(/\/+$/, '');
    const slug = String(body.slug ?? curCfg.slug ?? '').trim().toLowerCase();
    const apiKey = String(body.apiKey ?? curCfg.apiKey ?? '').trim();
    const replaceMatches = body.replaceMatches !== false;

    if (!baseUrl || !slug || !apiKey) {
      throw new Error('Isi Portal Base URL, Slug Turnamen, dan OBS API Key terlebih dahulu.');
    }

    const exportUrl = `${baseUrl}/api/obs/tournaments/${encodeURIComponent(slug)}/export`;
    const resp = await fetch(exportUrl, {
      method: 'GET',
      headers: { 'X-OBS-API-Key': apiKey }
    });
    const payload = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg = payload.error || `Gagal menarik data dari Portal (HTTP ${resp.status})`;
      store.mutate((s) => {
        s.portalSync = { ...(s.portalSync || {}), lastError: msg };
      });
      throw new Error(msg);
    }

    const remoteTeams = Array.isArray(payload.teams) ? payload.teams : [];
    const remoteMatches = Array.isArray(payload.matches) ? payload.matches : [];
    let teamsSynced = 0;
    let matchesSynced = 0;

    const state = store.mutate((s) => {
      const snaps = ensureModeSnapshots(s);
      // Park current Mode Bebas data safely before entering strict Mode Database workspace
      if (s.scheduleMode !== 'database') {
        snaps.free = {
          teams: structuredClone(Array.isArray(s.teams) ? s.teams : []),
          matches: structuredClone(Array.isArray(s.matches) ? s.matches : []),
          liveMatch: snapshotLiveMatch(s.live)
        };
      }
      const prevDbTeams = Array.isArray(s.scheduleMode === 'database' ? s.teams : snaps.database.teams)
        ? (s.scheduleMode === 'database' ? s.teams : snaps.database.teams)
        : [];
      const prevDbMatches = Array.isArray(s.scheduleMode === 'database' ? s.matches : snaps.database.matches)
        ? (s.scheduleMode === 'database' ? s.matches : snaps.database.matches)
        : [];

      s.portalSync = {
        ...(s.portalSync || {}),
        enabled: true,
        baseUrl,
        slug,
        apiKey,
        lastPullAt: new Date().toISOString(),
        lastTournamentName: payload.tournament?.name || slug,
        lastError: ''
      };

      // Build STRICT Portal-only teams (zero mixing with local Mode Bebas teams)
      const extToLocalTeamId = new Map();
      const nextDbTeams = [];
      for (const rt of remoteTeams) {
        if (!rt.externalId) continue;
        const normName = normalizeTeamName(rt.name);
        const prev = prevDbTeams.find((t) => t.externalId === rt.externalId);
        const roster5 = Array.from({ length: 5 }, (_, idx) => {
          const slot = Array.isArray(rt.roster) && rt.roster[idx] ? rt.roster[idx] : {};
          const prevSlot = prev && Array.isArray(prev.roster) && prev.roster[idx] ? prev.roster[idx] : {};
          return {
            name: String(slot.name || '').trim() || String(prevSlot.name || '').trim(),
            role: String(slot.role || '').trim() || String(prevSlot.role || '').trim(),
            photoUrl: String(slot.photoUrl || '') || String(prevSlot.photoUrl || '')
          };
        });
        const teamObj = {
          id: prev ? prev.id : makeId('team'),
          externalId: rt.externalId,
          name: normName,
          shortName: String(rt.shortName || generateShortTag(normName)).toUpperCase(),
          logoUrl: String(rt.logoUrl || '') || String(prev?.logoUrl || ''),
          color: String(rt.color || prev?.color || '#f59e0b'),
          roster: roster5
        };
        nextDbTeams.push(teamObj);
        extToLocalTeamId.set(rt.externalId, teamObj.id);
        teamsSynced += 1;
      }

      // Build STRICT Portal-only matches (zero mixing with local Mode Bebas matches)
      const mappedMatches = [];
      for (const rm of remoteMatches) {
        if (!rm.externalId) continue;
        const teamAId = extToLocalTeamId.get(rm.teamAExternalId) || '';
        const teamBId = extToLocalTeamId.get(rm.teamBExternalId) || '';
        if (!teamAId || !teamBId) continue;
        const winnerId = rm.winnerExternalId ? extToLocalTeamId.get(rm.winnerExternalId) || '' : '';
        const prevMatch = prevDbMatches.find((m) => m.externalId === rm.externalId);
        mappedMatches.push({
          id: prevMatch ? prevMatch.id : makeId('match'),
          externalId: rm.externalId,
          teamAId,
          teamBId,
          scoreA: Number(rm.scoreA) || 0,
          scoreB: Number(rm.scoreB) || 0,
          bestOf: Number(rm.bestOf) || 3,
          stage: String(rm.stage || 'BABAK').trim(),
          day: Number(rm.day) || 1,
          scheduledDate: normalizeDateISO(rm.scheduledDate || prevMatch?.scheduledDate || ''),
          scheduledTime: normalizeTimeHHMM(rm.scheduledTime),
          status: rm.status || 'upcoming',
          winnerId,
          notes: String(rm.notes || '').trim()
        });
        matchesSynced += 1;
      }

      s.scheduleMode = 'database';
      s.teams = nextDbTeams;
      s.matches = mappedMatches;

      const curExists = s.matches.some((m) => m.id === s.live.currentMatchId);
      if (!curExists) {
        const pick = s.matches.find((m) => m.status === 'live') || s.matches.find((m) => m.status === 'upcoming') || s.matches[0];
        if (pick) loadMatchIntoLive(s, pick.id);
        else applyEmptyLiveMatch(s.live);
      } else {
        const cur = s.matches.find((m) => m.id === s.live.currentMatchId);
        if (cur) {
          const tA = s.teams.find((t) => t.id === cur.teamAId);
          const tB = s.teams.find((t) => t.id === cur.teamBId);
          if (tA) {
            s.live.teamAName = tA.name;
            s.live.teamALogo = tA.logoUrl || '';
          }
          if (tB) {
            s.live.teamBName = tB.name;
            s.live.teamBLogo = tB.logoUrl || '';
          }
        }
      }

      const { dbTeams, dbMatches } = partitionDatabaseOnly(s.teams, s.matches);
      snaps.database = {
        teams: structuredClone(dbTeams),
        matches: structuredClone(dbMatches),
        liveMatch: snapshotLiveMatch(s.live)
      };
    });

    sendJson(res, 200, {
      ...state,
      syncSummary: {
        tournamentName: payload.tournament?.name || slug,
        teamsSynced,
        matchesSynced
      }
    });
    return;
  }

  if (pathname === '/api/portal/push' && method === 'POST') {
    const s = store.getState();
    const matchId = body.matchId || s.live.currentMatchId;
    const match = s.matches.find((m) => m.id === matchId);
    if (!match || !match.externalId) {
      throw new Error('Match aktif belum terhubung ke Portal Turnamen. Lakukan "Tarik Data dari Portal" terlebih dahulu.');
    }
    const pushStatus = body.status || (match.status === 'finished' ? 'finished' : 'live');
    const pushResult = await pushMatchToPortal(match, {
      statusOverride: pushStatus,
      mvpName: body.mvpName ?? s.winner.mvpName ?? '',
      mvpHero: body.mvpHero ?? s.winner.mvpHero ?? ''
    });
    sendJson(res, 200, {
      ...store.getResolvedState(),
      portalPush: pushResult
    });
    return;
  }

  // System Restart (Graceful, works with START-ADMIN-OBS.bat loop, PM2, Docker, or direct node)
  if (pathname === '/api/system/restart' && method === 'POST') {
    const mode =
      process.env.MSA_SUPERVISED === '1'
        ? 'bat-supervisor'
        : process.env.pm_id !== undefined
        ? 'pm2'
        : fs.existsSync('/.dockerenv')
        ? 'docker'
        : 'self-spawn';

    store.saveImmediate();
    sendJson(res, 200, {
      ok: true,
      restarting: true,
      mode,
      pid: process.pid,
      message: 'Server OBS sedang di-restart...'
    });

    setTimeout(() => {
      for (const client of sseClients.values()) {
        try {
          client.res.end();
        } catch {
          // ignore
        }
      }
      sseClients.clear();

      server.close(() => {
        if (mode === 'bat-supervisor') {
          console.log('[OBS Server] Menyerahkan restart ke START-ADMIN-OBS.bat...');
          process.exit(42);
          return;
        }
        if (mode === 'pm2' || mode === 'docker') {
          console.log(`[OBS Server] Menyerahkan restart ke ${mode.toUpperCase()}...`);
          process.exit(0);
          return;
        }
        console.log('[OBS Server] Menjalankan ulang proses server secara mandiri...');
        const child = spawn(process.execPath, process.argv.slice(1), {
          cwd: process.cwd(),
          env: { ...process.env, MSA_RESTART_DELAY_MS: '600' },
          detached: true,
          stdio: 'ignore',
          windowsHide: true
        });
        child.unref();
        process.exit(0);
      });
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
    }, 220);
    return;
  }

  // Restore / Reset
  if (pathname === '/api/restore' && method === 'POST') {
    const state = store.replaceAll(body);
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/reset' && method === 'POST') {
    const state = store.resetDefaults();
    sendJson(res, 200, state);
    return;
  }

  sendJson(res, 404, { error: 'Endpoint tidak ditemukan' });
}

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, parsedUrl);
      return;
    }

    // Serve uploaded images safely
    if (pathname.startsWith('/uploads/')) {
      const rel = path.normalize(pathname.replace(/^\/uploads\//, '')).replace(/^(\.\.(\/|\\|$))+/, '');
      const fullPath = path.join(UPLOADS_DIR, rel);
      if (!fullPath.startsWith(UPLOADS_DIR)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      serveStaticFile(req, res, fullPath);
      return;
    }

    // Serve named page routes
    const cleanPath = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
    if (PAGE_ROUTES[cleanPath]) {
      serveStaticFile(req, res, path.join(PUBLIC_DIR, PAGE_ROUTES[cleanPath]));
      return;
    }

    // Serve public static assets safely
    const relPublic = path.normalize(pathname.replace(/^\/+/, '')).replace(/^(\.\.(\/|\\|$))+/, '');
    const publicPath = path.join(PUBLIC_DIR, relPublic);
    if (!publicPath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    serveStaticFile(req, res, publicPath);
  } catch (err) {
    console.error('[Server Error]', err.message);
    if (!res.headersSent) {
      sendJson(res, 400, { error: err.message || 'Terjadi kesalahan server' });
    }
  }
});

if (require.main === module) {
  const startDelay = Number(process.env.MSA_RESTART_DELAY_MS) || 0;
  setTimeout(() => {
    server.listen(PORT, HOST, () => {
      const net = getNetworkInfo(PORT);
      const primaryBase = net.primaryLanUrl;
      console.log('===============================================================');
      console.log('  OBS LIVE ADMIN & OVERLAY SYSTEM — MULTI-PC LAN READY');
      console.log('===============================================================');
      console.log('  AKSES ADMIN (dari PC / HP lain di jaringan lokal yang sama):');
      if (net.lanAddresses.length > 0) {
        net.lanAddresses.forEach((a) => {
          console.log(`  • ${a.url}  (${a.interface})`);
        });
      }
      console.log(`  • ${net.hostnameUrl}  (Hostname PC Server)`);
      console.log('---------------------------------------------------------------');
      console.log('  URL OBS BROWSER SOURCE 1920x1080 (untuk PC OBS di LAN):');
      console.log(`  • In-Game     : ${primaryBase}/overlay/ingame`);
      console.log(`  • Waiting     : ${primaryBase}/overlay/waiting`);
      console.log(`  • Roster 5v5  : ${primaryBase}/overlay/roster`);
      console.log(`  • Draft Pick  : ${primaryBase}/overlay/draft`);
      console.log(`  • Winner      : ${primaryBase}/overlay/winner`);
      console.log(`  • Lower Third : ${primaryBase}/overlay/lower-third`);
      console.log(`  • Master All  : ${primaryBase}/overlay/master`);
      console.log('---------------------------------------------------------------');
      console.log(`  Akses khusus PC Server ini saja : ${net.localUrl}`);
      console.log(`  Tips: Jika PC lain gagal konek, izinkan TCP port ${net.port} di Windows Firewall.`);
      console.log('===============================================================');
    });
  }, startDelay);
}

module.exports = { server, store, getNetworkInfo };
