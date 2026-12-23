'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { URL } = require('url');
const { StateStore, DATA_DIR, UPLOADS_DIR } = require('./src/store');
const { processTemplateUpload } = require('./src/templateConverter');
const { HeroCatalogService } = require('./src/heroApi');
const { createDefaultDraftPicks, createDefaultDraftBans } = require('./src/defaultData');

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

function buildDraftSequence(mode = 'tournament-10', firstPickSide = 'A') {
  const f = firstPickSide === 'B' ? 'B' : 'A';
  const s = f === 'A' ? 'B' : 'A';
  if (mode === 'ranked-6') {
    return [
      { side: f, type: 'ban', index: 0, phase: 'ban' },
      { side: s, type: 'ban', index: 0, phase: 'ban' },
      { side: f, type: 'ban', index: 1, phase: 'ban' },
      { side: s, type: 'ban', index: 1, phase: 'ban' },
      { side: f, type: 'ban', index: 2, phase: 'ban' },
      { side: s, type: 'ban', index: 2, phase: 'ban' },
      { side: f, type: 'pick', index: 0, phase: 'pick' },
      { side: s, type: 'pick', index: 0, phase: 'pick' },
      { side: s, type: 'pick', index: 1, phase: 'pick' },
      { side: f, type: 'pick', index: 1, phase: 'pick' },
      { side: f, type: 'pick', index: 2, phase: 'pick' },
      { side: s, type: 'pick', index: 2, phase: 'pick' },
      { side: s, type: 'pick', index: 3, phase: 'pick' },
      { side: f, type: 'pick', index: 3, phase: 'pick' },
      { side: f, type: 'pick', index: 4, phase: 'pick' },
      { side: s, type: 'pick', index: 4, phase: 'pick' }
    ];
  }
  return [
    { side: f, type: 'ban', index: 0, phase: 'ban' },
    { side: s, type: 'ban', index: 0, phase: 'ban' },
    { side: f, type: 'ban', index: 1, phase: 'ban' },
    { side: s, type: 'ban', index: 1, phase: 'ban' },
    { side: f, type: 'ban', index: 2, phase: 'ban' },
    { side: s, type: 'ban', index: 2, phase: 'ban' },
    { side: f, type: 'pick', index: 0, phase: 'pick' },
    { side: s, type: 'pick', index: 0, phase: 'pick' },
    { side: s, type: 'pick', index: 1, phase: 'pick' },
    { side: f, type: 'pick', index: 1, phase: 'pick' },
    { side: f, type: 'pick', index: 2, phase: 'pick' },
    { side: s, type: 'pick', index: 2, phase: 'pick' },
    { side: s, type: 'ban', index: 3, phase: 'ban' },
    { side: f, type: 'ban', index: 3, phase: 'ban' },
    { side: s, type: 'ban', index: 4, phase: 'ban' },
    { side: f, type: 'ban', index: 4, phase: 'ban' },
    { side: s, type: 'pick', index: 3, phase: 'pick' },
    { side: f, type: 'pick', index: 3, phase: 'pick' },
    { side: f, type: 'pick', index: 4, phase: 'pick' },
    { side: s, type: 'pick', index: 4, phase: 'pick' }
  ];
}

function getDraftSlotRef(draft, side, type, index) {
  const key = type === 'ban' ? (side === 'B' ? 'bansB' : 'bansA') : side === 'B' ? 'picksB' : 'picksA';
  return draft[key]?.[index] || null;
}

function advanceDraftTurn(draft, currentStep = null) {
  const seq = buildDraftSequence(draft.mode, draft.firstPickSide);
  let startIdx = 0;
  if (currentStep) {
    const found = seq.findIndex(
      (st) => st.side === currentStep.side && st.type === currentStep.type && st.index === currentStep.index
    );
    if (found >= 0) startIdx = found + 1;
  }
  for (let offset = 0; offset < seq.length; offset++) {
    const step = seq[(startIdx + offset) % seq.length];
    const slot = getDraftSlotRef(draft, step.side, step.type, step.index);
    if (slot && !slot.heroName) {
      draft.phase = step.phase;
      draft.activeSide = step.side;
      draft.activeType = step.type;
      draft.activeIndex = step.index;
      return;
    }
  }
  draft.phase = 'adjust';
  draft.activeSide = 'both';
  draft.activeType = '';
  draft.activeIndex = -1;
}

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
      s.draft.timer.running = false;
      s.draft.timer.remainingSec = 0;
      s.draft.timer.endAt = null;
      changed = true;
    }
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

