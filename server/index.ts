import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';

const PORT = Number(process.env.PORT || 3001);
const ROOT_DIR = path.resolve(__dirname, '..');

// Load .env if present (never committed to git)
const ENV_FILE = path.join(ROOT_DIR, '.env');
if (fs.existsSync(ENV_FILE)) {
  const lines = fs.readFileSync(ENV_FILE, 'utf-8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    if (k && !(k in process.env)) {
      process.env[k] = v;
    }
  }
}

const SITE_PASSWORD = (process.env.SITE_PASSWORD || '').trim() || crypto.randomBytes(12).toString('base64url');
const OBS_TOKEN = (process.env.OBS_TOKEN || '').trim() || crypto.randomBytes(16).toString('hex');
const SESSION_SECRET = crypto.createHash('sha256').update(`${SITE_PASSWORD}:${OBS_TOKEN}`).digest();

const CACHE_DIR = path.join(ROOT_DIR, '.cache');
const IMAGE_CACHE_DIR = path.join(CACHE_DIR, 'images');
const PETS_CACHE_FILE = path.join(CACHE_DIR, 'pets.json');
const EGGS_CACHE_FILE = path.join(CACHE_DIR, 'eggs.json');
const RAP_CACHE_FILE = path.join(CACHE_DIR, 'rap.json');
const YT_CONFIG_FILE = path.join(CACHE_DIR, 'yt-config.json');
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours — respectful of BIG Games API

fs.mkdirSync(IMAGE_CACHE_DIR, { recursive: true });

export interface PetRecord {
  id: string;
  name: string;
  category: string;
  rarity: string;
  rarityNumber: number;
  thumbnailId: string | null;
  goldenThumbnailId: string | null;
  huge: boolean;
  titanic: boolean;
  fly: boolean;
  indexDesc: string;
  power: number;
}

export interface EggRecord {
  id: string;
  name: string;
  category: string;
  rarity: string;
  iconId: string | null;
  pets: Array<{ name: string; chance: number }>;
}

function extractAssetId(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw) return null;
  const match = raw.match(/(\d{5,})/);
  return match ? match[1] : null;
}

function isCacheFresh(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  const stat = fs.statSync(filePath);
  return Date.now() - stat.mtimeMs < CACHE_TTL_MS;
}

let memoryPets: PetRecord[] | null = null;
let memoryEggs: EggRecord[] | null = null;
let petsFetchPromise: Promise<PetRecord[]> | null = null;
let eggsFetchPromise: Promise<EggRecord[]> | null = null;

async function fetchPets(forceRefresh = false): Promise<PetRecord[]> {
  if (memoryPets && !forceRefresh) return memoryPets;
  if (!forceRefresh && isCacheFresh(PETS_CACHE_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(PETS_CACHE_FILE, 'utf-8')) as PetRecord[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        memoryPets = parsed;
        return parsed;
      }
    } catch {
      // Fall through to re-fetch
    }
  }

  if (petsFetchPromise && !forceRefresh) return petsFetchPromise;

  petsFetchPromise = (async () => {
    try {
      const res = await fetch('https://ps99.biggamesapi.io/api/collection/Pets', {
        headers: { 'User-Agent': 'PS99-Stream-Arcade-Unofficial-Fan-Project/1.0' },
      });
      if (!res.ok) throw new Error(`BIG Games Pets API returned ${res.status}`);
      const json = (await res.json()) as { status: string; data?: any[] };
      const rawList = Array.isArray(json.data) ? json.data : [];
      const seen = new Set<string>();
      const normalized: PetRecord[] = [];

      for (const item of rawList) {
        const cd = item?.configData || {};
        const name = String(cd.name || item?.configName || '').trim();
        if (!name) continue;
        const id = String(item?.hashShort || name);
        if (seen.has(id)) continue;
        seen.add(id);

        const thumbnailId = extractAssetId(cd.thumbnail);
        const goldenThumbnailId = extractAssetId(cd.goldenThumbnail);
        if (!thumbnailId && !goldenThumbnailId) continue;

        normalized.push({
          id,
          name,
          category: String(item?.category || 'Pet'),
          rarity: String(cd.rarity?.DisplayName || cd.rarity?._id || 'Basic'),
          rarityNumber: Number(cd.rarity?.RarityNumber ?? 1),
          thumbnailId,
          goldenThumbnailId,
          huge: Boolean(cd.huge || item?.category === 'Huge'),
          titanic: Boolean(cd.titanic || item?.category === 'Titanic'),
          fly: Boolean(cd.fly),
          indexDesc: String(cd.indexDesc || ''),
          power: Array.isArray(cd.cachedPower) ? Number(cd.cachedPower[0] || 0) : 0,
        });
      }

      normalized.sort((a, b) => a.name.localeCompare(b.name));
      fs.writeFileSync(PETS_CACHE_FILE, JSON.stringify(normalized));
      memoryPets = normalized;
      return normalized;
    } catch (err) {
      if (fs.existsSync(PETS_CACHE_FILE)) {
        const stale = JSON.parse(fs.readFileSync(PETS_CACHE_FILE, 'utf-8')) as PetRecord[];
        memoryPets = stale;
        return stale;
      }
      throw err;
    } finally {
      petsFetchPromise = null;
    }
  })();

  return petsFetchPromise;
}

