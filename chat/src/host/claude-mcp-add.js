// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Add server in a Claude Code page's MCP servers dialog, as Claude Code's panel adds one: `claude mcp add` with the
 * program, arguments and environment of the conversation's channel, in its folder, which writes the server to Claude
 * Code's own settings for the scope picked. The session that runs has it only once it starts again; the panel says so.
 *
 * add({ name, scope, config, cwd, channel }) resolves to { name, scope } once the program added it, and rejects with
 * the program's words, the values of the server's environment variables and headers left out of them. `config` is
 * { transport: 'stdio', command, args, env } or { transport: 'http' | 'sse', url, headers }, `env` lines KEY=value and
 * `headers` lines "Name: value", as the dialog's form reads them (media/claude-extras.js mcpAddOf).
 *
 *   engines()   the engines (src/engines/index.js engines()): { id, channels(), program() }
 *   log(line)   optional
 *   run(command, args, { env, cwd, timeout })   optional, for checks: Promise of { code, stdout, stderr, timedOut }
 */
const cp = require('child_process');
const { pick, launchOf } = require('../../../src/engines/channels');
const { cleanEnv } = require('../../../src/engines/claude/launch');

const SCOPES = Object.freeze(['local', 'user', 'project']);
const TRANSPORTS = Object.freeze(['stdio', 'http', 'sse']);
/* How long the program may take to add a server. */
const ADD_MS = 60000;
const MAX = 4000;
const NAME = /^[A-Za-z0-9_-]{1,200}$/;
const refused = (message) => Object.assign(new Error(message), { code: 'invalid' });
const lines = (v, max = 100) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').map((x) => x.trim()).filter(Boolean).slice(0, max).map((x) => x.slice(0, MAX)) : []);

/* The server as it may be added, its parts checked as the panel's form checks them: throws the words for the first
   part that is not right. */
function serverOf({ name, scope, config } = {}) {
  const n = typeof name === 'string' ? name.trim() : '';
  if (!n) throw refused('Server name is required.');
  if (!NAME.test(n)) throw refused(`Invalid name ${n.slice(0, 200)}. Names can only contain letters, numbers, hyphens, and underscores.`);
  if (!SCOPES.includes(scope)) throw refused('Not a scope Claude Code adds a server to.');
  const c = config && typeof config === 'object' ? config : {};
  if (!TRANSPORTS.includes(c.transport)) throw refused('Not a transport Claude Code adds a server with.');
  if (c.transport === 'stdio') {
    const command = typeof c.command === 'string' ? c.command.trim().slice(0, MAX) : '';
    if (!command) throw refused('Command is required.');
    const env = lines(c.env);
    if (env.some((x) => x.indexOf('=') <= 0)) throw refused('Environment variables must be KEY=value.');
    return { name: n, scope, config: { transport: 'stdio', command, args: Array.isArray(c.args) ? c.args.filter((x) => typeof x === 'string').slice(0, 200).map((x) => x.slice(0, MAX)) : [], env } };
  }
  const url = typeof c.url === 'string' ? c.url.trim().slice(0, MAX) : '';
  if (!url) throw refused('URL is required.');
  const headers = lines(c.headers);
  if (headers.some((x) => x.indexOf(':') <= 0)) throw refused('Headers must be "Header-Name: value".');
  return { name: n, scope, config: { transport: c.transport, url, headers } };
}

/* The command line's arguments, as Claude Code's panel builds them. */
function argsOf({ name, scope, config }) {
  const out = ['mcp', 'add', '--scope', scope, '--transport', config.transport];
  if (config.transport === 'stdio') {
    for (const e of config.env) out.push('--env', e);
    out.push('--', name, config.command, ...config.args);
  } else {
    for (const h of config.headers) out.push('--header', h);
    out.push('--', name, config.url);
  }
  return out;
}

/* The command line for the log: the names of the variables and headers without their values, and nothing after the
   server's name. */
