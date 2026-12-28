// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code conversations the conversation host closes are no longer kept by its engine
 * (src/engines/claude/index.js release()): a host in this process with the engine, and a window that reaches it
 * through remote.js, against the stand-in program of 96b-engine-claude.js. A window opens two conversations from
 * their transcripts and gives each a message, and starts a third it gives none; once the window lets them go the host
 * closes the third at once and the other two once idle, their programs stopped. The engine then keeps none of them, nor
 * their followers, nor their objects in Account & usage; once the transcripts are gone the window's listings do not
 * look for them; and the window opens one again as a new conversation. Ids are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, ok, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const claude = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { projectName } = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const until = async (f, ms = 10000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const fake = path.join(tmp('host-let-go-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
  const config = tmp('host-let-go-config');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const cwd = fs.realpathSync(tmp('host-let-go-cwd'));
  const projects = path.join(config, 'projects');
  const proj = path.join(projects, projectName(cwd));
  const OTHERS = 10;
  for (let i = 0; i < OTHERS; i++) fs.mkdirSync(path.join(projects, `-elsewhere-${i}`), { recursive: true });
  fs.mkdirSync(proj, { recursive: true });
  const ID = (n) => `${String(n).padStart(8, '0')}-6d6d-4e4e-8f8f-${String(n).padStart(12, '0')}`;
  const fileOf = (id) => path.join(proj, `${id}.jsonl`);
  const transcript = (id) => fs.writeFileSync(fileOf(id), [
    JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'hello' }] }, uuid: `${id.slice(0, 24)}000000000001`, parentUuid: null, timestamp: new Date().toISOString(), cwd, sessionId: id }),
    JSON.stringify({ type: 'assistant', message: { model: 'claude-fake-1', role: 'assistant', content: [{ type: 'text', text: 'echo: hello' }] }, uuid: `${id.slice(0, 24)}000000000002`, parentUuid: `${id.slice(0, 24)}000000000001`,
      timestamp: new Date().toISOString(), cwd, sessionId: id }),
  ].join('\n') + '\n');

  const base = tmp('host-let-go');
  const d = dirs(base);
  const logs = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => logs.push(l) });
  let engine = null;
  const host = createHost({ d, version: 't', log: (l) => logs.push(l), runners, idleConversationMs: 300, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: tmp('host-let-go-store'), spawn: runners.spawn, log: (l) => logs.push(l) } },
      loadEngine: () => ({ createEngine: (ctx) => { engine = claude.createEngine(ctx); return engine; } }) }) });
  await host.listen();
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [chan], storageDir: base } } });
  const ids = [ID(1), ID(2)];
  const keptOf = (id) => { const k = engine.kept(); return [k.open.includes(id), k.followers.includes(id), k.account.includes(id)]; };
  try {
    for (const id of ids) transcript(id);
    const convs = [];
    for (const id of ids) {
      const c = await w.session(id);
      await c.history();
      const seen = [];
      c.on((ev) => seen.push(ev));
      await c.send('hello');
      await until(() => seen.some((e) => e.type === 'turnEnd'));
      convs.push(c);
    }
    const fresh = await w.createSession(cwd, {});
    await fresh.history();
    convs.push(fresh);
    ids.push(fresh.id);
    await w.listSessions({ folders: [cwd] });
    const before = ids.map(keptOf);
    const running = ids.slice(0, 2).map((id) => !!host.records.get(`claude:${id}`) && host.records.get(`claude:${id}`).conv.running());
    eq([before, running], [ids.map(() => [true, true, true]), [true, true]], 'the engine in the host keeps each conversation a window opened, and those given a message run their programs');

    for (const c of convs) c.dispose();
    const closed = await until(() => ids.every((id) => !host.records.has(`claude:${id}`)), 8000);
    const released = await until(() => ids.every((id) => !keptOf(id).some(Boolean)), 8000);
    eq([!!closed, ids.map(keptOf)], [true, ids.map(() => [false, false, false])],
      'once the window lets them go, the host closes them, and the engine keeps none of them, nor their followers, nor their objects in Account & usage');
    if (!released) bad(`still kept: ${JSON.stringify(engine.kept())}`);

    for (const id of ids.slice(0, 2)) fs.unlinkSync(fileOf(id));
    let looked = 0;
    const { statSync } = fs;
    /* In the project folders of other folders, which only a look for a transcript its own folder's does not hold reads. */
    fs.statSync = function (p, ...rest) {
      const s = String(p);
      if (s.startsWith(projects) && path.basename(path.dirname(s)).startsWith('-elsewhere-') && ids.some((id) => s.endsWith(`${id}.jsonl`))) looked++;
      return statSync.call(fs, p, ...rest);
    };
    try { for (let i = 0; i < 3; i++) await w.listSessions({ folders: [cwd] }); } finally { fs.statSync = statSync; }
    eq(looked, 0, 'once their transcripts are gone, the window\'s listings do not look for them');

    transcript(ids[0]);
    const again = await w.session(ids[0]);
    const shown = await again.history();
    eq([shown.filter((e) => e.type === 'userMessage').length, keptOf(ids[0])], [1, [true, true, true]], 'the window opens one of them again, as a new conversation the engine keeps');
    again.dispose();
  } catch (e) {
    bad(`the conversations the host closes: ${(e && e.stack) || e}; host log: ${logs.slice(-8).join(' | ').slice(0, 1500)}`);
  } finally {
    await w.dispose();
    host.close({});
    await wait(300);
  }
  ok('the host and its runners stopped');
};