async function fetchEggs(forceRefresh = false): Promise<EggRecord[]> {
  if (memoryEggs && !forceRefresh) return memoryEggs;
  if (!forceRefresh && isCacheFresh(EGGS_CACHE_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(EGGS_CACHE_FILE, 'utf-8')) as EggRecord[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        memoryEggs = parsed;
        return parsed;
      }
    } catch {
      // Fall through
    }
  }

  if (eggsFetchPromise && !forceRefresh) return eggsFetchPromise;

  eggsFetchPromise = (async () => {
    try {
      const res = await fetch('https://ps99.biggamesapi.io/api/collection/Eggs', {
        headers: { 'User-Agent': 'PS99-Stream-Arcade-Unofficial-Fan-Project/1.0' },
      });
      if (!res.ok) throw new Error(`BIG Games Eggs API returned ${res.status}`);
      const json = (await res.json()) as { status: string; data?: any[] };
      const rawList = Array.isArray(json.data) ? json.data : [];
      const normalized: EggRecord[] = [];

      for (const item of rawList) {
        const cd = item?.configData || {};
        const name = String(cd.name || item?.configName || '').trim();
        const iconId = extractAssetId(cd.icon);
        if (!name || !iconId) continue;

        const pets = Array.isArray(cd.pets)
          ? cd.pets
              .filter((p: any) => Array.isArray(p) && p.length >= 2)
              .map((p: any) => ({ name: String(p[0]), chance: Number(p[1]) }))
          : [];

        if (pets.length === 0) continue;

        normalized.push({
          id: String(item?.hashShort || name),
          name,
          category: String(item?.category || 'Eggs'),
          rarity: String(cd.rarity?.DisplayName || cd.rarity?._id || 'Basic'),
          iconId,
          pets,
        });
      }

      fs.writeFileSync(EGGS_CACHE_FILE, JSON.stringify(normalized));
      memoryEggs = normalized;
      return normalized;
    } catch (err) {
      if (fs.existsSync(EGGS_CACHE_FILE)) {
        const stale = JSON.parse(fs.readFileSync(EGGS_CACHE_FILE, 'utf-8')) as EggRecord[];
        memoryEggs = stale;
        return stale;
      }
      throw err;
    } finally {
      eggsFetchPromise = null;
    }
  })();

  return eggsFetchPromise;
}

let memoryRap: Record<string, number> | null = null;
let rapFetchPromise: Promise<Record<string, number>> | null = null;

async function fetchRap(forceRefresh = false): Promise<Record<string, number>> {
  if (memoryRap && !forceRefresh) return memoryRap;
  if (!forceRefresh && isCacheFresh(RAP_CACHE_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(RAP_CACHE_FILE, 'utf-8')) as Record<string, number>;
      if (parsed && typeof parsed === 'object') {
        memoryRap = parsed;
        return parsed;
      }
    } catch {
      // Fall through
    }
  }

  if (rapFetchPromise && !forceRefresh) return rapFetchPromise;

  rapFetchPromise = (async () => {
    try {
      const res = await fetch('https://ps99.biggamesapi.io/api/rap', {
        headers: { 'User-Agent': 'PS99-Stream-Arcade-Unofficial-Fan-Project/1.0' },
      });
      if (!res.ok) throw new Error(`BIG Games RAP API returned ${res.status}`);
      const json = (await res.json()) as { status: string; data?: any[] };
      const map: Record<string, number> = {};
      for (const entry of Array.isArray(json.data) ? json.data : []) {
        if (entry?.category !== 'Pet') continue;
        const cfg = entry?.configData || {};
        if (cfg.pt || cfg.sh) continue; // base normal RAP
        const id = typeof cfg.id === 'string' ? cfg.id.trim().toLowerCase() : '';
        const val = Number(entry?.value || 0);
        if (id && val > 0) {
          map[id] = val;
        }
      }
      fs.writeFileSync(RAP_CACHE_FILE, JSON.stringify(map));
      memoryRap = map;
      return map;
    } catch (err) {
      if (fs.existsSync(RAP_CACHE_FILE)) {
        const stale = JSON.parse(fs.readFileSync(RAP_CACHE_FILE, 'utf-8')) as Record<string, number>;
        memoryRap = stale;
        return stale;
      }
      return {};
    } finally {
      rapFetchPromise = null;
    }
  })();

  return rapFetchPromise;
}

