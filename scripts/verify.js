'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

// Isolate test storage in a temp directory so live data/store.json is never touched
const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'obs-overlay-test-'));
process.env.OBS_DATA_DIR = tmpDataDir;

const { server } = require('../server');

// 1x1 transparent PNG
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

// Build a synthetic valid 4x2 RGBA RLE-compressed Adobe Photoshop (.PSD) buffer
function buildSyntheticPsd() {
  const width = 4;
  const height = 2;
  const channels = 4;
  const header = Buffer.alloc(26);
  header.write('8BPS', 0, 'ascii');
  header.writeUInt16BE(1, 4); // version 1
  header.writeUInt16BE(channels, 12);
  header.writeUInt32BE(height, 14);
  header.writeUInt32BE(width, 18);
  header.writeUInt16BE(8, 22); // depth
  header.writeUInt16BE(3, 24); // RGB

  const colorMode = Buffer.alloc(4); // length 0
  const resources = Buffer.alloc(4); // length 0

  // Layer section with negative layerCount (-1) indicating merged transparency
  const layerMask = Buffer.alloc(10);
  layerMask.writeUInt32BE(6, 0); // total layerMask length
  layerMask.writeUInt32BE(2, 4); // layerInfo length
  layerMask.writeInt16BE(-1, 8); // negative layer count

  // Image data: compression = 1 (RLE PackBits)
  const compBuf = Buffer.alloc(2);
  compBuf.writeUInt16BE(1, 0);

  // Each scanline of 4 identical bytes encoded as PackBits repeat: [-3, value] -> 2 bytes per row
  const rowCounts = Buffer.alloc(channels * height * 2);
  const rleChunks = [];
  const channelValues = [220, 40, 120, 200]; // R, G, B, A
  for (let ch = 0; ch < channels; ch++) {
    for (let y = 0; y < height; y++) {
      rowCounts.writeUInt16BE(2, (ch * height + y) * 2);
      const rleRow = Buffer.alloc(2);
      rleRow.writeInt8(-3, 0); // repeat 4 times
      rleRow.writeUInt8(channelValues[ch], 1);
      rleChunks.push(rleRow);
    }
  }

  return Buffer.concat([header, colorMode, resources, layerMask, compBuf, rowCounts, ...rleChunks]);
}

