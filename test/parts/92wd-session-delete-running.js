// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Delete... and Stop... on a conversation that still runs with no tab, window or other program open on it, as one the
 * conversation host runs after its tab closed: its turn runs, it waits on a question or a permission, or its background
 * work runs (src/session-rules.js runsUnshown). One rule decides both: such a row has Stop... on its menu, and Delete...
 * asks once, in its confirmation, naming the ones that run and saying that they are stopped first. Once the user
 * confirms, each is stopped through the list's Stop path (the source's 'stop', its waiting messages discarded) and
 * deleted once its row no longer runs; one that does not stop is said, with why, and not deleted, while the others are.
 * Cancel does nothing. The sources here answer as the agents' sources do for such a row: they list it `live`, held by
 * the Agent Tower background process, and mark it `stoppable` only while a tab of it is open here.
 */
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const R = require(path.join(root, 'src', 'session-rules.js'));
  const now0 = 400 * DAY;
  const now = () => now0;
  const HOST = { kind: 'other', label: 'the Agent Tower background process', detail: [], running: true, background: true };
  const AGENTS = [['claude-code', 'Claude Code', 'Claude'], ['codex', 'Codex', 'Codex'], ['opencode', 'OpenCode', 'OpenCode'], ['antigravity', 'Antigravity', 'Antigravity']];
  /* What runs in it, as a source lists a conversation the host runs with no tab open. */
  const STATES = {
    turn: { activity: 'working' },
    question: { activity: 'waiting', waitingFor: { kind: 'question' } },
    permission: { activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash' } },
    background: { activity: 'background' },
  };
  const key = (s, id) => JSON.stringify([s, id]);

  eq([R.runsUnshown({ live: true, activity: 'working', elsewhere: [] }), R.runsUnshown({ live: true, activity: 'waiting', elsewhere: [] }),
    R.runsUnshown({ live: true, activity: 'background', elsewhere: [] }), R.runsUnshown({ live: true, activity: 'stopped', elsewhere: [] }),
    R.runsUnshown({ here: true, live: true, activity: 'working', elsewhere: [] }), R.runsUnshown({ live: true, activity: 'working', elsewhere: [{ kind: 'terminal', label: 't' }] }),
    R.runsUnshown({ activity: 'background', elsewhere: [] }), R.runsUnshown({ activity: 'working', elsewhere: [] })],
  [true, true, true, false, false, false, false, false],
  'runs with nothing open on it: a turn, a wait or background work its agent still runs (`live`); not idle, not open here or elsewhere, nor one its agent no longer runs');

  function setup() {
    const { vscode, control } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null };
    const shared = tmp('shared');
    const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (name) => path.join(shared, name), asksOf: () => 0, open: async () => 'nowhere', settings: () => ({}) };
    const asked = [];
    const warnOf = vscode.window.showWarningMessage;
    vscode.window.showWarningMessage = (msg, ...rest) => {
      const o = rest.find((x) => x && typeof x === 'object');
      if (o && o.modal) asked.push([msg, o.detail, rest.filter((x) => typeof x === 'string')]);
      return warnOf(msg, ...rest);
    };
    const errors = () => control.state.said.filter((s) => s.kind === 'error').map((s) => s.message);
    return { vscode, control, entries, host, asked, errors };
  }
  /* A source whose stop ends what runs in a conversation (its row then lists it stopped), unless `stops` says otherwise
     for it: 'refused' or 'failed' with `reason`, 'stays' for a stop its agent reports done while the conversation goes
     on running, or 'ended' for a stop refused with `reason` of one whose turn ended by itself meanwhile, which the next
     listing lists stopped. `stop` false for an agent that stops nothing. */
  function source(id, label, list, { stop = true, stops = {}, reason = '' } = {}) {
    const s = { protocol: 1, id, label, features: ['sessions'], sessions: list, calls: [],
      listSessions: async () => ({ sessions: s.sessions.map((x) => ({ ...x })), cursor: null }),
      onDidChangeSessions: new fake.EventEmitter().event,
      sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true, ...(stop ? { stop: true } : {}), own: [] },
      runSessionAction: async (action, ids, args) => {
        s.calls.push([action, ids, ...(action === 'stop' ? [args] : [])]);
        if (action === 'stop') {
          return { results: ids.map((x) => {
            const how = stops[x];
            if (how === 'refused' || how === 'failed') return { sessionId: x, outcome: how, reason };
            if (how === 'ended') {
              s.sessions = s.sessions.map((c) => (c.sessionId === x ? { ...c, activity: 'stopped', running: false, waitingFor: null } : c));
              return { sessionId: x, outcome: 'refused', reason };
            }
            if (how !== 'stays') s.sessions = s.sessions.map((c) => (c.sessionId === x ? { ...c, activity: 'stopped', running: false, waitingFor: null } : c));
            return { sessionId: x, outcome: 'done' };
          }) };
        }
        if (action === 'delete') s.sessions = s.sessions.filter((x) => !ids.includes(x.sessionId));
        return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) };
      },
      describeStop: async (ids) => ids.map((x) => ({ sessionId: x, stops: ['its turn'], keeps: [], held: [], kept: '' })),
      sessionForTab: (t) => (t && t.input && t.input.source === id ? t.input.sid : null) };
    return s;
  }
  const conv = (id, o = {}) => Object.assign({ sessionId: id, title: id, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 30 * DAY,
    lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY }, o);
  /* One its agent still runs with no tab open, in the conversation host. */
  const hosted = (id, state, o = {}) => conv(id, Object.assign({ live: true, running: true, elsewhere: [HOST] }, STATES[state], o));
  const rowOf = (list, k) => list.model().sections.flatMap((s) => s.rows).find((x) => x.key === k);
  const DETAIL_ONE = (who) => `This removes it from this computer. You can’t undo this. Files that ${who} changed stay as they are.`;
  const STOPS_ONE = 'It’s still running. Stop and Delete stops it first, and discards any messages waiting to go in.';

  /* ── Every agent, every kind of running, a tab open or not: a delete that waits for it to stop has Stop... ── */
  {
    const t = setup();
    const made = [];
    for (const [sid, label] of AGENTS) {
      const list = [];
      for (const state of Object.keys(STATES)) {
        list.push(hosted(`${sid}-${state}`, state, { title: `${label} ${state}` }));
        /* The same with its tab open here: the source marks it stoppable, as the agents' sources do for one open here. */
        list.push(conv(`${sid}-${state}-tab`, Object.assign({ title: `${label} ${state} tab`, running: true, stoppable: true }, STATES[state])));
      }
      const s = source(sid, label, list);
      t.entries.push({ id: sid, source: s });
      made.push([sid, s]);
    }
    t.control.setTabs(made.flatMap(([sid]) => Object.keys(STATES).map((state) => ({ label: `${sid} ${state}`, input: { source: sid, sid: `${sid}-${state}-tab` } }))));
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh();
    const seen = [];
    for (const [sid] of made) {
      for (const state of Object.keys(STATES)) {
        for (const id of [`${sid}-${state}`, `${sid}-${state}-tab`]) {
          const k = key(sid, id);
          const r = rowOf(list, k);
          t.asked.length = 0;
          await list.act('delete', [k]);
          const a = t.asked[0] || ['', '', []];
          /* What the delete did: refused because it runs, refused for another reason, or asked to stop it first. */
          const did = /still running/.test(a[1]) && /^Can’t delete/.test(a[0]) ? 'refused: running' : /^Can’t delete/.test(a[0]) ? 'refused: open'
            : a[2].includes('Stop and Delete') ? 'asks to stop first' : a[0] ? 'asks' : 'nothing';
          seen.push([id, did, r ? r.ctx.stoppable === true : 'no row']);
        }
      }
    }
    eq(seen.filter(([, did, stoppable]) => did === 'refused: running' && stoppable !== true), [],
      'no delete refuses a conversation as still running while its menu lacks Stop...');
    eq(seen.filter(([id]) => !id.endsWith('-tab')).map(([id, did, stoppable]) => [id, did, stoppable]),
      made.flatMap(([sid]) => Object.keys(STATES).map((state) => [`${sid}-${state}`, 'asks to stop first', true])),
      'with no tab open, a turn, a question, a permission or background work the host runs: Stop... on the menu, and Delete... asks to stop it first');
    eq(seen.filter(([id]) => id.endsWith('-tab')).map(([id, did, stoppable]) => [id, did, stoppable]),
      made.flatMap(([sid]) => Object.keys(STATES).map((state) => [`${sid}-${state}-tab`, 'refused: open', true])),
      'with its tab open here, Delete... says a chat has it open, as the Claude Code panel does, and Stop... is there');
    eq(made.flatMap(([, s]) => s.calls), [], 'none of those dialogs was answered, so nothing was stopped or deleted');
    list.dispose();
  }

  /* ── One OpenCode conversation waiting on a question, its tab closed ── */
  {
    const t = setup();
    const oc = source('opencode', 'OpenCode', [hosted('ses_q', 'question', { title: 'Pick a colour' })]);
    t.entries.push({ id: 'opencode', source: oc });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh();
    await list.act('delete', [key('opencode', 'ses_q')]);
    eq(t.asked, [['Delete “Pick a colour”?', `${DETAIL_ONE('OpenCode')}\n\n${STOPS_ONE}`, ['Stop and Delete']]],
      'one confirmation, which says it runs and that it is stopped first, with Stop and Delete (and Cancel)');
    eq(oc.calls, [], 'cancelled: nothing is stopped or deleted');
    t.control.answer('Delete “Pick a colour”?', 'Stop and Delete');
    await list.act('delete', [key('opencode', 'ses_q')]);
    eq(oc.calls, [['stop', ['ses_q'], { discardHeld: true }], ['delete', ['ses_q']]],
      'confirmed: its source stops it, with the messages that wait to go in discarded, then deletes it');
    await list.refresh();
    eq([t.asked.length, t.errors(), rowOf(list, key('opencode', 'ses_q'))], [2, [], undefined], 'no other dialog, no error, and the row is gone');
    list.dispose();
  }

  /* ── Several, some running: one confirmation, the running ones stopped first, then all deleted ── */
  {
    const t = setup();
    const cc = source('claude-code', 'Claude Code', [hosted('c1', 'background', { title: 'Nightly' })]);
    const cx = source('codex', 'Codex', [conv('x1', { title: 'Idle one' })]);
    const oc = source('opencode', 'OpenCode', [hosted('o1', 'permission', { title: 'Asks to run' })]);
    t.entries.push({ id: 'claude-code', source: cc }, { id: 'codex', source: cx }, { id: 'opencode', source: oc });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh();
    t.control.answer('Delete 3 conversations?', 'Stop and Delete');
    await list.act('delete', [key('claude-code', 'c1'), key('codex', 'x1'), key('opencode', 'o1')]);
    eq(t.asked.map((a) => [a[0], a[1].split('\n').slice(0, 3), a[2]]), [['Delete 3 conversations?', [
      'This removes them from this computer. You can’t undo this. Files that Claude, Codex and OpenCode changed stay as they are.', '',
      'Still running: “Nightly” and “Asks to run”. Stop and Delete stops them first, and discards any messages waiting to go in.'], ['Stop and Delete']]],
    'one confirmation for them all, naming those that run');
    eq([cc.calls, cx.calls, oc.calls], [[['stop', ['c1'], { discardHeld: true }], ['delete', ['c1']]], [['delete', ['x1']]],
      [['stop', ['o1'], { discardHeld: true }], ['delete', ['o1']]]], 'each running one is stopped before it is deleted; the idle one is deleted as before');
    eq([t.asked.length, t.errors()], [1, []], 'asked once, and nothing to say after');
    list.dispose();
  }

  /* ── One that does not stop: said, and not deleted; the others are ── */
  {
    const t = setup();
    const cc = source('claude-code', 'Claude Code', [hosted('c1', 'turn', { title: 'Will not stop' }), hosted('c2', 'question', { title: 'Stops' })],
      { stops: { c1: 'refused' }, reason: 'Not stopped: it is not open in this window.' });
    const cx = source('codex', 'Codex', [hosted('x1', 'turn', { title: 'Says done, runs on' }), conv('x2', { title: 'Idle' })], { stops: { x1: 'stays' } });
    t.entries.push({ id: 'claude-code', source: cc }, { id: 'codex', source: cx });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY, stopWaitMs: 60, stopPollMs: 10 });
    await list.refresh();
    t.control.answer('Delete 4 conversations?', 'Stop and Delete');
    await list.act('delete', [key('claude-code', 'c1'), key('claude-code', 'c2'), key('codex', 'x1'), key('codex', 'x2')]);
    eq([cc.calls.filter((c) => c[0] === 'delete'), cx.calls.filter((c) => c[0] === 'delete')], [[['delete', ['c2']]], [['delete', ['x2']]]],
      'the one whose stop was refused and the one still running after its stop are not deleted; the others are');
    eq(t.errors(), ['Couldn’t delete 2 conversations. The Agent Tower output channel lists them with the reasons.'], 'what was not deleted is said');
    list.dispose();
    const t1 = setup();
    const one = source('codex', 'Codex', [hosted('x1', 'turn', { title: 'Refuses' })], { stops: { x1: 'failed' }, reason: 'The conversation host did not answer.' });
    t1.entries.push({ id: 'codex', source: one });
    const l1 = L.createSessionList(t1.host, { now, since: now0 - 300 * DAY });
    await l1.refresh();
    t1.control.answer('Delete “Refuses”?', 'Stop and Delete');
    await l1.act('delete', [key('codex', 'x1')]);
    eq([t1.errors(), one.calls.filter((c) => c[0] === 'delete')], [['Couldn’t delete “Refuses”: it did not stop: The conversation host did not answer.'], []],
      'one that did not stop is said with its agent\'s reason, and not deleted');
    l1.dispose();
    const t2 = setup();
    const stays = source('codex', 'Codex', [hosted('x1', 'turn', { title: 'Runs on' })], { stops: { x1: 'stays' } });
    t2.entries.push({ id: 'codex', source: stays });
    const l2 = L.createSessionList(t2.host, { now, since: now0 - 300 * DAY, stopWaitMs: 60, stopPollMs: 10 });
    await l2.refresh();
    t2.control.answer('Delete “Runs on”?', 'Stop and Delete');
    await l2.act('delete', [key('codex', 'x1')]);
    eq([t2.errors(), stays.calls.map((c) => c[0])], [['Couldn’t delete “Runs on”: it was still running after it was stopped'], ['stop']],
      'one its agent said it stopped, whose row still runs, is not deleted');
    l2.dispose();
  }

  /* ── A stop refused because the turn ended by itself while the confirmation was up: its row no longer runs, so it is
     deleted; one refused that still runs is not, with the stop's reason ── */
  {
    const t = setup();
    const oc = source('opencode', 'OpenCode', [conv('ses_end', { title: 'Ended meanwhile', activity: 'working', running: true, stoppable: true }),
      conv('ses_runs', { title: 'Runs on', activity: 'working', running: true, stoppable: true })],
    { stops: { ses_end: 'ended', ses_runs: 'refused' }, reason: 'Not stopped: it is not open in this window.' });
    t.entries.push({ id: 'opencode', source: oc });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY, stopWaitMs: 60, stopPollMs: 10 });
    await list.refresh();
    t.control.answer('Delete 2 conversations?', 'Stop and Delete');
    await list.act('delete', [key('opencode', 'ses_end'), key('opencode', 'ses_runs')]);
    eq([oc.calls.filter((c) => c[0] === 'delete'), t.errors()], [[['delete', ['ses_end']]], ['Couldn’t delete “Runs on”: it did not stop: it is not open in this window.']],
      'its row read again after the refused stop no longer runs: it is deleted; the one still running is not, and said so with its agent\'s reason');
    list.dispose();
  }

  /* ── A turn OpenCode's background service runs, no tab of it anywhere: not `live`, its source marks it stoppable ── */
  {
    const t = setup();
    const oc = source('opencode', 'OpenCode', [conv('ses_svc', { title: 'Runs in the service', activity: 'working', running: true, stoppable: true,
      hover: ['A turn runs in OpenCode\'s background service'] })]);
    t.entries.push({ id: 'opencode', source: oc });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh();
    t.control.answer('Delete “Runs in the service”?', 'Stop and Delete');
    await list.act('delete', [key('opencode', 'ses_svc')]);
    eq([t.asked, oc.calls], [
      [['Delete “Runs in the service”?', `${DETAIL_ONE('OpenCode')}\n\n${STOPS_ONE}`, ['Stop and Delete']]],
      [['stop', ['ses_svc'], { discardHeld: true }], ['delete', ['ses_svc']]]],
    'one confirmation, then its source stops it and deletes it');
    list.dispose();
    const t2 = setup();
    const oc2 = source('opencode', 'OpenCode', [conv('ses_svc', { title: 'Runs in the service', activity: 'working', running: true, stoppable: true })]);
    t2.entries.push({ id: 'opencode', source: oc2 });
    const l2 = L.createSessionList(t2.host, { now, since: now0 - 300 * DAY });
    await l2.refresh();
    eq(rowOf(l2, key('opencode', 'ses_svc')).ctx.stoppable, true, 'its menu has Stop...');
    l2.dispose();
  }

  /* ── An agent that stops nothing, and work that has left its agent's program ── */
  {
    const t = setup();
    const plain = source('codex', 'Codex', [hosted('x1', 'turn', { title: 'Plain' })], { stop: false });
    const cc = source('claude-code', 'Claude Code', [conv('c1', { title: 'Left a command', activity: 'background', running: true })]);
    t.entries.push({ id: 'codex', source: plain }, { id: 'claude-code', source: cc });
    const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
    await list.refresh();
    await list.act('delete', [key('codex', 'x1')]);
    await list.act('delete', [key('claude-code', 'c1')]);
    eq([t.asked.map((a) => a.slice(0, 3)), rowOf(list, key('codex', 'x1')).ctx.stoppable, rowOf(list, key('claude-code', 'c1')).ctx.stoppable], [[
      ['Can’t delete “Plain” yet', 'It’s still running. Delete it once it stops.', []],
      ['Can’t delete “Left a command” yet', 'Work it started outside Claude Code is still running. Its Agent map stops that work.', []]], false, false],
    'where its agent cannot stop it, or only work outside its agent\'s program runs, which Stop... leaves running, the delete still waits and no Stop... is offered');
    eq([plain.calls, cc.calls], [[], []], 'nothing is stopped or deleted');
    list.dispose();
  }
};