const app = express();
app.use(express.json({ limit: '2mb' }));

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    out[part.slice(0, eq).trim()] = decodeURIComponent(part.slice(eq + 1).trim());
  }
  return out;
}

function createSessionToken(): string {
  const exp = String(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(exp).digest('hex');
  return `${exp}.${sig}`;
}

function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [exp, sig] = parts;
  if (Number(exp) < Date.now()) return false;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(exp).digest('hex');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function safeEqual(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr);
  const b = Buffer.from(bStr);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function isStreamerAuthenticated(req: express.Request): boolean {
  const cookies = parseCookies(req.headers.cookie);
  return verifySessionToken(cookies.ps99_session);
}

function isObsTokenValid(token: unknown): boolean {
  return typeof token === 'string' && token.length > 0 && safeEqual(token, OBS_TOKEN);
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/auth/status', (req, res) => {
  const authed = isStreamerAuthenticated(req);
  const obsOk = isObsTokenValid(req.query.token);
  res.json({
    authenticated: authed,
    obsAuthorized: authed || obsOk,
    obsToken: authed ? OBS_TOKEN : undefined,
  });
});

app.post('/api/auth/login', (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!safeEqual(password, SITE_PASSWORD)) {
    res.status(401).json({ error: 'Incorrect password' });
    return;
  }
  const token = createSessionToken();
  res.setHeader(
    'Set-Cookie',
    `ps99_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`
  );
  res.json({ ok: true, obsToken: OBS_TOKEN });
});

app.post('/api/auth/logout', (_req, res) => {
  res.setHeader('Set-Cookie', 'ps99_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
});

// Protect all /api/* routes except /api/health and /api/auth/*
app.use('/api', (req, res, next) => {
  if (req.path === '/health' || req.path.startsWith('/auth/')) {
    return next();
  }
  if (isStreamerAuthenticated(req)) {
    return next();
  }
  const obsToken = req.query.token || req.headers['x-obs-token'];
  const isStageAssetRoute =
    req.method === 'GET' &&
    (req.path === '/pets' ||
      req.path === '/eggs' ||
      req.path === '/rap' ||
      req.path.startsWith('/image/'));
  if (isStageAssetRoute && isObsTokenValid(obsToken)) {
    return next();
  }
  res.status(401).json({ error: 'Authentication required' });
});

app.get('/api/pets', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const pets = await fetchPets(force);
    res.json({ status: 'ok', count: pets.length, data: pets });
  } catch (err: any) {
    res.status(502).json({ status: 'error', message: err?.message || 'Failed to load PS99 pets' });
  }
});

app.get('/api/eggs', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const eggs = await fetchEggs(force);
    res.json({ status: 'ok', count: eggs.length, data: eggs });
  } catch (err: any) {
    res.status(502).json({ status: 'error', message: err?.message || 'Failed to load PS99 eggs' });
  }
});

app.get('/api/rap', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const rap = await fetchRap(force);
    res.json({ status: 'ok', data: rap });
  } catch (err: any) {
    res.status(502).json({ status: 'error', message: err?.message || 'Failed to load PS99 RAP' });
  }
});

const inflightImages = new Map<string, Promise<Buffer | null>>();

