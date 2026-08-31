// Host half of the dsh-splash DSH bundle.
//
// Responsibilities:
//  1. Persist splash settings in ~/.dsh-splash/config.json (never shipped in
//     the browser): mode (auto/canvas/video), duration (ms), skip-on-click.
//  2. Accept a user-uploaded video (mp4/webm/mov, <= maxVideoMB) stored under
//     ~/.dsh-splash/video.<ext>, served back for the custom splash screen.
//  3. Serve over the DSH webserver:
//       GET  /splash/assets/*   → splash animation core (core.js).
//       GET  /splash/config     → masked host config (never the key — there is
//                                  no key; settings only).
//       POST /splash/config     → update mode / duration / skipOnClick.
//       GET  /splash/video      → stream the custom video if present (404 else).
//       HEAD /splash/video      → 200/404 probe (presence check).
//       POST /splash/video      → upload a new custom video (origin-guarded).
//       DELETE /splash/video    → remove the custom video (origin-guarded).
//
// The plugin contributes no model-visible tool and no prompt text. `webServer`
// is hard-injected (web-only bundle).
import { fileURLToPath } from 'node:url';
import { join, dirname, resolve, sep } from 'node:path';
import { homedir } from 'node:os';
import { existsSync, statSync, createReadStream, readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';

export const inject = ['webServer'];

const ASSETS_DIR = fileURLToPath(new URL('../assets/splash/', import.meta.url));
const ASSETS_BASE = '/splash/assets';
const CFG_DIR = join(homedir(), '.dsh-splash');
const CONFIG_PATH = join(CFG_DIR, 'config.json');

const DEFAULT_CONFIG = {
  mode: 'auto',           // 'auto' | 'canvas' | 'video'
  canvasDurationMs: 2600, // code-animation length (video mode ignores this)
  skipOnClick: true,      // click anywhere to skip the splash early
  palette: 'aurora',      // 'aurora' | 'sunset' | 'violet' (canvas animation)
};

// Allowed upload extensions (must match client-side whitelist).
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov']);
const MAX_VIDEO_MB = 50;

const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

// ── Config persistence ──────────────────────────────────────────────────────
function loadConfig() {
  try {
    const raw = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
    // Migrate the old `durationMs` key to `canvasDurationMs` (pre-v2 configs).
    if (raw.durationMs != null && raw.canvasDurationMs == null) {
      raw.canvasDurationMs = raw.durationMs;
      delete raw.durationMs;
    }
    return { ...DEFAULT_CONFIG, ...raw };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}
function saveConfig(cfg) {
  mkdirSync(CFG_DIR, { recursive: true });
  writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
}

// Video file helpers (stored next to the config).
function videoPath() {
  const cfg = loadConfig();
  const ext = cfg.videoExt;
  if (typeof ext === 'string' && VIDEO_EXT.has(ext)) return join(CFG_DIR, 'video.' + ext);
  return null;
}

function readBody(req) {
  return new Promise((resolvePromise) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      chunks.push(chunk);
      size += chunk.length;
      if (size > MAX_VIDEO_MB * 1024 * 1024) {
        resolvePromise({ tooLarge: true });
        req.destroy();
      }
    });
    req.on('end', () => {
      if (size > MAX_VIDEO_MB * 1024 * 1024) { resolvePromise({ tooLarge: true }); return; }
      resolvePromise({ buffer: Buffer.concat(chunks) });
    });
    req.on('error', () => resolvePromise({ error: true }));
  });
}

// CSRF guard for state-changing routes (mirrors dsh-fluid-quota).
function originAllowed(req) {
  const origin = (req.headers && req.headers.origin) || '';
  if (!origin) return true;
  let parsed;
  try { parsed = new URL(origin); } catch { return false; }
  const host = (req.headers && req.headers.host) || '';
  const hostName = String(host).split(':')[0].toLowerCase();
  const normalize = (h) => (h === 'localhost' ? '127.0.0.1' : h);
  return normalize(parsed.hostname.toLowerCase()) === normalize(hostName);
}

