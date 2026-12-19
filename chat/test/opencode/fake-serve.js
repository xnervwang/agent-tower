// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A stand-in for `opencode serve --stdio` (2.4.1) for saved-data-engine.test.js: listens on 127.0.0.1 at a port of its
 * own, takes only Basic opencode:<OPENCODE_SERVER_PASSWORD>, prints {"url"} and exits when its standard input closes.
 * As 2.4.1 does, a folder's plugins start with the first request naming it other than its event stream, and only then
 * does skill.list give the folder's skills; the event stream then sends skill.updated and plugin.updated. Its data is
 * the JSON file FAKE_SERVE_DATA ({ projectID, rules, skills, config }); every request, its argv and the environment
 * variables it was given are appended to FAKE_SERVE_LOG as JSON lines.
 */
const fs = require('fs');
const http = require('http');

/* With FAKE_SERVE_FAIL_ONCE naming a file that is not there, it makes the file and exits as 2.2.3 did beside another
   server starting. */
if (process.env.FAKE_SERVE_FAIL_ONCE && !fs.existsSync(process.env.FAKE_SERVE_FAIL_ONCE)) {
  fs.writeFileSync(process.env.FAKE_SERVE_FAIL_ONCE, '');
  process.stderr.write('SQLiteError: database is locked\n');
  process.exit(1);
}
const logFile = process.env.FAKE_SERVE_LOG;
const log = (o) => { if (logFile) fs.appendFileSync(logFile, `${JSON.stringify(o)}\n`); };
const data = JSON.parse(fs.readFileSync(process.env.FAKE_SERVE_DATA, 'utf8'));
const password = process.env.OPENCODE_SERVER_PASSWORD || '';
log({ argv: process.argv.slice(2), env: { password: !!password, config: process.env.OPENCODE_CONFIG_CONTENT || '', file: process.env.OPENCODE_CONFIG || '', level: process.env.OPENCODE_LOG_LEVEL || '',
  autoupdate: process.env.OPENCODE_DISABLE_AUTOUPDATE || '', given: process.env.FAKE_GIVEN || '' } });
const started = new Set();
const streams = new Map();
const send = (dir, type) => { for (const res of streams.get(dir) || []) res.write(`data: ${JSON.stringify({ type })}\n\n`); };
const boot = (dir) => {
  if (!dir || started.has(dir)) return;
  started.add(`${dir}:booting`);
  setTimeout(() => { started.add(dir); send(dir, 'skill.updated'); send(dir, 'plugin.updated'); }, 150);
};
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const dir = u.searchParams.get('location[directory]') || '';
  log({ method: req.method, path: u.pathname, dir, query: Object.fromEntries(u.searchParams) });
  if (req.headers.authorization !== `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}`) { res.writeHead(401); res.end('{}'); return; }
  const json = (v) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
  if (u.pathname === '/api/event') {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ type: 'server.connected' })}\n\n`);
    if (!streams.has(dir)) streams.set(dir, []);
    streams.get(dir).push(res);
    return;
  }
  boot(dir);
  if (u.pathname === '/api/location') return json({ directory: dir, project: { id: data.projectID, directory: dir, canonical: dir } });
  if (u.pathname === '/api/permission/saved' && req.method === 'GET') return json({ data: data.rules.filter((r) => !u.searchParams.get('projectID') || r.projectID === u.searchParams.get('projectID')) });
  const m = /^\/api\/permission\/saved\/(.+)$/.exec(u.pathname);
  if (m && req.method === 'DELETE') { data.rules = data.rules.filter((r) => r.id !== decodeURIComponent(m[1])); fs.writeFileSync(process.env.FAKE_SERVE_DATA, JSON.stringify(data)); res.writeHead(204); res.end(); return; }
  if (u.pathname === '/api/skill') return json({ location: { directory: dir }, data: started.has(dir) ? data.skills : [] });
  if (u.pathname === '/api/config') return json(data.config);
  res.writeHead(404); res.end('{}');
});
server.listen(0, '127.0.0.1', () => {
  process.stdout.write(`${JSON.stringify({ url: `http://127.0.0.1:${server.address().port}` })}\n`);
});
process.stdin.on('end', () => { log({ stdin: 'closed' }); process.exit(0); });
process.stdin.resume();