app.get('/api/image/:id', async (req, res) => {
  const id = req.params.id;
  if (!/^\d{4,20}$/.test(id)) {
    res.status(400).send('Invalid asset id');
    return;
  }

  const bundled = path.join(ROOT_DIR, 'studio', 'data', 'pet-cache', id + '.webp');
  if (fs.existsSync(bundled)) {
    res.setHeader('Cache-Control', 'private, max-age=2592000, immutable');
    res.type('image/webp');
    fs.createReadStream(bundled).pipe(res);
    return;
  }
  const cachedPath = path.join(IMAGE_CACHE_DIR, `${id}.png`);
  if (fs.existsSync(cachedPath)) {
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    fs.createReadStream(cachedPath).pipe(res);
    return;
  }

  let job = inflightImages.get(id);
  if (!job) {
    job = (async () => {
      try {
        const upstream = await fetch(`https://ps99.biggamesapi.io/image/${id}`, {
          headers: { 'User-Agent': 'PS99-Stream-Arcade-Unofficial-Fan-Project/1.0' },
        });
        if (!upstream.ok) return null;
        const buf = Buffer.from(await upstream.arrayBuffer());
        if (buf.length < 100) return null;
        fs.writeFileSync(cachedPath, buf);
        return buf;
      } catch {
        return null;
      } finally {
        inflightImages.delete(id);
      }
    })();
    inflightImages.set(id, job);
  }

  const buf = await job;
  if (!buf) {
    res.status(404).send('Image unavailable');
    return;
  }
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=604800');
  res.send(buf);
});

// @ts-expect-error The minigames engine is native JavaScript.
import { wss as studio, findPets } from '../studio/bridge.js'
app.get('/api/studio/pets', (req, res) => res.json(findPets(String(req.query.q || ''))))
const distDir = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distDir)) {
  app.get(['/', '/live', '/live/'], (_req,res) => {
    res.setHeader('Referrer-Policy','no-referrer')
    res.sendFile(path.join(distDir,'studio.html'))
  })
  app.use(express.static(distDir, { dotfiles: 'allow' }));
  app.get(['/', '/stage', '/control'], (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'), { dotfiles: 'allow' });
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost')
    if (url.pathname !== '/ws' && url.pathname !== '/studio-ws') return socket.destroy()
    const target: WebSocketServer = url.pathname === '/studio-ws' ? studio : wss
    if (target === studio) {
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return socket.destroy()
      const host = verifySessionToken(parseCookies(req.headers.cookie).ps99_session)
      const viewer = url.searchParams.get('role') === 'live' && isObsTokenValid(url.searchParams.get('token'))
      if (!host && !viewer) return socket.destroy()
    }
    target.handleUpgrade(req,socket,head,ws => target.emit('connection',ws,req))
  } catch { socket.destroy() }
})

let latestSyncPayload: string | null = null;

function broadcastWs(payloadObj: unknown) {
  const str = JSON.stringify(payloadObj);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(str);
    }
  }
}

// --- Secure YouTube Data API v3 Live Chat Integration ---
function getYouTubeApiKey(): string | null {
  if (process.env.YOUTUBE_API_KEY) return process.env.YOUTUBE_API_KEY.trim();
  if (fs.existsSync(YT_CONFIG_FILE)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(YT_CONFIG_FILE, 'utf-8'));
      if (typeof cfg?.apiKey === 'string' && cfg.apiKey.trim()) {
        return cfg.apiKey.trim();
      }
    } catch {
      // Ignore parse errors
    }
  }
  return null;
}

function extractYouTubeVideoId(input: string): string | null {
  const raw = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;
  try {
    const u = new URL(raw);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    const v = u.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const liveMatch = u.pathname.match(/\/(?:live|shorts|embed)\/([a-zA-Z0-9_-]{11})/);
    if (liveMatch) return liveMatch[1];
  } catch {
    // Not a valid URL
  }
  return null;
}

interface YouTubeSession {
  active: boolean;
  status: 'disconnected' | 'connecting' | 'connected' | 'error';
  detail: string;
  videoId: string | null;
  liveChatId: string | null;
  title: string | null;
  nextPageToken: string | null;
  timer: NodeJS.Timeout | null;
  seenIds: Set<string>;
  backoffMs: number;
}

const ytSession: YouTubeSession = {
  active: false,
  status: 'disconnected',
  detail: 'Not connected',
  videoId: null,
  liveChatId: null,
  title: null,
  nextPageToken: null,
  timer: null,
  seenIds: new Set(),
  backoffMs: 0,
};

