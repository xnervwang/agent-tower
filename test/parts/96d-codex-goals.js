// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's goal (src/engines/codex/goals.js): the shape the engine gives it, the listed rows that carry
 * it, Pause, Resume and Clear, an open conversation hearing its goal change, and the refusals, against the stand-in
 * app-server with test/fake-codex/goals.js.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');
const { fakePid } = require('../lib/fake-pids');

module.exports = async ({ eq, ok, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'goals.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  let goals;
  try { goals = require(path.join(dir, 'goals.js')); } catch (e) { bad(`src/engines/codex/goals.js does not load: ${e.message}`); return; }
  const features = require(path.join(dir, 'features.js'));
  eq(features.includes(goals), true, 'the goals part is one of the engine\'s parts');

  /* ── a goal as the engine gives it ── */
  eq(goals.goalFrom({ threadId: 't', objective: 'Ship it', status: 'paused', tokenBudget: null, tokensUsed: 5, timeUsedSeconds: 3, createdAt: 1797000000, updatedAt: 1797000100 }),
    { status: 'paused', objective: 'Ship it', tokensUsed: 5, tokenBudget: null, timeUsedSeconds: 3, createdAt: 1797000000000, updatedAt: 1797000100000, actions: ['resume', 'clear'] },
    'Codex\'s goal becomes the engine\'s: times in milliseconds, no budget as null, and what the user can do to it');
  eq([goals.goalFrom(null), goals.goalFrom({ objective: 'x', status: 'active', tokenBudget: 900 }).tokenBudget], [null, 900], 'no goal is null, and a budget is kept');
  eq(goals.STATUSES.map((s) => [s, goals.actionsOf(s)]),
    [['active', ['pause', 'clear']], ['paused', ['resume', 'clear']], ['blocked', ['resume', 'clear']], ['usageLimited', ['resume', 'clear']],
      ['budgetLimited', ['clear']], ['complete', ['clear']]],
    'an active goal can be paused, one the user paused or Codex stopped as blocked or at the usage limit can be resumed, and any can be cleared');
  eq(goals.actionsOf('somethingNew'), ['clear'], 'a status this engine does not know can still be cleared');
  const entry = { goal: goals.goalFrom({ objective: 'x', status: 'paused' }), readAt: 1000, updatedAt: 1797000100 };
  const noGoalEntry = { goal: null, readAt: 1000, updatedAt: 1797000100 };
  eq([goals.isDue(undefined, 1797000100, 1000, 15000), goals.isDue(entry, 1797000100, 2000, 15000), goals.isDue(entry, 1797000101, 2000, 15000), goals.isDue(entry, 1797000100, 16000, 15000)],
    [true, false, true, true], 'a listed goal is read again when never read, when its conversation changed since, or when the last read is older than the fresh time');
  eq([goals.isDue(noGoalEntry, 1797000100, 16000, 15000), goals.isDue(noGoalEntry, 1797000100, 3600000, 15000), goals.isDue(noGoalEntry, 1797000101, 2000, 15000)], [false, false, true],
    'a conversation read as having no goal is read again only when it changes, however long ago it was read');

  const goalsFile = path.join(tmp('codex-goals'), 'goals.json');
  const log = path.join(tmp('codex-goals-log'), 'requests.jsonl');
  const requests = () => readJsonLines(log);
  const gets = (id) => requests().filter((r) => r.method === 'thread/goal/get' && r.params.threadId === id).length;
  const lastSet = () => requests().filter((r) => r.method === 'thread/goal/set' || r.method === 'thread/goal/clear').pop();
  /* The conversation the stand-in lists as the newest, and one it lists only for the folder /old-project. */
  const listedId = '01a2ffff-0000-7000-8000-000000000001';
  const oldId = '01a2ffff-0000-7000-8000-0000000000f0';
  const openedId = '01a2dddd-0000-7000-8000-0000000000e1';
  const heldId = '01a2dddd-0000-7000-8000-0000000000e2';
  const long = `Make the parser accept every input in the corpus, and ${'keep the error messages as they are '.repeat(12)}`;
  const seeded = (id, goal) => ({ threadId: id, tokenBudget: null, tokensUsed: 0, timeUsedSeconds: 0, createdAt: 1797000000, updatedAt: 1797000050, ...goal });
  fs.writeFileSync(goalsFile, JSON.stringify({
    [listedId]: seeded(listedId, { objective: long, status: 'paused', tokenBudget: 50000, tokensUsed: 1200, timeUsedSeconds: 60 }),
    [openedId]: seeded(openedId, { objective: 'Keep the build green', status: 'blocked' }),
    [heldId]: seeded(heldId, { objective: 'Hold the line', status: 'active' }),
  }));
  const channel = (env) => ({ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_GOALS: goalsFile, FAKE_CODEX_LOG: log, ...env } });
  /* The next onDidChangeSessions event about conversation `id`, or 'none' when there is none within the guard. A whole
     list's refresh another part of the engine sends meanwhile (a listing's reads done behind it) is not the one awaited. */
  const nextChange = (engine, id) => new Promise((resolve) => {
    const timer = setTimeout(() => { sub.dispose(); resolve('none'); }, 10000);
    const sub = engine.onDidChangeSessions((ev) => {
      if (id && !(ev && ev.sessionId === id)) return;
      clearTimeout(timer); sub.dispose(); resolve(ev);
    });
  });
  const rowOf = async (engine, id, opts) => (await engine.listSessions(opts)).find((r) => r.id === id);
  const codeOf = (p) => p.then(() => null, (e) => e && [e.name, e.code, e.message]);

  const engine = createEngine({ channels: () => [channel({})], env: process.env });
  try {
    /* ── listed rows ── */
    const heard = nextChange(engine, listedId);
    /* The stand-in's thread/read says a conversation whose folder is gone went on in /w, and the engine lists only rows
       in the window's folders. */
    await engine.listSessions({ folders: ['/old-project', '/w'] });
    eq(await heard, { sessionId: listedId }, 'listing reads the goals of the listed conversations, and when one has a goal the list is told to read again');
    await engine._goalReads();
    const row = await rowOf(engine, listedId);
    eq(row.goal, { status: 'paused', objective: `${long.replace(/\s+/g, ' ').trim().slice(0, goals.OBJECTIVE_LISTED - 1)}…`, tokensUsed: 1200, tokenBudget: 50000, timeUsedSeconds: 60,
      createdAt: 1797000000000, updatedAt: 1797000050000, actions: ['resume', 'clear'] },
    'then its row carries the goal: status, the objective cut short, tokens used of the budget, time, and the actions it takes');
    eq('goal' in (await rowOf(engine, oldId, { folders: ['/old-project', '/w'] })), false, 'a row whose conversation has no goal has no goal field');
    await engine._goalReads();
    const before = gets(listedId);
    await engine.listSessions();
    await engine._goalReads();
    eq(gets(listedId), before, 'a goal read a moment ago is not read again for the next listing');
    eq(await engine.goalOf(listedId), { ...row.goal, objective: long }, 'goalOf() reads a conversation\'s goal with its whole objective');

    /* ── Pause, Resume and Clear on a listed conversation ── */
    let changed = nextChange(engine, listedId);
    const resumed = await engine.resumeGoal(listedId);
    eq([resumed.status, resumed.actions, lastSet().params, await changed], ['active', ['pause', 'clear'], { threadId: listedId, status: 'active', origin: 'user' }, { sessionId: listedId }],
      'Resume Goal asks Codex to make it active as the user\'s own change, and the list is told');
    eq((await rowOf(engine, listedId)).goal.status, 'active', 'and the row shows it active');
    changed = nextChange(engine, listedId);
    const paused = await engine.pauseGoal(listedId);
    eq([paused.status, lastSet().params, await changed], ['paused', { threadId: listedId, status: 'paused', origin: 'user' }, { sessionId: listedId }], 'Pause Goal pauses it the same way');
    changed = nextChange(engine, listedId);
    eq([await engine.clearGoal(listedId), lastSet().method, lastSet().params, await changed], [true, 'thread/goal/clear', { threadId: listedId, origin: 'user' }, { sessionId: listedId }],
      'Clear Goal clears it as the user\'s change, and the list is told');
    eq(['goal' in (await rowOf(engine, listedId)), await engine.clearGoal(listedId)], [false, false], 'the row has no goal any more, and clearing again finds none');
    const set = await engine.setGoal(listedId, { objective: 'Write the release notes', status: 'paused', tokenBudget: 1000 });
    eq([set.objective, set.status, set.tokenBudget, lastSet().params], ['Write the release notes', 'paused', 1000,
      { threadId: listedId, objective: 'Write the release notes', status: 'paused', tokenBudget: 1000, origin: 'user' }], 'setGoal() gives Codex the objective, status and budget');
    eq([await codeOf(engine.setGoal(listedId, { status: 'finished' })), await codeOf(engine.setGoal(listedId, { tokenBudget: 0 }))],
      [['EngineError', 'unsupported', 'Codex has no goal status "finished"'], ['EngineError', 'unsupported', 'A goal\'s token budget is a whole number of tokens above 0, or null for none']],
      'a status Codex does not have, or a budget that is not a count of tokens, is refused here');

    /* ── an open conversation ── */
    const conv = await engine.createSession('/w');
    eq([await conv.readGoal(), conv.goal()], [null, null], 'a new conversation has no goal');
    const seen = [];
    const stop = conv.onGoal((g) => seen.push(g && g.status));
    await engine.setGoal(conv.id, { objective: 'Fix the flaky test', status: 'paused' });
    eq([seen, conv.goal().objective, conv.goal().actions], [['paused'], 'Fix the flaky test', ['resume', 'clear']], 'setting the goal of an open conversation tells it once, and goal() has it');
    await conv.resumeGoal();
    const end = await conv.send('goal complete');
    const gone = await new Promise((resolve) => { if (seen.length >= 4) resolve(true); const s = conv.onGoal(() => { if (seen.length >= 4) { s(); resolve(true); } }); });
    eq([end && end.type, gone, seen, conv.goal(), conv.achievedGoal() && conv.achievedGoal().tokensUsed], ['turnEnd', true, ['paused', 'active', 'complete', null], null, 100],
      'its own Resume makes it active, and when the model marks it complete during a turn the conversation hears that, with the tokens spent, and then that it is cleared');
    await engine.setGoal(conv.id, { objective: 'Fix the next flaky test', status: 'paused' });
    stop();
    eq([await conv.clearGoal(), seen.length, conv.goal()], [true, 5, null], 'a listener that stopped hears nothing more, and a cleared goal is null');
    conv.dispose();
    const opened = await engine.session(openedId, { cwd: '/w' });
    const first = opened.goal() || await new Promise((resolve) => { const s = opened.onGoal((g) => { s(); resolve(g); }); });
    eq([first && first.status, first && first.objective, gets(openedId) > 0], ['blocked', 'Keep the build green', true], 'a conversation opened again reads its goal when it opens');
    opened.dispose();

    /* ── a goal changed by another process, which sends this window nothing ── */
    const eager = createEngine({ channels: () => [channel({})], env: process.env, goalFreshMs: 0, listReuseMs: 0, quietListMs: 0 });
    try {
      await eager.listSessions();
      await eager._goalReads();
      const all = JSON.parse(fs.readFileSync(goalsFile, 'utf8'));
      all[listedId] = { ...all[listedId], status: 'budgetLimited', tokensUsed: 1000 };
      fs.writeFileSync(goalsFile, JSON.stringify(all));
      const told = nextChange(eager, listedId);
      await eager.listSessions();
      eq([await told, (await rowOf(eager, listedId)).goal.status], [{ sessionId: listedId }, 'budgetLimited'], 'a goal another process changed shows on a listing after the fresh time');
      /* The folder /old-project lists oldId, which has no goal. */
      const folders = { folders: ['/old-project', '/w'] };
      await eager.listSessions(folders);
      await eager._goalReads();
      const readsBefore = [gets(oldId), gets(listedId)];
      await eager.listSessions(folders);
      await eager._goalReads();
      eq(['goal' in (await rowOf(eager, oldId, folders)), gets(oldId), gets(listedId) > readsBefore[1]], [false, readsBefore[0], true],
        'and a listing after the fresh time reads again the goal of a row that has one, but not of a row that had none, as Codex\'s panel reads none while the window is idle');
    } finally { await eager.dispose(); }
  } catch (e) {
    bad(`the goal checks failed: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }

  /* ── refusals ── */
  const two = createEngine({ channels: () => [{ ...channel({ FAKE_CODEX_GOAL_HELD: heldId }), name: 'One' }, { ...channel({}), name: 'Two' }], env: process.env });
  try {
    eq(await codeOf(two.pauseGoal(heldId)), ['EngineError', 'elsewhere', 'Not paused: another Codex process has this conversation open. Change its goal there.'],
      'a goal Codex will not change because another process holds the conversation is refused with where to change it');
    const onTwo = await two.session(heldId, { channel: 'Two', cwd: '/w' });
    onTwo.dispose();
    const kept = await two.pauseGoal(heldId).then((g) => g && g.status, (e) => e && e.message);
    eq(kept, 'paused', 'but when this window\'s app-server of another channel still holds it, that one changes it');
  } finally { await two.dispose(); }

  const codexHome = tmp('codex-goals-home');
  const proc = tmp('codex-goals-proc');
  const lockedId = '01a2dddd-0000-7000-8000-0000000000e3';
  /* The process holding its lock and this window's extension host: made up, so that neither is this process, its
     app-servers or anything else that runs here (test/lib/fake-pids.js). */
  const HOLDER = fakePid(4545), HERE = fakePid(4000);
  {
    const f = path.join(codexHome, 'thread-writer-locks', `${lockedId}.lock`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, '');
    const st = fs.statSync(f, { bigint: true });
    const major = ((st.dev >> 8n) & 0xfffn) | ((st.dev >> 32n) & ~0xfffn);
    const minor = (st.dev & 0xffn) | ((st.dev >> 12n) & ~0xffn);
    fs.writeFileSync(path.join(proc, 'locks'), `1: FLOCK  ADVISORY  WRITE ${HOLDER} ${major.toString(16)}:${minor.toString(16).padStart(2, '0')}:${st.ino} 0 EOF\n`);
  }
  const locked = createEngine({ channels: () => [channel({ CODEX_HOME: codexHome })], env: { ...process.env, CODEX_HOME: codexHome }, proc, hostPid: HERE });
  try {
    eq(await codeOf(locked.clearGoal(lockedId)), ['EngineError', 'elsewhere', `Not cleared: it is open in another Codex process (pid ${HOLDER}). Change its goal there.`],
      'a conversation another process holds is refused before Codex is asked, naming where it is open');
    eq(requests().some((r) => r.method === 'thread/goal/clear' && r.params.threadId === lockedId), false, 'and the request does not reach Codex');
    eq(await locked.goalOf(lockedId), null, 'its goal can still be read');
  } finally { await locked.dispose(); }

  const none = createEngine({ channels: () => [channel({ FAKE_CODEX_NO_GOALS: '1' })], env: process.env });
  try {
    eq(await codeOf(none.goalOf(listedId)), ['EngineError', 'unsupported', 'This Codex has no conversation goals; a newer Codex has them'], 'a Codex without goals says so');
    const asked = requests().filter((r) => r.method === 'thread/goal/get').length;
    await none.listSessions();
    await none._goalReads();
    eq([requests().filter((r) => r.method === 'thread/goal/get').length, 'goal' in (await rowOf(none, listedId))], [asked, false],
      'and its listings read no goals and carry none');
    eq(await codeOf(none.pauseGoal(listedId)), ['EngineError', 'unsupported', 'This Codex has no conversation goals; a newer Codex has them'], 'nor does it pause one');
  } finally { await none.dispose(); }
  ok('the goal checks ran to the end');
  void wait;
};
