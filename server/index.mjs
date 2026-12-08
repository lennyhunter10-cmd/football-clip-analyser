// Local server for Football Clip Analyser.
// Serves the built UI, streams the match video, opens native file pickers and runs FFmpeg
// as a separate process for clip export. Binds to 127.0.0.1 only. No npm dependencies.
//
// Copyright (C) 2026 Football Clip Analyser contributors. GPL-3.0-or-later.

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT || 5174);
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const EXPORT_DIR =
  process.env.EXPORT_DIR ||
  path.join(os.homedir(), process.platform === 'darwin' ? 'Movies' : 'Videos', 'Football Clip Analyser');

const VIDEO_EXT = new Set(['.mp4', '.m4v', '.mov', '.mkv', '.webm', '.avi', '.mts', '.ts']);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
};

// Only files the user picked can be streamed.
const allowedVideos = new Set();

function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve({ out, err }) : reject(new Error(err.slice(-2000) || `exit ${code}`))));
  });
}

async function ffmpegVersion() {
  try {
    const { out } = await run(FFMPEG, ['-hide_banner', '-version']);
    return out.split('\n')[0];
  } catch {
    return null;
  }
}

function pickFile(kind) {
  // Native "open file" dialog. macOS via AppleScript, Windows via PowerShell, Linux via zenity.
  return new Promise((resolve) => {
    const done = (err, stdout) => resolve(err ? null : String(stdout).trim() || null);
    if (process.platform === 'darwin') {
      const prompt = kind === 'video' ? 'Choose a match video' : 'Choose a file';
      execFile('osascript', ['-e', `POSIX path of (choose file with prompt "${prompt}")`], done);
    } else if (process.platform === 'win32') {
      const ps =
        'Add-Type -AssemblyName System.Windows.Forms;$d=New-Object System.Windows.Forms.OpenFileDialog;' +
        'if($d.ShowDialog() -eq "OK"){$d.FileName}';
      execFile('powershell', ['-NoProfile', '-STA', '-Command', ps], done);
    } else {
      execFile('zenity', ['--file-selection', '--title=Choose a match video'], done);
    }
  });
}

async function registerVideo(p) {
  const abs = path.resolve(p);
  const st = await fsp.stat(abs);
  if (!st.isFile()) throw new Error('Not a file');
  if (!VIDEO_EXT.has(path.extname(abs).toLowerCase())) throw new Error('Unsupported video type');
  allowedVideos.add(abs);
  return { path: abs, name: path.basename(abs), size: st.size };
}

