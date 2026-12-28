// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine in the conversation host (src/agent-host/): a host in this process with the engine and its
 * programs in runners, and windows that reach it through remote.js, against the stand-in program of
 * 96b-engine-claude.js. A conversation started, answered, asked for permission, read for its information box, its
 * Account & usage and whether it runs unasked; let go, closed by the host once idle, and opened again in another
 * window, its program resuming it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, ok, bad, note, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { projectName } = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const until = async (f, ms = 10000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  eq(remote.HOST_ENGINES.includes('claude'), true, 'the Claude Code engine is one of those that run in the host');
  const fake = path.join(tmp('host-claude-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const startsLog = path.join(tmp('host-claude-log'), 'starts.jsonl');
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CLAUDE_LOG: startsLog, FAKE_CHANNEL: 'Fake' } };
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('host-claude-config') };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const cwd = tmp('host-claude-cwd');
  const base = tmp('host-claude');
  const d = dirs(base);
  const logs = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => logs.push(l) });
  const host = createHost({ d, version: 't', log: (l) => logs.push(l), runners, idleConversationMs: 300, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: tmp('host-claude-store'), spawn: runners.spawn, log: () => {} } } }) });
  eq(await host.listen(), { listening: true }, 'the host listens');
  const window = () => remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [chan], storageDir: base } } });
  const starts = () => (fs.existsSync(startsLog) ? fs.readFileSync(startsLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => r.args) : []);
  const parentOf = (pid) => { try { return Number((fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(/^PPid:\s*(\d+)/m) || [])[1]) || 0; } catch (_) { return -1; } };

  const w1 = window();
  const w2 = window();
  try {
    const c = await w1.createSession(cwd, {});
    await c.history();
    const seen = [];
    c.on((ev) => seen.push(ev));
    const end = await c.send('hello');
    await until(() => seen.some((e) => e.type === 'turnEnd'));
    eq([c.engine, end && end.reason, seen.filter((e) => e.type === 'text').map((e) => e.delta).join('')], ['claude', 'endTurn', 'echo: hello'],
      'a Claude Code conversation through the host: the message starts a turn and the reply streams back');
    const pid = (starts()[0] || {}).pid;
    const parent = process.platform === 'linux' ? parentOf(pid) : 0;
    if (process.platform === 'linux') eq([!!pid, parent > 0 && parent !== process.pid], [true, true], "the program's parent is a runner, not the host");
    await until(() => c.runsUnasked() === false, 3000);
    eq(c.runsUnasked(), false, 'whether it runs unasked reaches the window: not in the default permission mode');
    const rows = await c.info();
    eq([rows.map((r) => r.label), /^pid \d+$/.test((rows[2] || {}).value || '')], [['Program', 'Version', 'Process', 'Transcripts', 'On disk'], true],
      "the rows of its information box come from the engine in the host, with the pid of its program in its runner");
    eq(c.title, 'hello', 'until Claude Code names it, the conversation is named by its first message, in the window too');
    eq([w1.canForkBefore(c.id), w1.canRewind(c.id)], [true, true], 'the host tells the window that a Claude Code conversation can be copied from before a message and rewound');
    const renamed = await w1.renameSession(c.id, 'Renamed in the host').then(() => '', (e) => e.message);
    eq(renamed, '', 'it can be renamed while its program runs: the engine knows that program as its own');
    const view = w1.engine('claude');
    let heard = 0;
    const sub = view.onDidChangeAccountInfo(() => { heard++; });
    view.accountInfo(c.id);
    await until(() => heard > 0 && view.accountInfo(c.id), 5000);
    const account = JSON.stringify(view.accountInfo(c.id) || null);
    eq([heard > 0, account.includes('Sign-in'), account.includes('Estimated cost')], [true, true, true], "the engine's part of Account & usage reaches the window, and a change is heard");
    sub.dispose();
    const kept = await view.keepFromCleanup([c.id], { folders: [cwd] }).catch((e) => ({ error: e.message }));
    eq([typeof kept.moved, typeof kept.errors], ['number', 'number'], "a window's pass keeping the list's conversations from the transcript cleanup reaches the engine in the host");

    const n = seen.length;
    const asked = c.send('tool: echo hi');
    const permission = await until(() => seen.slice(n).find((e) => e.type === 'permission'));
    if (permission) eq(c.respondPermission(permission.requestId, 'allowOnce'), true, 'a permission request comes through the host and is answered');
    else bad('no permission request came through the host');
    const end2 = await asked;
    eq(end2 && end2.reason, 'endTurn', 'and the turn ends');

    /* A Deny with words, a call moved to the background and the context window's use, all through the host. */
    {
      const m = seen.length;
      const denied = c.send('tool: echo hi');
      const ask = await until(() => seen.slice(m).find((e) => e.type === 'permission'));
      if (ask) c.respondPermission(ask.requestId, 'deny', { message: 'Use yarn test instead.' });
      const endDeny = await denied;
      const result = seen.slice(m).find((e) => e.type === 'toolResult');
      eq([endDeny && endDeny.reason, !!(result && /Use yarn test instead\./.test(result.content))], ['endTurn', true],
        'a Deny with words reaches the program through the host: the agent reads them and the turn goes on');
      const k = seen.length;
      const fg = c.send('fg');
      const shown = await until(() => seen.slice(k).find((e) => e.type === 'foreground'));
      const moved = shown ? await c.runInBackground(shown.toolId) : 'no foreground event';
      await fg;
      eq(moved, 'moved', 'a call running in the foreground is moved to the background through the host');
      const usage = await c.contextUsage({ estimate: true });
      eq(!!(usage && Array.isArray(usage.categories) && usage.categories.length), true, "the context window's use by category comes through the host");
      const j = seen.length;
      const keep = c.send('fgkeep');
      const shown2 = await until(() => seen.slice(j).find((e) => e.type === 'foreground'));
      if (shown2) await c.runInBackground(shown2.toolId);
      await keep;
      const left = await until(() => seen.slice(j).find((e) => e.type === 'background' && e.status === 'running'));
      const stopped = left && typeof c.stopBackground === 'function' ? await c.stopBackground(left.id) : null;
      const ended = await until(() => seen.slice(j).find((e) => e.type === 'background' && e.status === 'done'));
      eq([!!stopped && stopped.ok, !!ended], [true, true], 'what the conversation left running stops through the host, and its end reaches the window');
    }

    c.dispose();
    const closed = await until(() => !host.records.has(`claude:${c.id}`), 5000);
    eq(!!closed, true, 'let go by its window and with nothing pending, the host closes it after the idle time');
    /* The stand-in keeps no transcript; one is written as Claude Code's would be, which the conversation opened again
       is found by and resumes. */
    const proj = path.join(env.CLAUDE_CONFIG_DIR, 'projects', projectName(fs.realpathSync(cwd)));
    fs.mkdirSync(proj, { recursive: true });
    fs.writeFileSync(path.join(proj, `${c.id}.jsonl`), `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'hello' }] },
      uuid: `${c.id.slice(0, 24)}000000000001`, parentUuid: null, timestamp: new Date().toISOString(), cwd, sessionId: c.id })}\n`);
    const c2 = await w2.session(c.id);
    const h2 = await c2.history();
    eq(h2.filter((e) => e.type === 'userMessage').length, 1, 'another window opens it again after the host closed it, from its transcript');
    const seen2 = [];
    c2.on((ev) => seen2.push(ev));
    const end3 = await c2.send('again');
    await until(() => seen2.some((e) => e.type === 'turnEnd'));
    const last = starts().pop() || { args: [] };
    eq([end3 && end3.reason, seen2.filter((e) => e.type === 'text').map((e) => e.delta).join(''), last.args[last.args.indexOf('--resume') + 1] === c.id],
      ['endTurn', 'echo: again', true], 'and it goes on, its program resuming the conversation');
    c2.dispose();
  } catch (e) {
    bad(`the Claude Code engine in the host: ${(e && e.stack) || e}; host log: ${logs.slice(-8).join(' | ').slice(0, 1500)}`);
  } finally {
    await w1.dispose();
    await w2.dispose();
    host.close({});
    await wait(300);
  }
  ok('the host and its runners stopped');

  /* The program behind a launcher (a wrapper script's claude), as Claude Code records it in its sessions folder: once the
     tab lets the conversation go and its program stays in the host, it is still Agent Tower's own, so the list does not
     show it as open elsewhere, and opening it again or renaming it is not refused. */
  {
    const config = tmp('host-claude-wrapped-config');
    const wrapper = path.join(tmp('host-claude-wrapper'), 'claude-wrapper.js');
    fs.writeFileSync(wrapper, `'use strict';
const cp = require('child_process');
const child = cp.spawn(process.execPath, [${JSON.stringify(fake)}, ...process.argv.slice(2)], { stdio: 'inherit' });
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => child.kill(sig));
child.on('exit', (code) => process.exit(code === null ? 1 : code));
`);
    const wrapped = { name: 'Fake', program: process.execPath, args: [wrapper], env: { FAKE_CHANNEL: 'Fake', FAKE_SESSIONS_DIR: path.join(config, 'sessions') } };
    const env2 = { ...env, CLAUDE_CONFIG_DIR: config };
    const base2 = tmp('host-claude-wrapped');
    const d2 = dirs(base2);
    const runners2 = createRunners({ d: d2, node: process.execPath, log: () => {} });
    const host2 = createHost({ d: d2, version: 't', log: () => {}, runners: runners2, idleConversationMs: 600000, idleHostMs: 60000,
      makeBackend: () => createRouter({ engines: { claude: { channels: () => [wrapped], env: env2, storageDir: tmp('host-claude-wrapped-store'), spawn: runners2.spawn, log: () => {} } } }) });
    await host2.listen();
    const w = remote.createBackend({ dirs: d2, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [wrapped], storageDir: base2 } } });
    try {
      const c = await w.createSession(cwd, {});
      await c.history();
      await c.send('hello');
      const recorded = await until(() => fs.existsSync(path.join(config, 'sessions')) && fs.readdirSync(path.join(config, 'sessions')).length > 0, 5000);
      c.dispose();
      await wait(300);
      const renamed = await w.renameSession(c.id, 'Renamed with its tab closed').then(() => '', (e) => e.message);
      const again = await w.session(c.id).then((x) => x.id, (e) => e.message);
      const row = (await w.listSessions({ folders: [cwd] })).find((r) => r.id === c.id);
      eq([!!recorded, renamed, again, row ? (row.elsewhere || []).length : 'no row'], [true, '', c.id, 0],
        'with its tab closed and its program, a launcher\'s child, still in the host, the conversation is not open elsewhere: it opens again and is renamed');
    } catch (e) {
      bad(`a launcher's program in the host: ${(e && e.stack) || e}`);
    } finally {
      await w.dispose();
      host2.close({});
      await wait(300);
    }
  }
};
