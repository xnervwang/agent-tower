// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's conversation list (src/engines/claude/index.js listSessions, sessions.js): `claude -p` runs
 * and `claude --bg` sessions listed as background rows beside the user's, without taking their places, and daemon
 * sessions not at all; the time the user last wrote, which messages from other conversations and notices leave alone,
 * in a transcript and in a conversation open here; a file in a project folder that cannot be read as a transcript; and
 * which process is the old one when two run copies of a transcript kept for different folders. Against the stand-in
 * program of 96b-engine-claude.js, with made-up ids, in a Claude Code folder of the check's own.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

module.exports = async ({ eq, tmp, wait, root }) => {
  const yes = (v, msg) => eq(!!v, true, msg);
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { createEngine, LIST_MAX } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { NOTICE_HEAD } = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const messageLine = require(path.join(root, 'src', 'message-line.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const ID = (n) => `${String(n).padStart(8, '0')}-6666-4777-8888-${String(n).padStart(12, '0')}`;
  const line = (o) => JSON.stringify(o) + '\n';
  const until = async (f, ms = 15000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const kids = [];
  const kid = () => { const k = childProcess.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore' }); kids.push(k); return k; };
  /* Records as Claude Code 2.1.346 writes them. `head` is what the first record carries: the entry point, a session kind,
     the prompt's origin. */
  const user = (id, uuid, text, at, cwd, head = {}) => line({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user',
    message: { role: 'user', content: text }, uuid, timestamp: at, origin: { kind: 'human' }, ...head });
  const reply = (id, uuid, parent, text, at, cwd, head = {}) => line({ parentUuid: parent, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli',
    type: 'assistant', message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text }], stop_reason: 'end_turn' }, uuid, timestamp: at, ...head });
  const write = (dir, id, at, cwd, head = {}, text = 'Hello') => {
    const file = path.join(dir, `${id}.jsonl`);
    fs.writeFileSync(file, user(id, `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000001`, text, at, cwd, head)
      + reply(id, `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000002`, `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000001`, 'Done.', at, cwd, head));
    const t = new Date(Date.parse(at));
    fs.utimesSync(file, t, t);
    return file;
  };
  const SDK = { entrypoint: 'sdk-cli', origin: undefined, turnOrigin: 'sdk' };
  const BG = { entrypoint: 'sdk-cli', sessionKind: 'bg' };
  const DAEMON = { sessionKind: 'daemon' };

  const fakeDir = tmp('list-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
  const setup = (name) => {
    const config = tmp(`list-config-${name}`);
    fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
    const cwd = tmp(`list-cwd-${name}`);
    const pdir = path.join(config, 'projects', S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const logged = [];
    const engine = createEngine({ env, storageDir: tmp(`list-storage-${name}`), channels: () => [chan], log: (l) => logged.push(l) });
    return { config, cwd, pdir, env, engine, logged };
  };
  const engines = [];

  try {
    /* ---------- background sessions are background rows ---------- */
    {
      const dir = tmp('list-kinds');
      const kinds = [['user', {}], ['p', SDK], ['bg', BG], ['daemon', DAEMON]].map(([n, head], i) => [n, S.listKindOf(write(dir, ID(i + 1), '2026-12-05T10:00:00.000Z', '/w', head))]);
      eq(kinds, [['user', 'user'], ['p', 'background'], ['bg', 'background'], ['daemon', '']],
        'a `claude -p` run and a `claude --bg` session are background rows, a daemon session is not listed, a session a person started is the user\'s');
    }
    {
      const t = setup('rows');
      engines.push(t.engine);
      const at = (m) => `2026-12-05T10:${String(m).padStart(2, '0')}:00.000Z`;
      write(t.pdir, ID(10), at(1), t.cwd, {}, 'Mine');
      write(t.pdir, ID(11), at(2), t.cwd, SDK, 'Reply with exactly: p-ok');
      write(t.pdir, ID(12), at(3), t.cwd, BG, 'Reply with exactly: bg-ok');
      write(t.pdir, ID(13), at(4), t.cwd, DAEMON, 'Daemon work');
      const rows = await t.engine.listSessions({ folders: [t.cwd] });
      eq(rows.map((r) => [r.id, r.kind || 'user']).sort(), [[ID(10), 'user'], [ID(11), 'background'], [ID(12), 'background']],
        'the folder\'s list has the user\'s conversation, the `claude -p` run and the `claude --bg` session marked background, and no daemon session');
      /* More background sessions than a list holds, all written after the user's conversation. */
      for (let i = 0; i < LIST_MAX + 5; i++) write(t.pdir, ID(1000 + i), `2026-12-05T11:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}.000Z`, t.cwd, SDK, `job ${i}`);
      const many = await t.engine.listSessions({ folders: [t.cwd] });
      eq([many.filter((r) => r.kind === 'background').length, many.some((r) => r.id === ID(10) && !r.kind)], [LIST_MAX + 5 + 2, true],
        'every background session of the folder is listed, even more of them than LIST_MAX (the cap of the list without folders), and none takes the place of one of the user\'s conversations');
      const anywhere = await t.engine.listSessions();
      eq(anywhere.some((r) => r.kind === 'background' || r.id === ID(11)), false, 'the list of every folder, which the conversation host\'s modules read, leaves background sessions out');
    }

    /* ---------- the time the user last wrote ---------- */
    {
      const peer = messageLine.compose({ title: 'Lead', sourceId: 'claude-code', sessionId: ID(99), text: 'Please look at the build.' });
      eq([S.byUser('Fix the tests'), S.byUser(peer), S.byUser(`${NOTICE_HEAD} the build ended.`), S.byUser('Supervisor notice from "Lead" (claude-code:x): done'),
        S.byUser('Handoff from "Worker": the rest'), S.byUser('<cross-session-message from="a">hi</cross-session-message>'), S.byUser('   ')],
      [true, false, false, false, false, false, false],
      'a message from another conversation, a notice, a hand-off and another session\'s envelope are not the user\'s words');
      const sup = require(path.join(root, 'src', 'supervisor-line.js')).firstLine({ title: 'Lead', key: ID(97) });
      yes(sup && S.byUser(`${sup}\nShip it`), 'a supervisor\'s message for the user counts as the user\'s');
      const dir = tmp('list-typed');
      const a = ID(20);
      const file = path.join(dir, `${a}.jsonl`);
      fs.writeFileSync(file, user(a, ID(201), peer, '2026-12-05T09:00:00.000Z', '/w')
        + reply(a, ID(202), ID(201), 'Looking.', '2026-12-05T09:00:05.000Z', '/w')
        + user(a, ID(203), 'Thanks, carry on', '2026-12-05T09:10:00.000Z', '/w')
        + reply(a, ID(204), ID(203), 'OK.', '2026-12-05T09:10:05.000Z', '/w')
        + user(a, ID(205), peer, '2026-12-05T09:30:00.000Z', '/w')
        + reply(a, ID(206), ID(205), 'On it.', '2026-12-05T09:30:05.000Z', '/w'));
      const s = S.summarize(file);
      eq([new Date(s.lastUserAt).toISOString(), new Date(s.lastActiveAt).toISOString(), s.title], ['2026-12-05T09:10:00.000Z', '2026-12-05T09:30:05.000Z', 'Please look at the build.'],
        'a message from another conversation moves the last activity but not the time the user last wrote, and a title from it is its words without the line naming the sender');
      fs.appendFileSync(file, line({ type: 'ai-title', aiTitle: 'Build check', sessionId: a }));
      const named = S.summarize(file);
      fs.appendFileSync(file, line({ type: 'custom-title', customTitle: 'My build', sessionId: a }));
      eq([s.titleFrom, named.title, named.titleFrom, S.summarize(file).title, S.summarize(file).titleFrom], ['prompt', 'Build check', 'ai', 'My build', 'custom'],
        'a summary says whether its title is the first prompt, the title Claude Code gave it, or a rename');
      eq([s.prompt, named.prompt, S.summarize(file).prompt], ['', 'Please look at the build.', 'Please look at the build.'],
        'and keeps the first prompt when the title is something else, for the history list\'s search');
    }
    {
      const t = setup('prompt');
      engines.push(t.engine);
      const renamed = ID(25), plain = ID(26);
      const file = write(t.pdir, renamed, '2026-12-05T11:00:00.000Z', t.cwd, {}, 'Check the quarterly budget numbers');
      fs.appendFileSync(file, line({ type: 'custom-title', customTitle: 'Budget', sessionId: renamed }));
      write(t.pdir, plain, '2026-12-05T11:05:00.000Z', t.cwd, {}, 'Fix the flaky test');
      const rows = await t.engine.listSessions({ folders: [t.cwd] });
      const by = Object.fromEntries(rows.map((r) => [r.id, r]));
      eq([by[renamed] && by[renamed].title, by[renamed] && by[renamed].prompt, by[plain] && by[plain].title, by[plain] && 'prompt' in by[plain]],
        ['Budget', 'Check the quarterly budget numbers', 'Fix the flaky test', false],
        'a renamed conversation\'s row carries its first prompt; a row whose title is its first prompt carries no separate prompt');
    }
    {
      const t = setup('live');
      engines.push(t.engine);
      const id = ID(30);
      write(t.pdir, id, '2026-12-05T10:00:00.000Z', t.cwd, {}, 'Start');
      const c = await t.engine.session(id, { cwd: t.cwd });
      const before = c.lastUserAt;
      eq(new Date(before).toISOString(), '2026-12-05T10:00:00.000Z', 'a conversation opened here starts from the transcript\'s last message the user wrote');
      await c.send(messageLine.compose({ title: 'Lead', sourceId: 'claude-code', sessionId: ID(98), text: 'Status?' }));
      await until(() => c.status === 'idle' && c.lastReplyAt > Date.parse('2026-12-05T10:00:00.000Z'), 20000);
      const row = async () => (await t.engine.listSessions({ folders: [t.cwd] })).find((r) => r.id === id);
      const afterPeer = await row();
      eq([c.lastUserAt, afterPeer.lastUserAt, c.lastActiveAt > before], [before, before, true],
        'a message another conversation sent through Agent Tower starts a turn without changing when the user last wrote');
      await c.send('My own words');
      await until(() => c.status === 'idle' && c.lastUserAt > before, 20000);
      yes(c.lastUserAt > before && (await row()).lastUserAt === c.lastUserAt, 'a message the user types here is the time the user last wrote');
      c.dispose();
    }

    /* ---------- a file that cannot be read as a transcript ---------- */
    if (process.platform !== 'win32') {
      const t = setup('fifo');
      engines.push(t.engine);
      write(t.pdir, ID(40), '2026-12-05T10:00:00.000Z', t.cwd, {}, 'Still listed');
      const pipe = path.join(t.pdir, `${ID(41)}.jsonl`);
      childProcess.execFileSync('mkfifo', [pipe]);
      const t0 = Date.now();
      const rows = await t.engine.listSessions({ folders: [t.cwd] });
      const again = await t.engine.listSessions();
      eq([rows.map((r) => r.id), again.map((r) => r.id), Date.now() - t0 < 5000], [[ID(40)], [ID(40)], true],
        'a named pipe with a transcript\'s name is left out at once, and the other conversations are listed');
      eq(t.logged.filter((l) => l.includes(pipe)).length, 1, 'the log names the file left out, once');
      yes(t.logged.some((l) => l.includes(pipe) && l.includes('not a regular file')), 'and says why');
      eq([S.summarize(pipe), S.kindOf(pipe)], [null, null], 'reading a named pipe as a transcript gives nothing and does not wait');
    }

    /* ---------- the old process among copies kept for different folders ---------- */
    {
      const config = tmp('list-copies');
      const env = { CLAUDE_CONFIG_DIR: config };
      const a = '/work/app', b = '/work/app-moved';
      const id = ID(50);
      const copy = (cwd, last) => {
        const dir = path.join(config, 'projects', S.projectName(cwd));
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${id}.jsonl`), user(id, ID(501), 'Start', '2026-12-05T08:00:00.000Z', cwd) + reply(id, ID(502), ID(501), 'Done.', last, cwd)
          + reply(id, ID(503), ID(502), 'Later.', '2026-12-05T12:00:00.000Z', cwd));
      };
      copy(a, '2026-12-05T09:00:00.000Z');
      copy(b, '2026-12-05T09:58:00.000Z');
      const start = Date.parse('2026-12-05T10:00:00.000Z');
      const procs = [{ key: 1, cwd: a, startedAt: start - 60000 }, { key: 2, cwd: b, startedAt: start }];
      const far = S.copiesOf(id, procs, { env });
      eq([far.get(1).stale, far.get(2).stale, Math.round(far.get(1).behindMs / 60000), new Date(far.get(2).newest).toISOString()], [true, false, 58, '2026-12-05T09:58:00.000Z'],
        'the copies are compared as they stood when the later process started: the one 58 minutes behind is the old process\'s, whichever started first');
      copy(a, '2026-12-05T09:55:00.000Z');
      const near = S.copiesOf(id, procs, { env });
      eq([near.get(1).stale, near.get(2).stale], [false, false], 'with copies less than ten minutes apart, neither process is the old one');
      eq(S.copiesOf(id, [{ key: 1, cwd: a, startedAt: start }, { key: 2, cwd: a, startedAt: start }], { env }).size, 0, 'processes on one copy are not compared');
      copy(a, '2026-12-05T09:00:00.000Z');
      const notes = S.copyNotes(id, [{ pid: 7, cwd: a, startedAt: start - 60000 }, { pid: 8, cwd: b, startedAt: start }], null, { env });
      eq([notes.get(7), (notes.get(8) || [])[0]], [[`The old process: its copy, kept for ${a}, was 58 minutes behind`], `On the copy kept for ${b}, newest entry from 2026-12-05 09:58 UTC when the later process started`],
        'the hover of each process says which copy it runs, and of the old one that it is');
    }
    {
      const t = setup('copies');
      engines.push(t.engine);
      const id = ID(60);
      const other = tmp('list-cwd-other');
      const odir = path.join(t.config, 'projects', S.projectName(other));
      fs.mkdirSync(odir, { recursive: true });
      write(t.pdir, id, '2026-12-05T09:58:00.000Z', t.cwd, {}, 'Copy here');
      write(odir, id, '2026-12-05T09:00:00.000Z', other, {}, 'Copy there');
      const k1 = kid(), k2 = kid();
      const now = Date.now();
      fs.writeFileSync(path.join(t.config, 'sessions', `${k1.pid}.json`), JSON.stringify({ pid: k1.pid, sessionId: id, kind: 'interactive', entrypoint: 'cli', cwd: other, status: 'idle', startedAt: now - 5000 }));
      fs.writeFileSync(path.join(t.config, 'sessions', `${k2.pid}.json`), JSON.stringify({ pid: k2.pid, sessionId: id, kind: 'interactive', entrypoint: 'cli', cwd: t.cwd, status: 'idle', startedAt: now - 1000 }));
      const row = (await t.engine.listSessions({ folders: [t.cwd] })).find((r) => r.id === id);
      const old = (row.elsewhere || []).find((e) => e.detail.some((d) => d.startsWith('The old process')));
      eq([row.processes, !!old && old.detail.some((d) => d.includes(`pid ${k1.pid}`))], [2, true],
        'in the list, the terminal on the copy kept for the other folder is the old process');
    }
  } finally {
    for (const e of engines) { try { await e.dispose(); } catch (_) { /* gone */ } }
    for (const k of kids) { try { k.kill(); } catch (_) { /* gone */ } }
  }
};
