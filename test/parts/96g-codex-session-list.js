// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine's rows of the session list (src/engines/codex/session-list.js, sessionInfoOf in mapper.js): sub-agents
 * under the conversation that started them, `codex exec` runs and approval reviews as background runs, conversations in
 * another worktree of the folder's repository and under a link to it, when the last reply landed and Codex's own unread
 * mark, read marks written back to Codex, the one-time import of Codex's archive, sections and pins, and a rename that a
 * listing already under way does not undo. Against the stand-in app-server with test/fake-codex/session-list.js.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, note, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { writeThreads } = require('../lib/codex-state-db');
  const mapper = require(path.join(dir, 'mapper.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'session-list.js');

  /* ── one thread's row ── */
  {
    const base = { cwd: '/w', createdAt: 1797000000, updatedAt: 1797000100, recencyAt: 1797000090, status: { type: 'notLoaded' }, preview: 'Look into it', name: null };
    const spawned = mapper.sessionInfoOf({ ...base, id: 's1', agentNickname: 'Hubble', parentThreadId: null,
      source: { subAgent: { thread_spawn: { parent_thread_id: 'p1', depth: 1, agent_nickname: 'Hubble', agent_role: null } } } });
    const exec = mapper.sessionInfoOf({ ...base, id: 'e1', source: 'exec' });
    const review = mapper.sessionInfoOf({ ...base, id: 'g1', source: { subAgent: { other: 'guardian' } } });
    const user = mapper.sessionInfoOf({ ...base, id: 'u1', source: 'vscode', name: 'Parser fix', gitInfo: { branch: 'main', sha: null, originUrl: null } });
    eq([spawned.kind, spawned.parentId, spawned.title, exec.kind, review.kind, review.parentId, user.kind, user.branch, user.lastUserAt],
      ['subagent', 'p1', 'Hubble', 'background', 'background', undefined, 'user', 'main', 1797000090000],
      'a spawned sub-agent is listed by its nickname under its parent, `codex exec` and an approval review are background runs, a person\'s conversation carries the branch Codex recorded and its last turn\'s start as the user\'s last message');
    const direct = mapper.sessionInfoOf({ ...base, id: 's2', parentThreadId: 'p2', agentNickname: '', source: { subAgent: { thread_spawn: { parent_thread_id: 'p9', depth: 1 } } } });
    eq([direct.parentId, direct.title], ['p2', 'Look into it'], 'Codex\'s own parentThreadId wins, and a sub-agent without a nickname keeps its title');
  }

  /* ── a project: its repository, another worktree of it, a link to it, and a folder outside ── */
  const top = tmp('codex-session-list');
  const proj = path.join(top, 'proj');
  const side = path.join(top, 'proj-side');
  const link = path.join(top, 'proj-link');
  const other = path.join(top, 'other');
  fs.mkdirSync(path.join(proj, '.git', 'worktrees', 'side'), { recursive: true });
  fs.writeFileSync(path.join(proj, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  fs.mkdirSync(side, { recursive: true });
  fs.writeFileSync(path.join(side, '.git'), `gitdir: ${path.join(proj, '.git', 'worktrees', 'side')}\n`);
  fs.writeFileSync(path.join(proj, '.git', 'worktrees', 'side', 'gitdir'), `${path.join(side, '.git')}\n`);
  fs.writeFileSync(path.join(proj, '.git', 'worktrees', 'side', 'commondir'), '../..\n');
  fs.mkdirSync(other, { recursive: true });
  let linked = true;
  try { fs.symlinkSync(proj, link, 'dir'); } catch (_) { linked = false; }

  const PINNED = '01984de2-8f74-7c91-a3b2-5c5e937cf318';
  const id = (n) => `01a2eeee-0000-7000-8000-${String(n).padStart(12, '0')}`;
  const U1 = id(1), SA = id(2), EX = id(3), GU = id(4), AR = id(5), PN = id(6), GR = id(7), WT = id(8), LK = id(9), UN = id(10), OUT = id(11);
  const t = (n, cwd, more = {}) => ({ id: n, sessionId: n, preview: `Thread ${n.slice(-2)}`, name: null, cwd, createdAt: 1797000000, updatedAt: 1797000100 + Number(n.slice(-2)),
    recencyAt: 1797000090, status: { type: 'notLoaded' }, source: 'vscode', modelProvider: 'test', model: 'gpt-test', ...more });
  const turn = (start, end) => ({ id: `turn-${start}`, status: end ? 'completed' : 'inProgress', startedAt: start, completedAt: end || null, items: [] });
  const fixture = {
    threads: [
      t(U1, proj, { name: 'Main work', updatedAt: 1797000300, recencyAt: 1797000290 }),
      t(SA, proj, { agentNickname: 'Hubble', source: { subAgent: { thread_spawn: { parent_thread_id: U1, depth: 1, agent_nickname: 'Hubble' } } } }),
      t(EX, proj, { source: 'exec', parentByFolder: U1 }),
      t(GU, proj, { source: { subAgent: { other: 'guardian' } }, parentByFolder: U1 }),
      t(AR, proj, { archived: true }),
      t(PN, proj, { section: { id: PINNED, name: 'Pinned', appearance: null } }),
      t(GR, proj, { section: { id: 'sec-1', name: 'Parser work', appearance: null } }),
      t(WT, side, { gitInfo: { branch: 'side-branch', sha: null, originUrl: null } }),
      ...(linked ? [t(LK, link)] : []),
      t(UN, proj),
      t(OUT, other),
    ],
    readStates: { [U1]: { firstUnread: { type: 'turn', turnId: 'turn-1797000290' }, revision: 'r-u1' }, [UN]: { firstUnread: { type: 'threadStart' }, revision: 'r-un' } },
    turns: {},
    sections: [{ id: PINNED, name: 'Pinned', appearance: null }, { id: 'sec-1', name: 'Parser work', appearance: null }],
  };
  for (const th of fixture.threads) fixture.turns[th.id] = [turn(th.updatedAt - 10, th.updatedAt)];
  fixture.turns[U1] = [turn(1797000290, 1797000300), turn(1797000200, 1797000210)];
  const file = path.join(top, 'threads.json');
  /* Written whole and then put in place, since the fake app-server may be reading it: on Windows that can refuse the
     rename for a moment, so it is put in place with those refusals tried again (test/fake-codex/replace-file.js). */
  const { renameSync } = require(path.join(root, 'test', 'fake-codex', 'replace-file.js'));
  const save = (d) => { fs.writeFileSync(`${file}.new`, JSON.stringify(d)); renameSync(`${file}.new`, file); };
  const load = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  save(fixture);
  const logFile = path.join(top, 'requests.jsonl');
  const home = path.join(top, 'codex-home');
  fs.mkdirSync(home, { recursive: true });
  const requests = () => { try { return readJsonLines(logFile); } catch (_) { return []; } };
  /* The session list's own reads of when a reply landed; the latest-reply file of a conversation not open here reads
     the turns' items (reply-unopened.js), after the listing. */
  const listRead = (q) => !(q.params && q.params.itemsView === 'full');
  const env = { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_THREADS: file, FAKE_CODEX_LOG: logFile, CODEX_HOME: home };
  const logged = [];
  const engine = createEngine({ listReuseMs: 0,  channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }], env: { ...process.env, CODEX_HOME: home }, hostPid: 1, log: (l) => logged.push(l) });
  const step = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name}: ${(e && e.stack) || e}`); } };
  const byId = (rows) => new Map(rows.map((r) => [r.id, r]));
  try {
    let rows = [];
    await step('listing', async () => {
      rows = await engine.listSessions({ folders: [proj] });
      const counts = {};
      const kindOf = (x) => (x.kind !== 'background' ? x.kind : x.id === EX ? 'background' : x.id === GU ? 'guardian' : 'other');
      for (const x of rows) counts[kindOf(x)] = (counts[kindOf(x)] || 0) + 1;
      const kinds = ['user', 'subagent', 'guardian', 'other', 'background'].filter((k) => counts[k]).map((k) => `${counts[k]} ${k}`).join(', ');
      eq([kinds.includes('1 guardian'), (await engine.statusRows()).filter((l) => l.startsWith('Codex conversations'))],
        [true, [`Codex conversations the session list last read: ${rows.length} (${kinds})`]],
        'Show Status counts the conversations the session list last read by kind, the reviews of approval requests among them');
      const m = byId(rows);
      const r = (x) => m.get(x) || {};
      eq([r(SA).kind, r(SA).parentId, r(SA).title, r(EX).kind, r(EX).parentId, r(GU).kind, r(GU).parentId, r(U1).kind, m.has(AR)],
        ['subagent', U1, 'Hubble', 'background', U1, 'background', U1, 'user', true],
        'the folder\'s sub-agents, `codex exec` runs, approval reviews and the conversations Codex archived are listed with the rest, each run under the conversation Codex names for it, though only its listing by folder names it');
      eq([r(WT).worktree, r(WT).branch, r(U1).worktree, r(WT).cwd],
        ['proj-side', 'side-branch', undefined, fs.realpathSync.native(side)],
        'a conversation in another worktree of the folder\'s repository is listed with that worktree\'s name; one in the folder itself has none');
      if (linked) eq(r(LK).cwd, fs.realpathSync.native(proj), 'a conversation Codex recorded under a link to the folder is listed under the folder\'s real path');
      eq([r(U1).lastReplyAt, r(U1).lastUserAt, r(U1).lastActiveAt, r(UN).unseen, r(U1).unseen],
        [1797000300000, 1797000290000, 1797000300000, true, undefined],
        'a row carries when its last turn ended and when it started; Codex\'s explicit unread mark makes it unseen, a receipt Codex opened by itself at a turn\'s end does not');
      const lists = requests().filter((q) => q.method === 'thread/list');
      const real = fs.realpathSync.native(side);
      eq([lists.some((q) => q.params.cwd && [].concat(q.params.cwd).includes(real)), lists.some((q) => q.params.archived === true),
        lists.some((q) => (q.params.sourceKinds || []).includes('exec') && (q.params.sourceKinds || []).includes('subAgentThreadSpawn'))],
      [true, true, true], 'Codex is asked for the other worktree\'s folder, for its archived conversations, and for background runs and sub-agents');
      const read = requests().filter((q) => q.method === 'thread/turns/list' && listRead(q)).map((q) => q.params.threadId);
      eq([read.includes(U1), read.includes(SA), read.includes(EX), read.includes(GU), read.includes(OUT)], [true, true, true, false, false],
        'when the last reply landed is read for the project\'s conversations, sub-agents and exec runs, not for approval reviews or conversations outside the window\'s folders');
    });

    await step('a turn that ended elsewhere', async () => {
      const before = requests().filter((q) => q.method === 'thread/turns/list' && listRead(q)).length;
      await engine.listSessions({ folders: [proj] });
      const again = requests().filter((q) => q.method === 'thread/turns/list' && listRead(q)).length;
      const d = load();
      const u = d.threads.find((x) => x.id === U1);
      u.updatedAt = 1797000500; u.recencyAt = 1797000450;
      d.turns[U1].unshift(turn(1797000450, 1797000500));
      save(d);
      const rows2 = byId(await engine.listSessions({ folders: [proj] }));
      const read = requests().filter((q) => q.method === 'thread/turns/list' && listRead(q)).slice(again).map((q) => q.params.threadId);
      eq([again - before, read, rows2.get(U1).lastReplyAt, rows2.get(U1).lastActiveAt], [0, [U1], 1797000500000, 1797000500000],
        'an unchanged conversation is not read again; one whose turn ended in another process is, and its row has the new reply\'s time');
    });

    await step('a conversation Codex took in after its last turn', async () => {
      /* Codex's database dates recency_at to when it took in a transcript put in its sessions folder later, days after
         the conversation's last turn: the row has the time of that turn, as Claude Code's panel has a transcript's last
         message, not when Codex took it in. */
      const d = load();
      const u = d.threads.find((x) => x.id === U1);
      u.updatedAt = 1797400000; u.recencyAt = 1797400000;
      save(d);
      const rows3 = byId(await engine.listSessions({ folders: [proj] }));
      eq([rows3.get(U1).lastActiveAt, rows3.get(U1).lastReplyAt], [1797000500000, 1797000500000],
        'a conversation not running has the time its last turn ended, though Codex dates its record days later');
    });

    await step('a turn still running elsewhere', async () => {
      const d = load();
      const u = d.threads.find((x) => x.id === U1);
      u.updatedAt = 1797000600; u.recencyAt = 1797000590;
      d.turns[U1].unshift(turn(1797000590, 0));
      save(d);
      const r = byId(await engine.listSessions({ folders: [proj] })).get(U1);
      eq([r.lastReplyAt, r.lastUserAt], [1797000500000, 1797000590000], 'while a turn runs elsewhere, the last reply is still the one before it');
    });

    await step('read marks', async () => {
      if (typeof engine.markSeen !== 'function') { bad('the engine has no markSeen()'); return; }
      const seen = await engine.markSeen([UN], true);
      const unread = await engine.markSeen([U1], false);
      const rows2 = byId(await engine.listSessions({ folders: [proj] }));
      const ups = requests().filter((q) => q.method === 'thread/readState/update');
      eq([seen.map((x) => x.outcome), unread.map((x) => x.outcome), ups.map((q) => [q.params.threadId, q.params.operation.type, q.params.expectedRevision]),
        rows2.get(UN).unseen, rows2.get(U1).unseen],
      [['done'], ['done'], [[UN, 'read', 'r-un'], [U1, 'unread', 'r-u1']], undefined, true],
      'a conversation the list saw is marked read in Codex, one the user marked unread is marked unread there, each with the revision listed, and the rows follow');
      const d = load();
      d.readStates[U1].revision = 'r-elsewhere';
      save(d);
      const retried = await engine.markSeen([U1], true);
      const after = requests().filter((q) => q.method === 'thread/readState/update').slice(ups.length);
      eq([retried.map((x) => x.outcome), after.length, after[0] && after[0].params.expectedRevision !== 'r-elsewhere', after[1] && after[1].params.expectedRevision,
        load().readStates[U1].firstUnread],
      [['done'], 2, true, 'r-elsewhere', null],
      'when another process changed the receipt since the listing, Codex refuses the old revision, and the mark is written again with the one it has now');
      const none = await engine.markSeen(['01a2eeee-0000-7000-8000-00000000ffff'], true);
      eq(none.map((x) => x.outcome), ['skipped'], 'a conversation Codex keeps no receipt for is left alone');
    });

    await step('import', async () => {
      if (typeof engine.importSessions !== 'function') { bad('the engine has no importSessions()'); return; }
      const bare = await engine.importSessions({ folders: [proj] });
      eq(bare, { archived: [{ sessionId: AR, at: 0 }], groups: [{ name: 'Parser work', sessionIds: [GR] }], pinned: [PN], colors: {} },
        'the import has the folder\'s conversations Codex archived, its sections as groups and its Pinned section as pins, and nothing from outside the folders');
      eq(logged.filter((l) => /session list: import:/.test(l)), ['session list: import: 1 archived, 1 group(s), 1 pinned'],
        'the log says once what the import brought: how many archived, groups and pinned');
      /* Codex's state database keeps when each was archived and its pin mark, which thread/list does not give. */
      if (!writeThreads(path.join(home, 'state_5.sqlite'), [{ id: AR, cwd: proj, archived: 1, archived_at: 1797000400 }, { id: UN, cwd: proj, is_pinned: 1 }, { id: U1, cwd: proj }])) {
        note('the import of archive times and pin marks needs python3 or sqlite3 to write a state database, and neither is here');
      } else {
        const got = await engine.importSessions({ folders: [proj] });
        eq([got.archived, [...got.pinned].sort(), got.groups], [[{ sessionId: AR, at: 1797000400000 }], [PN, UN].sort(), [{ name: 'Parser work', sessionIds: [GR] }]],
          'with Codex\'s state database, an archived conversation is imported with when Codex archived it, and one with Codex\'s pin mark is pinned though it is in no Pinned section');
      }
      const d = load();
      d.failList = true;
      save(d);
      eq(await engine.importSessions({ folders: [proj] }), null, 'when Codex cannot list them, the import answers null, to be asked again');
      delete d.failList;
      save(d);
    });

    await step('a rename while a listing runs', async () => {
      /* The stand-in answers requests in the order they come: once it has answered this one, the lists an earlier step
         left on their way (an import that failed at its first list sends the rest all the same) are all in its log, so
         the next thread/list it logs is this listing's, whose lists all go out before the rename does. */
      await engine.owns(U1);
      const d = load();
      d.holdList = true;
      save(d);
      const count = () => requests().filter((q) => q.method === 'thread/list' && !q.params.ancestorThreadId).length;
      const before = count();
      try {
        /* Held with a handler from the start: a listing that fails while the step does other things fails the step,
           not the whole run. */
        const listing = engine.listSessions({ folders: [proj] }).then((rows) => ({ rows }), (error) => ({ error }));
        for (let i = 0; i < 500 && count() === before; i++) await wait(10);
        await engine.renameSession(GR, 'Renamed here');
        const listed = await listing;
        if (listed.error) throw listed.error;
        const r = byId(listed.rows).get(GR);
        const d2 = load();
        delete d2.holdList;
        save(d2);
        const next = byId(await engine.listSessions({ folders: [proj] })).get(GR);
        eq([r && r.title, next && next.title], ['Renamed here', 'Renamed here'],
          'a listing Codex read before a rename made here does not put the old title back, and the next one has it from Codex');
      } finally {
        /* So that the steps after it list as usual, whatever became of this one. */
        const d3 = load();
        if (d3.holdList) { delete d3.holdList; save(d3); }
      }
    });

    await step('an older conversation in a sub-folder', async () => {
      const sub = path.join(proj, 'sub');
      fs.mkdirSync(sub, { recursive: true });
      const SUB = id(900);
      const d = load();
      /* More conversations elsewhere, all newer, than the newest the engine reads of the whole machine. */
      for (let k = 0; k < 301; k++) d.threads.push(t(id(1000 + k), other, { updatedAt: 1797100000 + k, recencyAt: 1797100000 + k }));
      d.threads.push(t(SUB, fs.realpathSync.native(sub), { updatedAt: 1797000001, recencyAt: 1797000001 }));
      d.turns[SUB] = [turn(1797000000, 1797000001)];
      save(d);
      if (!writeThreads(path.join(home, 'state_5.sqlite'), [{ id: SUB, cwd: fs.realpathSync.native(sub) }])) {
        note('listing an older conversation of a sub-folder reads Codex\'s state database, which needs python3 or sqlite3 to write here, and neither is here');
        return;
      }
      const listed = byId(await engine.listSessions({ folders: [proj] }));
      eq([listed.has(SUB), (listed.get(SUB) || {}).cwd], [true, fs.realpathSync.native(sub)],
        'a conversation started in a sub-folder of the window\'s folder is listed though more than the newest the engine reads are newer, its folder found in Codex\'s state database');
    });
    await step('conversations in many sub-folders', async () => {
      /* Sixty sub-folders, one older conversation in each: Codex takes about as long for each folder a request names.
         The threads and the state database are put back as they were after it, for the checks below. */
      const d = load();
      const kept = JSON.stringify(d);
      const dbFile = path.join(home, 'state_5.sqlite');
      const dbKept = fs.existsSync(dbFile) ? fs.readFileSync(dbFile) : null;
      const rowsDb = [];
      const subs = [];
      for (let k = 0; k < 60; k++) {
        const sub = path.join(proj, 'many', `s${k}`);
        fs.mkdirSync(sub, { recursive: true });
        const n = id(2000 + k);
        d.threads.push(t(n, fs.realpathSync.native(sub), { updatedAt: 1797000002, recencyAt: 1797000002 }));
        d.turns[n] = [turn(1797000000, 1797000002)];
        rowsDb.push({ id: n, cwd: fs.realpathSync.native(sub) });
        subs.push(n);
      }
      save(d);
      if (!writeThreads(path.join(home, 'state_5.sqlite'), rowsDb)) {
        note('listing the conversations of many sub-folders reads Codex\'s state database, which needs python3 or sqlite3 to write here, and neither is here');
        save(JSON.parse(kept));
        return;
      }
      const before = requests().length;
      const listed = byId(await engine.listSessions({ folders: [proj] }));
      const byFolder = requests().slice(before).filter((q) => q.method === 'thread/list' && q.params && q.params.cwd);
      const sizes = byFolder.map((q) => [].concat(q.params.cwd).length);
      eq([subs.every((n) => listed.has(n)), sizes.length > 3, Math.max(...sizes) <= 25],
        [true, true, true],
        `the conversations of sixty sub-folders are all listed, with at most 25 folders in each request (${sizes.join(', ')})`);
      save(JSON.parse(kept));
      if (dbKept) fs.writeFileSync(dbFile, dbKept);
    });
  } finally {
    await engine.dispose();
  }

  await step('Show Status before the list has read anything', async () => {
    const blank = path.join(top, 'codex-home-blank');
    fs.mkdirSync(blank, { recursive: true });
    /* Show Status gives each part 5 s, which a part that starts the app-server and reads every conversation then may
       pass on a busy machine; how long it takes is not what is looked at here, so the wait is the run's. */
    const read = createEngine({ listReuseMs: 0,  channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { ...env, CODEX_HOME: blank } }], env: { ...process.env, CODEX_HOME: blank }, hostPid: 1,
      statusWaitMs: 120000 });
    try {
      const line = (await read.statusRows()).filter((l) => l.startsWith('Codex conversations'));
      eq([line.length, /^Codex conversations the session list last read: \d+ \(\d+ user/.test(line[0] || '') || line[0]], [1, true],
        'with no state database, Show Status reads the conversations then rather than say the list has not read them');
    } finally { await read.dispose(); }
    if (!fs.existsSync(path.join(home, 'state_5.sqlite'))) return;
    if (!writeThreads(path.join(home, 'state_5.sqlite'), [{ id: GU, cwd: proj, source: '{"subagent":{"other":"guardian"}}' }, { id: SA, cwd: proj, source: '{"subagent":{"thread_spawn":{"parent_thread_id":"x"}}}' },
      { id: EX, cwd: proj, source: 'exec' }, { id: GR, cwd: proj, source: '{"subagent":"compact"}' }])) return;
    const fresh = createEngine({ listReuseMs: 0,  channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }], env: { ...process.env, CODEX_HOME: home }, hostPid: 1, statusWaitMs: 120000 });
    try {
      const line = (await fresh.statusRows()).filter((l) => l.startsWith('Codex conversations'));
      eq(line, [`Codex conversations in ${home}: 8 (4 user, 1 subagent, 1 guardian, 1 other, 1 background)`],
        'with Codex\'s state database it counts every thread there by kind, as Codex\'s own records have them');
    } finally { await fresh.dispose(); }
  });
};