async function main() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const uploadedFiles = [];

  try {
    console.log(`[Verify] Testing server at ${base}`);

    // 1. Check all pages and static assets
    const routes = [
      '/',
      '/overlay/ingame',
      '/overlay/waiting',
      '/overlay/draft',
      '/overlay/roster',
      '/overlay/winner',
      '/overlay/lower-third',
      '/overlay/master',
      '/css/overlay-base.css',
      '/css/overlay-ingame.css',
      '/css/overlay-scenes.css',
      '/css/overlay-draft.css',
      '/css/overlay-roster.css',
      '/css/admin.css',
      '/js/overlay-common.js',
      '/js/qrcode.js',
      '/js/ui-widgets.js',
      '/js/mlbb-ocr-reader.js',
      '/js/admin.js'
    ];
    for (const r of routes) {
      const res = await fetch(`${base}${r}`);
      assert.strictEqual(res.status, 200, `Expected 200 for ${r}, got ${res.status}`);
      const txt = await res.text();
      assert.ok(txt.length > 50, `Expected non-empty content for ${r}`);
    }
    console.log(`[Verify] PASS: All ${routes.length} HTML/CSS/JS routes returned 200 OK`);

    // 2. Check initial state, health, network
    const healthInfo = await (await fetch(`${base}/api/health`)).json();
    assert.strictEqual(healthInfo.serverVersion, '20261224-flank1');
    const initState = await (await fetch(`${base}/api/state`)).json();
    assert.strictEqual(initState.serverVersion, '20261224-flank1');
    assert.strictEqual(initState.ingameHud.sideHeroesEnabled, false, 'sideHeroesEnabled must default to false');
    assert.strictEqual(initState.ingameHud.autoDetectEvents, false, 'autoDetectEvents must default to false to prevent surprise popups');
    assert.strictEqual(initState.ingameHud.layoutMode, 'mlbb-pro', 'Default HUD layout must be Pro Broadcast Top Bar');
    assert.strictEqual(initState.lowerThird.position, 'auto');
    assert.strictEqual(initState.lowerThird.transparentBg, false);
    assert.strictEqual(initState.lowerThird.animation, 'shutter');
    assert.strictEqual(initState.ticker.size, 'normal');
    assert.strictEqual(initState.activeProfile.id, 'msa-s5');
    assert.strictEqual(initState.live.teamAName, 'MTS MIFUL RAMBIPUJI');
    assert.strictEqual(initState.live.teamBName, 'SMPN 1 PUGER (A)');

    const net = await (await fetch(`${base}/api/network`)).json();
    assert.ok(net.localUrl.includes(String(port)));
    assert.ok(net.hostname && net.hostnameUrl.includes(String(port)));
    assert.ok(net.primaryLanUrl && net.primaryLanUrl.includes(String(port)));
    assert.ok(Array.isArray(net.lanAddresses));
    console.log('[Verify] PASS: Initial state & network info');

    // 3. Verify realtime SSE receives live updates
    const sseController = new AbortController();
    const ssePromise = (async () => {
      const res = await fetch(`${base}/api/events?role=overlay&view=ingame`, { signal: sseController.signal });
      assert.strictEqual(res.status, 200);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let stateEvents = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const chunks = buf.split('\n\n');
        buf = chunks.pop();
        for (const chunk of chunks) {
          if (chunk.includes('event: state')) {
            stateEvents++;
            if (chunk.includes('"scoreA":1')) {
              sseController.abort();
              return stateEvents;
            }
          }
        }
      }
      return stateEvents;
    })();

    // Give SSE 150ms to attach, then mutate score
    await new Promise((r) => setTimeout(r, 150));
    const scored = await (
      await fetch(`${base}/api/live/score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ side: 'A', delta: 1 })
      })
    ).json();
    assert.strictEqual(scored.live.scoreA, 1);

    const sseCount = await ssePromise;
    assert.ok(sseCount >= 2, `Expected initial + updated SSE state events, got ${sseCount}`);
    console.log('[Verify] PASS: SSE realtime broadcast verified');

    // 4. Score clamping & Swap
    await fetch(`${base}/api/live/score`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ side: 'A', delta: 5 })
    });
    let st = await (await fetch(`${base}/api/state`)).json();
    assert.strictEqual(st.live.scoreA, 2, 'BO3 max wins must clamp to 2');

    st = await (
      await fetch(`${base}/api/live/swap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ includeScores: true })
      })
    ).json();
    assert.strictEqual(st.live.scoreB, 2);
    assert.strictEqual(st.live.teamAName, 'SMPN 1 PUGER (A)');
    console.log('[Verify] PASS: Score clamping & side swap');

    // 5. Image Upload & Serving
    const up = await (
      await fetch(`${base}/api/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: 'test-logo.png', category: 'logos', dataUrl: TINY_PNG_DATA_URL })
      })
    ).json();
    assert.ok(up.url.startsWith('/uploads/logos/'));
    uploadedFiles.push(up.url.replace(/^\/uploads\//, ''));
    const imgRes = await fetch(`${base}${up.url}`);
    assert.strictEqual(imgRes.status, 200);
    assert.strictEqual(imgRes.headers.get('content-type'), 'image/png');
    console.log('[Verify] PASS: Upload & binary static serving');

    // 5b. Native PSD -> PNG template upload & conversion + SVG template sanitization
    const psdBuf = buildSyntheticPsd();
    const psdRes = await (
      await fetch(`${base}/api/upload-template?filename=semarak-test.psd`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: psdBuf
      })
    ).json();
    assert.strictEqual(psdRes.sourceFormat, 'PSD');
    assert.strictEqual(psdRes.width, 4);
    assert.strictEqual(psdRes.height, 2);
    assert.ok(psdRes.url.startsWith('/uploads/templates/') && psdRes.url.endsWith('.png'));
    uploadedFiles.push(psdRes.url.replace(/^\/uploads\//, ''));

    const convertedPng = Buffer.from(await (await fetch(`${base}${psdRes.url}`)).arrayBuffer());
    assert.deepStrictEqual(
      Array.from(convertedPng.subarray(0, 8)),
      [137, 80, 78, 71, 13, 10, 26, 10],
      'Converted PSD must produce valid PNG signature'
    );

    const svgRes = await (
      await fetch(`${base}/api/upload-template?filename=banner.svg`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><script>evil()</script><rect width="100" height="50"/></svg>')
      })
    ).json();
    assert.strictEqual(svgRes.sourceFormat, 'SVG');
    uploadedFiles.push(svgRes.url.replace(/^\/uploads\//, ''));
    const servedSvg = await (await fetch(`${base}${svgRes.url}`)).text();
    assert.ok(!servedSvg.includes('<script>'), 'SVG upload must sanitize script tags');

    // Patch customTemplate on profile
    const patchedTpl = await (
      await fetch(`${base}/api/profiles/msa-s5`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customTemplate: {
            enabled: true,
            ingameUrl: psdRes.url,
            slots: { teamAName: { x: 510, y: 60 } }
          }
        })
      })
    ).json();
    assert.strictEqual(patchedTpl.activeProfile.customTemplate.enabled, true);
    assert.strictEqual(patchedTpl.activeProfile.customTemplate.slots.teamAName.x, 510);
    // Verify fontWeight clamping on custom template slot persistence
    const fwPatchRes = await fetch(`${base}/api/profiles/${encodeURIComponent(initState.activeProfileId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customTemplate: {
          slots: {
            teamAName: { fontWeight: 400 },
            scoreA: { fontWeight: 999 }
          }
        }
      })
    });
    assert.strictEqual(fwPatchRes.status, 200);
    const fwState = await fwPatchRes.json();
    assert.strictEqual(fwState.activeProfile.customTemplate.slots.teamAName.fontWeight, 400);
    assert.strictEqual(fwState.activeProfile.customTemplate.slots.scoreA.fontWeight, 900);
    console.log('[Verify] PASS: Native PSD->PNG conversion, SVG sanitization & custom template slot patching');

    // 5c. Batch & individual overlay visibility API
    st = await (
      await fetch(`${base}/api/visibility`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'hide-all' })
      })
    ).json();
    assert.strictEqual(st.live.showScoreboard, false);
    assert.strictEqual(st.live.showCasterBar, false);
    assert.strictEqual(st.live.showCorners, false);
    assert.strictEqual(st.waiting.visible, false);
    assert.strictEqual(st.winner.visible, false);
    assert.strictEqual(st.roster.visible, false);
    assert.strictEqual(st.draft.visible, false);
    assert.strictEqual(st.lowerThird.visible, false);
    assert.strictEqual(st.ticker.visible, false);
    assert.strictEqual(st.sponsors.visible, false);

    st = await (
      await fetch(`${base}/api/visibility`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'show-main' })
      })
    ).json();
    assert.strictEqual(st.live.showScoreboard, true);
    assert.strictEqual(st.live.showCasterBar, true);
    assert.strictEqual(st.live.showCorners, true);
    assert.strictEqual(st.waiting.visible, true);
    assert.strictEqual(st.winner.visible, true);
    assert.strictEqual(st.roster.visible, true);
    assert.strictEqual(st.draft.visible, true);
    assert.strictEqual(st.lowerThird.visible, false);

    st = await (
      await fetch(`${base}/api/visibility`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ waiting: false, lowerThird: true, ticker: true })
      })
    ).json();
    assert.strictEqual(st.waiting.visible, false);
    assert.strictEqual(st.lowerThird.visible, true);
    assert.strictEqual(st.ticker.visible, true);
    console.log('[Verify] PASS: Batch & individual overlay visibility controls');

    // 5d. Waiting animation, video frame layout & streaming video upload + HTTP 206 Range serving
    const fakeMp4 = Buffer.from('00000018667479706d703432000000006d703432', 'hex');
    const vidUp = await (
      await fetch(`${base}/api/upload-video?filename=test-highlight.mp4`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: fakeMp4
      })
    ).json();
    assert.ok(vidUp.url.startsWith('/uploads/videos/') && vidUp.url.endsWith('.mp4'));
    uploadedFiles.push(vidUp.url.replace(/^\/uploads\//, ''));

    const rangeRes = await fetch(`${base}${vidUp.url}`, { headers: { Range: 'bytes=0-7' } });
    assert.strictEqual(rangeRes.status, 206, 'Video requests with Range header must return 206 Partial Content');
    assert.strictEqual(rangeRes.headers.get('content-type'), 'video/mp4');
    assert.strictEqual(rangeRes.headers.get('content-range'), `bytes 0-7/${fakeMp4.length}`);
    const rangeBuf = Buffer.from(await rangeRes.arrayBuffer());
    assert.strictEqual(rangeBuf.length, 8);

    st = await (
      await fetch(`${base}/api/waiting`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bgAnimation: 'particles',
          layoutMode: 'video-frame',
          videoSource: 'upload',
          videoUrl: vidUp.url,
          videoLabel: 'HIGHLIGHT MATCH'
        })
      })
    ).json();
    assert.strictEqual(st.waiting.bgAnimation, 'particles');
    assert.strictEqual(st.waiting.layoutMode, 'video-frame');
    assert.strictEqual(st.waiting.videoUrl, vidUp.url);
    assert.strictEqual(st.waiting.videoLabel, 'HIGHLIGHT MATCH');

    st = await (
      await fetch(`${base}/api/waiting`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          layoutMode: 'broadcast-dock',
          dockLabel: 'COMING UP',
          dockTimezone: 'GMT+7',
          dockStyle: 'gold-esports',
          dockNameMode: 'full',
          dockScrim: false,
          dockMaxCards: 3,
          dockPromoEnabled: true,
          dockPromoTitle: 'SHOWMATCH',
          dockPromoTime: '13:10 WIB',
          dockPromoSubtitle: 'BEST OF 3'
        })
      })
    ).json();
    assert.strictEqual(st.waiting.layoutMode, 'broadcast-dock');
    assert.strictEqual(st.waiting.dockNameMode, 'full');
    assert.strictEqual(st.waiting.dockScrim, false);
    assert.strictEqual(st.waiting.dockPromoTitle, 'SHOWMATCH');
    assert.strictEqual(st.waiting.dockTimezone, 'GMT+7');
    const clampHigh = await (await fetch(`${base}/api/waiting`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dockMaxCards: 9 }) })).json();
    assert.strictEqual(clampHigh.waiting.dockMaxCards, 4, 'dockMaxCards must clamp max to 4');
    const clampLow = await (await fetch(`${base}/api/waiting`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dockMaxCards: 0 }) })).json();
    assert.strictEqual(clampLow.waiting.dockMaxCards, 3, 'invalid 0 falls back safely to 3');
    await fetch(`${base}/api/waiting`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dockMaxCards: 4 }) });
    // Verify customizable promo card header label (including blank to hide)
    const promoRes1 = await fetch(`${base}/api/waiting`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dockPromoLabel: 'CEREMONY' })
    });
    assert.strictEqual(promoRes1.status, 200);
    assert.strictEqual((await promoRes1.json()).waiting.dockPromoLabel, 'CEREMONY');
    const promoRes2 = await fetch(`${base}/api/waiting`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dockPromoLabel: '' })
    });
    assert.strictEqual(promoRes2.status, 200);
    assert.strictEqual((await promoRes2.json()).waiting.dockPromoLabel, '');
    console.log('[Verify] PASS: Waiting animation, video frame layout, broadcast-dock, dockMaxCards clamping & HTTP 206 video streaming');

    // 5e. Bulk VS matchup & team auto-import (Excel TSV, plain VS, deduplication, auto-time)
    const vsText = [
      'MTS AL-AMIN GUMELAR\tVS\tSMPN 1 JENGGAWAH A',
      'SMPN 6 JEMBER\tVS\tSMPN 1 PANTI A',
      'SMPN 1 RAMBIPUJI A VS MTS AL-AMIEN AMBULU A',
      'SMPN 1 BALUNG A | VS | SMPN 1 PUGER A'
    ].join('\n');
    const vsRes = await (
      await fetch(`${base}/api/matches/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: vsText,
          bestOf: 3,
          day: 9,
          stage: '8 BESAR',
          startTime: '13:00',
          intervalMin: 60
        })
      })
    ).json();
    assert.strictEqual(vsRes.importSummary.matchesCreated, 4);
    assert.strictEqual(vsRes.importSummary.teamsCreated, 8);
    assert.strictEqual(vsRes.importSummary.teamsReused, 0);
    assert.ok(vsRes.teams.some((t) => t.name === 'MTS AL-AMIN GUMELAR'));
    assert.ok(vsRes.teams.some((t) => t.name === 'SMPN 1 JENGGAWAH A'));
    const lastMatch = vsRes.matches[vsRes.matches.length - 1];
    assert.strictEqual(lastMatch.scheduledTime, '16:00');

    // Importing again must reuse all 8 existing teams (no duplicates)
    const vsRes2 = await (
      await fetch(`${base}/api/matches/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'MTS AL-AMIN GUMELAR\tSMPN 6 JEMBER', bestOf: 1, loadFirst: false })
      })
    ).json();
    assert.strictEqual(vsRes2.importSummary.matchesCreated, 1);
    assert.strictEqual(vsRes2.importSummary.teamsCreated, 0);
    assert.strictEqual(vsRes2.importSummary.teamsReused, 2);
    console.log('[Verify] PASS: Bulk VS table import, auto-time & team deduplication');

    // 5f. 5v5 Roster photo upload, team roster persistence & Roster overlay config
    const playerUp = await (
      await fetch(`${base}/api/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: 'player1.png', category: 'players', dataUrl: TINY_PNG_DATA_URL })
      })
    ).json();
    assert.ok(playerUp.url.startsWith('/uploads/players/'));
    uploadedFiles.push(playerUp.url.replace(/^\/uploads\//, ''));

    st = await (
      await fetch(`${base}/api/teams/team-1`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roster: [
            { name: 'Rizky', role: 'Jungler', photoUrl: playerUp.url },
            { name: 'Aldi', role: 'EXP', photoUrl: '' },
            { name: 'Bima', role: 'Mid', photoUrl: '' },
            { name: 'Fajar', role: 'Gold', photoUrl: '' },
            { name: 'Dika', role: 'Roam', photoUrl: '' }
          ]
        })
      })
    ).json();
    const updatedTeam1 = st.teams.find((t) => t.id === 'team-1');
    assert.strictEqual(updatedTeam1.roster.length, 5);
    assert.strictEqual(updatedTeam1.roster[0].photoUrl, playerUp.url);
    assert.strictEqual(updatedTeam1.roster[0].name, 'Rizky');

    st = await (
      await fetch(`${base}/api/roster`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cardTheme: 'white',
          photoFit: 'cutout',
          bgAnimation: 'light-white',
          transparentBg: false,
          showScore: true,
          showPlayerNames: true
        })
      })
    ).json();
    assert.strictEqual(st.roster.cardTheme, 'white');
    assert.strictEqual(st.roster.photoFit, 'cutout');
    assert.strictEqual(st.roster.bgAnimation, 'light-white');
    assert.strictEqual(st.roster.transparentBg, false);
    assert.strictEqual(st.roster.showPlayerNames, true);

    // Lower Third adaptive options (auto pos, transparentBg, style, animation) & Ticker size
    st = await (
      await fetch(`${base}/api/lower-third`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          position: 'auto',
          style: 'minimal-bar',
          transparentBg: true,
          animation: 'split-line',
          visible: true
        })
      })
    ).json();
    assert.strictEqual(st.lowerThird.position, 'auto');
    assert.strictEqual(st.lowerThird.style, 'minimal-bar');
    assert.strictEqual(st.lowerThird.transparentBg, true);
    assert.strictEqual(st.lowerThird.animation, 'split-line');

    st = await (
      await fetch(`${base}/api/ticker`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ size: 'large', visible: true })
      })
    ).json();
    assert.strictEqual(st.ticker.size, 'large');
    console.log('[Verify] PASS: 5v5 Roster light/white themes, Lower Third adaptive/transparent/animations & Ticker size');

    // 5f-2. Strict Draft Pick / Banning Phase State Machine & External MLBB Hero API
    const heroCatalog = await (await fetch(`${base}/api/heroes`)).json();
    assert.ok(Array.isArray(heroCatalog.heroes) && heroCatalog.heroes.length >= 25, 'Hero catalog must return MLBB heroes');
    const H = heroCatalog.heroes;
    assert.ok(H[0].name && H[0].id, 'Hero item must include id and name');

    const postDraft = async (endpoint, payload) => {
      const r = await fetch(`${base}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return { status: r.status, data: await r.json() };
    };
    const patchDraft = async (payload) => {
      const r = await fetch(`${base}/api/draft`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return { status: r.status, data: await r.json() };
    };

    // Rule 1: Out-of-order pick on turn 1 MUST be rejected (400)
    let r = await postDraft('/api/draft/slot', { side: 'A', type: 'pick', index: 0, hero: H[0] });
    assert.strictEqual(r.status, 400, 'Strict mode must reject out-of-order Pick during Ban Phase 1');

    // Step 1: Blue Ban #1 -> H[0]
    r = await postDraft('/api/draft/slot', { side: 'A', type: 'ban', index: 0, hero: H[0] });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.draft.bansA[0].heroName, H[0].name);
    assert.strictEqual(r.data.draft.activeSide, 'B');
    assert.strictEqual(r.data.draft.activeType, 'ban');
    assert.strictEqual(r.data.draft.activeIndex, 0);
    assert.strictEqual(r.data.draft.currentStep, 2);

    // Rule 2: Changing mode or 1st pick mid-draft MUST be rejected (400)
    assert.strictEqual((await patchDraft({ mode: 'ranked-6' })).status, 400);
    assert.strictEqual((await patchDraft({ firstPickSide: 'B' })).status, 400);

    // Rule 3: Duplicate / already-banned hero MUST be rejected (400)
    r = await postDraft('/api/draft/slot', { side: 'B', type: 'ban', index: 0, hero: H[0] });
    assert.strictEqual(r.status, 400, 'Strict mode must block duplicate banned hero');

    // Rule 4: Official Skip / No Ban works on Ban turn, and Undo pops it cleanly
    r = await postDraft('/api/draft/skip-ban', {});
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.draft.bansB[0].skipped, true);
    assert.strictEqual(r.data.draft.currentStep, 3);

    r = await postDraft('/api/draft/undo', {});
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.draft.bansB[0].skipped, false);
    assert.strictEqual(r.data.draft.activeSide, 'B');
    assert.strictEqual(r.data.draft.activeIndex, 0);

    // Complete remaining 19 steps of official 20-step MLBB Tournament Draft (checking Phase 1/2 rules)
    const official20 = [
      // Ban Phase 1 (step 2..6; step 1 already H[0])
      ['B', 'ban', 0, H[1]],
      ['A', 'ban', 1, H[2]],
      ['B', 'ban', 1, H[3]],
      ['A', 'ban', 2, H[4]],
      ['B', 'ban', 2, H[5]],
      // Pick Phase 1 (step 7..12: A1, B1, B2, A2, A3, B3)
      ['A', 'pick', 0, H[6]],
      ['B', 'pick', 0, H[7]],
      ['B', 'pick', 1, H[8]],
      ['A', 'pick', 1, H[9]],
      ['A', 'pick', 2, H[10]],
      ['B', 'pick', 2, H[11]],
      // Ban Phase 2 (step 13..16: Red bans first! B4, A4, B5, A5)
      ['B', 'ban', 3, H[12]],
      ['A', 'ban', 3, H[13]],
      ['B', 'ban', 4, H[14]],
      ['A', 'ban', 4, H[15]],
      // Pick Phase 2 (step 17..20: Red picks first! B4, A4, A5, B5)
      ['B', 'pick', 3, H[16]],
      ['A', 'pick', 3, H[17]],
      ['A', 'pick', 4, H[18]],
      ['B', 'pick', 4, H[19]]
    ];

    for (let i = 0; i < official20.length; i++) {
      const [side, type, index, hero] = official20[i];
      // Mid-flight strict checks right at start of Pick Phase 1
      if (type === 'pick' && side === 'A' && index === 0) {
        // Cannot pick an already-banned hero
        assert.strictEqual((await postDraft('/api/draft/slot', { side: 'A', type: 'pick', index: 0, hero: H[0] })).status, 400);
        // Cannot skip-ban during Pick phase
        assert.strictEqual((await postDraft('/api/draft/skip-ban', {})).status, 400);
        // Cannot finalize incomplete draft
        assert.strictEqual((await postDraft('/api/draft/finalize', {})).status, 400);
      }
      if (type === 'pick' && side === 'B' && index === 0) {
        // Cannot pick enemy's already-picked hero (H[6])
        assert.strictEqual((await postDraft('/api/draft/slot', { side: 'B', type: 'pick', index: 0, hero: H[6] })).status, 400);
        // Cannot swap filled slot (A0) with empty slot (A1) in strict mode
        assert.strictEqual((await postDraft('/api/draft/swap-slots', { side: 'A', fromIndex: 0, toIndex: 1 })).status, 400);
      }
      r = await postDraft('/api/draft/slot', { side, type, index, hero });
      assert.strictEqual(r.status, 200, `Expected 200 at step ${i + 2} (${side} ${type} ${index}): ${r.data.error}`);
    }

    // After Step 20 -> must automatically enter ADJUSTMENT phase
    assert.strictEqual(r.data.draft.phase, 'adjust');
    assert.strictEqual(r.data.draft.subPhase, 'ADJUSTMENT');
    assert.strictEqual(r.data.draft.completedSteps, 20);

    // IGN-only update preserves hero + Swap heroes keeps IGNs in their seats
    r = await postDraft('/api/draft/slot', { side: 'A', type: 'pick', index: 0, playerName: 'KUJOU_PRO' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.draft.picksA[0].heroName, H[6].name);
    r = await postDraft('/api/draft/slot', { side: 'A', type: 'pick', index: 1, playerName: 'MIEKO' });
    assert.strictEqual(r.status, 200);

    r = await postDraft('/api/draft/swap-slots', { side: 'A', fromIndex: 0, toIndex: 1 });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.draft.picksA[0].heroName, H[9].name);
    assert.strictEqual(r.data.draft.picksA[0].playerName, 'KUJOU_PRO');
    assert.strictEqual(r.data.draft.picksA[1].heroName, H[6].name);
    assert.strictEqual(r.data.draft.picksA[1].playerName, 'MIEKO');

    // Revise slot rules: mid-draft Ban revision, duplicate rejection, Ban->NO BAN, NO BAN->Hero, Pick revision preserving IGN & turn pointer
    r = await postDraft('/api/draft/revise', { side: 'A', type: 'ban', index: 0, hero: H[1] });
    assert.strictEqual(r.status, 400, 'Revise must block hero already used in another slot');
    // H[25] is unused!
    const hAlt = H[25] || H[H.length - 1];
    const hAlt2 = H[26] || H[H.length - 2];
    r = await postDraft('/api/draft/revise', { side: 'A', type: 'ban', index: 0, hero: hAlt });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.changed, true);
    assert.strictEqual(r.data.draft.bansA[0].heroName, hAlt.name);
    assert.strictEqual(r.data.draft.bansA[0].revised, true);
    assert.strictEqual(r.data.draft.bansA[0].revisedFrom, H[0].name);
    assert.strictEqual(r.data.draft.phase, 'adjust', 'Revise must preserve current draft phase/turn');
    assert.strictEqual(r.data.draft.revisionLog.length, 1);

    // Revise Ban #1 -> NO BAN, then NO BAN -> hAlt2
    r = await postDraft('/api/draft/revise', { side: 'A', type: 'ban', index: 0, skip: true });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.draft.bansA[0].skipped, true);
    assert.strictEqual(r.data.draft.bansA[0].heroName, '');
    r = await postDraft('/api/draft/revise', { side: 'A', type: 'ban', index: 0, hero: hAlt2 });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.draft.bansA[0].skipped, false);
    assert.strictEqual(r.data.draft.bansA[0].heroName, hAlt2.name);

    // Revise Pick #1 preserves IGN (KUJOU_PRO) and frees old hero (H[9])
    r = await postDraft('/api/draft/revise', { side: 'A', type: 'pick', index: 0, hero: hAlt });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.draft.picksA[0].heroName, hAlt.name);
    assert.strictEqual(r.data.draft.picksA[0].playerName, 'KUJOU_PRO');

    // Hero motion loop config patch
    r = await patchDraft({ heroMotion: 'zoom', showSponsorStrip: false });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.draft.heroMotion, 'zoom');
    assert.strictEqual(r.data.draft.showSponsorStrip, false);

    // Finalize (READY) locks swaps AND revisions; Re-open restores Adjustment
    r = await postDraft('/api/draft/finalize', {});
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.draft.phase, 'done');
    assert.strictEqual((await postDraft('/api/draft/swap-slots', { side: 'A', fromIndex: 0, toIndex: 1 })).status, 400);
    assert.strictEqual((await postDraft('/api/draft/revise', { side: 'A', type: 'pick', index: 0, hero: H[9] })).status, 400);
    r = await postDraft('/api/draft/finalize', { reopen: true });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.draft.phase, 'adjust');

    // Fearless Draft (Global Ban BO3/BO5): archive Game 1 picks and verify Game 2 blocks them
    assert.strictEqual((await patchDraft({ fearlessEnabled: true })).status, 200);
    r = await postDraft('/api/draft/reset', { keepPlayers: true, archiveToGlobalBans: true });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.draft.picksA[0].heroName, '');
    assert.strictEqual(r.data.draft.picksA[0].playerName, 'KUJOU_PRO');
    assert.strictEqual(r.data.draft.globalBannedHeroes.length, 10);
    assert.strictEqual(r.data.draft.revisionLog.length, 0, 'Reset must clear revisionLog');
    // H[6] was picked in Game 1 -> must be rejected by Fearless Global Ban in Game 2
    assert.strictEqual((await postDraft('/api/draft/slot', { side: 'A', type: 'ban', index: 0, hero: H[6] })).status, 400);

    // Draft timer check & clean reset
    r = await postDraft('/api/draft/timer', { action: 'set', seconds: 30 });
    assert.strictEqual(r.data.draft.timer.remainingSec, 30);
    r = await postDraft('/api/draft/timer', { action: 'start' });
    assert.strictEqual(r.data.draft.timer.running, true);
    await patchDraft({ fearlessEnabled: false, heroMotion: 'alive', showSponsorStrip: true });
    r = await postDraft('/api/draft/reset', { keepPlayers: true, clearGlobalBans: true });
    assert.strictEqual(r.data.draft.timer.running, false);
    assert.strictEqual(r.data.draft.globalBannedHeroes.length, 0);
    console.log(`[Verify] PASS: Strict 20-step Draft Pick rules, Revise Slot, anti-duplicate, Undo, Skip-Ban, Finalize & Fearless Global Ban (${H.length} heroes via ${heroCatalog.source})`);

    // 5f-3. MLBB In-Game Gameplay HUD & Telemetry API (Optional Draft Pick Extension)
    const patchHud = async (payload) => {
      const resp = await fetch(`${base}/api/ingame-hud`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return { status: resp.status, data: await resp.json() };
    };
    const postHud = async (endpoint, payload, extraHeaders = {}) => {
      const resp = await fetch(`${base}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...extraHeaders },
        body: JSON.stringify(payload)
      });
      return { status: resp.status, data: await resp.json() };
    };

    // Enable HUD + set optional API key + verify mpl-gold theme & logoLayout rollback toggle
    r = await patchHud({ enabled: true, layoutMode: 'mlbb-pro', accentStyle: 'mpl-gold', telemetryApiKey: 'hud_secret_123' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.ingameHud.enabled, true);
    assert.strictEqual(r.data.ingameHud.layoutMode, 'mlbb-pro');
    assert.strictEqual(r.data.ingameHud.accentStyle, 'mpl-gold');
    assert.strictEqual(r.data.ingameHud.logoLayout, 'oversized');
    r = await patchHud({ logoLayout: 'inline' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.ingameHud.logoLayout, 'inline');
    r = await patchHud({ logoLayout: 'oversized' });
    assert.strictEqual(r.data.ingameHud.logoLayout, 'oversized');

    // Detailed custom Pro HUD color overrides & strict hex sanitization
    r = await patchHud({
      accentStyle: 'custom',
      customColors: {
        useGradient: true,
        gradientAngle: 135,
        slashOpacity: 28,
        accent: '#06b6d4',
        accent2: '#10b981',
        accentBottom: '#22d3ee',
        sponsorBg: '#ffffff',
        onAccent: '#091018'
      }
    });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.ingameHud.accentStyle, 'custom');
    assert.strictEqual(r.data.ingameHud.customColors.accent, '#06b6d4');
    assert.strictEqual(r.data.ingameHud.customColors.accentBottom, '#22d3ee');
    assert.strictEqual(r.data.ingameHud.customColors.sponsorBg, '#ffffff');
    assert.strictEqual(r.data.ingameHud.customColors.useGradient, true);
    assert.strictEqual(r.data.ingameHud.customColors.slashOpacity, 28);
    // Reject invalid CSS injection color strings
    r = await patchHud({ customColors: { accent: 'red;position:fixed', slashOpacity: 999 } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.ingameHud.customColors.accent, '#06b6d4');
    assert.strictEqual(r.data.ingameHud.customColors.slashOpacity, 60);

    // OCR tight ROI clamping (supports WEC26 1.2%-wide turret boxes) & forceSync bypass
    r = await patchHud({ ocrRegions: { turretsA: { x: 0.398, y: 0.012, w: 0.012, h: 0.02 } } });
    assert.strictEqual(r.status, 200);
    assert.ok(r.data.ingameHud.ocrRegions.turretsA.w <= 0.013, 'Tight turret ROI width should not be over-clamped');
    r = await postHud('/api/ingame-hud/telemetry', { source: 'browser-ocr', killsA: 14, goldA: 50000, turretsA: 5, lordsA: 1, gameTimeSec: 487, forceSync: true });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.ingameHud.stats.killsA, 14);
    assert.strictEqual(r.data.ingameHud.stats.goldA, 50000);
    assert.strictEqual(r.data.ingameHud.stats.turretsA, 5);
    assert.strictEqual(r.data.ingameHud.stats.lordsA, 1);
    assert.strictEqual(r.data.ingameHud.matchClock.elapsedSec, 487);
    assert.strictEqual(r.data.ingameHud.activePopup.visible, false, 'forceSync must NOT trigger event popups');
    assert.strictEqual(r.data.ingameHud.objectiveTimer.running, false, 'forceSync must NOT start respawn timers');
    assert.strictEqual(r.data.telemetryMeta.autoEvents.length, 0, 'forceSync must return zero autoEvents');
    // Live OCR (without forceSync) MUST strictly reject backward drops in kills, gold, turrets & clock
    r = await postHud('/api/ingame-hud/telemetry', { source: 'browser-ocr', killsA: 12, goldA: 42000, turretsA: 4, gameTimeSec: 450 });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.ingameHud.stats.killsA, 14, 'OCR must never decrease kills');
    assert.strictEqual(r.data.ingameHud.stats.goldA, 50000, 'OCR must never decrease gold');
    assert.strictEqual(r.data.ingameHud.stats.turretsA, 5, 'OCR must never decrease turrets');
    assert.strictEqual(r.data.ingameHud.matchClock.elapsedSec, 487, 'OCR must never move match clock backward');
    assert.ok(r.data.telemetryMeta.rejectedFields.includes('killsA'));
    assert.ok(r.data.telemetryMeta.rejectedFields.includes('gameTimeSec'));
    // Live OCR must also reject impossible objective jumps from 0 (e.g. non-HUD stripe reading lordsB: 8)
    r = await postHud('/api/ingame-hud/telemetry', { source: 'browser-ocr', lordsB: 8, turtlesB: 6 });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.ingameHud.stats.lordsB, 0, 'OCR must reject 0 -> 8 lord jump');
    assert.strictEqual(r.data.ingameHud.stats.turtlesB, 0, 'OCR must reject 0 -> 6 turtle jump');
    assert.ok(r.data.telemetryMeta.rejectedFields.includes('lordsB'));
    assert.ok(r.data.telemetryMeta.rejectedFields.includes('turtlesB'));
    // Reset stats before the next first-blood test
    await postHud('/api/ingame-hud/reset', {});

    // Pro HUD Saved Color Presets CRUD (Save, Duplicate Guard, Rename/Overwrite, Apply, Delete)
    const postPreset = async (url, payload = {}) => {
      const resp = await fetch(`${base}${url}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return { status: resp.status, data: await resp.json() };
    };
    const patchPreset = async (id, payload) => {
      const resp = await fetch(`${base}/api/ingame-hud/color-presets/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return { status: resp.status, data: await resp.json() };
    };
    const delPreset = async (id) => {
      const resp = await fetch(`${base}/api/ingame-hud/color-presets/${id}`, { method: 'DELETE' });
      return { status: resp.status, data: await resp.json() };
    };
    let pr = await postPreset('/api/ingame-hud/color-presets', { name: 'Grand Final Biru Merah' });
    assert.strictEqual(pr.status, 201);
    const presetId = pr.data.createdPreset.id;
    assert.strictEqual(pr.data.ingameHud.activeColorPresetId, presetId);
    assert.strictEqual(pr.data.ingameHud.colorPresets.length, 1);
    // Duplicate name rejected
    pr = await postPreset('/api/ingame-hud/color-presets', { name: 'grand final biru merah' });
    assert.strictEqual(pr.status, 400);
    // Rename & overwrite with separate Blue/Red side accents
    r = await patchHud({ customColors: { sideBlueAccent: '#0ea5e9', sideRedAccent: '#e11d48', clockBg: '#facc15', clockText: '#111111' } });
    assert.strictEqual(r.data.ingameHud.customColors.sideBlueAccent, '#0ea5e9');
    assert.strictEqual(r.data.ingameHud.customColors.clockBg, '#facc15');
    pr = await patchPreset(presetId, { name: 'Blue vs Red Gold Clock', useCurrent: true });
    assert.strictEqual(pr.status, 200);
    assert.strictEqual(pr.data.ingameHud.colorPresets[0].name, 'Blue vs Red Gold Clock');
    assert.strictEqual(pr.data.ingameHud.colorPresets[0].colors.clockBg, '#facc15');
    // Switch away to preset theme, then re-apply saved preset
    r = await patchHud({ accentStyle: 'mpl-gold' });
    assert.strictEqual(r.data.ingameHud.accentStyle, 'mpl-gold');
    assert.strictEqual(r.data.ingameHud.activeColorPresetId, '');
    pr = await postPreset(`/api/ingame-hud/color-presets/${presetId}/apply`);
    assert.strictEqual(pr.status, 200);
    assert.strictEqual(pr.data.ingameHud.accentStyle, 'custom');
    assert.strictEqual(pr.data.ingameHud.activeColorPresetId, presetId);
    assert.strictEqual(pr.data.ingameHud.customColors.sideRedAccent, '#e11d48');
    // Delete preset clears activeColorPresetId cleanly
    pr = await delPreset(presetId);
    assert.strictEqual(pr.status, 200);
    assert.strictEqual(pr.data.ingameHud.colorPresets.length, 0);
    assert.strictEqual(pr.data.ingameHud.activeColorPresetId, '');

    r = await patchHud({ accentStyle: 'mpl-gold' });
    assert.strictEqual(r.data.ingameHud.accentStyle, 'mpl-gold');

    // External API call without key must return 401
    r = await postHud('/api/ingame-hud/telemetry', { source: 'external-api', killsA: 1 });
    assert.strictEqual(r.status, 401, 'External telemetry without valid X-HUD-API-Key must fail 401');

    // With default autoDetectEvents=false, even normal telemetry must NOT fire surprise popups
    r = await postHud(
      '/api/ingame-hud/telemetry',
      { source: 'external-api', lordsA: 1, killsA: 0 },
      { 'X-HUD-API-Key': 'hud_secret_123' }
    );
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.ingameHud.activePopup.visible, false, 'Default autoDetectEvents=false must not pop Lord Slain');
    await postHud('/api/ingame-hud/reset', {});

    // Explicitly enable autoDetectEvents=true to verify auto-detection still works when opted in
    await patchHud({ autoDetectEvents: true });

    // Even when autoDetectEvents=true, browser-ocr must NEVER auto-fire LORD SLAIN or LORD RESPAWN timer!
    r = await postHud('/api/ingame-hud/telemetry', { source: 'browser-ocr', lordsA: 1 });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.ingameHud.stats.lordsA, 1);
    assert.strictEqual(r.data.ingameHud.activePopup.visible, false, 'browser-ocr must NEVER pop Lord Slain');
    assert.strictEqual(r.data.ingameHud.objectiveTimer.running, false, 'browser-ocr must NEVER start Lord Respawn timer');
    await postHud('/api/ingame-hud/reset', {});

    // Valid key: 0 -> 1 kill triggers FIRST BLOOD auto-event
    r = await postHud(
      '/api/ingame-hud/telemetry',
      { source: 'external-api', killsA: 1, goldA: 20000, goldB: 19500, gameTimeSec: 150 },
      { 'X-HUD-API-Key': 'hud_secret_123' }
    );
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.ingameHud.stats.killsA, 1);
    assert.strictEqual(r.data.ingameHud.activePopup.visible, true);
    assert.strictEqual(r.data.ingameHud.activePopup.type, 'first-blood');

    // OCR anti-jitter filter must reject sudden unrealistic gold spike (20k -> 240k in 1 frame)
    r = await postHud('/api/ingame-hud/telemetry', { source: 'browser-ocr', goldA: 240000, killsA: 2 });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.ingameHud.stats.goldA, 20000, 'OCR outlier gold spike must be rejected');
    assert.strictEqual(r.data.ingameHud.stats.killsA, 2);
    assert.ok(r.data.telemetryMeta.rejectedFields.includes('goldA'));

    // Auto-detect TURTLE SLAIN + start 120s respawn timer
    r = await postHud('/api/ingame-hud/telemetry', { source: 'manual', turtlesA: 1 });
    assert.strictEqual(r.data.ingameHud.activePopup.type, 'turtle');
    assert.strictEqual(r.data.ingameHud.objectiveTimer.type, 'turtle');
    assert.strictEqual(r.data.ingameHud.objectiveTimer.running, true);

    // Auto-detect EVOLVED LORD SLAIN at minute 19 (1140s) + 180s timer
    r = await postHud('/api/ingame-hud/telemetry', { source: 'manual', gameTimeSec: 1140, lordsB: 1 });
    assert.strictEqual(r.data.ingameHud.activePopup.type, 'lord');
    assert.strictEqual(r.data.ingameHud.activePopup.title, 'EVOLVED LORD SLAIN');
    assert.strictEqual(r.data.ingameHud.objectiveTimer.type, 'lord');
    assert.strictEqual(r.data.ingameHud.objectiveTimer.remainingSec, 180);

    // Explicit Event Popup + hide-all visibility clears activePopup
    r = await postHud('/api/ingame-hud/event', { type: 'savage', side: 'A', playerName: 'KIBO', heroName: 'Fanny' });
    assert.strictEqual(r.data.ingameHud.activePopup.visible, true);
    assert.strictEqual(r.data.ingameHud.activePopup.title, 'SAVAGE!');
    st = await (
      await fetch(`${base}/api/visibility`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'hide-all' })
      })
    ).json();
    assert.strictEqual(st.ingameHud.activePopup.visible, false);
    await fetch(`${base}/api/visibility`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'show-main' })
    });

    // Reset HUD stats cleanly & disable API key
    r = await postHud('/api/ingame-hud/reset', {});
    assert.strictEqual(r.data.ingameHud.stats.killsA, 0);
    assert.strictEqual(r.data.ingameHud.stats.goldA, 0);
    assert.strictEqual(r.data.ingameHud.objectiveTimer.running, false);

    // Side 5v5 Hero Flank panels: modes, top clamp, playersA/B telemetry & reset
    r = await patchHud({ sideHeroesEnabled: true, sideHeroesMode: 'solid', sideHeroesShowKda: true, sideHeroesTopPx: 999 });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.ingameHud.sideHeroesEnabled, true);
    assert.strictEqual(r.data.ingameHud.sideHeroesMode, 'solid');
    assert.strictEqual(r.data.ingameHud.sideHeroesShowKda, true);
    assert.strictEqual(r.data.ingameHud.sideHeroesTopPx, 480, 'sideHeroesTopPx must clamp at 480');
    r = await postHud('/api/ingame-hud/telemetry', {
      source: 'external-api',
      playersA: [{ level: 12, kills: 4, deaths: 1, assists: 15 }],
      playersB: [{ level: 10, kills: 2, deaths: 5, assists: 3 }]
    }, { 'X-HUD-API-Key': 'hud_secret_123' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.ingameHud.playersA[0].level, 12);
    assert.strictEqual(r.data.ingameHud.playersA[0].assists, 15);
    assert.strictEqual(r.data.ingameHud.playersB[0].deaths, 5);
    r = await postHud('/api/ingame-hud/reset', {});
    assert.strictEqual(r.data.ingameHud.playersA[0].level, 0);
    assert.strictEqual(r.data.ingameHud.playersB[0].deaths, 0);
    await patchHud({ enabled: false, sideHeroesEnabled: false, sideHeroesMode: 'hero-only', sideHeroesShowKda: false, sideHeroesTopPx: 300, telemetryApiKey: '' });
    console.log('[Verify] PASS: MLBB In-Game HUD, Telemetry API auth, OCR anti-jitter, Auto-Event & Respawn Timers');

    // 5g. Portal Turnamen 2-Way Sync (Pull teams/5v5 roster/matches + Push live/final score)
    const httpMod = require('http');
    let pushedPayload = null;
    const mockPortal = httpMod.createServer((req, res) => {
      assert.strictEqual(req.headers['x-obs-api-key'], 'msa_obs_test_key_123');
      if (req.url === '/api/obs/tournaments/msa-s5/export' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            tournament: { id: 't-1', slug: 'msa-s5', name: 'MSA Season 5 Official' },
            teams: [
              {
                externalId: 'ext-team-a',
                name: 'SMPN 1 PUGER (A)',
                shortName: 'PGR-A',
                logoUrl: 'http://portal.local/uploads/logos/puger.png',
                color: '#0ea5e9',
                roster: [
                  { name: 'KIBO', role: 'EXP', photoUrl: 'http://portal.local/uploads/players/p1.webp' },
                  { name: 'VEXA', role: 'Jungle', photoUrl: '' },
                  { name: 'LYLIA', role: 'Mid', photoUrl: '' },
                  { name: 'CLAUDE', role: 'Gold', photoUrl: '' },
                  { name: 'TIGREAL', role: 'Roam', photoUrl: '' }
                ]
              },
              {
                externalId: 'ext-team-b',
                name: 'MTS AL-AMIEN (B)',
                shortName: 'ALM-B',
                logoUrl: '',
                color: '#ef4444',
                roster: [
                  { name: 'SANZ', role: 'Mid', photoUrl: '' },
                  { name: '', role: '', photoUrl: '' },
                  { name: '', role: '', photoUrl: '' },
                  { name: '', role: '', photoUrl: '' },
                  { name: '', role: '', photoUrl: '' }
                ]
              }
            ],
            matches: [
              {
                externalId: 'ext-match-1',
                matchCode: 'W1-1',
                teamAExternalId: 'ext-team-a',
                teamBExternalId: 'ext-team-b',
                scoreA: 0,
                scoreB: 0,
                bestOf: 3,
                stage: 'BABAK 8 BESAR',
                day: 9,
                scheduledTime: '13:30',
                status: 'upcoming',
                winnerExternalId: '',
                notes: 'W1-1'
              }
            ]
          })
        );
        return;
      }
      if (req.url === '/api/obs/matches/ext-match-1/result' && req.method === 'POST') {
        let raw = '';
        req.on('data', (c) => (raw += c));
        req.on('end', () => {
          pushedPayload = JSON.parse(raw);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, match: { id: 'ext-match-1', status: pushedPayload.status } }));
        });
        return;
      }
      res.writeHead(404);
      res.end('{}');
    });

    await new Promise((r) => mockPortal.listen(0, '127.0.0.1', r));
    const mockPortalUrl = `http://127.0.0.1:${mockPortal.address().port}`;
    try {
      const pullRes = await (
        await fetch(`${base}/api/portal/pull`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            baseUrl: mockPortalUrl,
            slug: 'msa-s5',
            apiKey: 'msa_obs_test_key_123',
            replaceMatches: true
          })
        })
      ).json();
      assert.strictEqual(pullRes.syncSummary.teamsSynced, 2);
      assert.strictEqual(pullRes.syncSummary.matchesSynced, 1);
      assert.strictEqual(pullRes.portalSync.lastTournamentName, 'MSA Season 5 Official');
      const pulledTeamA = pullRes.teams.find((t) => t.externalId === 'ext-team-a');
      assert.strictEqual(pulledTeamA.roster[0].name, 'KIBO');
      assert.strictEqual(pulledTeamA.roster[0].photoUrl, 'http://portal.local/uploads/players/p1.webp');

      // Strict Mode Database isolation checks: ZERO non-Portal teams/matches leaked in!
      assert.strictEqual(pullRes.scheduleMode, 'database', 'Portal pull must auto-enable Mode Database');
      assert.strictEqual(pullRes.teams.length, 2, 'Mode Database must contain ONLY the 2 Portal teams (zero local mixing)');
      assert.ok(pullRes.teams.every((t) => Boolean(t.externalId)), 'Every team in Mode Database must have externalId');
      assert.strictEqual(pullRes.matches.length, 1, 'Mode Database must contain ONLY the 1 Portal match (zero local mixing)');
      assert.ok(pullRes.matches.every((m) => Boolean(m.externalId)), 'Every match in Mode Database must have externalId');
      assert.ok(pullRes.modeCounts.freeTeams >= 1, 'Previous Mode Bebas teams must be preserved safely in snapshot');

      // Adding/deleting local teams & matches must be rejected in Mode Database
      const blockAddTeam = await fetch(`${base}/api/teams`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'ILLEGAL LOCAL TEAM' }) });
      assert.strictEqual(blockAddTeam.status, 400, 'Mode Database must reject adding local team');
      const blockAddMatch = await fetch(`${base}/api/matches`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ teamAId: pullRes.teams[0].id, teamBId: pullRes.teams[1].id }) });
      assert.strictEqual(blockAddMatch.status, 400, 'Mode Database must reject adding local match');
      const blockRenameTeam = await fetch(`${base}/api/teams/${encodeURIComponent(pullRes.teams[0].id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'HACKED NAME' }) });
      assert.strictEqual(blockRenameTeam.status, 400, 'Mode Database must reject renaming Portal team');
      const blockDelMatch = await fetch(`${base}/api/matches/${encodeURIComponent(pullRes.matches[0].id)}`, { method: 'DELETE' });
      assert.strictEqual(blockDelMatch.status, 400, 'Mode Database must reject deleting Portal match');
      const blockManualLive = await fetch(`${base}/api/live`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ teamAName: 'MANUAL HACK' }) });
      assert.strictEqual(blockManualLive.status, 400, 'Mode Database must reject manual freeform team name on live desk');

      const portalMatch = pullRes.matches.find((m) => m.externalId === 'ext-match-1');
      assert.ok(portalMatch, 'Expected Portal-synced match ext-match-1');
      const altTeam = pullRes.teams.find((t) => t.id !== portalMatch.teamAId && t.id !== portalMatch.teamBId);
      assert.ok(!altTeam, 'Only 2 Portal teams should exist in Mode Database');
      const blockTeamRes = await fetch(`${base}/api/matches/${encodeURIComponent(portalMatch.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ teamAId: portalMatch.teamBId })
      });
      assert.strictEqual(blockTeamRes.status, 400, 'Mode Database must reject changing teamAId');
      const blockBoRes = await fetch(`${base}/api/matches/${encodeURIComponent(portalMatch.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bestOf: portalMatch.bestOf === 3 ? 5 : 3 })
      });
      assert.strictEqual(blockBoRes.status, 400, 'Mode Database must reject changing bestOf');
      const allowSchedRes = await fetch(`${base}/api/matches/${encodeURIComponent(portalMatch.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scheduledDate: '2026-12-29', scheduledTime: '19:45', notes: 'Reschedule waktu' })
      });
      assert.strictEqual(allowSchedRes.status, 200, 'Mode Database must allow editing date/time/notes');
      const updatedPM = (await allowSchedRes.json()).matches.find((m) => m.id === portalMatch.id);
      assert.strictEqual(updatedPM.scheduledDate, '2026-12-29');
      assert.strictEqual(updatedPM.scheduledTime, '19:45');
      assert.strictEqual(updatedPM.teamAId, portalMatch.teamAId);
      console.log('[Verify] PASS: Strict Mode Database isolation (zero local mixing, locks add/rename/delete/team/BO)');

      await fetch(`${base}/api/live/score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ side: 'A', value: 2 })
      });
      const pushRes = await (
        await fetch(`${base}/api/portal/push`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'finished', mvpName: 'KIBO', mvpHero: 'Yu Zhong' })
        })
      ).json();
      assert.strictEqual(pushRes.portalPush.ok, true);
      assert.strictEqual(pushedPayload.scoreA, 2);
      assert.strictEqual(pushedPayload.status, 'finished');
      assert.strictEqual(pushedPayload.winnerExternalId, 'ext-team-a');
      assert.strictEqual(pushedPayload.mvpName, 'KIBO');

      // Switch back to Mode Bebas & verify complete workspace swap (zero Portal leak, full local restore)
      const toFreeRes = await fetch(`${base}/api/schedule-mode`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'free' })
      });
      assert.strictEqual(toFreeRes.status, 200);
      const freeState = await toFreeRes.json();
      assert.strictEqual(freeState.scheduleMode, 'free');
      assert.ok(freeState.matches.every((m) => !m.externalId), 'Portal match must NOT leak into Mode Bebas workspace');
      assert.strictEqual(freeState.modeCounts.databaseTeams, 2, 'Portal teams must remain preserved in database snapshot');
      assert.strictEqual(freeState.modeCounts.databaseMatches, 1, 'Portal match must remain preserved in database snapshot');
      assert.ok(freeState.teams.length >= 2, 'Local Mode Bebas teams must be restored intact');
      // Round-trip back to Database to verify instant restore, then return to Free for remaining tests
      const backDb = await (await fetch(`${base}/api/schedule-mode`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'database' }) })).json();
      assert.strictEqual(backDb.teams.length, 2);
      assert.strictEqual(backDb.matches.length, 1);
      await fetch(`${base}/api/schedule-mode`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'free' }) });
      console.log('[Verify] PASS: Complete bidirectional Mode Database <-> Mode Bebas workspace isolation');
    } finally {
      mockPortal.close();
    }
    console.log('[Verify] PASS: Portal Turnamen 2-way Pull (5v5 Roster + Matches) & Push Score');

    // 6. Bulk Teams, Matches, Timer, Profiles
    st = await (
      await fetch(`${base}/api/teams/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'SMAN 1 JEMBER | SMA1\nMAN 2 JEMBER | MAN2' })
      })
    ).json();
    assert.ok(st.teams.some((t) => t.name === 'SMAN 1 JEMBER'));

    st = await (
      await fetch(`${base}/api/waiting/timer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set', seconds: 420 })
      })
    ).json();
    assert.strictEqual(st.waiting.timer.remainingSec, 420);

    st = await (
      await fetch(`${base}/api/waiting/timer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start' })
      })
    ).json();
    assert.strictEqual(st.waiting.timer.running, true);
    assert.ok(st.waiting.timer.endAt > Date.now());

    st = await (
      await fetch(`${base}/api/profiles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Test Cup', duplicateFromId: 'msa-s5' })
      })
    ).json();
    assert.strictEqual(st.activeProfile.name, 'Test Cup');
    // Verify Caster preset CRUD (create, duplicate block, rename with live sync, delete with live cleanup)
    const addCasterRes = await fetch(`${base}/api/casters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Arif Nova' })
    });
    assert.strictEqual(addCasterRes.status, 200);
    const addedCasterState = await addCasterRes.json();
    const addedCaster = addedCasterState.casters.find((c) => c.name === 'Arif Nova');
    assert.ok(addedCaster, 'Added caster must exist');
    const dupCasterRes = await fetch(`${base}/api/casters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'arif nova' })
    });
    assert.strictEqual(dupCasterRes.status, 400, 'Duplicate caster name must be rejected');
    await fetch(`${base}/api/live`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ casterText: 'Arif Nova & Budi Pro' })
    });
    const patchCasterRes = await fetch(`${base}/api/casters/${encodeURIComponent(addedCaster.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Arif Neo' })
    });
    assert.strictEqual(patchCasterRes.status, 200);
    const patchedCasterState = await patchCasterRes.json();
    assert.strictEqual(patchedCasterState.live.casterText, 'Arif Neo & Budi Pro', 'Renaming active caster must sync live.casterText');
    const delCasterRes = await fetch(`${base}/api/casters/${encodeURIComponent(addedCaster.id)}`, { method: 'DELETE' });
    assert.strictEqual(delCasterRes.status, 200);
    const deletedCasterState = await delCasterRes.json();
    assert.ok(!deletedCasterState.casters.some((c) => c.id === addedCaster.id), 'Deleted caster must be removed');
    assert.strictEqual(deletedCasterState.live.casterText, 'Budi Pro', 'Deleting active caster must remove it from live.casterText');
    console.log('[Verify] PASS: Caster preset CRUD (add, dup-guard, rename+sync, delete+cleanup)');

    // Verify structured date/time/timezone validation, match Edit modal API & chronological sort
    const tzCheckRes = await fetch(`${base}/api/waiting`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dockTimezone: 'WITA', dockPromoDate: '2026-12-28', dockPromoTime: '9.05 WIB' })
    });
    assert.strictEqual(tzCheckRes.status, 200);
    const tzState = await tzCheckRes.json();
    assert.strictEqual(tzState.waiting.dockTimezone, 'WITA');
    assert.strictEqual(tzState.waiting.dockPromoDate, '2026-12-28');
    assert.strictEqual(tzState.waiting.dockPromoTime, '09:05');

    const badTzRes = await fetch(`${base}/api/waiting`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dockTimezone: 'INVALID', dockPromoDate: '2026-02-30', dockPromoTime: '99:99' })
    });
    const badTzState = await badTzRes.json();
    assert.strictEqual(badTzState.waiting.dockTimezone, 'WIB');
    assert.strictEqual(badTzState.waiting.dockPromoDate, '');
    assert.strictEqual(badTzState.waiting.dockPromoTime, '');

    const mLateRes = await fetch(`${base}/api/matches`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        teamAId: initState.teams[0].id,
        teamBId: initState.teams[1].id,
        bestOf: 3,
        day: 10,
        scheduledDate: '2026-12-30',
        scheduledTime: '18.30',
        stage: 'FINAL'
      })
    });
    const mLateState = await mLateRes.json();
    const mLate = mLateState.matches[mLateState.matches.length - 1];
    assert.strictEqual(mLate.scheduledDate, '2026-12-30');
    assert.strictEqual(mLate.scheduledTime, '18:30');

    const mEarlyPatchRes = await fetch(`${base}/api/matches/${encodeURIComponent(mLate.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scheduledDate: '2026-12-01',
        scheduledTime: '08:15',
        status: 'upcoming',
        stage: 'OPENING MATCH'
      })
    });
    const mEarlyState = await mEarlyPatchRes.json();
    const mEarly = mEarlyState.matches.find((x) => x.id === mLate.id);
    assert.strictEqual(mEarly.scheduledDate, '2026-12-01');
    assert.strictEqual(mEarly.scheduledTime, '08:15');
    assert.strictEqual(mEarly.stage, 'OPENING MATCH');
    assert.strictEqual(mEarly.status, 'upcoming');

    const sortRes = await fetch(`${base}/api/matches/sort`, { method: 'POST' });
    const sortState = await sortRes.json();
    assert.strictEqual(sortState.matches[0].id, mLate.id, 'Earliest dated match must sort first');
    await fetch(`${base}/api/matches/${encodeURIComponent(mLate.id)}`, { method: 'DELETE' });
    await fetch(`${base}/api/waiting`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dockTimezone: 'WIB', dockPromoDate: '', dockPromoTime: '13:00' }) });
    console.log('[Verify] PASS: Structured date/time/timezone validation, Match Edit API & chronological sort');

    console.log('[Verify] PASS: Bulk teams, countdown timer, and event profiles');

    // 7. Verify QR Code generator module
    const qrMod = await import(pathToFileURL(path.join(__dirname, '..', 'public', 'js', 'qrcode.js')).href);
    const matrix = qrMod.generateQrMatrix('http://192.168.1.105:3456');
    assert.strictEqual(matrix.length, 25, '25-char URL should use QR Version 2 (25x25)');
    // Check top-left finder center (3,3) is dark and separator (7,0) is light
    assert.strictEqual(matrix[3][3], 1);
    assert.strictEqual(matrix[7][0], 0);
    // Check dark module at (4*2+9, 8) = (17, 8)
    assert.strictEqual(matrix[17][8], 1);
    const svg = qrMod.renderQrSvg('http://192.168.1.105:3456');
    assert.ok(svg.startsWith('<svg') && svg.includes('<rect'));
    console.log('[Verify] PASS: Offline ISO QR Code generator verified');

    // 8. Verify every getElementById reference exists in corresponding HTML
    const domPairs = [
      ['public/admin.html', 'public/js/admin.js'],
      ['public/overlay-ingame.html', 'public/overlay-ingame.html'],
      ['public/overlay-waiting.html', 'public/overlay-waiting.html'],
      ['public/overlay-draft.html', 'public/overlay-draft.html'],
      ['public/overlay-roster.html', 'public/overlay-roster.html'],
      ['public/overlay-winner.html', 'public/overlay-winner.html'],
      ['public/overlay-master.html', 'public/overlay-master.html']
    ];
    for (const [htmlRel, jsRel] of domPairs) {
      const html = fs.readFileSync(path.join(__dirname, '..', htmlRel), 'utf8');
      const js = fs.readFileSync(path.join(__dirname, '..', jsRel), 'utf8');
      const ids = [...new Set([...js.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]))];
      const missing = ids.filter((id) => !html.includes(`id="${id}"`));
      assert.strictEqual(missing.length, 0, `${jsRel} references missing IDs: ${missing.join(', ')}`);
      const setSafeIds = [...new Set([...js.matchAll(/setInputSafe\(['"]([^'"]+)['"]/g)].map((m) => m[1]))];
      const missingSafe = setSafeIds.filter((id) => !html.includes(`id="${id}"`));
      assert.strictEqual(missingSafe.length, 0, `${jsRel} setInputSafe missing IDs: ${missingSafe.join(', ')}`);
    }
    console.log('[Verify] PASS: All HTML DOM IDs referenced by frontend scripts exist');

    // 8b. Ensure uniform paired/group team-name typography helper is exported and wired in all 5 overlays
    const commonJsSrc = await (await fetch(`${base}/js/overlay-common.js`)).text();
    assert.ok(commonJsSrc.includes('export function autoFitUniformGroup'), 'overlay-common.js must export autoFitUniformGroup');
    for (const rel of [
      'public/overlay-ingame.html',
      'public/overlay-roster.html',
      'public/overlay-waiting.html',
      'public/overlay-winner.html',
      'public/overlay-draft.html'
    ]) {
      const content = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
      assert.ok(content.includes('autoFitUniformGroup('), `${rel} must use autoFitUniformGroup`);
    }
    console.log('[Verify] PASS: Uniform team-name font fitting wired across all 5 team-name overlays');

    // 8c. Verify multi-color & gradient Broadcast Theme Studio fields and persistence
    assert.ok(commonJsSrc.includes('export const BROADCAST_THEME_PRESETS'), 'overlay-common.js must export BROADCAST_THEME_PRESETS');
    assert.strictEqual((commonJsSrc.match(/category: 'light'/g) || []).length, 8, 'Expected 8 light presets');
    assert.strictEqual((commonJsSrc.match(/category: 'vibrant'/g) || []).length, 8, 'Expected 8 vibrant presets');
    assert.strictEqual((commonJsSrc.match(/category: 'dark'/g) || []).length, 8, 'Expected 8 dark presets');
    assert.strictEqual(initState.activeProfile.theme.accentMode, 'gradient-2');
    const currentStateForTheme = await (await fetch(`${base}/api/state`)).json();
    const targetProfileId = currentStateForTheme.activeProfile.id;
    const patchGradRes = await fetch(`${base}/api/profiles/${targetProfileId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        theme: {
          presetId: 'violet-pulse',
          accentMode: 'gradient-3',
          gradientAngle: 135,
          brAccent: '#8b5cf6',
          brAccent2: '#ec4899',
          brAccent3: '#38bdf8'
        }
      })
    });
    assert.strictEqual(patchGradRes.status, 200);
    const patchedState = await patchGradRes.json();
    assert.strictEqual(patchedState.activeProfile.theme.presetId, 'violet-pulse');
    assert.strictEqual(patchedState.activeProfile.theme.accentMode, 'gradient-3');
    assert.strictEqual(patchedState.activeProfile.theme.gradientAngle, 135);
    assert.strictEqual(patchedState.activeProfile.theme.brAccent3, '#38bdf8');
    console.log('[Verify] PASS: Unified 24-preset (8 light / 8 vibrant / 8 dark) multi-color & gradient Broadcast Theme persistence verified');

    // 9. Reset clean default state and remove test upload files
    await fetch(`${base}/api/reset`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    for (const rel of uploadedFiles) {
      const fullUpload = path.join(__dirname, '..', 'data', 'uploads', rel);
      if (fs.existsSync(fullUpload)) fs.unlinkSync(fullUpload);
    }
    // 8d. Context-aware Kontrol On-Air matrix checks
    const adminHtmlSrc = fs.readFileSync(path.join(__dirname, '..', 'public/admin.html'), 'utf8');
    const adminJsSrc = fs.readFileSync(path.join(__dirname, '..', 'public/js/admin.js'), 'utf8');
    assert.ok(adminHtmlSrc.includes('id="onairContextBadge"'), 'Missing #onairContextBadge');
    assert.ok(adminHtmlSrc.includes('id="onairEmptyHint"'), 'Missing #onairEmptyHint');
    assert.ok(!adminHtmlSrc.includes('onairMoreAccordion'), 'Deprecated onairMoreAccordion must be removed');
    assert.ok(adminJsSrc.includes('const ONAIR_CONTEXTS ='), 'Missing ONAIR_CONTEXTS map');
    const ctxBlockMatch = adminJsSrc.match(/const ONAIR_CONTEXTS = (\{[\s\S]*?\n\});/);
    assert.ok(ctxBlockMatch, 'Unable to parse ONAIR_CONTEXTS block');
    const ctxEval = new Function(`return ${ctxBlockMatch[1]}`)();
    assert.ok(!ctxEval.ingame.buttons.includes('ticker'), 'In-Game Kontrol On-Air must NOT include ticker');
    assert.ok(!ctxEval.draft.buttons.includes('ticker'), 'Draft Pick Kontrol On-Air must NOT include ticker');
    assert.ok(ctxEval.ingame.buttons.includes('showScoreboard') && ctxEval.ingame.buttons.includes('showCorners'));
    assert.ok(ctxEval.waiting.buttons.includes('waiting') && ctxEval.waiting.buttons.includes('ticker'));
    assert.ok(ctxEval.roster.buttons.includes('roster') && ctxEval.roster.buttons.includes('ticker'));
    assert.ok(ctxEval.winner.buttons.includes('winner') && ctxEval.winner.buttons.includes('ticker'));
    assert.deepStrictEqual(ctxEval.blank.buttons, []);
    console.log('[Verify] PASS: Context-aware per-overlay Kontrol On-Air matrix verified');

    // 8e. Verify score updates never replay dock swap animation, ticker rebuild, or score-flash reflow
    const waitingHtmlSrc = fs.readFileSync(path.join(__dirname, '..', 'public/overlay-waiting.html'), 'utf8');
    const ingameHtmlSrc = fs.readFileSync(path.join(__dirname, '..', 'public/overlay-ingame.html'), 'utf8');
    assert.ok(waitingHtmlSrc.includes('nextCardsStructureKey'), 'Waiting dock must key swap animation on structure only');
    assert.ok(!ingameHtmlSrc.includes('targetRibbon.offsetWidth'), 'In-Game must not force score-flash reflow on score update');
    assert.ok(commonJsSrc.includes('lastTickerStructureKey'), 'Ticker must update live score text in-place without jumping');
    console.log('[Verify] PASS: Silent in-place score updates (no dock replay, no ticker jump, no score-flash reflow)');

    // 8f. Verify Indonesian DD MMM YYYY & strict 24-hour time pickers
    const uiWidgetsSrc = fs.readFileSync(path.join(__dirname, '..', 'public/js/ui-widgets.js'), 'utf8');
    assert.ok(uiWidgetsSrc.includes('initIndonesianDateTimePickers'), 'Missing Indonesian 24h picker initializer');
    assert.ok(uiWidgetsSrc.includes("'Desember'") && uiWidgetsSrc.includes("'Sen'"), 'Calendar picker must use Indonesian month & weekday names');
    assert.ok(uiWidgetsSrc.includes('24 JAM'), 'Time picker must enforce explicit 24-hour mode');
    console.log('[Verify] PASS: Indonesian DD MMM YYYY calendar & strict 24-hour time pickers verified');

    // Verify customizable Studio Keyboard Shortcut system & preview iframe key forwarding
    const scOverlayCommonJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'overlay-common.js'), 'utf8');
    assert.ok(scOverlayCommonJs.includes('OBS_PREVIEW_KEYDOWN'), 'Preview iframe must forward keydown events to Admin');
    const scAdminJsSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'admin.js'), 'utf8');
    assert.ok(scAdminJsSrc.includes('SHORTCUT_STORAGE_KEY'), 'Shortcuts must persist per-PC in localStorage');
    assert.ok(scAdminJsSrc.includes('e.code'), 'Shortcut handler must match physical e.code');
    assert.ok(scAdminJsSrc.includes('OBS_PREVIEW_KEYDOWN'), 'Admin must listen for forwarded iframe shortcuts');
    assert.ok(scAdminJsSrc.includes('isTypingTarget'), 'Shortcuts must ignore text inputs and dropdowns');
    assert.ok(scAdminJsSrc.includes('toggleSponsor'), 'Shortcuts must include Sponsor toggle');
    assert.ok(scAdminJsSrc.includes('timerToggle'), 'Shortcuts must include Waiting Timer Start/Pause');
    assert.ok(scAdminJsSrc.includes('sceneIngame'), 'Shortcuts must include Master Switcher scene keys');
    const scAdminHtmlSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin.html'), 'utf8');
    assert.ok(scAdminHtmlSrc.includes('data-subtab="shortcuts"'), 'Setup tab must include Shortcut customizer subtab');
    assert.ok(scAdminHtmlSrc.includes('id="liveShortcutStrip"'), 'Live Desk must use dynamic clickable shortcut strip');
    // Guard against duplicate HTML IDs anywhere in admin.html
    const seenHtmlIds = new Map();
    const dupHtmlIds = [];
    for (const m of scAdminHtmlSrc.matchAll(/\bid="([^"]+)"/g)) {
      const id = m[1];
      seenHtmlIds.set(id, (seenHtmlIds.get(id) || 0) + 1);
      if (seenHtmlIds.get(id) === 2) dupHtmlIds.push(id);
    }
    assert.strictEqual(dupHtmlIds.length, 0, `Duplicate HTML IDs found in admin.html: ${dupHtmlIds.join(', ')}`);
    assert.strictEqual(
      (scAdminHtmlSrc.match(/data-subtab-pane="setup:shortcuts"/g) || []).length,
      1,
      'setup:shortcuts pane must exist exactly once'
    );
    console.log('[Verify] PASS: Customizable Studio Keyboard Shortcuts & preview iframe forwarding verified');

    // Verify Start / Finish Match lifecycle + automatic In-Game overlay hide & restore
    const preFinish = await (await fetch(`${base}/api/visibility`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ showScoreboard: true, showCasterBar: true, showCorners: false })
    })).json();
    assert.strictEqual(preFinish.live.showScoreboard, true);

    const startedRes = await (await fetch(`${base}/api/live/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    })).json();
    assert.strictEqual(startedRes.live.matchStatus, 'live', 'Start match must mark live.matchStatus=live');
    assert.strictEqual(startedRes.live.showScoreboard, true, 'Start match must show In-Game scoreboard');
    assert.ok(startedRes.live.matchStartedAt > 0, 'Start match must record timestamp');

    const finishedRes = await (await fetch(`${base}/api/live/finish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    })).json();
    assert.strictEqual(finishedRes.live.matchStatus, 'finished', 'Finish match must mark live.matchStatus=finished');
    assert.strictEqual(finishedRes.live.showScoreboard, false, 'Finish match must auto-hide In-Game scoreboard');
    assert.strictEqual(finishedRes.live.showCasterBar, false, 'Finish match must auto-hide In-Game caster bar');
    assert.strictEqual(finishedRes.live.showCorners, false, 'Finish match must auto-hide In-Game corner cameras');
    assert.deepStrictEqual(
      finishedRes.live.preFinishVisibility,
      { showScoreboard: true, showCasterBar: true, showCorners: false },
      'Finish match must preserve previous layer preferences'
    );

    const restartedRes = await (await fetch(`${base}/api/live/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    })).json();
    assert.strictEqual(restartedRes.live.matchStatus, 'live');
    assert.strictEqual(restartedRes.live.showScoreboard, true);
    assert.strictEqual(restartedRes.live.showCasterBar, true);
    assert.strictEqual(restartedRes.live.showCorners, false, 'Restart must NOT unexpectedly turn on previously hidden corners');
    console.log('[Verify] PASS: Start / Finish Match lifecycle with automatic In-Game overlay hide & restore verified');

    console.log('[Verify] ALL CHECKS PASSED!');
  } finally {
    server.close();
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[Verify] FAILED:', err);
  process.exit(1);
});
