// Starts the real local server and checks its safety rules.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';

const PORT = 5199;
let proc: ChildProcess;

function req(path: string, opts: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path, method: opts.method ?? 'GET', headers: { host: `localhost:${PORT}`, ...opts.headers } }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
    });
    r.on('error', reject);
    if (opts.body) r.write(opts.body);
    r.end();
  });
}

beforeAll(async () => {
  proc = spawn(process.execPath, ['server/index.mjs'], { env: { ...process.env, PORT: String(PORT), NO_OPEN: '1' }, stdio: 'pipe' });
  await new Promise<void>((resolve) => proc.stdout!.on('data', (d) => String(d).includes('running') && resolve()));
});
afterAll(() => proc.kill());

describe('local server', () => {
  it('answers status for this app', async () => {
    const r = await req('/api/status');
    expect(r.status).toBe(200);
  });

  it('rejects requests addressed to another host name (DNS rebinding)', async () => {
    const r = await req('/api/status', { headers: { host: `evil.example:${PORT}` } });
    expect(r.status).toBe(403);
  });

  it('rejects calls from other websites', async () => {
    const r = await req('/api/open-video', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{"path":"/x.mp4"}' });
    expect(r.status).toBe(403);
  });

  it('requires JSON for actions', async () => {
    const r = await req('/api/open-video', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{"path":"/x.mp4"}' });
    expect(r.status).toBe(415);
  });

  it('never streams a file that was not opened', async () => {
    const r = await req('/video?path=/etc/passwd');
    expect(r.status).toBe(403);
  });

  it('refuses non-video files', async () => {
    const r = await req('/api/open-video', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"path":"/etc/passwd"}' });
    expect(r.status).toBe(500);
    expect(r.body).toContain('Unsupported');
  });
});