export function apply(ctx) {
  const webServer = ctx.webServer;
  if (!webServer || typeof webServer.register !== 'function') return () => {};

  const disposers = [];

  // Static assets for the browser half.
  disposers.push(webServer.register({
    kind: 'prefix',
    path: ASSETS_BASE,
    handler: (req, res) => {
      const method = (req.method || 'GET').toUpperCase();
      if (method !== 'GET' && method !== 'HEAD') {
        res.statusCode = 405;
        res.end('method not allowed');
        return;
      }
      const pathname = new URL(req.url || '/', 'http://x').pathname;
      let rel = pathname.slice(ASSETS_BASE.length);
      if (!rel || rel === '/') rel = '/index.html';
      const abs = resolve(ASSETS_DIR, '.' + rel);
      const root = resolve(ASSETS_DIR);
      if (!abs.startsWith(root + sep) && abs !== root) {
        res.statusCode = 403;
        res.end('forbidden');
        return;
      }
      if (!existsSync(abs) || statSync(abs).isDirectory()) {
        res.statusCode = 404;
        res.end('not found');
        return;
      }
      const dot = abs.lastIndexOf('.');
      const ext = dot >= 0 ? abs.slice(dot).toLowerCase() : '';
      res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-store');
      createReadStream(abs).pipe(res);
    },
  }));

  // Masked config read + update.
  disposers.push(webServer.register({
    kind: 'exact',
    path: '/splash/config',
    handler: async (req, res) => {
      const method = (req.method || 'GET').toUpperCase();
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      if (method === 'GET') {
        res.end(JSON.stringify(maskConfig()));
        return;
      }
      if (method === 'POST') {
        if (!originAllowed(req)) {
          res.statusCode = 403;
          res.end(JSON.stringify({ error: 'forbidden origin' }));
          return;
        }
        const body = await readBody(req);
        if (body.tooLarge || body.error) {
          res.statusCode = 413;
          res.end(JSON.stringify({ error: 'payload too large' }));
          return;
        }
        const cfg = loadConfig();
        const patch = (body && body.buffer && body.buffer.length) ? safeParse(body.buffer) : {};
        if (typeof patch.mode === 'string' && ['auto', 'canvas', 'video'].includes(patch.mode)) cfg.mode = patch.mode;
        if (patch.canvasDurationMs != null && Number.isFinite(Number(patch.canvasDurationMs))) {
          cfg.canvasDurationMs = Math.max(500, Math.min(15000, Math.round(Number(patch.canvasDurationMs))));
        }
        if (typeof patch.skipOnClick === 'boolean') cfg.skipOnClick = patch.skipOnClick;
        if (typeof patch.palette === 'string' && ['aurora', 'sunset', 'violet'].includes(patch.palette)) cfg.palette = patch.palette;
        saveConfig(cfg);
        res.end(JSON.stringify(maskConfig()));
        return;
      }
      res.statusCode = 405;
      res.end('method not allowed');
    },
  }));

  // Custom video: GET stream / HEAD probe / POST upload / DELETE remove.
  disposers.push(webServer.register({
    kind: 'exact',
    path: '/splash/video',
    handler: async (req, res) => {
      const method = (req.method || 'GET').toUpperCase();
      if (method === 'GET' || method === 'HEAD') {
        const vp = videoPath();
        if (!vp || !existsSync(vp)) {
          res.statusCode = 404;
          res.end('not found');
          return;
        }
        const dot = vp.lastIndexOf('.');
        const ext = dot >= 0 ? vp.slice(dot).toLowerCase() : '';
        const stat = statSync(vp);
        res.setHeader('Content-Type', MIME[ext] || 'video/mp4');
        res.setHeader('Content-Length', String(stat.size));
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'no-store');
        if (method === 'HEAD') { res.end(); return; }
        createReadStream(vp).pipe(res);
        return;
      }
      if (method === 'POST') {
        if (!originAllowed(req)) {
          res.statusCode = 403;
          res.end(JSON.stringify({ error: 'forbidden origin' }));
          return;
        }
        const body = await readBody(req);
        if (body.tooLarge || body.error) {
          res.statusCode = 413;
          res.end(JSON.stringify({ error: 'file too large' }));
          return;
        }
        const buf = body.buffer;
        if (!buf || buf.length === 0) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'empty body' }));
          return;
        }
        const url = new URL(req.url || '/', 'http://x');
        const ext = String(url.searchParams.get('ext') || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!VIDEO_EXT.has(ext)) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'unsupported extension' }));
          return;
        }
        mkdirSync(CFG_DIR, { recursive: true });
        const target = join(CFG_DIR, 'video.' + ext);
        writeFileSync(target, buf);
        const cfg = loadConfig();
        cfg.videoExt = ext;
        cfg.mode = cfg.mode === 'canvas' ? 'canvas' : 'auto';
        saveConfig(cfg);
        res.end(JSON.stringify({ ok: true, ext, size: buf.length, mode: cfg.mode }));
        return;
      }
      if (method === 'DELETE') {
        if (!originAllowed(req)) {
          res.statusCode = 403;
          res.end(JSON.stringify({ error: 'forbidden origin' }));
          return;
        }
        const cfg = loadConfig();
        let removed = false;
        const vp = videoPath();
        if (vp && existsSync(vp)) {
          try { unlinkSync(vp); removed = true; } catch { /* ignore */ }
        }
        delete cfg.videoExt;
        saveConfig(cfg);
        res.end(JSON.stringify({ ok: true, removed, mode: cfg.mode }));
        return;
      }
      res.statusCode = 405;
      res.end(JSON.stringify({ error: 'method not allowed' }));
    },
  }));

  function safeParse(buf) {
    try { return JSON.parse(buf.toString('utf8')); } catch { return {}; }
  }
  function maskConfig() {
    const cfg = loadConfig();
    return {
      mode: cfg.mode,
      canvasDurationMs: Number(cfg.canvasDurationMs) || DEFAULT_CONFIG.canvasDurationMs,
      skipOnClick: Boolean(cfg.skipOnClick),
      palette: cfg.palette || DEFAULT_CONFIG.palette,
      hasVideo: Boolean(videoPath() && existsSync(videoPath())),
    };
  }

  return () => {
    for (const dispose of disposers) dispose();
  };
}
