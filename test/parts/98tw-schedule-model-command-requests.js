// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A model's request for a task that runs a command, through the requests folder in the host's module of the scheduled
 * tasks (src/agent-host/schedule-requests.js, schedules.js), with a stand-in for the commands: the command, folder,
 * time limit and condition the tool gives; its folder this conversation's or one in it, trusted, its command of the
 * one shape and its script one Agent Tower can run; its result waking this conversation, another, or a new one each
 * time, as a prompt task of a model's may, one that runs every tool without asking kept so for the approval to say;
 * listed with its command; approved only with the hash of the command and the key of the files shown, its files kept;
 * the delete of one the model made stopping its command first.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const schedules = H('schedules.js');
  const M = require(path.join(root, 'src', 'schedules', 'model-command.js'));
  const { writeJson } = require(path.join(root, 'src', 'schedules', 'store.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const THREAD = '00000000-0000-7000-8000-0000000000d1';
  const OTHER = '00000000-0000-7000-8000-0000000000d2';
  const work = fs.realpathSync(tmp('model-cmd-work'));
  const sub = path.join(work, 'tools');
  fs.mkdirSync(sub);
  const outside = fs.realpathSync(tmp('model-cmd-out'));
  fs.writeFileSync(path.join(work, 'check.sh'), '#!/bin/sh\necho checked\n');
  fs.writeFileSync(path.join(work, 'plain.sh'), 'echo no line\n');
  fs.writeFileSync(path.join(sub, 'deep.sh'), '#!/bin/sh\necho deep\n');

  const base = tmp('model-cmd-host');
  const listeners = new Set();
  const handlers = new Map();
  const api = {
    log: () => {},
    handle(name, fn) { handlers.set(name, fn); return { dispose: () => handlers.delete(name) }; },
    emit: () => {},
    onEvent(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    conversations: () => [{ id: THREAD, engine: 'codex' }, { id: OTHER, engine: 'codex' }],
    record: () => null,
    sessions: () => [{ sourceId: 'codex', engine: 'codex', sessionId: THREAD, cwd: work, title: 'Build triage' }, { sourceId: 'codex', engine: 'codex', sessionId: OTHER, cwd: work, title: 'Release notes' }],
    hostKeyOf: (sourceId, sessionId) => `${sourceId}:${sessionId}`,
    sourceIdOf: (e) => e,
  };
  const feed = (id, ev) => { for (const fn of [...listeners]) fn({ id, engine: 'codex', ev }); };
  const runs = [], stops = [];
  const commands = {
    run: (task, run) => new Promise((resolve) => runs.push({ id: task.id, run, end: resolve })),
    adopt: async () => ({ outcome: 'unknown', reason: 'keeper-gone: x' }),
    stop: (id, reason) => { stops.push([id, reason]); const r = runs.find((x) => x.id === id && !x.ended); if (!r) return ''; r.ended = true; setTimeout(() => r.end({ outcome: 'failed', reason: `stopped: ${reason}`, summary: '', command: { stopped: reason } }), 30); return r.run.runId; },
    sweep: () => {},
    proposalOf: async (c) => M.proposalOf(c, { env: process.env, envFrom: 'login-shell' }),
  };
  const modes = { [`codex:${THREAD}`]: 'auto', [`codex:${OTHER}`]: 'approval=never sandbox=dangerFullAccess reviewer=user' };
  const part = schedules.create({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, log: () => {}, confirmMs: 300, pollMs: 20, requestPollMs: 50, commands,
    trustOf: (p) => (p.startsWith(work) ? { state: 'trusted', of: fs.realpathSync(p), realPath: fs.realpathSync(p) } : { state: 'unknown', of: p }), permissionOf: (k) => modes[k] || '' })(api);
  const dir = path.join(base, 'schedules', 'requests');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true, commands: true, newConversations: true });
  let n = 0;
  const ask = async (op, call) => {
    const c = Object.assign({ thread: THREAD }, call);
    feed(THREAD, { type: 'toolCall', id: `x${++n}`, name: `work_plan_schedule_${op}`, input: c });
    const id = `0000000${n}-0000-4000-8000-000000000000`;
    writeJson(path.join(dir, `${id}.json`), { format: 1, id, op, caller: `codex:${THREAD}`, via: 'tool', call: c, at: Date.now(), zone: 'UTC' });
    part.requests.pump();
    const file = path.join(dir, `${id}.result.json`);
    const got = await until(() => fs.existsSync(file), 5000);
    return got ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  };
  const taskOf = (id) => part.scheduler.list({}).tasks.find((x) => x.task.id === id).task;
  const why = (r) => (r && r.outcome === 'refused' ? String(r.reason).split(':')[0] : r && r.outcome);
  const make = { name: 'Nightly check', prompt: 'The check failed. Find the cause.', every_minutes: 60 };

  /* ── Made ── */
  const made = await ask('create', Object.assign({ command: './check.sh --since 1d', wake_when: 'output', timeout_minutes: 10 }, make));
  eq(why(made), 'submitted', 'a command task is submitted for the user\'s approval');
  const t = taskOf(made.id);
  eq([t.kind, t.command.line, t.command.cwd, t.command.timeoutMinutes, t.command.origin, t.wake, t.target.key, t.prompt, t.trust.realPath, t.needs, t.permission],
    ['command', './check.sh --since 1d', work, 10, 'model', { when: 'output' }, `codex:${THREAD}`, make.prompt, work, ['wake-conversation', 'model-command'], { recorded: 'auto' }],
    'it runs the command in this conversation\'s folder, wakes this conversation when it says, its prompt the message before the result');
  eq([why(await ask('create', Object.assign({ command: './check.sh', cwd: outside }, make))), why(await ask('create', Object.assign({ command: 'tools/deep.sh' }, make))),
    why(await ask('create', Object.assign({ command: './plain.sh' }, make))), why(await ask('create', Object.assign({ command: './gone.sh' }, make))),
    why(await ask('create', Object.assign({ cwd: work, wake_when: 'always' }, make))), why(await ask('create', Object.assign({ command: './check.sh', wake_when: 'sometimes' }, make)))],
  ['cwd', 'command-shape', 'command-script', 'command-script', 'command', 'wake_when'],
  'a folder outside this conversation\'s, a bare path, a script without #! or one not there, a folder or condition without a command, or an unknown condition is refused');
  const deep = await ask('create', Object.assign({ command: './deep.sh', cwd: sub }, make, { name: 'Deep' }));
  eq([why(deep), taskOf(deep.id).command.cwd], ['submitted', sub], 'a folder in this conversation\'s is one it may run in');

  /* ── Whom it wakes ── */
  const other = await ask('create', Object.assign({ command: './check.sh', to: `codex:${OTHER}` }, make, { name: 'Other' }));
  const ot = taskOf(other.id);
  eq([why(other), ot.target.key, ot.permission, ot.trust.realPath], ['submitted', `codex:${OTHER}`, { recorded: 'approval=never sandbox=dangerFullAccess reviewer=user', unasked: true }, work],
    'its result may wake another conversation; one that runs every tool without asking is kept so, for the approval to say it');
  const fresh = await ask('create', Object.assign({ command: './check.sh', new_in: work, agent: 'codex' }, make, { name: 'Fresh' }));
  eq([why(fresh), taskOf(fresh.id).target.kind, taskOf(fresh.id).target.cwd, taskOf(fresh.id).needs], ['submitted', 'new', work, ['wake-new', 'model-command']], 'or a new conversation each time in a folder');
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  eq([V.unaskedWarning(ot).slice(0, 40), V.unaskedWarning(t)], ['The conversation it wakes runs every too', ''], 'the approval of one waking a conversation that runs every tool without asking warns of it');

  /* ── Listed, and changed ── */
  const listed = await ask('list', {});
  const row = listed.tasks.find((x) => x.id === made.id);
  eq([row.kind, row.command, row.cwd, row.timeoutMinutes, row.wakeWhen, row.madeCommand, row.lastResult], ['command', './check.sh --since 1d', work, 10, 'output', 'a model', null], 'the list gives its command, folder, time limit and condition');
  const prompt = await ask('create', Object.assign({}, make, { name: 'Prompt' }));
  eq(why(await ask('update', { id: prompt.id, command: './check.sh' })), 'kind-fixed', 'a prompt task does not become one that runs a command');
  const up = await ask('update', { id: made.id, command: './check.sh --since 2d' });
  eq([why(up), taskOf(made.id).command.line, taskOf(made.id).revision], ['submitted', './check.sh --since 2d', 2], 'its command changed is a new revision that waits for approval');

  /* ── Approved ── */
  const view = await handlers.get('schedules.commandView')({ id: made.id });
  eq([view.origin, view.argv, path.basename(view.files[0].real), view.script, view.hash === M.hashOf(taskOf(made.id).command), view.again],
    ['model', [fs.realpathSync('/bin/sh'), path.join(work, 'check.sh'), '--since', '2d'], 'check.sh', '#!/bin/sh\necho checked\n', true, false],
  'what its approval shows: what runs, its files, its script and the hash of its command');
  const approve = (a) => handlers.get('schedules.approve')(Object.assign({ id: made.id, revision: 2 }, a));
  eq([(await approve({ command: view.hash })).refused.split(':')[0], (await approve({ command: view.hash, fingerprint: 'other' })).conflict], ['window-old', 2],
    'approval without the key of the files shown is from a window that shows none; with another key it is a conflict');
  const ok = await approve({ command: view.hash, fingerprint: view.key });
  eq([ok.state.status, taskOf(made.id).approval.fingerprint.length, fs.existsSync(path.join(base, 'schedules', 'tasks', `${made.id}.approved`, 'meta.json'))], ['active', 2, true], 'with the files shown it is approved, and their texts kept');

  /* ── Deleted ── */
  await handlers.get('schedules.runNow')({ id: made.id });
  await until(() => runs.some((x) => x.id === made.id));
  const gone = await ask('delete', { id: made.id });
  eq([why(gone), stops.find((s) => s[0] === made.id), !!part.scheduler.list({}).tasks.find((x) => x.task.id === made.id)], ['deleted', [made.id, 'delete'], false],
    'the model\'s delete of the task it made stops its command first, then removes it');
  part.dispose();
};