function stopYouTubeSession(status: YouTubeSession['status'] = 'disconnected', detail = 'Disconnected') {
  ytSession.active = false;
  if (ytSession.timer) {
    clearTimeout(ytSession.timer);
    ytSession.timer = null;
  }
  ytSession.status = status;
  ytSession.detail = detail;
  ytSession.liveChatId = null;
  ytSession.nextPageToken = null;
  ytSession.backoffMs = 0;
  broadcastWs({
    type: 'YT_STATUS',
    payload: {
      status: ytSession.status,
      detail: ytSession.detail,
      title: ytSession.title,
      videoId: ytSession.videoId,
    },
  });
}

async function pollYouTubeChat() {
  if (!ytSession.active || !ytSession.liveChatId) return;
  const apiKey = getYouTubeApiKey();
  if (!apiKey) {
    stopYouTubeSession('error', 'Missing YouTube API key');
    return;
  }

  try {
    const params = new URLSearchParams({
      liveChatId: ytSession.liveChatId,
      part: 'snippet,authorDetails',
      maxResults: '200',
      key: apiKey,
    });
    if (ytSession.nextPageToken) {
      params.set('pageToken', ytSession.nextPageToken);
    }

    const res = await fetch(`https://www.googleapis.com/youtube/v3/liveChat/messages?${params.toString()}`);

    if (res.status === 403 || res.status === 429) {
      ytSession.backoffMs = Math.min(60000, ytSession.backoffMs ? ytSession.backoffMs * 2 : 10000);
      ytSession.status = 'error';
      ytSession.detail = `Rate limited (${res.status}). Backing off ${Math.round(ytSession.backoffMs / 1000)}s...`;
      broadcastWs({
        type: 'YT_STATUS',
        payload: {
          status: ytSession.status,
          detail: ytSession.detail,
          title: ytSession.title,
          videoId: ytSession.videoId,
        },
      });
      ytSession.timer = setTimeout(pollYouTubeChat, ytSession.backoffMs);
      return;
    }

    if (!res.ok) {
      const errBody = await res.text();
      stopYouTubeSession('error', `YouTube API error (${res.status}): ${errBody.slice(0, 120)}`);
      return;
    }

    const data = (await res.json()) as any;
    ytSession.backoffMs = 0;
    if (ytSession.status !== 'connected') {
      ytSession.status = 'connected';
      ytSession.detail = `Live: ${ytSession.title || ytSession.videoId}`;
      broadcastWs({
        type: 'YT_STATUS',
        payload: {
          status: ytSession.status,
          detail: ytSession.detail,
          title: ytSession.title,
          videoId: ytSession.videoId,
        },
      });
    }

    const isInitialBatch = !ytSession.nextPageToken;
    ytSession.nextPageToken = data.nextPageToken || ytSession.nextPageToken;

    const items = Array.isArray(data.items) ? data.items : [];
    for (const item of items) {
      const msgId = String(item?.id || '');
      if (!msgId || ytSession.seenIds.has(msgId)) continue;
      ytSession.seenIds.add(msgId);
      if (ytSession.seenIds.size > 5000) {
        const first = ytSession.seenIds.values().next().value;
        if (first) ytSession.seenIds.delete(first);
      }

      // Skip historical backlog on very first poll so only real-time entries count
      if (isInitialBatch) continue;

      const text = String(item?.snippet?.displayMessage || '').trim();
      const authorChannelId = String(item?.authorDetails?.channelId || '');
      const authorDisplayName = String(item?.authorDetails?.displayName || 'Viewer');
      if (!text || !authorChannelId) continue;

      broadcastWs({
        type: 'YT_CHAT_MESSAGE',
        payload: {
          id: msgId,
          authorChannelId,
          authorDisplayName,
          text,
          publishedAt: String(item?.snippet?.publishedAt || new Date().toISOString()),
        },
      });
    }

    const intervalMs = Math.max(3000, Number(data.pollingIntervalMillis || 5000));
    if (ytSession.active) {
      ytSession.timer = setTimeout(pollYouTubeChat, intervalMs);
    }
  } catch (err: any) {
    ytSession.backoffMs = Math.min(30000, ytSession.backoffMs ? ytSession.backoffMs * 2 : 6000);
    ytSession.timer = setTimeout(pollYouTubeChat, ytSession.backoffMs);
  }
}

app.get('/api/youtube/config', (_req, res) => {
  res.json({ hasApiKey: Boolean(getYouTubeApiKey()) });
});

