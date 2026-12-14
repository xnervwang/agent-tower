// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation whose working folder was moved or deleted (src/engines/codex/missing-cwd.js), against the
 * stand-in app-server with test/fake-codex/missing-cwd.js. Opened from a window with a folder, it goes on in that
 * folder, Codex is told so, and the page gets a row saying which folder it left and which one it works in now; a
 * folder that goes while the conversation is open is replaced the same way when the next message goes. With no
 * folder to go on in, or for one of Codex's own worktrees, the conversation says so and takes no message, as Codex's
 * panel does for its worktrees. A conversation whose folder is there is opened as before.
 */
const fs = require('fs');
const path = require('path');

const ID = (n) => `01a2cccc-0000-7000-8000-00000000000${n}`;

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'missing-cwd.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const rows = (evs) => evs.filter((e) => e && e.type === 'other' && e.kind === 'cwdMissing');
  const engineOf = (name, cwds, env = {}) => {
    const base = tmp(name);
    const log = path.join(base, 'requests.jsonl');
    const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
      env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_CODEX_CWDS: JSON.stringify(cwds), ...env } }], env: process.env, home: base });
    const sent = (method, id) => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
      .filter((r) => r.method === method && (!id || (r.params && r.params.threadId === id)));
    return { engine, sent };
  };
  /* A window's folder, and a project folder recorded for the conversation that is no longer there. */
  const places = (name) => {
    const base = tmp(name);
    const cur = path.join(base, 'current');
    fs.mkdirSync(cur, { recursive: true });
    return { base, cur, from: path.join(base, 'proj-a') };
  };

  await section('the parts that judge a folder', async () => {
    const m = require(path.join(dir, 'missing-cwd.js'));
    const { base, cur, from } = places('cwd-parts');
    const file = path.join(base, 'a-file');
    fs.writeFileSync(file, 'x');
    eq([m.gone(from), m.gone(cur), m.gone(file), m.gone(''), m.gone('relative/dir')], [true, false, true, false, false],
      'a folder is gone when it is not there or is a file; an empty or relative path is not judged');
    eq([m.gone('/home/me/project', { platform: 'win32', stat: () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); } }),
      m.gone('C:\\work\\project', { platform: 'win32', stat: () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); } })], [false, true],
    'on Windows a path of another system is left to Codex, a Windows one is judged');
    eq([m.inCodexWorktree('/h/.codex/worktrees/ab12/repo', { codexHome: '/h/.codex', home: '/h', platform: 'linux' }),
      m.inCodexWorktree('/h/.codex-workspaces/worktrees/ab12/repo', { codexHome: '/h/.codex', home: '/h', platform: 'linux' }),
      m.inCodexWorktree('/h/src/repo', { codexHome: '/h/.codex', home: '/h', platform: 'linux' }),
      m.inCodexWorktree('c:\\users\\me\\appdata\\local\\openai\\codex\\workspaces\\worktrees\\x', { codexHome: 'C:\\Users\\me\\.codex', home: 'C:\\Users\\me', env: { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' }, platform: 'win32' })],
    [true, true, false, true], 'Codex\'s own worktrees are the ones under its home\'s worktrees folder and under its workspaces folder');
    const other = path.join(base, 'proj-a-elsewhere', 'proj-a');
    fs.mkdirSync(other, { recursive: true });
    eq([m.pickFolder(from, [path.join(base, 'nowhere'), cur, other]), m.pickFolder(from, [path.join(base, 'nowhere'), cur]), m.pickFolder(from, [])], [other, cur, ''],
      'the window\'s folder of the same name is picked, else the first that is there');
  });

  await section('opened from a window with a folder', async () => {
    const { cur, from } = places('cwd-open');
    const { engine, sent } = engineOf('cwd-open-engine', { [ID(1)]: from });
    try {
      const conv = await engine.session(ID(1), { folders: [cur] });
      eq(sent('thread/settings/update', ID(1)).map((r) => r.params.cwd), [cur], 'Codex is told at once that the conversation works in the window\'s folder');
      eq(conv.cwd, cur, 'the conversation\'s folder is the window\'s');
      const history = await conv.history();
      const row = rows(history);
      eq(row.map((r) => [r.detail.from, r.detail.to, r.detail.worktree, r.status, r.title]), [[from, cur, false, 'done', 'Working folder changed']],
        'its history has a row naming the folder that is gone and the one it works in now');
      eq([typeof row[0].text, row[0].text.includes(from) && row[0].text.includes(cur)], ['string', true], 'and says so in words');
      eq(history.indexOf(row[0]) > history.findIndex((e) => e.type === 'turnStart'), true, 'the row comes after the turns that ran before');
      eq(rows(await conv.reload()).length, 1, 'reading the history again keeps the row, once');
      eq(conv.readOnly(), '', 'it takes messages');
      const end = await conv.send('Go on.');
      eq([end && end.reason, sent('turn/start', ID(1)).length, sent('turn/start', ID(1)).map((r) => r.params.cwd || '')], ['endTurn', 1, ['']],
        'a message goes, without another folder, since Codex has it already');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('the list gives the folder a conversation went on in', async () => {
    const { cur, from } = places('cwd-list');
    const { engine, sent } = engineOf('cwd-list-engine', { [ID(7)]: from }, { FAKE_CODEX_LIST_RECORDED: '1' });
    try {
      const row = async () => (await engine.listSessions()).find((r) => r.id === ID(7)) || {};
      eq((await row()).cwd, from, 'before it is opened, Codex\'s list has the folder it was recorded in');
      const conv = await engine.session(ID(7), { folders: [cur] });
      eq((await row()).cwd, cur, 'once it goes on in the window\'s folder, its row says so, though Codex\'s list still has the old one');
      conv.dispose();
      eq((await row()).cwd, cur, 'and after it is closed, read from Codex\'s thread/read');
      const reads = sent('thread/read', ID(7)).length;
      eq((await row()).cwd, cur);
      eq(sent('thread/read', ID(7)).length, reads, 'read once, not on every listing');
    } finally { await engine.dispose(); }
    /* The window opened again: Codex lists the old folder and reads the new one. */
    const again = engineOf('cwd-list-again', { [ID(7)]: cur }, { FAKE_CODEX_LIST_RECORDED: JSON.stringify({ [ID(7)]: from }) });
    try {
      eq(((await again.engine.listSessions()).find((r) => r.id === ID(7)) || {}).cwd, cur, 'a window opened later lists it in the folder it went on in');
    } finally { await again.engine.dispose(); }
    const kept = engineOf('cwd-list-kept', { [ID(7)]: cur }, { FAKE_CODEX_LIST_RECORDED: JSON.stringify({ [ID(7)]: cur }) });
    try {
      await kept.engine.listSessions();
      eq(kept.sent('thread/read', ID(7)).length, 0, 'one whose listed folder is there is not read');
    } finally { await kept.engine.dispose(); }
  });

  await section('opened in a Codex that lacks thread/settings/update', async () => {
    const { cur, from } = places('cwd-old');
    const { engine, sent } = engineOf('cwd-old-engine', { [ID(2)]: from }, { FAKE_CODEX_NO_CWD_SETTINGS: '1' });
    try {
      const conv = await engine.session(ID(2), { folders: [cur] });
      eq([conv.cwd, rows(await conv.history()).map((r) => r.detail.to)], [cur, [cur]], 'it goes on in the window\'s folder and says so');
      await conv.send('First.');
      await conv.send('Second.');
      eq(sent('turn/start', ID(2)).map((r) => r.params.cwd || ''), [cur, ''], 'the first turn carries the folder, which holds for the turns after it');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('opened by a window with no folder, then by one with a folder', async () => {
    const { cur, from } = places('cwd-none');
    const { engine, sent } = engineOf('cwd-none-engine', { [ID(3)]: from });
    try {
      const conv = await engine.session(ID(3), { folders: [] });
      eq(sent('thread/settings/update', ID(3)).length, 0, 'Codex is told of no other folder');
      const row = rows(await conv.history());
      eq(row.map((r) => [r.detail.from, r.detail.to, r.status, r.title]), [[from, '', 'failed', 'Working folder missing']], 'the row says the folder is gone and nothing replaces it');
      eq([row[0].text.includes(from), conv.readOnly()], [true, ''], 'it names the folder, and the conversation still takes messages, as Codex\'s panel leaves it');
      const evs = watch(conv);
      const end = await conv.send('What did we change?');
      eq([end && end.reason, sent('turn/start', ID(3)).map((r) => r.params.cwd || ''), rows(evs).length], ['endTurn', [''], 0],
        'a message goes to Codex as before, with no second row');
      const again = await engine.session(ID(3), { folders: [cur] });
      eq(again, conv, 'a window with a folder opening it gets the conversation already open');
      eq([sent('thread/settings/update', ID(3)).map((r) => r.params.cwd), rows(evs).map((r) => [r.detail.from, r.detail.to])], [[cur], [[from, cur]]],
        'which goes on in that window\'s folder, Codex told and the page given the row');
      eq(conv.cwd, cur, 'in that folder');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('opened with no word of the window\'s folders', async () => {
    const { from } = places('cwd-unsaid');
    const { engine, sent } = engineOf('cwd-unsaid-engine', { [ID(9)]: from });
    try {
      const conv = await engine.session(ID(9));
      const end = await conv.send('Go on.');
      eq([conv.cwd, sent('thread/settings/update', ID(9)).length, rows(await conv.history()).length, end && end.reason, sent('turn/start', ID(9)).map((r) => r.params.cwd || '')],
        [from, 0, 0, 'endTurn', ['']], 'it is opened and sent to as before, as a caller that knows nothing of this expects');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a folder that goes while the conversation is open', async () => {
    const { base, cur } = places('cwd-later');
    const proj = path.join(base, 'proj-e');
    fs.mkdirSync(proj, { recursive: true });
    const { engine, sent } = engineOf('cwd-later-engine', { [ID(4)]: proj });
    try {
      const conv = await engine.session(ID(4), { folders: [cur] });
      eq([conv.cwd, sent('thread/settings/update', ID(4)).length, rows(await conv.history()).length], [proj, 0, 0], 'a folder that is there is kept, with no row');
      fs.renameSync(proj, `${proj}-moved`);
      const evs = watch(conv);
      const end = await conv.send('Go on.');
      eq([end && end.reason, sent('turn/start', ID(4)).map((r) => r.params.cwd || '')], ['endTurn', [cur]], 'the next message\'s turn runs in the window\'s folder');
      const row = rows(evs);
      eq([row.map((r) => [r.detail.from, r.detail.to]), evs.indexOf(row[0]) < evs.findIndex((e) => e.type === 'turnStart')], [[[proj, cur]], true],
        'the page is given the row before the turn starts');
      eq(conv.cwd, cur, 'the conversation\'s folder is the window\'s now');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('one of Codex\'s own worktrees that is gone', async () => {
    const { base, cur } = places('cwd-worktree');
    const home = path.join(base, 'codex-home');
    fs.mkdirSync(home, { recursive: true });
    const from = path.join(home, 'worktrees', 'ab12', 'proj-a');
    const { engine, sent } = engineOf('cwd-worktree-engine', { [ID(5)]: from }, { CODEX_HOME: home });
    try {
      const conv = await engine.session(ID(5), { folders: [cur] });
      eq([sent('thread/settings/update', ID(5)).length, conv.cwd], [0, from], 'it is not moved into the window\'s folder');
      eq(rows(await conv.history()).map((r) => [r.detail.from, r.detail.to, r.detail.worktree, r.title]), [[from, '', true, 'Current working directory missing']],
        'the row says what Codex\'s panel says of it');
      eq(conv.readOnly().startsWith("This chat's working directory no longer exists"), true, 'and so does the message box');
      const end = await conv.send('Go on.');
      eq([end && end.reason, sent('turn/start', ID(5)).length], ['error', 0], 'a message ends at once and does not reach Codex');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('through the conversation host', async () => {
    const H = (f) => require(path.join(root, 'src', 'agent-host', f));
    const { createHost } = H('host.js');
    const { createRunners } = H('runners.js');
    const { createContexts } = H('context.js');
    const remote = H('remote.js');
    const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
    const until = async (f, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(20); } };
    const { cur, from } = places('cwd-host');
    const base = tmp('cwd-host-dirs');
    const d = H('dirs.js').dirs(base);
    const log = path.join(base, 'requests.jsonl');
    const hostLog = [];
    const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
    const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
    const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, descendants: async () => 0, idleConversationMs: 60000, idleHostMs: 60000,
      makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
    await host.listen();
    const env = { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_CODEX_CWDS: JSON.stringify({ [ID(7)]: from, [ID(8)]: from }) };
    const windowOf = () => remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
      engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }], storageDir: base, codexSettings: () => ({}) } } });
    const sent = (method, id) => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
      .filter((r) => r.method === method && (!id || (r.params && r.params.threadId === id)));
    const one = windowOf();
    const two = windowOf();
    try {
      const conv = await one.session(ID(7), { folders: [cur] });
      eq([conv.cwd, sent('thread/settings/update', ID(7)).map((r) => r.params.cwd)], [cur, [cur]], "a window's folders reach the engine in the host, which goes on in them");
      eq(rows(await conv.history()).map((r) => [r.detail.from, r.detail.to]), [[from, cur]], 'and the window gets the row with the history');
      const stuck = await one.session(ID(8));
      eq(rows(await stuck.history()).length, 0, 'opened with no word of the window\'s folders, as the host opens one for a supervisor, it gets no row');
      const seen = watch(stuck);
      eq([stuck.cwd, sent('thread/settings/update', ID(8)).length], [from, 0], 'and it stays where it was');
      const other = await two.session(ID(8), { folders: [cur] });
      eq([other.cwd, sent('thread/settings/update', ID(8)).map((r) => r.params.cwd)], [cur, [cur]],
        'another window with a folder opening it while the host has it open moves it into that folder');
      await until(() => rows(seen).some((r) => r.detail.to === cur));
      eq(rows(seen).map((r) => [r.detail.from, r.detail.to]), [[from, cur]], 'and the window that had it open is given the row');
      conv.dispose(); stuck.dispose(); other.dispose();
    } finally {
      await one.dispose();
      await two.dispose();
      await host.close({});
    }
  });

  await section('a folder that is there', async () => {
    const { cur } = places('cwd-there');
    const { engine, sent } = engineOf('cwd-there-engine', { [ID(6)]: cur });
    try {
      const conv = await engine.session(ID(6), { folders: [cur] });
      await conv.send('Go on.');
      eq([conv.cwd, sent('thread/settings/update', ID(6)).length, rows(await conv.history()).length, sent('turn/start', ID(6)).map((r) => r.params.cwd || '')],
        [cur, 0, 0, ['']], 'is opened and sent to as before');
      conv.dispose();
    } finally { await engine.dispose(); }
  });
};
