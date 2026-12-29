// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a model's scheduled task sends, on the host's side (src/agent-host/schedule-requests.js aimOf, and the target
 * the host's schedules module makes of it, src/agent-host/schedules.js): `to`, the key of a conversation as the messages
 * list gives it, sends to that one, which the host finds in its session table, not a closed temporary one (an archived
 * one is sent to as any other), in a folder not marked untrusted; `new_in`, a folder, starts a new conversation there each time, of the agent that
 * asked unless `agent` names another, temporary with `temporary`, only in a folder the windows trust, with the agent's
 * own model, effort and mode, recording the asking conversation's mode where the agent is its own; one whose new
 * conversations would run every tool without asking (OpenCode with its permission prompts off, Claude Code starting in
 * Bypass permissions, or Codex in Full access, opts.startsIn) is made too, kept as such (permission.unasked, no mode recorded) for the
 * approval to say so; refused where the agent's program is not here, and while the windows' switch for such tasks is
 * off. Neither given, the task sends to the conversation that asked, as before. The
 * tools' list says where each task sends and who made it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const requests = H('schedule-requests.js');
  const schedules = H('schedules.js');
  const { writeJson } = require(path.join(root, 'src', 'schedules', 'store.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const word = (r) => String((r && (r.refused || r.reason)) || '').split(':')[0];

  /* ── The parameters that name the target ── */
  {
    const aim = (call) => requests.aimOf(call);
    eq(aim({ name: 'N' }), null, 'with neither to nor new_in no target is named');
    eq(aim({ to: 'codex:0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61' }), { kind: 'conversation', key: 'codex:0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61' }, 'to names a conversation by its key');
    eq(aim({ new_in: '/work/project', agent: 'codex', temporary: true }), { kind: 'new', cwd: '/work/project', agent: 'codex', temporary: true },
      'new_in names a folder, with the agent and whether the conversations are temporary');
    eq(aim({ new_in: '/work/project' }), { kind: 'new', cwd: '/work/project', agent: '', temporary: false }, 'which are the asking agent\'s and not temporary when not given');
    eq([word(aim({ to: 'codex:x', new_in: '/work' })), word(aim({ agent: 'codex' })), word(aim({ temporary: true, to: 'codex:x' })), word(aim({ new_in: 'work' })),
      word(aim({ new_in: '/work', temporary: 'yes' })), word(aim({ to: '' })), word(aim({ to: 3 }))],
    ['target', 'target', 'target', 'target', 'target', 'target', 'target'],
    'both, agent or temporary without new_in, a folder that is not absolute, a temporary that is not true or false, and a key that is no text are refused');
    eq(requests.fieldsOf({ name: 'N', prompt: 'P', every_minutes: 10, to: 'codex:x', tz: 'UTC' }, 'create', { now: () => 1, zone: '' }).refused, undefined,
      'the target\'s parameters are known to create');
    eq(requests.fieldsOf({ id: 'abcdef012345', new_in: '/w', agent: 'codex', temporary: true }, 'update', { now: () => 1, zone: '' }), {}, 'and to update, which takes them apart from the fields');
  }

  /* ── The host's module ── */
  const CLAUDE = '00000000-0000-4000-8000-0000000000c1';
  const CODEX = '00000000-0000-7000-8000-0000000000d1';
  const ARCHIVED = '00000000-0000-7000-8000-0000000000d2';
  const SHUT = '00000000-0000-7000-8000-0000000000d3';
  const P = tmp('target-project'), O = tmp('target-other'), U = tmp('target-untrusted');
  /* A folder where Claude Code's new conversations start in Bypass permissions, and one where Codex's start in Full
     access, which the engine says only once it has asked Codex (main.js codexStartsIn). */
  const B = path.join(P, 'bypass');
  const F = path.join(P, 'full');
  fs.mkdirSync(B, { recursive: true });
  fs.mkdirSync(F, { recursive: true });
  const startsIn = (engine, cwd) => {
    if (engine === 'claude') return cwd === B ? 'bypassPermissions' : '';
    if (engine === 'codex') return new Promise((resolve) => setTimeout(() => resolve(cwd === F ? 'approval=never sandbox=dangerFullAccess reviewer=user' : 'approval=on-request sandbox=workspaceWrite reviewer=user'), 10));
    return '';
  };
  const base = tmp('target-host');
  const listeners = new Set();
  const api = {
    log: () => {},
    handle: () => ({ dispose: () => {} }),
    emit: () => {},
    onEvent(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    conversations: () => [{ id: CLAUDE, engine: 'claude' }, { id: CODEX, engine: 'codex' }],
    record: (key) => (key === `claude:${CLAUDE}` ? { key, id: CLAUDE, engine: 'claude', title: 'Supervisor', cwd: P } : null),
    relist: async () => {},
    sessions: () => [
      { sourceId: 'claude-code', sessionId: CLAUDE, engine: 'claude', cwd: P, title: 'Supervisor' },
      { sourceId: 'codex', sessionId: CODEX, engine: 'codex', cwd: O, title: 'Release notes' },
      { sourceId: 'codex', sessionId: ARCHIVED, engine: 'codex', cwd: O, title: 'Old work' },
      { sourceId: 'codex', sessionId: SHUT, engine: 'codex', cwd: U, title: 'Elsewhere' },
    ],
    hostKeyOf: (sourceId, sessionId) => `${sourceId === 'claude-code' ? 'claude' : sourceId}:${sessionId}`,
    programHere: async (engine) => engine !== 'antigravity',
    runsUnasked: (engine) => engine === 'opencode',
  };
  const trustOf = (p) => (p.startsWith(U) ? { state: 'untrusted', of: p } : p.startsWith(P) || p.startsWith(O) ? { state: 'trusted', of: p } : { state: 'unknown', of: p });
  const part = schedules.create({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, log: () => {}, confirmMs: 300, pollMs: 20, requestPollMs: 50,
    trustOf, permissionOf: (key) => ({ [`claude:${CLAUDE}`]: 'acceptEdits', [`codex:${CODEX}`]: 'on-request/workspaceWrite/user' }[key] || ''),
    closedTemporary: () => false, startsIn })(api);
  const dir = path.join(base, 'schedules', 'requests');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const switches = (newConversations) => writeJson(path.join(base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true, newConversations });
  switches(true);
  let n = 0;
  const feed = (id, engine, ev) => { for (const fn of [...listeners]) fn({ id, engine, ev }); };
  /* A call the conversation made, then the request it wrote, and the host's answer. */
  const ask = async (who, op, call) => {
    if (who === 'claude') feed(CLAUDE, 'claude', { type: 'toolCall', id: `t${++n}`, name: 'Bash', input: { command: `python3 "/p/hooks/schedule-task.py" ${op} <<'EOF'\n${JSON.stringify(call)}\nEOF` } });
    else feed(CODEX, 'codex', { type: 'toolCall', id: `t${++n}`, name: `work_plan_schedule_${op}`, input: call });
    const id = `0000000${++n}-0000-4000-8000-000000000000`.slice(-36);
    writeJson(path.join(dir, `${id}.json`), { format: 1, id, op, caller: who === 'claude' ? `claude:${CLAUDE}` : `codex:${CODEX}`, via: who === 'claude' ? 'command' : 'tool', call, at: Date.now(), zone: 'UTC' });
    part.requests.pump();
    const file = path.join(dir, `${id}.result.json`);
    return (await until(() => fs.existsSync(file), 5000)) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  };
  const taskOf = (id) => (part.scheduler.list({}).tasks.find((x) => x.task.id === id) || {}).task || null;
  const base1 = { prompt: 'Look at the release notes.', every_minutes: 60 };

  const other = await ask('claude', 'create', Object.assign({ name: 'Notes', to: `codex:${CODEX}` }, base1));
  eq(other && other.outcome, 'submitted', 'a task for another conversation, named by its key, is submitted');
  const ot = other && taskOf(other.id);
  eq(ot && [ot.target, ot.createdBy, ot.permission, ot.trust.trusted, ot.whenClosed],
    [{ kind: 'conversation', key: `codex:${CODEX}`, engine: 'codex', sessionId: CODEX, cwd: O, title: 'Release notes' }, { kind: 'model', key: `claude:${CLAUDE}`, title: 'Supervisor' },
      { recorded: 'on-request/workspaceWrite/user' }, true, true],
    'it sends to that conversation, its folder and title the host\'s, with that conversation\'s mode and folder\'s trust, made by the one that asked');
  const self = await ask('claude', 'create', Object.assign({ name: 'Mine', to: `claude-code:${CLAUDE}` }, base1));
  eq(self && taskOf(self.id).target.key, `claude:${CLAUDE}`, 'its own key in the messages list\'s form sends to itself');
  eq([word(await ask('claude', 'create', Object.assign({ name: 'X', to: 'codex:00000000-0000-7000-8000-0000000000ff' }, base1))),
    word(await ask('claude', 'create', Object.assign({ name: 'X', to: `codex:${SHUT}` }, base1))),
    word(await ask('claude', 'create', Object.assign({ name: 'X', to: 'nobody:abc' }, base1)))],
  ['target-unknown', 'untrusted', 'target-unknown'],
  'a conversation the host does not list, one in a folder marked untrusted and a key of no agent are refused');
  /* Archived in a window's session list (a project's record in the shared folder, which the host reads for every
     project): archiving changes only its place in the list and when the list deletes it, so a task for it is made as
     for any other. */
  const sessionStore = require(path.join(root, 'src', 'session-store.js'));
  const marks = sessionStore.createStore({ key: '98f9a7c0a7c0a7c0' });
  const markArchived = async (on) => {
    marks.archive([['codex', ARCHIVED]], on);
    await until(() => { marks.flush(); return sessionStore.archivedIn().has(sessionStore.storeKey('codex', ARCHIVED)) === on; }, 5000);
  };
  await markArchived(true);
  let shelved = null;
  try { shelved = await ask('claude', 'create', Object.assign({ name: 'Old work check', to: `codex:${ARCHIVED}` }, base1)); } finally { await markArchived(false); marks.dispose(); }
  eq([shelved && shelved.outcome, shelved && shelved.id && (taskOf(shelved.id) || {}).target], ['submitted',
    { kind: 'conversation', key: `codex:${ARCHIVED}`, engine: 'codex', sessionId: ARCHIVED, cwd: O, title: 'Old work' }],
    'a task for an archived conversation is made, sending to it, as for one not archived');

  const fresh = await ask('claude', 'create', Object.assign({ name: 'Daily check', new_in: P }, base1));
  eq(fresh && fresh.outcome, 'submitted', 'a task that starts a new conversation in a folder each time is submitted');
  const ft = fresh && taskOf(fresh.id);
  eq(ft && [ft.target, ft.permission, ft.trust.trusted, ft.trust.realPath],
    [{ kind: 'new', engine: 'claude', cwd: P, settings: { model: '', effort: '', permissionMode: '' } }, { recorded: 'acceptEdits' }, true, P],
    'of the asking agent, with its own model, effort and mode, its new conversations held to the asking conversation\'s mode, in a trusted folder');
  const temp = await ask('claude', 'create', Object.assign({ name: 'Temp check', new_in: O, agent: 'codex', temporary: true }, base1));
  const tt = temp && taskOf(temp.id);
  eq(tt && [tt.target.engine, tt.target.temporary, tt.target.cwd, tt.permission], ['codex', true, O, { recorded: '' }],
    'another agent\'s temporary one, whose mode is not the asking agent\'s to compare, records none');
  eq([word(await ask('claude', 'create', Object.assign({ name: 'X', new_in: path.join(P, 'missing') }, base1))),
    word(await ask('claude', 'create', Object.assign({ name: 'X', new_in: U }, base1))),
    word(await ask('claude', 'create', Object.assign({ name: 'X', new_in: P, agent: 'nobody' }, base1))),
    word(await ask('claude', 'create', Object.assign({ name: 'X', new_in: P, agent: 'antigravity' }, base1)))],
  ['folder', 'untrusted', 'agent', 'agent-missing'],
  'a folder that is not there, one not trusted, an agent not known, and one not installed are refused');
  /* New conversations that would run every tool without asking: made, waiting for the approval that says so. */
  const ocUnasked = await ask('codex', 'create', Object.assign({ thread: CODEX, name: 'OpenCode look', new_in: P, agent: 'opencode' }, base1));
  const clBypass = await ask('codex', 'create', Object.assign({ thread: CODEX, name: 'Claude look', new_in: B, agent: 'claude-code' }, base1));
  eq([ocUnasked && ocUnasked.outcome, clBypass && clBypass.outcome], ['submitted', 'submitted'],
    'a new conversation that would run every tool unasked, OpenCode\'s with its prompts off and Claude Code\'s starting in Bypass permissions, is submitted');
  const ou = ocUnasked && taskOf(ocUnasked.id), cb = clBypass && taskOf(clBypass.id);
  eq([ou && ou.permission, ou && ou.approval.state, cb && cb.permission, cb && cb.target.engine],
    [{ recorded: '', unasked: true }, 'pending', { recorded: '', unasked: true }, 'claude'],
    'it is kept as running every tool unasked, with no mode recorded, and waits for the user\'s approval');
  const cxFull = await ask('codex', 'create', Object.assign({ thread: CODEX, name: 'Codex look', new_in: F }, base1));
  const cf = cxFull && taskOf(cxFull.id);
  eq([cxFull && cxFull.outcome, cf && cf.target.engine, cf && cf.permission, cf && cf.approval.state], ['submitted', 'codex', { recorded: '', unasked: true }, 'pending'],
    'so is one of the asking Codex conversation\'s own agent whose new conversations start in Full access, as the engine answers once it has asked Codex');
  eq(ft && ft.permission, { recorded: 'acceptEdits' }, 'one that would not is kept as before, held to the asking conversation\'s mode');
  switches(false);
  eq(word(await ask('claude', 'create', Object.assign({ name: 'X', new_in: P }, base1))), 'new-off', 'with the switch for new conversations off it is refused');
  switches(true);

  /* The lists, and who changes and deletes. */
  const listed = await ask('claude', 'list', {});
  const row = (id) => (listed.tasks || []).find((x) => x.id === id) || {};
  eq([row(other.id).sendsTo, row(fresh.id).sendsTo, row(temp.id).sendsTo, row(self.id).sendsTo, row(other.id).madeBy],
    [`"Release notes" (codex:${CODEX})`, `a new conversation in ${P} each time (Claude Code)`, `a new temporary conversation in ${O} each time (Codex)`, 'this conversation', 'this conversation'],
    'the list says where each task sends: the other conversation by its title and key, or the folder and agent of its new ones');
  const theirs = await ask('codex', 'list', { thread: CODEX });
  eq(((theirs.tasks || []).find((x) => x.id === other.id) || {}).madeBy, `"Supervisor" (claude-code:${CLAUDE})`, 'and to the conversation it sends to, which conversation made it');
  const moved = await ask('claude', 'update', { id: self.id, to: `codex:${CODEX}` });
  const mt = taskOf(self.id);
  eq([moved && moved.outcome, mt.target.key, mt.permission], ['submitted', `codex:${CODEX}`, { recorded: 'on-request/workspaceWrite/user' }],
    'a change of the target sends it to the new one, with that one\'s mode, waiting for approval');
  const stopped = await ask('codex', 'delete', { thread: CODEX, id: other.id });
  eq([stopped && stopped.outcome, stopped && stopped.waitsForUser], ['stopped', true], 'the conversation it sends to stops it, and the user is asked');
  const gone = await ask('claude', 'delete', { id: other.id });
  eq([gone && gone.outcome, taskOf(other.id)], ['deleted', null], 'the conversation that made it deletes it');
  part.dispose();
};
