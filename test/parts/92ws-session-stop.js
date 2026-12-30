// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stop... on a row of the session list (src/session-list.js stopRow(), docs/protocol.md describeStop and 'stop'): on the
 * menu of one row whose source can stop it now, a modal that names what stopping stops, what keeps running and the
 * messages that wait to go in, then the source's 'stop' with the user's choice of those messages. Nothing is stopped
 * when the user cancels, or when the source does not say in time what it would stop.
 */
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  const now = () => now0;

  function setup({ trusted = true } = {}) {
    const { vscode, control } = fake.create({ trusted });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
    const shared = tmp('shared');
    const host = { vscode, registry, trusted: () => trusted, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (name) => path.join(shared, name), asksOf: () => 0, open: async () => 'nowhere', settings: () => ({}) };
    const asked = [];
    /* Notices without the time noticeTime puts before them. */
    const warned = [];
    const warnOf = vscode.window.showWarningMessage;
    vscode.window.showWarningMessage = (msg, ...rest) => {
      const o = rest.find((x) => x && typeof x === 'object');
      if (o && o.modal) asked.push([msg, o.detail, rest.filter((x) => typeof x === 'string')]); else warned.push(String(msg).replace(/^\[[^\]]*\] /, ''));
      return warnOf(msg, ...rest);
    };
    return { vscode, control, entries, host, asked, warned };
  }
  /* A source whose `plans` say what stopping each conversation stops, and that answers a stop with `answer`. */
  function source(id, list, { stop = true, plans = {}, answer = 'done', reason = '' } = {}) {
    const s = { protocol: 1, id, label: id === 'codex' ? 'Codex' : 'Claude Code', features: ['sessions'], sessions: list, calls: [],
      listSessions: async () => ({ sessions: s.sessions, cursor: null }),
      onDidChangeSessions: new fake.EventEmitter().event,
      sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true, ...(stop ? { stop: true } : {}), own: [] },
      runSessionAction: async (action, ids, args) => { s.calls.push([action, ids, args]); return { results: ids.map((x) => ({ sessionId: x, outcome: answer, reason })) }; },
      describeStop: async (ids) => ids.filter((x) => plans[x]).map((x) => ({ sessionId: x, ...plans[x] })),
      sessionForTab: () => null };
    return s;
  }
  const conv = (id, o = {}) => Object.assign({ sessionId: id, title: id, cwd: '/w', running: true, activity: 'working', createdAt: now0 - 30 * DAY,
    lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY }, o);
  const ctxOf = (list, id) => { const r = list.model().sections.flatMap((s) => s.rows).find((x) => x.id === id); return r ? r.ctx.stoppable : undefined; };
  const key = (s, id) => JSON.stringify([s, id]);
  const PLAN = { stops: ['its turn', "Claude Code's program (pid 4242)", 'the background command “npm test”'],
    keeps: ['the claude --bg session “Nightly report”', 'anything else it started outside its program; its Agent map stops each of those'], held: [],
    kept: 'Kept messages go in once its program has stopped, in a new one.' };

  /* ── On the menu ── */
  {
    const t = setup();
    const claude = source('claude-code', [conv('a', { stoppable: true }), conv('b'), conv('c', { stoppable: 'yes' })]);
    const other = source('codex', [conv('x', { stoppable: true })], { stop: false });
    t.entries.push({ id: 'claude-code', source: claude }, { id: 'codex', source: other });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh();
    const item = list.model().menu.find((m) => m.name === 'stop') || {};
    eq([item.title, item.when, item.group], ['Stop...', 'row && single && stoppable', '7_stop'], 'Stop... is an item for one row, in a group of its own');
    eq(['a', 'b', 'c', 'x'].map((id) => ctxOf(list, id)), [true, false, false, false],
      'a row its source marks stoppable has it; not one it does not mark (or marks with anything but true), nor one whose source has no sessionActions.stop');
    list.dispose();
  }

  /* ── The confirmation with nothing waiting to go in ── */
  {
    const t = setup();
    const claude = source('claude-code', [conv('a', { title: 'Night desk', stoppable: true })], { plans: { a: PLAN } });
    t.entries.push({ id: 'claude-code', source: claude });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh();
    await list.act('stop', [key('claude-code', 'a')]);
    eq(t.asked[0], ['Stop “Night desk”?', ['This stops:', '• its turn', "• Claude Code's program (pid 4242)", '• the background command “npm test”', '',
      'These keep running:', '• the claude --bg session “Nightly report”', '• anything else it started outside its program; its Agent map stops each of those'].join('\n'), ['Stop']],
    'it names what stops and what keeps running, with Stop alone (and Cancel) when no message waits');
    eq(claude.calls, [], 'cancelled, nothing is stopped');
    t.control.answer('Stop “Night desk”?', 'Stop');
    await list.act('stop', [key('claude-code', 'a')]);
    eq(claude.calls, [['stop', ['a'], { discardHeld: false }]], 'Stop sends the source its stop');
    list.dispose();
  }

  /* ── Messages waiting to go in: discard or keep ── */
  {
    const t = setup();
    const long = 'Please also update the README with the new flag, then run the whole test suite again';
    const held = [long, '', 'third', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
    const claude = source('claude-code', [conv('a', { title: 'Night desk', stoppable: true }), conv('b', { title: 'One', stoppable: true })],
      /* With nothing else to say than its turn, so that the twelve messages fit in the dialog, whose words are kept to a
         few lines (src/long-dialog.js; test/parts/92wl-session-long-dialogs.js has a plan that does not fit). */
      { plans: { a: { stops: ['its turn'], keeps: [], held, kept: PLAN.kept }, b: { stops: ['its turn'], keeps: [], held: ['only this'], kept: 'Kept messages go in once its turn has stopped.' } } });
    t.entries.push({ id: 'claude-code', source: claude });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh();
    t.control.answer('Stop “Night desk”?', 'Stop and Discard Messages');
    await list.act('stop', [key('claude-code', 'a')]);
    const detail = t.asked[0][1].split('\n');
    eq(detail.slice(detail.indexOf('12 messages wait to go in:')), ['12 messages wait to go in:', '• “Please also update the README with the new flag, then run t…”',
      '• (a message with no text)', '• “third”', '• “4”', '• “5”', '• “6”', '• “7”', '• “8”', '• “9”', '• “10”', '• and 2 more', PLAN.kept],
    'each waiting message by its first 60 characters, at most ten of them, then what becomes of kept ones');
    eq([t.asked[0][2], claude.calls.pop()], [['Stop and Keep Messages', 'Stop and Discard Messages'], ['stop', ['a'], { discardHeld: true }]],
      'two choices with messages waiting, Keep first, which Enter presses; Stop and Discard Messages sends discardHeld');
    t.control.answer('Stop “One”?', 'Stop and Keep Messages');
    await list.act('stop', [key('claude-code', 'b')]);
    eq([t.asked[1][1], claude.calls.pop()], [['This stops:', '• its turn', '', 'A message waits to go in:', '• “only this”', 'Kept messages go in once its turn has stopped.'].join('\n'),
      ['stop', ['b'], { discardHeld: false }]], 'one message is named as one; Stop and Keep Messages keeps them');
    list.dispose();
  }

  /* ── When it does not go ── */
  {
    const t = setup();
    const claude = source('claude-code', [conv('a', { title: 'Quiet', stoppable: true }), conv('n', { title: 'Unsaid', stoppable: true })],
      { plans: { a: PLAN }, answer: 'failed', reason: 'It has already ended.' });
    t.entries.push({ id: 'claude-code', source: claude });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh();
    t.control.answer('Stop “Quiet”?', 'Stop');
    await list.act('stop', [key('claude-code', 'a')]);
    await list.act('stop', [key('claude-code', 'n')]);
    eq(t.warned, ['“Quiet” did not stop entirely: It has already ended.', 'Not stopped: Claude Code did not say in time what stopping “Unsaid” would stop.'],
      'a stop that did not all go is said; with no word of what it would stop, nothing is asked or stopped');
    eq([t.asked.length, claude.calls.length], [1, 1], 'the second asked nothing and sent nothing');
    list.dispose();
  }

  /* ── Restricted Mode ── */
  {
    const t = setup({ trusted: false });
    const claude = source('claude-code', [conv('a', { title: 'Locked', stoppable: true })], { plans: { a: PLAN } });
    t.entries.push({ id: 'claude-code', source: claude });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh();
    t.control.answer('Stop “Locked”?', 'Stop');
    await list.act('stop', [key('claude-code', 'a')]);
    eq([t.asked.length, claude.calls.length], [0, 0], 'in Restricted Mode nothing is asked or stopped');
    list.dispose();
  }
};
