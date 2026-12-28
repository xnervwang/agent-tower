// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96zf-codex-undo.js, loaded through FAKE_CODEX_EXTRA: turns that
 * change files on disk and report them as Codex 0.177 does. What it keeps of each thread is in the JSON file
 * FAKE_UNDO_STATE.
 *
 *   thread/start, thread/resume, thread/read   a thread in the request's folder, with the turns kept
 *   thread/turns/list             the turns kept, oldest first, with their items
 *   thread/revert                 drops beforeTurnId and every later turn, as Codex does, leaving the files as they are
 *   turn/start                    a message "edit <JSON>" is a turn that makes the changes the JSON lists and replies
 *                                 "Edited."; "hold" runs until turn/interrupt; any other text replies "Done.". The JSON is
 *                                 { cd?, batches: [[change, ...], ...] }: each batch one fileChange item, applied to the
 *                                 files at once, `cd` a folder a command item runs in before them. A change is
 *                                 { path, kind: 'add', content } | { path, kind: 'delete' } |
 *                                 { path, kind: 'update', diff, content, move? }, `path` and `move` relative to the
 *                                 thread's folder, `diff` the hunks Codex reports and `content` the file after them. As
 *                                 Codex 0.177 reports them, a change's path is absolute, a deleted file's diff is its
 *                                 content, and a moved file's diff ends with "Moved to: <path>". Each batch sends
 *                                 turn/diff/updated too
 */
const fs = require('fs');
const path = require('path');
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');

const stateFile = process.env.FAKE_UNDO_STATE || '';
const read = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch (_) { return {}; } };
/* Written whole through a file beside it: a reader, a test or another stand-in, finds the old content or the new. */
const write = (s) => { if (stateFile) { const tmp = `${stateFile}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, stateFile); } };
const running = new Map();
let seq = 0;
const threadId = () => `01a3${(process.pid % 0x10000).toString(16).padStart(4, '0')}-0000-7000-8000-${String(++seq).padStart(12, '0')}`;
const textOf = (input) => ((input || []).find((c) => c && c.type === 'text') || {}).text || '';

function threadOf(fake, id, kept) {
  return { ...fake.thread(id, kept.cwd), turns: [] };
}

/* Makes `c` on the files under `cwd` and answers it as a fileChange item's change. */
function change(cwd, c) {
  const abs = path.join(cwd, c.path);
  if (c.kind === 'add') {
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, c.content);
    return { path: abs, kind: { type: 'add' }, diff: c.content };
  }
  if (c.kind === 'delete') {
    const was = fs.readFileSync(abs, 'utf8');
    fs.unlinkSync(abs);
    return { path: abs, kind: { type: 'delete' }, diff: was };
  }
  const to = c.move ? path.join(cwd, c.move) : abs;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, c.content);
  if (to !== abs) fs.unlinkSync(abs);
  return { path: abs, kind: { type: 'update', move_path: c.move ? to : null }, diff: c.move ? `${c.diff}\n\nMoved to: ${to}` : c.diff };
}

function runTurn(fake, id, turnId, input) {
  const s = read();
  const kept = s[id];
  const text = textOf(input);
  const user = { type: 'userMessage', id: `u-${turnId}`, content: input, clientId: null };
  const turn = { id: turnId, items: [user], status: 'inProgress', startedAt: Math.floor(Date.now() / 1000) };
  kept.turns.push(turn);
  write(s);
  const n = (m, p) => fake.send({ method: m, params: { threadId: id, turnId, ...p } });
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  n('item/completed', { item: user, completedAtMs: Date.now() });
  if (text === 'hold') { running.set(id, turnId); return; }
  const items = [];
  if (text.startsWith('edit ')) {
    const plan = JSON.parse(text.slice(5));
    if (plan.cd) {
      const cmd = { type: 'commandExecution', id: `c-${turnId}`, command: 'true', cwd: path.join(kept.cwd, plan.cd), status: 'completed', commandActions: [],
        aggregatedOutput: '', exitCode: 0, durationMs: 1, processId: null, source: 'agent' };
      items.push(cmd);
      n('item/completed', { item: cmd, completedAtMs: Date.now() });
    }
    plan.batches.forEach((batch, i) => {
      const item = { type: 'fileChange', id: `f-${turnId}-${i}`, status: 'completed', changes: batch.map((c) => change(kept.cwd, c)) };
      items.push(item);
      n('item/completed', { item, completedAtMs: Date.now() });
      n('turn/diff/updated', { diff: item.changes.map((c) => `diff --git a/${path.basename(c.path)} b/${path.basename(c.path)}\n${c.diff}`).join('\n') });
    });
  }
  const reply = { type: 'agentMessage', id: `a-${turnId}`, text: items.length ? 'Edited.' : 'Done.' };
  items.push(reply);
  const s2 = read();
  const t2 = s2[id].turns.find((t) => t.id === turnId);
  t2.items.push(...items);
  t2.status = 'completed';
  write(s2);
  n('item/completed', { item: reply, completedAtMs: Date.now() });
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

function handle(method, params, fake) {
  const id = String((params && params.threadId) || '');
  switch (method) {
    case 'thread/start': {
      const tid = threadId();
      const s = read();
      s[tid] = { cwd: params.cwd, turns: [] };
      write(s);
      const t = threadOf(fake, tid, s[tid]);
      fake.threads.set(tid, t);
      fake.reply({ thread: t, model: 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'medium', approvalPolicy: 'never', sandbox: { type: 'dangerFullAccess' } });
      return true;
    }
    case 'thread/resume': {
      const s = read();
      if (!s[id]) return false;
      const t = threadOf(fake, id, s[id]);
      fake.threads.set(id, t);
      fake.reply({ thread: t, model: 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'medium', approvalPolicy: 'never', sandbox: { type: 'dangerFullAccess' } });
      return true;
    }
    case 'thread/read': {
      const s = read();
      if (!s[id]) return false;
      fake.reply({ thread: threadOf(fake, id, s[id]) });
      return true;
    }
    case 'thread/turns/list': {
      const s = read();
      if (!s[id]) return false;
      fake.reply({ data: s[id].turns.map((t) => ({ id: t.id, status: t.status, items: t.items, startedAt: t.startedAt, completedAt: t.startedAt, error: null })), nextCursor: null });
      return true;
    }
    case 'thread/revert': {
      const s = read();
      if (!s[id]) return false;
      const at = s[id].turns.map((t) => t.id).indexOf(params.beforeTurnId);
      if (at < 0) { fake.fail(`turn not found: ${params.beforeTurnId}`); return true; }
      s[id].turns = s[id].turns.slice(0, at);
      write(s);
      fake.reply({ thread: threadOf(fake, id, s[id]), turnsBackwardsCursor: null, itemsBackwardsCursor: null });
      fake.send({ method: 'thread/reverted', params: { threadId: id } });
      return true;
    }
    case 'turn/start': {
      const s = read();
      if (!s[id]) return false;
      const turnId = `turn-${++seq}`;
      fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      setImmediate(() => runTurn(fake, id, turnId, params.input));
      return true;
    }
    case 'turn/interrupt': {
      const turnId = running.get(id);
      fake.reply({});
      if (turnId) {
        running.delete(id);
        const s = read();
        const t = s[id].turns.find((x) => x.id === turnId);
        if (t) t.status = 'interrupted';
        write(s);
        fake.send({ method: 'turn/completed', params: { threadId: id, turn: { id: turnId, items: [], status: 'interrupted', error: null } } });
      }
      return true;
    }
    default:
      return false;
  }
}

module.exports = { handle };
