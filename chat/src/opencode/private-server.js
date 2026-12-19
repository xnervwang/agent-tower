// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A private OpenCode 2 server held for one reading of a few requests: `opencode serve --stdio --hostname 127.0.0.1
 * --port 0`, the server `opencode api ... --standalone` starts for its one request. It listens on 127.0.0.1 at a port of
 * its own, answers only with the password given in OPENCODE_SERVER_PASSWORD (a new one for each server; OpenCode
 * takes it out of the environment its tools get), prints {"url"} once it listens, and exits when its standard input
 * closes, so an extension host that goes away leaves none behind. It is started when a reading needs it and stopped
 * as soon as the reading is over; withServer() resolves once it has exited. One that starts while another OpenCode
 * server is starting or stopping can exit at once with "SQLiteError: database is locked" (2.2.3, measured), so a
 * server that exits before it listens is started once more, RETRY_MS later.
 *
 * A server answers skill.list before its plugins have started, then without the skills of any folder (2.4.1, measured:
 * empty 0.35 s after it starts, all of them at 1 s). A folder's plugins start with the first request that names it
 * other than its event stream, and the stream then sends plugin.updated (after skill.updated); so started(folder)
 * follows the stream, names the folder once it is connected (location.get) and waits for plugin.updated, for
 * STARTED_WAIT_MS at most.
 *
 *   open({ bin, env, cwd, spawn, request, listenMs })   Promise of { url, get(apiPath), del(apiPath), started(dir), close() }
 *   withServer(opts, fn)                                 opens one, gives it to fn and closes it whatever fn does
 *   location(dir)                                        the query of an operation's location parameter for folder `dir`
 */
const childProcess = require('child_process');
const crypto = require('crypto');
const http = require('http');

const LISTEN_MS = 60000;
const REQUEST_MS = 30000;
const STARTED_WAIT_MS = 20000;
const RETRY_MS = 1000;
const EXIT_WAIT_MS = 5000;
const URL_RE = /^http:\/\/127\.0\.0\.1:\d+$/;

const location = (dir) => `location%5Bdirectory%5D=${encodeURIComponent(String(dir || ''))}`;

/* A plain HTTP request to the private server: resolves { status, body }. */
function httpRequest(url, { method = 'GET', headers = {}, timeout = REQUEST_MS } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers, timeout }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' })));
    req.on('error', reject);
    req.end();
  });
}

/* Follows the event stream at `url` until an event of type `type` comes, the stream ends or `waitMs` passes, calling
   `connected()` once the stream is open; resolves whether the event came. */
function waitForEvent(url, headers, type, waitMs, connected = () => {}) {
  return new Promise((resolve) => {
    let done = false;
    let req = null;
    const end = (v) => { if (done) return; done = true; clearTimeout(t); try { if (req) req.destroy(); } catch (_) { /* gone */ } resolve(v); };
    const t = setTimeout(() => end(false), waitMs);
    if (t.unref) t.unref();
    try {
      req = http.get(url, { headers: { ...headers, accept: 'text/event-stream' } }, (res) => {
        if (res.statusCode !== 200) { res.resume(); end(false); return; }
        try { Promise.resolve(connected()).catch(() => {}); } catch (_) { /* the wait ends on its own */ }
        res.setEncoding('utf8');
        let buf = '';
        res.on('data', (d) => {
          buf += d;
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const data = buf.slice(0, i).split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).join('');
            buf = buf.slice(i + 2);
            let v = null;
            try { v = JSON.parse(data); } catch (_) { v = null; }
            if (v && v.type === type) { end(true); return; }
          }
        });
        res.on('end', () => end(false));
        res.on('error', () => end(false));
      });
      req.on('error', () => end(false));
    } catch (_) { end(false); }
  });
}

/* Stops the server: its standard input closes, which ends it, then SIGTERM, then SIGKILL, for one that does not read
   it. Resolves once it has exited, or EXIT_WAIT_MS after the SIGKILL. */
function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode) return Promise.resolve();
  return new Promise((resolve) => {
    const timers = [];
    const later = (ms, f) => { const t = setTimeout(f, ms); if (t.unref) t.unref(); timers.push(t); };
    child.once('exit', () => { timers.forEach(clearTimeout); resolve(); });
    try { child.stdin.end(); } catch (_) { /* closed */ }
    later(3000, () => { try { child.kill('SIGTERM'); } catch (_) { /* gone */ } });
    later(6000, () => { try { child.kill('SIGKILL'); } catch (_) { /* gone */ } later(EXIT_WAIT_MS, resolve); });
  });
}

async function open(opts = {}) {
  try { return await openOnce(opts); } catch (e) {
    if (!e || e.code !== 'exitedEarly') throw e;
    await new Promise((r) => setTimeout(r, opts.retryMs === undefined ? RETRY_MS : opts.retryMs));
    return openOnce(opts);
  }
}

async function openOnce({ bin, env = process.env, cwd, spawn = childProcess.spawn, request = httpRequest, listenMs = LISTEN_MS, startedWaitMs = STARTED_WAIT_MS } = {}) {
  const password = crypto.randomBytes(24).toString('base64url');
  const child = spawn(bin, ['serve', '--stdio', '--hostname', '127.0.0.1', '--port', '0'], {
    cwd, env: { ...env, OPENCODE_SERVER_PASSWORD: password }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
  });
  let tail = '';
  if (child.stderr) { child.stderr.setEncoding('utf8'); child.stderr.on('data', (d) => { tail = (tail + d).slice(-2000); }); }
  const url = await new Promise((resolve, reject) => {
    let out = '';
    let t = null;
    let done = false;
    const onExit = (code) => fail(`OpenCode's private server exited (${code})`, 'exitedEarly');
    const onError = (e) => fail(`OpenCode could not be started (${e.message})`, 'notStarted');
    const fail = (why, code = 'notStarted') => {
      if (done) return;
      done = true;
      clearTimeout(t);
      stop(child);
      const said = (tail.trim() || out.trim()).slice(-300);
      reject(Object.assign(new Error(`${why}${said ? `: ${said}` : ''}`), { code }));
    };
    t = setTimeout(() => fail('OpenCode\'s private server did not start'), listenMs);
    child.once('error', onError);
    child.once('exit', onExit);
    child.stdout.setEncoding('utf8');
    const onData = (d) => {
      out = (out + d).slice(-65536);
      for (const line of out.split('\n')) {
        let v = null;
        try { v = JSON.parse(line.trim()); } catch (_) { v = null; }
        if (v && typeof v.url === 'string' && URL_RE.test(v.url.replace(/\/+$/, ''))) {
          done = true;
          clearTimeout(t);
          child.removeListener('exit', onExit);
          /* What it prints after its address is read and dropped. */
          child.stdout.removeListener('data', onData);
          child.stdout.resume();
          resolve(v.url.replace(/\/+$/, ''));
          return;
        }
      }
    };
    child.stdout.on('data', onData);
  });
  const headers = { authorization: `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}` };
  const call = async (method, apiPath) => {
    const r = await request(`${url}${apiPath}`, { method, headers });
    if (!r || r.status < 200 || r.status >= 300) {
      let why = '';
      try { const v = JSON.parse(r.body); why = v && (v.message || (v.data && v.data.message)) ? String(v.message || v.data.message) : ''; } catch (_) { /* not JSON */ }
      throw new Error(`OpenCode answered ${r ? r.status : 'nothing'} to ${method} ${apiPath.split('?')[0]}${why ? `: ${why}` : ''}`);
    }
    return r.body ? JSON.parse(r.body) : null;
  };
  return {
    url,
    get: (apiPath) => call('GET', apiPath),
    del: (apiPath) => call('DELETE', apiPath),
    /* Whether the plugins of folder `dir` started within the wait: call it before anything else names the folder. */
    started: (dir) => waitForEvent(`${url}/api/event?${location(dir)}`, headers, 'plugin.updated', startedWaitMs,
      () => call('GET', `/api/location?${location(dir)}`)),
    close: () => stop(child),
  };
}

async function withServer(opts, fn) {
  const s = await open(opts);
  try { return await fn(s); } finally { await s.close(); }
}

module.exports = { open, withServer, location, httpRequest, waitForEvent, STARTED_WAIT_MS, RETRY_MS };