async function streamVideo(req, res, p) {
  const abs = path.resolve(p);
  if (!allowedVideos.has(abs)) return json(res, 403, { error: 'Video not opened in this session' });
  const st = await fsp.stat(abs);
  const type = MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream';
  const range = req.headers.range;
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let start = m && m[1] ? parseInt(m[1], 10) : 0;
    let end = m && m[2] ? parseInt(m[2], 10) : st.size - 1;
    if (m && !m[1] && m[2]) {
      start = st.size - parseInt(m[2], 10);
      end = st.size - 1;
    }
    if (start >= st.size || end >= st.size || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
      return res.end();
    }
    res.writeHead(206, {
      'Content-Type': type,
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${st.size}`,
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(abs, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes' });
    fs.createReadStream(abs).pipe(res);
  }
}

const safeName = (s) => String(s || 'clip').replace(/[^\w\- ]+/g, '').trim().slice(0, 60) || 'clip';

// Export jobs run one at a time; the UI polls for progress.
const jobs = new Map();
let jobSeq = 0;

async function exportClips(job, { videoPath, clips, mode, name }) {
  const abs = path.resolve(videoPath);
  if (!allowedVideos.has(abs)) throw new Error('Video not opened in this session');
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const outDir = path.join(EXPORT_DIR, `${safeName(name)} ${stamp}`);
  await fsp.mkdir(outDir, { recursive: true });
  const files = [];
  for (let k = 0; k < clips.length; k++) {
    const c = clips[k];
    const start = Math.max(0, Number(c.start));
    const dur = Math.max(0.1, Number(c.end) - start);
    const file = path.join(outDir, `${String(k + 1).padStart(3, '0')} ${safeName(c.title)}.mp4`);
    job.message = `Cutting clip ${k + 1} of ${clips.length}`;
    // Re-encode so cuts are frame-accurate and every clip has identical settings for joining.
    await run(FFMPEG, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-ss', start.toFixed(3), '-i', abs, '-t', dur.toFixed(3),
      '-map', '0:v:0', '-map', '0:a:0?',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2',
      '-movflags', '+faststart',
      file,
    ]);
    files.push(file);
    job.progress = (k + 1) / (clips.length + (mode === 'reel' ? 1 : 0));
  }
  if (mode !== 'reel') return { outDir, output: outDir };
  job.message = 'Joining clips into one video';
  const list = path.join(outDir, 'concat.txt');
  await fsp.writeFile(list, files.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'));
  const reel = path.join(EXPORT_DIR, `${safeName(name)} ${stamp}.mp4`);
  await run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', reel]);
  await fsp.rm(outDir, { recursive: true, force: true });
  return { outDir: EXPORT_DIR, output: reel };
}

function reveal(p) {
  if (process.platform === 'darwin') execFile('open', ['-R', p]);
  else if (process.platform === 'win32') execFile('explorer', ['/select,', p]);
  else execFile('xdg-open', [path.dirname(p)]);
}

async function serveStatic(req, res, urlPath) {
  let p = path.normalize(path.join(DIST, decodeURIComponent(urlPath)));
  if (!p.startsWith(DIST)) return json(res, 403, { error: 'forbidden' });
  try {
    const st = await fsp.stat(p);
    if (st.isDirectory()) p = path.join(p, 'index.html');
  } catch {
    p = path.join(DIST, 'index.html');
  }
  try {
    const data = await fsp.readFile(p);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('The app has not been built. Run "npm start".');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === '/api/status') {
      return json(res, 200, { ffmpeg: await ffmpegVersion(), exportDir: EXPORT_DIR, platform: process.platform });
    }
    if (url.pathname === '/api/pick-video' && req.method === 'POST') {
      const p = await pickFile('video');
      if (!p) return json(res, 200, { cancelled: true });
      return json(res, 200, await registerVideo(p));
    }
    if (url.pathname === '/api/open-video' && req.method === 'POST') {
      const body = await readBody(req);
      return json(res, 200, await registerVideo(body.path));
    }
    if (url.pathname === '/video') {
      return await streamVideo(req, res, url.searchParams.get('path') || '');
    }
    if (url.pathname === '/api/export' && req.method === 'POST') {
      const body = await readBody(req);
      if (!Array.isArray(body.clips) || !body.clips.length) return json(res, 400, { error: 'No clips to export' });
      if (!(await ffmpegVersion())) return json(res, 400, { error: 'FFmpeg was not found. Install it (macOS: brew install ffmpeg) and restart.' });
      const id = String(++jobSeq);
      const job = { id, state: 'running', progress: 0, message: 'Starting' };
      jobs.set(id, job);
      exportClips(job, body)
        .then((r) => Object.assign(job, { state: 'done', progress: 1, message: 'Done', ...r }))
        .catch((e) => Object.assign(job, { state: 'error', message: e.message }));
      return json(res, 200, job);
    }
    if (url.pathname.startsWith('/api/export/')) {
      const job = jobs.get(url.pathname.split('/').pop());
      return job ? json(res, 200, job) : json(res, 404, { error: 'No such job' });
    }
    if (url.pathname === '/api/reveal' && req.method === 'POST') {
      const body = await readBody(req);
      const p = path.resolve(body.path || '');
      if (!p.startsWith(EXPORT_DIR)) return json(res, 403, { error: 'forbidden' });
      reveal(p);
      return json(res, 200, { ok: true });
    }
    if (url.pathname.startsWith('/api/')) return json(res, 404, { error: 'Not found' });
    return await serveStatic(req, res, url.pathname);
  } catch (e) {
    return json(res, 500, { error: e.message });
  }
});

server.listen(PORT, '127.0.0.1', async () => {
  const url = `http://localhost:${PORT}`;
  const ff = await ffmpegVersion();
  console.log(`\n  Football Clip Analyser is running at ${url}`);
  console.log(ff ? `  FFmpeg: ${ff}` : '  FFmpeg not found: clip export is off until you install it (macOS: brew install ffmpeg).');
  console.log(`  Exports go to: ${EXPORT_DIR}`);
  console.log('  Press Ctrl+C to stop.\n');
  if (!process.env.NO_OPEN) {
    if (process.platform === 'darwin') execFile('open', [url]);
    else if (process.platform === 'win32') execFile('cmd', ['/c', 'start', '', url]);
  }
});
