// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine and the home folder's trust record (src/engines/claude/trust.js): a record of the home folder
 * counts, as `claude workspace-trust --json` 2.1.346 counts it, and a conversation there then starts with all the
 * setting sources; a record of a folder above it does not. And the session list (index.js listSessions) with a
 * conversation whose program runs before it has had any message: no row, as it has no time. Against a stand-in
 * program in this process, with made-up folders and messages.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

/* A spawn whose program answers initialize and each message with a short turn; each start's args, env and initialize
   requests are kept. */
function scripted() {
  const starts = [];
  const spawn = (command, args, o = {}) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 63000 + starts.length;
    const start = { args, env: o.env || {}, inits: [], exited: false };
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (m.type === 'control_request') {
          if (m.request.subtype === 'initialize') start.inits.push(m.request);
          const r = m.request.subtype === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' }
            : m.request.subtype === 'get_settings' ? { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} } : {};
          out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: r } });
        } else if (m.type === 'user') {
          out({ type: 'system', subtype: 'init', session_id: m.session_id, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd: o.cwd });
          out({ type: 'user', message: m.message, session_id: m.session_id, uuid: m.uuid, isReplay: true });
          out({ type: 'assistant', message: { id: `msg-${m.uuid}`, model: 'claude-fake-1', role: 'assistant', content: [{ type: 'text', text: 'ok' }] }, parent_tool_use_id: null, session_id: m.session_id });
          out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: m.session_id });
        }
      }
    });
    const exit = (code, sig) => { if (start.exited) return; start.exited = true; c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', code, sig)); };
    c.stdin.on('finish', () => exit(0, null));
    c.kill = () => exit(null, 'SIGTERM');
    starts.push(start);
    return c;
  };
  return { spawn, starts };
}

module.exports = async ({ eq, note, tmp, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const T = require(path.join(C, 'trust.js'));
  const { createEngine } = require(path.join(C, 'index.js'));
  const record = (file, keys) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ projects: Object.fromEntries(keys.map(([k, v]) => [k, { hasTrustDialogAccepted: v }])) }));
  };
  const sourcesOf = (st) => st.args.filter((x) => x.startsWith('--setting-sources')).join(' ');
  const make = (name, home) => {
    const config = tmp(`home-trust-config-${name}`);
    const fake = scripted();
    const engine = createEngine({ env: { PATH: '/nowhere', HOME: home, CLAUDE_CONFIG_DIR: config }, storageDir: tmp(`home-trust-store-${name}`), log: () => {}, spawn: fake.spawn,
      channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }] });
    return { engine, fake, config, file: path.join(config, '.claude.json') };
  };

  /* To Claude Code a .git of any kind above the check's folders makes them all one repository, keyed at its root. */
  const above = T.repositoryRoot(fs.realpathSync(tmp('home-trust-above')));
  if (above) note(`the home folder's trust record: ${above} has a .git, so to Claude Code every folder of this check is in a repository`);
  else {
    /* ---------- the report ---------- */
    {
      const home = fs.realpathSync(tmp('home-trust-home'));
      const env = { HOME: home };
      const file = path.join(home, '.claude.json');
      const report = () => { const t = T.folderTrust(home, { env }); return [t.trusted, t.home, t.key]; };
      eq(report(), [false, true, home], 'a home folder without a record is not trusted');
      record(file, [[home, true]]);
      eq(report(), [true, true, home], 'a home folder with a record is trusted, as Claude Code\'s workspace-trust reports it');
      record(file, [[home, false]]);
      eq(report()[0], false, 'a record that says false does not trust it');
      const parent = fs.realpathSync(tmp('home-trust-parent'));
      const inner = path.join(parent, 'home');
      fs.mkdirSync(inner);
      record(path.join(inner, '.claude.json'), [[parent, true]]);
      const t = T.folderTrust(inner, { env: { HOME: inner } });
      eq([t.trusted, t.home, t.key], [false, true, inner], 'a record of the folder above the home folder does not trust the home folder');
      const repoHome = fs.realpathSync(tmp('home-trust-repo-home'));
      fs.mkdirSync(path.join(repoHome, '.git'));
      fs.mkdirSync(path.join(repoHome, 'sub'));
      record(path.join(repoHome, '.claude.json'), [[repoHome, true]]);
      const s = T.folderTrust(path.join(repoHome, 'sub'), { env: { HOME: repoHome } });
      eq([s.trusted, s.home, s.root, s.key], [true, true, repoHome, repoHome], 'a home folder that is a repository: its record trusts the folders in it');
    }

    /* ---------- the engine and the program it starts ---------- */
    {
      const home = fs.realpathSync(tmp('home-trust-engine-home'));
      const g = make('recorded', home);
      record(g.file, [[home, true]]);
      const before = fs.readFileSync(g.file, 'utf8');
      const reported = await g.engine.folderTrust(home);
      const c = await g.engine.createSession(home, {});
      await c.send('in the home folder');
      const s = g.fake.starts[0];
      eq([reported.trusted, reported.accepted, reported.home, sourcesOf(s), T.IGNORE_VAR in s.env, 'workspaceTrust' in (s.inits[0] || {})],
        [true, false, true, '--setting-sources=user,project,local', false, false],
        'a home folder Claude Code records is reported trusted, not accepted, and its program reads all the settings without being told to ignore the record');
      const marked = await c.trustFolder();
      eq([marked.written, marked.reason, marked.trusted, marked.accepted, fs.readFileSync(g.file, 'utf8') === before], [false, 'home', true, false, true],
        'trusting a recorded home folder writes nothing, and the record still decides');
      c.dispose(); await g.engine.dispose();

      const parent = fs.realpathSync(tmp('home-trust-engine-parent'));
      const inner = path.join(parent, 'home');
      fs.mkdirSync(inner);
      const p = make('parent', inner);
      record(p.file, [[parent, true]]);
      const cp = await p.engine.createSession(inner, {});
      await cp.send('below a trusted folder');
      const sp = p.fake.starts[0];
      eq([(await cp.folderTrust()).trusted, sourcesOf(sp), sp.env[T.IGNORE_VAR]], [false, '--setting-sources=user', 'on'],
        'a home folder whose parent alone is recorded is not trusted, and its program reads the user\'s settings alone');
      cp.dispose(); await p.engine.dispose();
    }
  }

  /* ---------- the session list and a conversation with no message ---------- */
  {
    const cwd = fs.realpathSync(tmp('home-trust-list-cwd'));
    const g = make('list', fs.realpathSync(tmp('home-trust-list-home')));
    const c = await g.engine.createSession(cwd, {});
    await c.start();
    const ids = async (opts) => (await g.engine.listSessions(opts)).map((r) => r.id);
    eq([c.running(), (await ids({ folders: [cwd] })).includes(c.id), (await ids()).includes(c.id)], [true, false, false],
      'a conversation whose program runs before any message has no row, in a folder\'s list or the list of all');
    const sentAt = Date.now();
    await c.send('first message');
    const row = (await g.engine.listSessions({ folders: [cwd] })).find((r) => r.id === c.id) || {};
    eq([!!row.id, row.createdAt >= sentAt, row.lastActiveAt >= row.createdAt], [true, true, true],
      'once a message is sent, its row has the time it was sent');
    c.dispose(); await g.engine.dispose();
  }
};