function logLine(args) {
  const out = [];
  let i = 0;
  while (i < args.length && args[i] !== '--') {
    const a = args[i];
    if (a === '--env' || a === '--header') {
      const v = String(args[i + 1] || '');
      const at = v.indexOf(a === '--env' ? '=' : ':');
      out.push(a, a === '--env' ? `${at > 0 ? v.slice(0, at) : ''}=<redacted>` : `${at > 0 ? v.slice(0, at) : ''}: <redacted>`);
      i += 2;
      continue;
    }
    out.push(a);
    i += 1;
  }
  if (args[i] === '--') out.push('--', String(args[i + 1] || ''), ...(i + 2 < args.length ? ['…'] : []));
  return `claude ${out.join(' ')}`;
}

/* The values a message about the server must not show: those of its environment variables and headers, its URL, its
   command and its arguments, each long enough to tell. */
function secretsOf({ config }) {
  const out = [];
  const valueOf = (x, sep) => { const at = x.indexOf(sep); return at >= 0 ? x.slice(at + 1).trim() : ''; };
  if (config.transport === 'stdio') {
    for (const e of config.env) { const v = valueOf(e, '='); if (v.length >= 4) out.push(v); }
    for (const a of [config.command, ...config.args]) if (a.length >= 6) out.push(a);
  } else {
    for (const h of config.headers) { const v = valueOf(h, ':'); if (v.length >= 4) out.push(v); }
    if (config.url.length >= 4) out.push(config.url);
  }
  return out.sort((a, b) => b.length - a.length);
}
const redact = (text, secrets) => secrets.reduce((t, s) => t.split(s).join('<redacted>'), String(text || ''));

function runOnce(command, args, { env, cwd, timeout }) {
  return new Promise((resolve) => {
    let child;
    try {
      child = cp.execFile(command, args, { env, cwd, timeout, maxBuffer: 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
        const code = err ? (typeof err.code === 'number' ? err.code : -1) : 0;
        resolve({ code, stdout: String(stdout || ''), stderr: String(stderr || '') || (err && typeof err.code !== 'number' ? String(err.message || err) : ''), timedOut: !!(err && err.killed) });
      });
    } catch (e) { resolve({ code: -1, stdout: '', stderr: String((e && e.message) || e), timedOut: false }); return; }
    if (child.stdin) child.stdin.end('');
  });
}

function createMcpAdd({ engines, log = () => {}, run = runOnce, env = process.env }) {
  return {
    async add(o = {}) {
      const server = serverOf(o);
      const e = (engines() || []).find((x) => x && x.id === 'claude');
      if (!e) throw Object.assign(new Error('Claude Code is not available here.'), { code: 'unavailable' });
      const channels = e.channels() || [];
      const ch = channels.length ? pick(channels, typeof o.channel === 'string' ? o.channel : '') : null;
      const args = argsOf(server);
      const l = ch ? launchOf(ch, { program: await e.program(), args, baseEnv: cleanEnv(env) }) : null;
      if (!l) throw Object.assign(new Error('Claude Code was not found. Set the program of the channel in the settings.'), { code: 'unavailable' });
      const out = await run(l.command, l.args, { env: l.env, cwd: typeof o.cwd === 'string' && o.cwd ? o.cwd : undefined, timeout: ADD_MS });
      if (out.code === 0) {
        log(`${logLine(args)}: added`);
        return { name: server.name, scope: server.scope };
      }
      const why = out.timedOut ? `Claude Code timed out after ${ADD_MS / 1000}s` : out.code > 0 ? `Claude Code exited with code ${out.code}` : 'Claude Code could not be started';
      log(`${logLine(args)} failed: ${why}`);
      const said = redact(String(out.stderr || '').trim().replace(/^Error:\s*/, ''), secretsOf(server)).slice(0, MAX);
      throw Object.assign(new Error(said || why), { code: 'failed' });
    },
  };
}

module.exports = { createMcpAdd, serverOf, argsOf, logLine, secretsOf, SCOPES, TRANSPORTS, ADD_MS };
