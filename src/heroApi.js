'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MOONTON_GMS_URL = 'https://api.gms.moontontech.com/api/gms/source/2669606/2756564';
const GITHUB_FALLBACK_URL = 'https://raw.githubusercontent.com/p3hndrx/MLBB-API/main/v1/hero-meta-final.json';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

// Emergency offline starter list (used ONLY when no disk cache exists AND internet is completely offline)
const OFFLINE_STARTER_HEROES = [
  ['1', 'Miya', ['Marksman'], ['Gold Lane']],
  ['17', 'Fanny', ['Assassin'], ['Jungling']],
  ['21', 'Hayabusa', ['Assassin'], ['Jungling']],
  ['23', 'Gord', ['Mage'], ['Mid Lane']],
  ['24', 'Natalia', ['Assassin'], ['Roam']],
  ['25', 'Kagura', ['Mage'], ['Mid Lane']],
  ['26', 'Chou', ['Fighter'], ['Exp Lane']],
  ['32', 'Johnson', ['Tank'], ['Roam']],
  ['35', 'Hilda', ['Fighter', 'Tank'], ['Roam']],
  ['41', 'Gatotkaca', ['Tank', 'Fighter'], ['Roam']],
  ['47', 'Lancelot', ['Assassin'], ['Jungling']],
  ['52', 'Pharsa', ['Mage'], ['Mid Lane']],
  ['56', 'Gusion', ['Assassin'], ['Jungling']],
  ['65', 'Claude', ['Marksman'], ['Gold Lane']],
  ['73', 'Harith', ['Mage'], ['Gold Lane']],
  ['77', 'Badang', ['Fighter'], ['Exp Lane']],
  ['82', 'Terizla', ['Fighter'], ['Exp Lane']],
  ['84', 'Ling', ['Assassin'], ['Jungling']],
  ['86', 'Lylia', ['Mage'], ['Mid Lane']],
  ['89', 'Wanwan', ['Marksman'], ['Gold Lane']],
  ['95', 'Yu Zhong', ['Fighter'], ['Exp Lane']],
  ['97', 'Benedetta', ['Assassin', 'Fighter'], ['Exp Lane']],
  ['100', 'Brody', ['Marksman'], ['Gold Lane']],
  ['102', 'Mathilda', ['Support', 'Assassin'], ['Roam']],
  ['105', 'Beatrix', ['Marksman'], ['Gold Lane']],
  ['111', 'Edith', ['Tank', 'Marksman'], ['Exp Lane']],
  ['116', 'Julian', ['Fighter', 'Mage'], ['Jungling']],
  ['118', 'Joy', ['Assassin'], ['Jungling']],
  ['119', 'Novaria', ['Mage'], ['Mid Lane']],
  ['120', 'Arlott', ['Fighter', 'Assassin'], ['Exp Lane']],
  ['123', 'Cici', ['Fighter'], ['Exp Lane']],
  ['125', 'Zhuxin', ['Mage'], ['Mid Lane']],
  ['126', 'Suyou', ['Assassin', 'Fighter'], ['Jungling']],
  ['127', 'Lukas', ['Fighter'], ['Exp Lane']]
].map(([id, name, roles, lanes]) => ({
  id,
  name,
  roles,
  lanes,
  avatarUrl: '',
  portraitUrl: '',
  bannerUrl: ''
}));

