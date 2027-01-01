// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a scheduled task's conversation is gone, as the host's module of the scheduled tasks tells it
 * (src/agent-host/schedules.js targetGone) from the host's session table (src/agent-host/module-api.js), over the
 * engines' router (src/engines/index.js) with stand-in engines: the router's answer names the engines whose own list it
 * read (src/list-wanted.js LISTED), kept through the rows of a relaying host; the table holds an agent's whole list only
 * once a listing read it (wholeList), so that just after the host started, with only the conversations it has open in
 * the table, a conversation is not taken for gone, nor while its agent's listing failed or answered without asking its
 * program. A task that runs a command and wakes a conversation runs its command whatever became of that conversation:
 * at the wake the table is read again, and a conversation it says is gone has the result given up and the user told in
 * a window, or its lead supervisor told when it has one, the task left running.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const { createModuleApi } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  const schedules = require(path.join(root, 'src', 'agent-host', 'schedules.js'));
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
  const wanted = require(path.join(root, 'src', 'list-wanted.js'));
  const { notAsked } = wanted;
  /* The engines an answer names as read, sorted; null when it names none (or this build has no such mark). */
  const listedOf = (rows) => { const l = typeof wanted.listedOf === 'function' ? wanted.listedOf(rows) : null; return l ? [...l].sort() : null; };
  const carryListed = (from, to) => (typeof wanted.carryListed === 'function' ? wanted.carryListed(from, to) : to);
  const markListed = (rows, engines) => (typeof wanted.markListed === 'function' ? wanted.markListed(rows, engines) : rows);
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  const registry = require(path.join(root, 'src', 'engines', 'registry.js'));
  const { writeJson } = require(path.join(root, 'src', 'schedules', 'store.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  /* The conversations the host has open, and the one a task sends to, which Claude Code lists but the host has not
     opened. */
  const OPEN = ['c1a0d000-0000-4000-8000-00000000a001', 'c1a0d000-0000-4000-8000-00000000a002', 'c1a0d000-0000-4000-8000-00000000a003'];
  const TARGET = 'c1a0d000-0000-4000-8000-00000000a0ff';
  const LEAD = 'c1a0d000-0000-4000-8000-00000000a0aa';
  const OC_OPEN = 'ses_0000000000000000000000a001';
  const OC_TARGET = 'ses_0000000000000000000000a0ff';
  const rowsOf = (ids) => ids.map((id) => ({ id, cwd: '/w', title: `T ${id.slice(-3)}`, lastActiveAt: 1 }));

  /* Stand-in engines: Claude Code's list waits for `gate` and answers `rows`; Codex answers as with no app-server running
     (kept rows, not asked); OpenCode's list fails or answers `ocRows`. */
  function makeRouter() {
    const ctl = { gate: null, rows: rowsOf([...OPEN, TARGET]), ocFails: true, ocRows: rowsOf([OC_OPEN, OC_TARGET]), asked: 0 };
    const engines = {
      claude: { listSessions: async () => { ctl.asked++; if (ctl.gate) await ctl.gate; return ctl.rows.map((r) => ({ ...r })); } },
      codex: { listSessions: async () => notAsked([]) },
      opencode: { listSessions: async () => { if (ctl.ocFails) throw new Error('OpenCode did not start'); return ctl.ocRows.map((r) => ({ ...r })); } },
    };
    const router = createBackend({ engines: { claude: {}, codex: {}, opencode: {} }, loadEngine: (id) => ({ createEngine: () => engines[id] }), log: () => {} });
    return { router, ctl };
  }
  const rec = (engine, id) => ({ key: `${engine}:${id}`, id, engine, conv: { status: 'idle', title: `Open ${id.slice(-3)}`, cwd: '/w' }, clients: new Set() });
  function makeApi(router, extra = {}) {
    const records = new Map([...OPEN.map((id) => rec('claude', id)), rec('opencode', OC_OPEN)].map((r) => [r.key, r]));
    const { api } = createModuleApi({ records, backend: () => router, stateOf: () => 'stopped', log: () => {} });
    return Object.assign({}, api, { log: () => {}, emit: () => {}, windows: () => 0 }, extra);
  }
  /* Whether the table holds an agent's whole list; 'none' from a module API without wholeList(). */
  const whole = (api, engine) => (typeof api.wholeList === 'function' ? api.wholeList(engine) : 'none');
  const task = (engine, id) => ({ target: { kind: 'conversation', key: `${engine}:${id}`, engine, sessionId: id } });

  /* ── The router's answer says which engines' own lists it holds ── */
  {
    const { router, ctl } = makeRouter();
    const rows = await router.listSessions({ background: true });
    eq([rows.length, listedOf(rows)], [4, ['claude']], 'the router names the engines it read: not one that answered without asking its program, nor one whose listing failed');
    ctl.ocFails = false;
    const again = await router.listSessions({ background: true });
    eq(listedOf(again), ['claude', 'opencode'], 'and one whose listing works again');
    const copy = carryListed(again, again.map((r) => ({ ...r })));
    eq([listedOf(copy), listedOf(carryListed([], [1])), listedOf(markListed([], []))], [['claude', 'opencode'], null, []],
      'a copy of the rows keeps it, and rows that never had it have none');
    const hostText = fs.readFileSync(path.join(root, 'src', 'agent-host', 'host.js'), 'utf8');
    eq(/return require\('\.\.\/list-wanted'\)\.carryListed\(rows, rows\.map\(/.test(hostText), true, 'the rows a relaying host gives its modules keep it');
    const codexText = fs.readFileSync(path.join(root, 'src', 'engines', 'codex', 'index.js'), 'utf8');
    eq(/if \(!entry\) return Promise\.resolve\(notAsked\(mine\(marked\(lastListed\(o\)\)\)\)\);/.test(codexText), true,
      'Codex answers a background listing with no app-server running with rows it was not asked for');
  }

  /* ── Just after the host started ── */
  {
    const { router, ctl } = makeRouter();
    let open;
    ctl.gate = new Promise((r) => { open = r; });
    const api = makeApi(router);
    const part = schedules.create({ base: tmp('target-whole'), log: () => {} })(api);
    const first = api.sessions();
    eq([first.filter((r) => r.engine === 'claude').length, first.some((r) => r.sessionId === TARGET), whole(api, 'claude')], [3, false, false],
      'before its first listing ends the table has only the conversations the host has open, and not the whole list of any agent');
    let answer = 'waiting';
    const asked = part.targetGone(task('claude', TARGET)).then((v) => { answer = v; });
    await wait(60);
    eq(answer, 'waiting', 'whether a conversation is gone waits for the listing under way');
    open();
    await asked;
    eq([answer, whole(api, 'claude')], [false, true], 'and once that listing has ended, the conversation it lists is there');
    ctl.rows = rowsOf(OPEN);
    eq(await part.targetGone(task('claude', TARGET)), true, 'one the whole list leaves out is gone');
    part.dispose();
  }
  {
    /* The scheduler at the host's start: the module asked before any listing has ended (the core used to read the
       table as it was last read for a command's conversation). */
    const { router, ctl } = makeRouter();
    ctl.gate = new Promise(() => {});
    const api = makeApi(router);
    const part = schedules.create({ base: tmp('target-whole-b'), log: () => {} })(api);
    const t = task('claude', TARGET);
    eq([await Promise.race([part.targetGone(t, { fresh: false }), wait(80).then(() => 'waits')]), whole(api, 'claude'), api.sessions().some((r) => r.sessionId === TARGET)],
      ['waits', false, false], 'with the first listing not ended, a conversation missing from the table is not taken for gone');
    part.dispose();
  }

  /* ── An agent whose own list was not read ── */
  {
    const { router } = makeRouter();
    const api = makeApi(router);
    const part = schedules.create({ base: tmp('target-whole-c'), log: () => {} })(api);
    eq([await part.targetGone(task('opencode', OC_TARGET)), whole(api, 'opencode'), api.sessions().filter((r) => r.engine === 'opencode').length], [null, false, 1],
      'while an agent\'s listing fails, the conversation the host has open of it does not make another one gone');
    eq([await part.targetGone(task('codex', '019a0000-0000-7000-8000-0000000000ff')), whole(api, 'codex')], [null, false], 'nor while it answers without asking its program');
    part.dispose();
  }

  /* ── A task that runs a command and wakes a conversation ── */
  const shared = tmp('target-whole-shared');
  const trusted = tmp('target-whole-trusted');
  const trustOf = (p) => (p.startsWith(trusted) ? { state: 'trusted', of: fs.realpathSync(trusted), realPath: fs.realpathSync(trusted) } : { state: 'unknown', of: '' });
  async function commandHost({ lead = false } = {}) {
    const { router, ctl } = makeRouter();
    let open;
    ctl.gate = new Promise((r) => { open = r; });
    const runs = [], calls = [], notices = [], delivered = [];
    const commands = { run: (t, run) => new Promise((resolve) => runs.push({ id: t.id, run, end: resolve })), adopt: async () => ({ outcome: 'unknown', reason: 'keeper-gone: x' }), stop: () => '', sweep: () => {} };
    const dispatch = async (t, run) => {
      calls.push({ t, run });
      if (run.onHanding && run.onHanding() === false) return { outcome: 'skipped', reason: 'host-stopped: x' };
      if (run.onSubmitted) run.onSubmitted();
      return { outcome: 'done', reason: null, summary: 'Seen.', conversationKey: t.target.key };
    };
    const api = makeApi(router, {
      windows: () => 1,
      windowAction: async (name, args) => { if (name === 'notice') notices.push(args.text); return { outcome: 'shown' }; },
      deliver: async (key, text) => { delivered.push({ key, text }); return { outcome: 'submitted' }; },
    });
    const sdir = path.join(shared, lead ? 'with-lead' : 'no-lead');
    if (lead) {
      const target = keys.keyOf(registry.sourceIdOf('claude'), TARGET);
      const boss = keys.keyOf(registry.sourceIdOf('claude'), LEAD);
      fs.mkdirSync(path.join(sdir, 'supervisors'), { recursive: true });
      fs.writeFileSync(path.join(sdir, 'supervisors', 'stewards.json'), JSON.stringify({ stewards: { [boss]: { manages: [target], at: 1 } }, leads: { [target]: { lead: boss, term: 1, at: 1, why: 'first' } } }));
    }
    const base = tmp('target-whole-host');
    const part = schedules.create({ base, shared: sdir, log: () => {}, commands, trustOf, dispatch, settleMs: 50, pollMs: 50, askMs: 50 })(api);
    fs.mkdirSync(path.join(base, 'schedules', 'tasks'), { recursive: true, mode: 0o700 });
    writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, commands: true });
    const made = part.scheduler.create({ task: { kind: 'command', name: 'Build check', command: { line: './check.sh', cwd: trusted, timeoutMinutes: 30 }, wake: { when: 'failure' },
      target: { kind: 'conversation', key: `claude:${TARGET}`, engine: 'claude', sessionId: TARGET, cwd: trusted, title: 'Build triage' },
      prompt: 'Look at the build.', schedule: { type: 'every', minutes: 60 }, tz: 'UTC' } });
    return { part, ctl, open, runs, calls, notices, delivered, id: made.id, api };
  }
  const failed = (code) => ({ outcome: 'failed', reason: `exit: code ${code}`, summary: 'boom', command: { exitCode: code, tail: 'boom\n', news: true, log: '/l.log', bytes: 5 } });
  {
    const h = await commandHost();
    const st = () => h.part.scheduler.list({}).tasks.find((x) => x.task.id === h.id);
    eq(typeof h.id, 'string', 'a command task that wakes a conversation is made');
    h.part.scheduler.runNow({ id: h.id });
    await until(() => h.runs.length > 0 || (st() && st().state.status !== 'active'), 2000);
    eq([h.runs.length, st().state.status, st().state.pausedReason || null], [1, 'active', null],
      'just after the host started, its command runs, and the task is not paused for a conversation the table does not list yet');
    h.runs[0].end(failed(2));
    await wait(100);
    eq(h.calls.length, 0, 'its result does not go while the table is not read yet');
    h.open();
    await until(() => h.calls.length > 0);
    await until(() => (st().lastRuns[0].wake || {}).state === 'sent');
    eq([h.calls.length, h.calls[0].run.wake, (st().lastRuns[0].wake || {}).state, st().state.status], [1, true, 'sent', 'active'], 'and goes once the listing shows its conversation there');

    /* The conversation deleted: the whole list leaves it out. */
    h.ctl.rows = rowsOf(OPEN);
    h.part.scheduler.runNow({ id: h.id });
    await until(() => h.runs.length > 1);
    eq(h.runs.length, 2, 'the command runs with its conversation gone');
    h.runs[1].end(failed(3));
    await until(() => (st().lastRuns[0].wake || {}).state === 'given-up');
    await until(() => h.notices.length > 0);
    eq([h.calls.length, (st().lastRuns[0].wake || {}).state, (st().lastRuns[0].wake || {}).reason.split(':')[0], st().state.status, st().state.pausedReason || null],
      [1, 'given-up', 'target-gone', 'active', null], 'its result is given up without being sent, and the task keeps running');
    eq(h.notices, ['The result of scheduled task #1 "Build check" did not reach "Build triage": its target conversation is not among this machine\'s conversations. The task keeps running; edit it to wake another conversation.'],
      'the user is told in a window, with no supervisor leading that conversation');
    h.part.scheduler.runNow({ id: h.id });
    await until(() => h.runs.length > 2);
    h.runs[2].end(failed(4));
    await until(() => (st().lastRuns[0].wake || {}).state === 'given-up');
    await wait(100);
    eq([h.runs.length, h.notices.length, st().state.status], [3, 1, 'active'], 'it runs again at its next time, its result given up again without telling the user twice');
    h.part.dispose();
  }
  {
    const h = await commandHost({ lead: true });
    const st = () => h.part.scheduler.list({}).tasks.find((x) => x.task.id === h.id);
    h.open();
    h.ctl.rows = rowsOf(OPEN);
    h.part.scheduler.runNow({ id: h.id });
    await until(() => h.runs.length > 0);
    h.runs[0].end(failed(2));
    await until(() => h.delivered.length > 0);
    await wait(100);
    eq([h.delivered.length, h.delivered[0].key, h.notices.length, st().state.status], [1, `claude:${LEAD}`, 0, 'active'],
      'with a supervisor leading that conversation, the supervisor is told rather than the user');
    eq([/^Supervisor notice from Agent Tower, not a message from the user: The result of scheduled task #1 "Build check" did not reach "Build triage": /.test(h.delivered[0].text),
      h.delivered[0].text.includes('The task keeps running')], [true, true], 'as a supervisor notice from Agent Tower');
    h.part.dispose();
  }
};