app.post('/api/youtube/config', (req, res) => {
  const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
  if (!apiKey) {
    res.status(400).json({ error: 'API key is required' });
    return;
  }
  fs.writeFileSync(YT_CONFIG_FILE, JSON.stringify({ apiKey }));
  res.json({ ok: true, hasApiKey: true });
});

app.get('/api/youtube/status', (_req, res) => {
  res.json({
    hasApiKey: Boolean(getYouTubeApiKey()),
    status: ytSession.status,
    detail: ytSession.detail,
    title: ytSession.title,
    videoId: ytSession.videoId,
  });
});

app.post('/api/youtube/connect', async (req, res) => {
  const url = typeof req.body?.url === 'string' ? req.body.url : '';
  const videoId = extractYouTubeVideoId(url);
  if (!videoId) {
    res.status(400).json({ error: 'Invalid YouTube livestream URL or video ID' });
    return;
  }

  const apiKey = getYouTubeApiKey();
  if (!apiKey) {
    res.status(400).json({ error: 'YouTube API key not configured on backend' });
    return;
  }

  stopYouTubeSession('connecting', `Connecting to ${videoId}...`);
  ytSession.videoId = videoId;
  ytSession.seenIds.clear();

  try {
    const params = new URLSearchParams({
      part: 'liveStreamingDetails,snippet',
      id: videoId,
      key: apiKey,
    });
    const ytRes = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params.toString()}`);
    if (!ytRes.ok) {
      const txt = await ytRes.text();
      stopYouTubeSession('error', `YouTube API error (${ytRes.status})`);
      res.status(ytRes.status).json({ error: txt.slice(0, 200) });
      return;
    }

    const data = (await ytRes.json()) as any;
    const video = data?.items?.[0];
    const liveChatId = video?.liveStreamingDetails?.activeLiveChatId;
    const title = video?.snippet?.title || videoId;

    if (!liveChatId) {
      stopYouTubeSession('error', 'No active live chat found on this video');
      res.status(404).json({ error: 'No active live chat found. Ensure the stream is currently live.' });
      return;
    }

    ytSession.active = true;
    ytSession.liveChatId = liveChatId;
    ytSession.title = title;
    ytSession.status = 'connected';
    ytSession.detail = `Live: ${title}`;

    broadcastWs({
      type: 'YT_STATUS',
      payload: {
        status: ytSession.status,
        detail: ytSession.detail,
        title: ytSession.title,
        videoId: ytSession.videoId,
      },
    });

    pollYouTubeChat();
    res.json({ ok: true, status: ytSession.status, title, videoId });
  } catch (err: any) {
    stopYouTubeSession('error', err?.message || 'Failed to connect to YouTube');
    res.status(502).json({ error: err?.message || 'Failed to connect to YouTube' });
  }
});

app.post('/api/youtube/disconnect', (_req, res) => {
  stopYouTubeSession('disconnected', 'Disconnected');
  res.json({ ok: true });
});

wss.on('connection', (ws, req) => {
  const cookies = parseCookies(req.headers.cookie);
  const urlObj = new URL(req.url || '/ws', 'http://localhost');
  const obsToken = urlObj.searchParams.get('token');
  if (!verifySessionToken(cookies.ps99_session) && !isObsTokenValid(obsToken)) {
    ws.close(1008, 'Unauthorized');
    return;
  }

  if (latestSyncPayload) {
    ws.send(latestSyncPayload);
  }
  ws.send(
    JSON.stringify({
      type: 'YT_STATUS',
      payload: {
        status: ytSession.status,
        detail: ytSession.detail,
        title: ytSession.title,
        videoId: ytSession.videoId,
      },
    })
  );

  ws.on('message', (raw) => {
    const msg = raw.toString();
    try {
      const parsed = JSON.parse(msg);
      if (parsed?.type === 'SYNC_STATE') {
        latestSyncPayload = msg;
      }
      for (const client of wss.clients) {
        if (client !== ws && client.readyState === WebSocket.OPEN) {
          client.send(msg);
        }
      }
    } catch {
      // Ignore malformed payloads
    }
  });
});

server.listen(PORT, () => {
  console.log(`StevenRky Minigames server listening on http://localhost:${PORT}`);
  // Warm up cache quietly in background
  fetchPets().catch(() => {});
  fetchEggs().catch(() => {});
});