function normalizeRoleLabel(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

function normalizeHeroList(list) {
  const seen = new Set();
  const out = [];
  for (const item of list || []) {
    const name = String(item?.name || '').trim();
    if (!name || name.toLowerCase() === 'none') continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const id = String(item.id || key.replace(/[^a-z0-9]+/g, '-'));
    const roles = (Array.isArray(item.roles) ? item.roles : [item.roles])
      .flatMap((r) => String(r || '').split(/[/,|]/))
      .map(normalizeRoleLabel)
      .filter(Boolean);
    const lanes = (Array.isArray(item.lanes) ? item.lanes : [item.lanes])
      .map((l) => String(l || '').trim())
      .filter(Boolean);
    const avatarUrl = String(item.avatarUrl || item.portraitUrl || '').trim();
    const portraitUrl = String(item.portraitUrl || item.bannerUrl || avatarUrl).trim();
    const bannerUrl = String(item.bannerUrl || avatarUrl || portraitUrl).trim();
    out.push({
      id,
      name,
      roles: [...new Set(roles)],
      lanes: [...new Set(lanes)],
      avatarUrl,
      portraitUrl,
      bannerUrl
    });
  }
  out.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return out;
}

async function fetchFromMoontonGms(timeoutMs = 10000) {
  const res = await fetch(MOONTON_GMS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-appid': '2669606',
      'x-lang': 'en'
    },
    body: JSON.stringify({
      pageSize: 200,
      pageIndex: 1,
      fields: [
        'hero_id',
        'head',
        'head_big',
        'hero.data.name',
        'hero.data.head',
        'hero.data.smallmap',
        'hero.data.sortlabel',
        'hero.data.roadsortlabel'
      ]
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`Moonton GMS HTTP ${res.status}`);
  const json = await res.json();
  const records = json?.data?.records;
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error('Moonton GMS mengembalikan daftar hero kosong');
  }
  const mapped = records.map((rec) => {
    const d = rec?.data || {};
    const h = d.hero?.data || {};
    return {
      id: String(d.hero_id || h.heroid || rec.id || ''),
      name: h.name || '',
      roles: Array.isArray(h.sortlabel) ? h.sortlabel : [],
      lanes: Array.isArray(h.roadsortlabel) ? h.roadsortlabel : [],
      avatarUrl: h.head || d.head || '',
      portraitUrl: h.smallmap || d.head_big || h.head || '',
      bannerUrl: d.head_big || h.head || h.smallmap || ''
    };
  });
  return {
    source: 'Moonton Official GMS API',
    sourceUrl: MOONTON_GMS_URL,
    heroes: normalizeHeroList(mapped)
  };
}

function parseGenericHeroPayload(json, sourceName, sourceUrl) {
  const rawList = Array.isArray(json)
    ? json
    : Array.isArray(json?.heroes)
    ? json.heroes
    : Array.isArray(json?.data?.records)
    ? json.data.records.map((r) => ({
        id: r?.data?.hero_id || r?.id,
        name: r?.data?.hero?.data?.name || r?.name,
        roles: r?.data?.hero?.data?.sortlabel || r?.roles,
        lanes: r?.data?.hero?.data?.roadsortlabel || r?.lanes,
        avatarUrl: r?.data?.hero?.data?.head || r?.avatarUrl,
        portraitUrl: r?.data?.hero?.data?.smallmap || r?.portraitUrl,
        bannerUrl: r?.data?.head_big || r?.bannerUrl
      }))
    : Array.isArray(json?.data)
    ? json.data
    : [];

  const mapped = rawList.map((x) => ({
    id: String(x?.id || x?.mlid || x?.hero_id || x?.uid || ''),
    name: x?.name || x?.hero_name || '',
    roles: x?.roles || x?.class || x?.role || [],
    lanes: x?.lanes || x?.laning || [],
    avatarUrl: x?.avatarUrl || x?.head || x?.portrait || x?.image || '',
    portraitUrl: x?.portraitUrl || x?.smallmap || x?.portrait || x?.image || '',
    bannerUrl: x?.bannerUrl || x?.head_big || x?.portrait || x?.avatarUrl || ''
  }));

  const heroes = normalizeHeroList(mapped);
  if (heroes.length === 0) {
    throw new Error(`Respons API (${sourceName}) tidak berisi data hero yang valid`);
  }
  return { source: sourceName, sourceUrl, heroes };
}

async function fetchFromGithubFallback(timeoutMs = 10000) {
  const res = await fetch(GITHUB_FALLBACK_URL, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`GitHub MLBB API HTTP ${res.status}`);
  const json = await res.json();
  return parseGenericHeroPayload(json, 'MLBB Community API (GitHub)', GITHUB_FALLBACK_URL);
}

async function fetchFromCustomApi(customUrl, timeoutMs = 10000) {
  const cleanUrl = String(customUrl || '').trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    throw new Error('URL API eksternal harus diawali http:// atau https://');
  }
  const res = await fetch(cleanUrl, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`Custom Hero API HTTP ${res.status}`);
  const json = await res.json();
  return parseGenericHeroPayload(json, 'Custom External Hero API', cleanUrl);
}