function addMinutesToTime(hhmm, addMin) {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return '';
  const total = (Number(m[1]) * 60 + Number(m[2]) + addMin) % (24 * 60);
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
  if (match.stage) state.live.stage = match.stage;
  if (match.day) state.live.day = Number(match.day);
  state.winner.overrideWinnerSide = 'auto';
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
    sendJson(res, 200, { ok: true, clients: getClientStats(), time: Date.now() });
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

  // Finish current match & optionally load next upcoming match
  if (pathname === '/api/live/finish-next' && method === 'POST') {
    const { loadNext = true } = body;
    const finishedSnapshot = (() => {
      const s = store.getState();
      const cur = s.live.currentMatchId ? s.matches.find((m) => m.id === s.live.currentMatchId) : null;
      return cur ? { ...cur, scoreA: s.live.scoreA, scoreB: s.live.scoreB } : null;
    })();
    const state = store.mutate((s) => {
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
      if (loadNext) {
        const nextMatch = s.matches.find((m) => m.status === 'upcoming');
        if (nextMatch) {
          loadMatchIntoLive(s, nextMatch.id);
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

  // Draft Pick / Banning Phase controls
  if (pathname === '/api/draft' && method === 'PATCH') {
    const state = store.mutate((s) => {
      const { timer, ...rest } = body;
      Object.assign(s.draft, rest);
      if (timer && typeof timer === 'object') {
        Object.assign(s.draft.timer, timer);
      }
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/draft/slot' && method === 'POST') {
    const side = body.side === 'B' ? 'B' : 'A';
    const type = body.type === 'ban' ? 'ban' : 'pick';
    const index = Math.max(0, Math.min(4, Number(body.index) || 0));
    const state = store.mutate((s) => {
      const d = s.draft;
      const slot = getDraftSlotRef(d, side, type, index);
      if (!slot) return;
      // Player IGN-only update without modifying hero assignment
      if (!body.clear && !body.hero && typeof body.playerName === 'string' && type === 'pick') {
        slot.playerName = body.playerName.trim();
        return;
      }
      if (body.clear || !body.hero) {
        slot.heroId = '';
        slot.heroName = '';
        if (type === 'ban') {
          slot.bannerUrl = '';
        } else {
          slot.portraitUrl = '';
        }
        slot.avatarUrl = '';
        if (typeof body.playerName === 'string' && type === 'pick') {
          slot.playerName = body.playerName.trim();
        }
        d.activeSide = side;
        d.activeType = type;
        d.activeIndex = index;
        d.phase = type;
        return;
      }
      const h = body.hero;
      slot.heroId = String(h.id || h.heroId || '');
      slot.heroName = String(h.name || h.heroName || '').trim();
      slot.avatarUrl = String(h.avatarUrl || '');
      if (type === 'ban') {
        slot.bannerUrl = String(h.bannerUrl || h.avatarUrl || h.portraitUrl || '');
      } else {
        slot.portraitUrl = String(h.portraitUrl || h.bannerUrl || h.avatarUrl || '');
        if (typeof body.playerName === 'string') {
          slot.playerName = body.playerName.trim();
        }
      }
      const shouldAdvance = body.autoAdvance !== undefined ? Boolean(body.autoAdvance) : d.autoAdvance !== false;
      if (shouldAdvance) {
        advanceDraftTurn(d, { side, type, index });
        if (d.timer?.running) {
          const sec = Math.max(5, Number(d.timer.durationSec) || 45);
          d.timer.remainingSec = sec;
          d.timer.endAt = Date.now() + sec * 1000;
        }
      }
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/draft/swap-slots' && method === 'POST') {
    const side = body.side === 'B' ? 'B' : 'A';
    const fromIndex = Math.max(0, Math.min(4, Number(body.fromIndex) || 0));
    const toIndex = Math.max(0, Math.min(4, Number(body.toIndex) || 0));
    const state = store.mutate((s) => {
      const arr = side === 'B' ? s.draft.picksB : s.draft.picksA;
      const a = arr[fromIndex];
      const b = arr[toIndex];
      if (!a || !b || fromIndex === toIndex) return;
      // Swap hero only, keeping each player's seat/IGN intact
      const tmp = { heroId: a.heroId, heroName: a.heroName, portraitUrl: a.portraitUrl, avatarUrl: a.avatarUrl };
      a.heroId = b.heroId;
      a.heroName = b.heroName;
      a.portraitUrl = b.portraitUrl;
      a.avatarUrl = b.avatarUrl;
      b.heroId = tmp.heroId;
      b.heroName = tmp.heroName;
      b.portraitUrl = tmp.portraitUrl;
      b.avatarUrl = tmp.avatarUrl;
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname === '/api/draft/reset' && method === 'POST') {
    const keepPlayers = body.keepPlayers !== false;
    const state = store.mutate((s) => {
      const d = s.draft;
      const oldA = d.picksA || [];
      const oldB = d.picksB || [];
      d.picksA = createDefaultDraftPicks().map((slot, i) => ({
        ...slot,
        playerName: keepPlayers ? oldA[i]?.playerName || '' : ''
      }));
      d.picksB = createDefaultDraftPicks().map((slot, i) => ({
        ...slot,
        playerName: keepPlayers ? oldB[i]?.playerName || '' : ''
      }));
      d.bansA = createDefaultDraftBans();
      d.bansB = createDefaultDraftBans();
      const first = d.firstPickSide === 'B' ? 'B' : 'A';
      d.phase = 'ban';
      d.activeSide = first;
      d.activeType = 'ban';
      d.activeIndex = 0;
      const dur = Math.max(5, Number(d.timer?.durationSec) || 45);
      d.timer = { durationSec: dur, remainingSec: dur, running: false, endAt: null };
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

  // Teams CRUD + Bulk Import
  if (pathname === '/api/teams' && method === 'POST') {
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
      if (body.name !== undefined) team.name = String(body.name).trim();
      if (body.shortName !== undefined) team.shortName = String(body.shortName).trim();
      if (body.logoUrl !== undefined) team.logoUrl = String(body.logoUrl);
      if (body.color !== undefined) team.color = String(body.color);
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
    const id = pathname.split('/').pop();
    const state = store.mutate((s) => {
      s.teams = s.teams.filter((t) => t.id !== id);
      if (s.live.teamAId === id) s.live.teamAId = '';
      if (s.live.teamBId === id) s.live.teamBId = '';
    });
    sendJson(res, 200, state);
    return;
  }

  // Casters CRUD
  if (pathname === '/api/casters' && method === 'POST') {
    const name = String(body.name || '').trim();
    if (!name) throw new Error('Nama caster wajib diisi');
    const state = store.mutate((s) => {
      s.casters.push({ id: makeId('caster'), name });
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname.startsWith('/api/casters/') && method === 'DELETE') {
    const id = pathname.split('/').pop();
    const state = store.mutate((s) => {
      s.casters = s.casters.filter((c) => c.id !== id);
    });
    sendJson(res, 200, state);
    return;
  }

  // Matches CRUD + Bulk VS Import + Load + Reorder
  if (pathname === '/api/matches/bulk' && method === 'POST') {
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
    const startTime = String(body.startTime || '').trim();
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
        const autoTime = pair.scheduledTime || (startTime ? addMinutesToTime(startTime, idx * intervalMin) : '');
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
    const state = store.mutate((s) => {
      s.matches.push({
        id: makeId('match'),
        teamAId: String(body.teamAId || (s.teams[0] ? s.teams[0].id : '')),
        teamBId: String(body.teamBId || (s.teams[1] ? s.teams[1].id : '')),
        scoreA: Number(body.scoreA) || 0,
        scoreB: Number(body.scoreB) || 0,
        bestOf: Number(body.bestOf) || 3,
        stage: String(body.stage || s.live.stage || '8 BESAR').trim(),
        day: Number(body.day) || s.live.day || 1,
        scheduledTime: String(body.scheduledTime || '').trim(),
        status: body.status || 'upcoming',
        winnerId: '',
        notes: String(body.notes || '').trim()
      });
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

  if (pathname.startsWith('/api/matches/') && method === 'PATCH') {
    const id = pathname.split('/').pop();
    const state = store.mutate((s) => {
      const m = s.matches.find((x) => x.id === id);
      if (!m) throw new Error('Match tidak ditemukan');
      Object.assign(m, body);
      if (s.live.currentMatchId === id) {
        loadMatchIntoLive(s, id);
      }
    });
    sendJson(res, 200, state);
    return;
  }

  if (pathname.startsWith('/api/matches/') && method === 'DELETE') {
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
              p.customTemplate.slots[k] = { ...(p.customTemplate.slots[k] || {}), ...v };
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

      const extToLocalTeamId = new Map();
      for (const rt of remoteTeams) {
        const normName = normalizeTeamName(rt.name);
        let existing = s.teams.find(
          (t) => (rt.externalId && t.externalId === rt.externalId) || normalizeTeamName(t.name) === normName
        );
        const roster5 = Array.from({ length: 5 }, (_, idx) => {
          const slot = Array.isArray(rt.roster) && rt.roster[idx] ? rt.roster[idx] : {};
          return {
            name: String(slot.name || '').trim(),
            role: String(slot.role || '').trim(),
            photoUrl: String(slot.photoUrl || '')
          };
        });

        if (existing) {
          existing.externalId = rt.externalId || existing.externalId || '';
          existing.name = normName || existing.name;
          existing.shortName = String(rt.shortName || existing.shortName).toUpperCase();
          if (rt.logoUrl) existing.logoUrl = rt.logoUrl;
          if (rt.color) existing.color = rt.color;
          // Update roster slots (preserve local photo if portal slot has no photo)
          existing.roster = roster5.map((slot, idx) => {
            const prev = Array.isArray(existing.roster) && existing.roster[idx] ? existing.roster[idx] : {};
            return {
              name: slot.name || prev.name || '',
              role: slot.role || prev.role || '',
              photoUrl: slot.photoUrl || prev.photoUrl || ''
            };
          });
        } else {
          existing = {
            id: makeId('team'),
            externalId: rt.externalId || '',
            name: normName,
            shortName: String(rt.shortName || generateShortTag(normName)).toUpperCase(),
            logoUrl: String(rt.logoUrl || ''),
            color: String(rt.color || '#f59e0b'),
            roster: roster5
          };
          s.teams.push(existing);
        }
        if (rt.externalId) extToLocalTeamId.set(rt.externalId, existing.id);
        teamsSynced += 1;
      }

      const mappedMatches = [];
      for (const rm of remoteMatches) {
        const teamAId = extToLocalTeamId.get(rm.teamAExternalId) || '';
        const teamBId = extToLocalTeamId.get(rm.teamBExternalId) || '';
        if (!teamAId || !teamBId) continue;
        const winnerId = rm.winnerExternalId ? extToLocalTeamId.get(rm.winnerExternalId) || '' : '';
        const prevMatch = s.matches.find((m) => m.externalId && m.externalId === rm.externalId);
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
          scheduledTime: String(rm.scheduledTime || '').trim(),
          status: rm.status || 'upcoming',
          winnerId,
          notes: String(rm.notes || '').trim()
        });
        matchesSynced += 1;
      }

      if (replaceMatches) {
        s.matches = mappedMatches;
      } else {
        for (const mm of mappedMatches) {
          const idx = s.matches.findIndex((m) => m.externalId === mm.externalId);
          if (idx >= 0) s.matches[idx] = mm;
          else s.matches.push(mm);
        }
      }

      // If current live match matches a synced externalId or has no valid match, load first active/upcoming match
      const curExists = s.matches.some((m) => m.id === s.live.currentMatchId);
      if (!curExists) {
        const pick = s.matches.find((m) => m.status === 'live') || s.matches.find((m) => m.status === 'upcoming') || s.matches[0];
        if (pick) loadMatchIntoLive(s, pick.id);
      } else {
        // Refresh live team logos/names from newly pulled data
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