class HeroCatalogService {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.cachePath = path.join(dataDir, 'heroes-cache.json');
    this.cache = this.readDiskCache();
    this.syncPromise = null;
  }

  readDiskCache() {
    try {
      if (fs.existsSync(this.cachePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.cachePath, 'utf8'));
        if (Array.isArray(parsed?.heroes) && parsed.heroes.length > 0) {
          return {
            source: parsed.source || 'Cache Lokal',
            sourceUrl: parsed.sourceUrl || '',
            updatedAt: Number(parsed.updatedAt) || Date.now(),
            heroes: normalizeHeroList(parsed.heroes)
          };
        }
      }
    } catch (err) {
      console.error('[HeroAPI] Gagal membaca cache hero:', err.message);
    }
    return null;
  }

  writeDiskCache(payload) {
    try {
      fs.mkdirSync(this.dataDir, { recursive: true });
      const tmp = `${this.cachePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmp, this.cachePath);
    } catch (err) {
      console.error('[HeroAPI] Gagal menyimpan cache hero:', err.message);
    }
  }

  async syncFromExternal({ customApiUrl = '', timeoutMs = 10000 } = {}) {
    if (this.syncPromise && !customApiUrl) return this.syncPromise;

    const task = (async () => {
      const errors = [];
      let fetched = null;

      if (customApiUrl && customApiUrl.trim()) {
        try {
          fetched = await fetchFromCustomApi(customApiUrl, timeoutMs);
        } catch (err) {
          errors.push(err.message);
        }
      }

      if (!fetched) {
        try {
          fetched = await fetchFromMoontonGms(timeoutMs);
        } catch (err) {
          errors.push(`Moonton GMS: ${err.message}`);
        }
      }

      if (!fetched) {
        try {
          fetched = await fetchFromGithubFallback(timeoutMs);
        } catch (err) {
          errors.push(`GitHub Fallback: ${err.message}`);
        }
      }

      if (fetched) {
        const record = {
          source: fetched.source,
          sourceUrl: fetched.sourceUrl,
          updatedAt: Date.now(),
          heroes: fetched.heroes
        };
        this.cache = record;
        this.writeDiskCache(record);
        return {
          ...record,
          count: record.heroes.length,
          fromCache: false,
          warning: errors.length > 0 ? errors.join(' | ') : ''
        };
      }

      // Fail-safe: keep existing cache or emergency offline list so live broadcast never breaks
      if (this.cache && this.cache.heroes.length > 0) {
        return {
          ...this.cache,
          count: this.cache.heroes.length,
          fromCache: true,
          warning: `Offline fallback ke cache lokal (${errors.join(' | ')})`
        };
      }

      return {
        source: 'Offline Starter List',
        sourceUrl: '',
        updatedAt: Date.now(),
        heroes: OFFLINE_STARTER_HEROES,
        count: OFFLINE_STARTER_HEROES.length,
        fromCache: true,
        warning: `Gagal menghubungi API eksternal (${errors.join(' | ')})`
      };
    })();

    if (!customApiUrl) {
      this.syncPromise = task;
      task.finally(() => {
        if (this.syncPromise === task) this.syncPromise = null;
      });
    }
    return task;
  }

  async getCatalog({ forceRefresh = false, customApiUrl = '' } = {}) {
    if (forceRefresh || customApiUrl) {
      return this.syncFromExternal({ customApiUrl });
    }
    if (this.cache && this.cache.heroes.length > 0) {
      const stale = Date.now() - (this.cache.updatedAt || 0) > CACHE_TTL_MS;
      if (stale) {
        // Refresh silently in background without slowing down LAN response
        this.syncFromExternal().catch(() => {});
      }
      return {
        ...this.cache,
        count: this.cache.heroes.length,
        fromCache: true,
        warning: ''
      };
    }
    return this.syncFromExternal();
  }
}

module.exports = {
  HeroCatalogService,
  MOONTON_GMS_URL,
  GITHUB_FALLBACK_URL,
  OFFLINE_STARTER_HEROES,
  normalizeHeroList
};
