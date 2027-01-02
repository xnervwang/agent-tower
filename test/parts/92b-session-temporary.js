// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Temporary conversations in the session list (src/session-list.js, src/session-store.js): started from the New bar or
 * registered by their source, left out of every section, given a grace period, written to the store, once closed,
 * deleted by their source when it ends, kept or deleted at once from the notification, and never made temporary by a
 * source once the user has written to them; an archived one is made temporary as one not archived is. Closing one
 * starts its countdown at the tab event, whatever still runs in it, and one never sent a message is deleted at once.
 * The countdown's lines sit above the list, a button pressed once it no longer applies says why, a closed conversation
 * takes no message, and another project's window on the same folder takes it as temporary too.
 */
const path = require('path');

const MIN = 60e3;
const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  let clock = now0;
  const now = () => clock;

  function setup({ shared = tmp('shared'), folder = tmp('ws') } = {}) {
    clock = now0;
    const { vscode, control } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(folder) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
    const host = { vscode, registry, trusted: () => control.state.trusted, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({ tempMinutes: 10 }) };
    return { vscode, control, entries, host, shared, folder };
  }
  /* A made-up source that can start and delete temporary conversations; with `refuse` set to a reason, it refuses
     deletes with that reason. */
  function source(id, list, { features = ['sessions', 'temporary'], made = '' } = {}) {
    const ev = new fake.EventEmitter();
    const s = {
      protocol: 1, id, label: id, features, sessions: list, calls: [], made, refuse: '',
      listSessions: async () => ({ sessions: s.sessions.slice(), cursor: null }),
      onDidChangeSessions: ev.event, changed: () => ev.fire(),
      sessionActions: { open: ['tab', 'sidebar'], create: ['tab', 'sidebar'], rename: true, delete: true, own: [] },
      runSessionAction: async (action, ids, args) => {
        s.calls.push([action, ids, args]);
        if (action === 'create') return { results: [{ sessionId: s.made, outcome: 'done' }] };
        if (action === 'delete' && s.refuse) return { results: ids.map((x) => ({ sessionId: x, outcome: 'refused', reason: s.refuse })) };
        if (action === 'delete') s.sessions = s.sessions.filter((x) => !ids.includes(x.sessionId));
        return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) };
      },
      sessionForTab: (tab) => (tab && tab.input && tab.input.source === id ? tab.input.sid : null),
      reveal: async () => true,
    };
    return s;
  }
  const conv = (id, o = {}) => Object.assign({ sessionId: id, title: id, cwd: '/w', activity: 'stopped', createdAt: now0 - DAY, lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY }, o);
  const tab = (sid) => ({ label: sid, input: { source: 'codex', sid } });
  const allRows = (list) => list.model().sections.flatMap((x) => x.rows.map((r) => r.id));
  const deletes = (s) => s.calls.filter((c) => c[0] === 'delete').map((c) => [c[1], c[2]]);

  /* ── Started from the New bar, left out of the list, deleted after the grace period ── */
  {
    const t = setup();
    const codex = source('codex', [conv('keep', { title: 'Ordinary' })], { made: 'tmp1' });
    t.entries.push({ id: 'codex', source: codex });
    const list = L.createSessionList(t.host, { now });
    const told = [];
    list.onDidChangeTemporary((e) => told.push(e.sourceId));
    await list.refresh();
    eq(await list.create('codex', 'tab', '', { temporary: true }), 'done', 'the New bar starts a temporary conversation');
    eq(codex.calls.find((c) => c[0] === 'create')[2], { where: 'tab', temporary: true }, 'and asks its source for one with temporary: true');
    codex.sessions.push(conv('tmp1', { title: 'Scratch question', createdAt: now0, lastActiveAt: now0, lastUserAt: now0 }));
    t.control.setTabs([tab('tmp1')], 0);
    await list.refresh({ relist: true });
    eq([list.isTemporary('codex', 'tmp1'), list.temporaryIds('codex'), told.includes('codex'), allRows(list), list.model().counts.all],
      [true, ['tmp1'], true, ['keep'], 1],
      'it is temporary, its source got onDidChangeTemporary, and no section of the list shows or counts it');
    t.control.answer('Temporary conversation "Scratch question" was closed', undefined);
    t.control.setTabs([], 0);
    clock = now0 + MIN;
    await list.refresh();
    const rec = list.store().record('codex', 'tmp1').temp;
    const said = t.control.state.said.find((x) => /Temporary conversation "Scratch question" was closed\. It will be deleted in 10 minutes\./.test(x.message));
    eq([rec.closedAt, rec.deleteAt, !!said, said && said.buttons, deletes(codex)], [now0 + MIN, now0 + 11 * MIN, true, ['Keep', 'Delete Now', 'Open'], []],
      'closing it stores the closing and due times at once, and this window shows the notice');
    eq((list.model().sections.find((x) => x.key === 'closed') || { rows: [] }).rows.map((r) => r.id), [], 'it is not listed under Recently closed');
    clock = now0 + 11 * MIN + 1000;
    await list.refresh();
    await list.deleteDueTemps();
    eq([deletes(codex), list.isTemporary('codex', 'tmp1'), codex.sessions.map((x) => x.sessionId)], [[[['tmp1'], { temporary: true }]], false, ['keep']],
      'once the time is up its source is asked to delete it with temporary: true, and its record goes');
    list.dispose();
  }

  /* ── The due time is kept on disk: a window started after it has passed deletes at its first refresh ── */
  {
    const shared = tmp('shared');
    const folder = tmp('ws');
    const t1 = setup({ shared, folder });
    const c1 = source('codex', [conv('t2', { title: 'Left behind', createdAt: now0, lastUserAt: now0 })]);
    t1.entries.push({ id: 'codex', source: c1 });
    const one = L.createSessionList(t1.host, { now });
    await one.refresh();
    eq(one.addTemporary('codex', 't2', { by: 'source' }), { ok: true, reason: '' }, 'a source registers a conversation it started as temporary');
    eq(one.addTemporary('codex', 't2', { by: 'source' }), { ok: true, reason: '' }, 'and registering it again is no error');
    t1.control.setTabs([tab('t2')], 0);
    await one.refresh({ relist: true });
    t1.control.setTabs([], 0);
    clock = now0 + MIN;
    await one.refresh();
    const due = one.store().record('codex', 't2').temp.deleteAt;
    one.dispose();
    /* The window and its timer are gone. Later, another window of the project starts. */
    clock = due + 30 * MIN;
    const t2 = setup({ shared, folder });
    clock = due + 30 * MIN;
    const c2 = source('codex', [conv('t2', { title: 'Left behind', createdAt: now0, lastUserAt: now0 })]);
    t2.entries.push({ id: 'codex', source: c2 });
    const two = L.createSessionList(t2.host, { now });
    await two.refresh();
    await two.deleteDueTemps();
    eq([due, deletes(c2)], [now0 + 11 * MIN, [[['t2'], { temporary: true }]]],
      'the next start deletes a temporary conversation whose time ran out while no window was there');
    two.dispose();
  }

  /* ── Keep, Delete Now, a refused delete, and one shown again ── */
  {
    const t = setup();
    const fresh = { createdAt: now0, lastUserAt: now0 };
    const codex = source('codex', [conv('a', { title: 'Kept one', ...fresh }), conv('b', { title: 'Gone now', ...fresh }), conv('c', { title: 'Back again', ...fresh })]);
    t.entries.push({ id: 'codex', source: codex });
    const list = L.createSessionList(t.host, { now });
    await list.refresh();
    for (const id of ['a', 'b', 'c']) list.addTemporary('codex', id);
    t.control.setTabs([tab('a'), tab('b'), tab('c')], 0);
    await list.refresh({ relist: true });
    t.control.answer('"Kept one" was closed', 'Keep');
    t.control.answer('"Gone now" was closed', 'Delete Now');
    t.control.setTabs([tab('c')], 0);
    clock = now0 + MIN;
    await list.refresh();
    await new Promise((r) => setTimeout(r, 20));
    await list.deleteDueTemps();
    await list.refresh({ relist: true });
    eq([list.isTemporary('codex', 'a'), allRows(list).includes('a'), deletes(codex)], [false, true, [[['b'], { temporary: true }]]],
      'Keep makes it ordinary and back in the list; Delete Now deletes it at once');
    t.control.setTabs([], 0);
    clock = now0 + 2 * MIN;
    await list.refresh();
    t.control.setTabs([tab('c')], 0);
    clock = now0 + 3 * MIN;
    await list.refresh();
    eq(list.store().record('codex', 'c').temp, { by: 'source', addedAt: now0, closedAt: 0, deleteAt: 0 }, 'one opened again within the grace period has it cleared');
    t.control.setTabs([], 0);
    clock = now0 + 4 * MIN;
    await list.refresh();
    codex.refuse = 'it is open in a terminal';
    clock = now0 + 20 * MIN;
    await list.refresh();
    await list.deleteDueTemps();
    eq([list.isTemporary('codex', 'c'), deletes(codex).length], [true, 2], 'when its source refuses the delete, the record stays for the next try');
    list.dispose();
  }

  /* ── A source that starts temporary conversations in some places only ── */
  {
    const t = setup();
    const claude = source('claude-code', [], { made: '' });
    claude.sessionActions = { open: ['tab', 'sidebar'], create: ['tab', 'sidebar'], temporary: ['tab'], rename: true, delete: true, own: [] };
    t.entries.push({ id: 'claude-code', source: claude });
    const list = L.createSessionList(t.host, { now });
    await list.refresh();
    const src = list.model().sources.find((x) => x.id === 'claude-code');
    eq([src.temporary, src.temporaryAt], [true, ['tab']], 'the model tells the page where the source starts temporary conversations');
    eq([await list.create('claude-code', 'sidebar', '', { temporary: true }), claude.calls.find((c) => c[0] === 'create')[2], list.temporaryIds('claude-code')],
      ['done', { where: 'tab', temporary: true }, []], 'asked for one in the sidebar, it is started in a tab, and with no id yet the list registers nothing itself');
    list.dispose();
  }

  /* ── What cannot be made temporary ── */
  {
    const t = setup();
    const codex = source('codex', [conv('old', { title: 'Old talk', lastUserAt: now0 - DAY }), conv('mine', { title: 'Open one', lastUserAt: now0 - DAY })]);
    const plain = source('opencode-plus', [conv('o1')], { features: ['sessions'] });
    t.entries.push({ id: 'codex', source: codex }, { id: 'opencode-plus', source: plain });
    const lines = [];
    t.host.say = (line) => lines.push(line);
    const list = L.createSessionList(t.host, { now });
    await list.refresh();
    eq([list.addTemporary('codex', 'old', { by: 'supervisor' }).ok, list.isTemporary('codex', 'old')], [false, false],
      'a source cannot make temporary a conversation the user wrote to over two minutes ago');
    eq([list.addTemporary('opencode-plus', 'o1').ok, await list.create('opencode-plus', 'tab', '', { temporary: true })], [false, 'nowhere'],
      'a source without the feature cannot make one temporary, and the New bar starts no temporary conversation in it');
    t.control.setTabs([tab('mine')], 0);
    await list.refresh();
    const row = list.model().sections.flatMap((x) => x.rows).find((r) => r.id === 'mine');
    eq([row.ctx.tempable, list.model().menu.some((m) => m.name === 'makeTemp' && m.when === 'row && tempable')], [true, true],
      'an ordinary conversation open here offers Make Temporary in its menu');
    t.control.answer('Make "Open one" temporary?', 'Make Temporary');
    eq(await list.act('makeTemp', ['["codex","mine"]']), 'done', 'and the user makes it temporary after saying yes');
    eq(lines.filter((l) => /made temporary/.test(l)), ['session list: "Open one" made temporary'],
      'the output channel says it was made temporary, as it says when one is kept');
    await list.refresh();
    eq([list.isTemporary('codex', 'mine'), list.store().record('codex', 'mine').temp.by, allRows(list).includes('mine')], [true, 'convert', false],
      'it is temporary and leaves the list');
    list.dispose();
  }

  /* ── An archived conversation, made temporary as one not archived is ── */
  {
    const t = setup();
    const codex = source('codex', [conv('shelf', { title: 'Shelved one', lastUserAt: now0 - DAY })]);
    t.entries.push({ id: 'codex', source: codex });
    const list = L.createSessionList(t.host, { now });
    await list.refresh();
    list.store().archive([['codex', 'shelf']], true);
    t.control.setTabs([tab('shelf')], 0);
    await list.refresh();
    const row = list.model().sections.flatMap((x) => x.rows).find((r) => r.id === 'shelf');
    eq([row && row.archived, row && row.ctx.tempable], [true, true], 'an archived conversation open here offers Make Temporary in its menu, as one not archived does');
    t.control.answer('Make "Shelved one" temporary?', 'Make Temporary');
    eq(await list.act('makeTemp', ['["codex","shelf"]']), 'done', 'and the user makes it temporary after saying yes');
    await list.refresh();
    eq([list.isTemporary('codex', 'shelf'), allRows(list).includes('shelf')], [true, false], 'it is temporary and leaves the list');
    list.dispose();
  }

  /* ── A source that leaves lastUserAt out, and one the list has not shown yet ── */
  {
    const t = setup();
    const codex = source('codex', [conv('aged', { title: 'Archived long ago', lastUserAt: 0, createdAt: now0 - 25 * DAY }), conv('bare', { title: 'No times', createdAt: 0, lastUserAt: 0 })]);
    t.entries.push({ id: 'codex', source: codex });
    const list = L.createSessionList(t.host, { now });
    await list.refresh();
    eq([list.addTemporary('codex', 'aged', { by: 'supervisor' }).ok, list.isTemporary('codex', 'aged')], [false, false],
      'without lastUserAt, a conversation started over two minutes ago is refused');
    eq([list.addTemporary('codex', 'bare', { by: 'source' }).ok, list.isTemporary('codex', 'bare')], [false, false],
      'and one listed with neither a start time nor a last user message does not count as new');
    eq(list.addTemporary('codex', 'later', { by: 'source' }), { ok: true, reason: '' }, 'one the list has not shown yet is taken');
    codex.sessions.push(conv('later', { title: 'Old after all', createdAt: now0 - 3 * DAY, lastUserAt: 0 }));
    await list.refresh({ relist: true });
    eq([list.isTemporary('codex', 'later'), list.store().record('codex', 'later').temp], [false, null],
      'and once it is listed and turns out older than that, its record goes before it can be closed and deleted');
    await list.refresh();
    eq(allRows(list).includes('later'), true, 'and it shows in the list again');
    eq(list.addTemporary('codex', 'later2', { by: 'source' }).ok, true, 'a new conversation the list has not shown yet is taken');
    codex.sessions.push(conv('later2', { title: 'New indeed', createdAt: now0, lastUserAt: now0 }));
    await list.refresh({ relist: true });
    eq(list.isTemporary('codex', 'later2'), true, 'and it stays temporary once listed');
    codex.sessions.push(conv('warm', { title: 'Prepared early', createdAt: now0 - 4 * 60e3, lastUserAt: now0 }));
    await list.refresh({ relist: true });
    eq([list.addTemporary('codex', 'warm', { by: 'source' }).ok, list.isTemporary('codex', 'warm')], [true, true],
      'one whose first message the user just sent is new, though the agent started it minutes before');
    eq(list.addTemporary('codex', 'warm2', { by: 'source' }).ok, true, 'one the list has not shown yet is new too');
    codex.sessions.push(conv('warm2', { title: 'Prepared early, listed late', createdAt: now0 - 4 * 60e3, lastUserAt: now0 }));
    codex.sessions.push(conv('used', { title: 'Written to long ago', lastUserAt: now0 - 10 * 60e3 }));
    await list.refresh({ relist: true });
    eq([list.isTemporary('codex', 'warm2'), list.addTemporary('codex', 'used', { by: 'source' }).ok], [true, false],
      'once listed, the one not shown before stays temporary; one the user last wrote to more than two minutes ago is refused');
    list.dispose();
  }

  /* ── A process that outlives its tab: the window that closed the tab still tells the user once the process ends ── */
  {
    const t = setup();
    const claude = source('claude-code', [conv('slow', { title: 'Slow to exit', createdAt: now0, lastUserAt: now0 })]);
    const tabOf = (sid) => ({ label: sid, input: { source: 'claude-code', sid } });
    t.entries.push({ id: 'claude-code', source: claude });
    const list = L.createSessionList(t.host, { now });
    await list.refresh();
    list.addTemporary('claude-code', 'slow', { by: 'source' });
    t.control.setTabs([tabOf('slow')], 0);
    await list.refresh({ relist: true });
    claude.sessions = [conv('slow', { title: 'Slow to exit', createdAt: now0, lastUserAt: now0, elsewhere: [{ kind: 'other', label: 'claude', detail: ['pid 41'], running: true }] })];
    t.control.setTabs([], 0);
    clock = now0 + MIN;
    await list.refresh({ relist: true });
    const notice = () => t.control.state.said.filter((x) => /Temporary conversation "Slow to exit" was closed/.test(x.message)).length;
    eq([list.store().record('claude-code', 'slow').temp.closedAt, notice()], [0, 0], 'with its process still running after the tab closed, it is not closed yet');
    claude.sessions = [conv('slow', { title: 'Slow to exit', createdAt: now0, lastUserAt: now0 })];
    clock = now0 + MIN + 5000;
    await list.refresh({ relist: true });
    eq([list.store().record('claude-code', 'slow').temp.closedAt, notice()], [now0 + MIN + 5000, 1], 'once the process ends, this window tells the user');
    list.dispose();
  }

  /* ── A list that fails to come in time at the refresh that sees the tab close: the notice still comes here ── */
  {
    const t = setup();
    const claude = source('claude-code', [conv('late', { title: 'Late list', createdAt: now0, lastUserAt: now0 })]);
    let failing = false;
    const listed = claude.listSessions;
    claude.listSessions = async (a) => (failing ? { sessions: null } : listed(a));
    t.entries.push({ id: 'claude-code', source: claude });
    const list = L.createSessionList(t.host, { now });
    await list.refresh();
    list.addTemporary('claude-code', 'late', { by: 'source' });
    t.control.setTabs([{ label: 'late', input: { source: 'claude-code', sid: 'late' } }], 0);
    await list.refresh({ relist: true });
    failing = true;
    t.control.setTabs([], 0);
    clock = now0 + 10e3;
    await list.refresh({ relist: true });
    failing = false;
    clock = now0 + 20e3;
    await list.refresh({ relist: true });
    clock = now0 + 30e3;
    await list.refresh({ relist: true });
    const said = t.control.state.said.filter((x) => /Temporary conversation "Late list" was closed/.test(x.message)).length;
    eq([list.store().record('claude-code', 'late').temp.closedAt > 0, said], [true, 1],
      'once the late list comes, this window, which showed the conversation, tells the user');
    list.dispose();
  }

  /* ── A new conversation its source lists only a refresh after its tab has closed ── */
  {
    const t = setup();
    const claude = source('claude-code', []);
    t.entries.push({ id: 'claude-code', source: claude });
    const list = L.createSessionList(t.host, { now });
    await list.refresh();
    eq(list.addTemporary('claude-code', 'unlisted', { by: 'source' }).ok, true, 'the source registers a conversation its list does not have yet');
    t.control.setTabs([{ label: 'unlisted', input: { source: 'claude-code', sid: 'unlisted' } }], 0);
    clock = now0 + 3000;
    await list.refresh({ relist: true });
    t.control.setTabs([], 0);
    clock = now0 + 5000;
    await list.refresh({ relist: true });
    claude.sessions = [conv('unlisted', { title: 'Listed late', createdAt: now0, lastUserAt: now0 })];
    clock = now0 + 8000;
    await list.refresh({ relist: true });
    const said = t.control.state.said.filter((x) => /Temporary conversation "Listed late" was closed/.test(x.message)).length;
    eq([list.store().record('claude-code', 'unlisted').temp.closedAt, said], [now0 + 8000, 1],
      'once its source lists it as closed, the window that registered it tells the user');
    list.dispose();
  }
  const said = (t, re) => t.control.state.said.filter((x) => re.test(x.message));
  const settle = () => new Promise((r) => setTimeout(r, 20));

  /* ── Closed at the tab event while a turn and background work still run ── */
  {
    const t = setup();
    const fresh = { createdAt: now0, lastUserAt: now0, lastReplyAt: now0 };
    const codex = source('codex', [conv('busy', { title: 'Still busy', ...fresh, activity: 'working', running: true, backgroundCount: 2 }),
      conv('quiet', { title: 'All done', ...fresh })]);
    t.entries.push({ id: 'codex', source: codex });
    const list = L.createSessionList(t.host, { now });
    await list.refresh();
    list.addTemporary('codex', 'busy');
    list.addTemporary('codex', 'quiet');
    t.control.setTabs([tab('busy'), tab('quiet')], 0);
    await list.refresh({ relist: true });
    t.control.setTabs([tab('quiet')], 0);
    clock = now0 + MIN;
    t.control.fireTabs({ closed: [] });
    const rec = list.store().record('codex', 'busy').temp;
    const told = said(t, /Temporary conversation "Still busy" was closed/);
    eq([rec.closedAt, rec.deleteAt, rec.title, told.length, told[0] && /stop 2 running background commands or sub-agents/.test(told[0].message), told[0] && told[0].buttons, list.closedTemporary('codex', 'busy')],
      [now0 + MIN, now0 + 11 * MIN, 'Still busy', 1, true, ['Keep', 'Delete Now', 'Open'], true],
      'the tab event starts the countdown even for one still running a turn and background work, and the notice says how many running commands and sub-agents deleting it would stop');
    eq(list.closedTemporary('codex', 'quiet'), false, 'a conversation still shown is not closed');
    const { backgroundCount } = require(path.join(root, 'chat', 'src', 'host', 'background-count.js'));
    eq(backgroundCount({ background: [{ kind: 'shell' }, { kind: 'detached' }, { kind: 'subagent', backgrounded: true }, { kind: 'subagent', backgrounded: false },
      { kind: 'worker' }, { kind: 'session' }], detached: 1 }), 4,
    'a row counts background commands, including detached ones and those that left OpenCode, and sub-agents running in the background, but not a sub-agent of the turn or a conversation of its own');
    clock = now0 + MIN + 5000;
    await list.refresh({ relist: true });
    eq([list.store().record('codex', 'busy').temp.closedAt, said(t, /"Still busy" was closed/).length], [now0 + MIN, 1],
      'the next refresh keeps that countdown and shows no second notice');
    list.dispose();
  }

  /* ── Never sent a message: deleted as its tab closes, with no notice ── */
  {
    const t = setup();
    const claude = source('claude-code', [conv('blank', { title: 'New conversation', createdAt: now0, lastActiveAt: now0, lastReplyAt: 0 })]);
    const tabOf = (sid) => ({ label: sid, input: { source: 'claude-code', sid } });
    claude.refuse = 'it is open in this window';
    t.entries.push({ id: 'claude-code', source: claude });
    const list = L.createSessionList(t.host, { now });
    await list.refresh();
    list.addTemporary('claude-code', 'blank');
    t.control.setTabs([tabOf('blank')], 0);
    await list.refresh({ relist: true });
    t.control.setTabs([], 0);
    t.control.fireTabs({});
    await settle();
    eq([said(t, /Temporary conversation/).length, deletes(claude), list.store().record('claude-code', 'blank').temp.deleteAt], [0, [[['blank'], { temporary: true }]], now0],
      'its source is asked to delete it as soon as its tab closes');
    /* Its page had not let go of it yet: refused, and the source no longer lists it. */
    claude.refuse = '';
    claude.sessions = [];
    clock = now0 + 6000;
    await list.refresh({ relist: true });
    await list.deleteDueTemps();
    eq([deletes(claude).length, list.isTemporary('claude-code', 'blank')], [2, false],
      'after the refusal the list tries the delete again, though its source no longer lists it, and then removes its record');
    list.dispose();
  }

  /* ── Buttons pressed once they no longer apply, and the lines above the list ── */
  {
    const shared = tmp('shared');
    const folder = tmp('ws');
    const t = setup({ shared, folder });
    const fresh = { createdAt: now0, lastUserAt: now0 };
    const codex = source('codex', [conv('x', { title: 'Gone first', ...fresh }), conv('y', { title: 'Back again', ...fresh }), conv('z', { title: 'Kept twice', ...fresh })]);
    t.entries.push({ id: 'codex', source: codex });
    const list = L.createSessionList(t.host, { now });
    await list.refresh();
    for (const id of ['x', 'y', 'z']) list.addTemporary('codex', id);
    t.control.setTabs([tab('x'), tab('y'), tab('z')], 0);
    await list.refresh({ relist: true });
    t.control.setTabs([], 0);
    clock = now0 + MIN;
    t.control.fireTabs({});
    const lines = list.model().temps;
    const words = require(path.join(root, 'src', 'temp-words.js'));
    eq(lines.map((l) => [l.key, l.text]), ['x', 'y', 'z'].map((id) => [`["codex","${id}"]`, words.countdownLine(({ x: 'Gone first', y: 'Back again', z: 'Kept twice' })[id], 10)]),
      'each closed one has a line above the list with its title and the minutes left');
    clock = now0 + MIN + 90e3;
    await list.refresh();
    eq(list.model().temps[0].text, words.countdownLine('Gone first', 9), 'the minutes left go down as time passes');
    clock = now0 + MIN;
    const k = (id) => `["codex","${id}"]`;
    list.deleteTempNow(k('x'));
    await settle();
    await list.refresh({ relist: true });
    list.keepTemp(k('x'));
    eq(said(t, /"Gone first" has already been deleted/).length, 1, 'Keep after it was deleted says so');
    t.control.setTabs([tab('y')], 0);
    await list.refresh({ relist: true });
    list.deleteTempNow(k('y'));
    await settle();
    eq([said(t, /"Back again" is open again/).length, deletes(codex).some(([ids]) => ids.includes('y')), list.isTemporary('codex', 'y')], [1, false, true],
      'Delete Now on one that was opened again deletes nothing and says it is open');
    list.tempAction(k('z'), 'keep');
    await list.refresh({ relist: true });
    list.keepTemp(k('z'));
    eq([list.isTemporary('codex', 'z'), said(t, /"Kept twice" is no longer temporary/).length, list.model().temps.map((l) => l.key)], [false, 1, []],
      'Keep from a line makes it an ordinary conversation and removes the line; Keep again says it is no longer temporary');
    const page = require('fs').readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
    eq([/for \(const c of model\.temps \|\| \[\]\)/.test(page), /\[\['keep', 'Keep'\], \['deleteNow', 'Delete Now'\], \['open', 'Open'\]\]/.test(page),
      /send\(\{ kind: 'tempAction', key: tb\.dataset\.tempKey, act: tb\.dataset\.tempAct \}\)/.test(page)], [true, true, true],
      'the page draws each line above the list with Keep, Delete Now and Open, and sends the one pressed back to the list');
    list.dispose();
  }

  /* ── Held by the conversation host this window runs it in: not taken for closed before any tab showed it, and
        deleted all the same once closed ── */
  {
    const t = setup();
    const fresh = { createdAt: now0, lastUserAt: now0 };
    /* As OpenCode's source in a window that runs its conversations in the host lists one the host keeps with no page of
       it here (chat/src/host/session-source.js rowOf). */
    const held = { live: true, elsewhere: [{ kind: 'other', label: 'the Agent Tower background process', detail: [], running: false, background: true }] };
    const codex = source('codex', [conv('h', { title: 'Host holds it', ...fresh }), conv('u', { title: 'Never shown', ...fresh, ...held })]);
    t.entries.push({ id: 'codex', source: codex });
    const list = L.createSessionList(t.host, { now });
    await list.refresh();
    list.addTemporary('codex', 'h');
    list.addTemporary('codex', 'u', { by: 'supervisor' });
    t.control.setTabs([tab('h')], 0);
    await list.refresh({ relist: true });
    t.control.setTabs([], 0);
    clock = now0 + MIN;
    t.control.fireTabs({});
    codex.sessions[0] = conv('h', { title: 'Host holds it', ...fresh, ...held });
    clock = now0 + 3 * MIN;
    await list.refresh({ relist: true });
    const k = (id) => `["codex","${id}"]`;
    eq([list.store().record('codex', 'u').temp.closedAt, list.store().record('codex', 'h').temp.closedAt > 0],
      [0, true], 'one the host runs that no tab here has shown is not taken for closed; the one whose tab closed counts down');
    list.deleteTempNow(k('h'));
    await settle();
    eq([t.control.state.said.filter((x) => /"Host holds it" is open again/.test(x.message)).length, deletes(codex).some(([ids]) => ids.includes('h')), list.isTemporary('codex', 'h')],
      [0, true, false], 'Delete Now deletes the one the host still holds, as the host lets go of it first, and says nothing of it being open');
    list.dispose();
  }

  /* ── After a reload: the line is still there and its Open button works ── */
  {
    const shared = tmp('shared');
    const folder = tmp('ws');
    const t1 = setup({ shared, folder });
    const c1 = source('codex', [conv('r', { title: 'Over a reload', createdAt: now0, lastUserAt: now0 })]);
    t1.entries.push({ id: 'codex', source: c1 });
    const one = L.createSessionList(t1.host, { now });
    await one.refresh();
    one.addTemporary('codex', 'r');
    t1.control.setTabs([tab('r')], 0);
    await one.refresh({ relist: true });
    t1.control.setTabs([], 0);
    clock = now0 + MIN;
    t1.control.fireTabs({});
    one.dispose();
    const t2 = setup({ shared, folder });
    clock = now0 + 3 * MIN;
    const c2 = source('codex', [conv('r', { title: 'Over a reload', createdAt: now0, lastUserAt: now0 })]);
    t2.entries.push({ id: 'codex', source: c2 });
    const two = L.createSessionList(t2.host, { now });
    await two.refresh();
    eq(two.model().temps.map((l) => l.text), [require(path.join(root, 'src', 'temp-words.js')).countdownLine('Over a reload', 8)], 'a window started during the countdown has its line');
    two.tempAction('["codex","r"]', 'open');
    await settle();
    eq(c2.calls.filter((c) => c[0] === 'open').map((c) => c[1]), [['r']], 'and its Open button asks the source to open the conversation');
    two.dispose();
  }

  /* ── After closing: no message, and its own program finishing does not cancel the countdown ── */
  {
    const t = setup();
    const claude = source('claude-code', [conv('m', { title: 'No mail', createdAt: now0, lastUserAt: now0 })]);
    const tabOf = (sid) => ({ label: sid, input: { source: 'claude-code', sid } });
    t.entries.push({ id: 'claude-code', source: claude });
    const list = L.createSessionList(t.host, { now });
    await list.refresh();
    list.addTemporary('claude-code', 'm');
    t.control.setTabs([tabOf('m')], 0);
    await list.refresh({ relist: true });
    eq(list.closedTemporary('claude-code', 'm'), false, 'an open temporary conversation takes messages');
    t.control.setTabs([], 0);
    clock = now0 + MIN;
    t.control.fireTabs({});
    claude.sessions = [conv('m', { title: 'No mail', createdAt: now0, lastUserAt: now0, elsewhere: [{ kind: 'other', label: 'claude', detail: ['pid 41'], running: true }] })];
    clock = now0 + MIN + 5000;
    await list.refresh({ relist: true });
    eq([list.closedTemporary('claude-code', 'm'), list.store().record('claude-code', 'm').temp.closedAt], [true, now0 + MIN],
      'it stays closed, with the closing time it had');
    claude.sessions = [conv('m', { title: 'No mail', createdAt: now0, lastUserAt: now0, elsewhere: [{ kind: 'terminal', label: 'a terminal', detail: [], running: true }] })];
    await list.refresh({ relist: true });
    eq([list.closedTemporary('claude-code', 'm'), list.store().record('claude-code', 'm').temp.closedAt], [false, 0], 'opened again in a terminal, its countdown is cancelled');
    list.dispose();
  }

  /* ── Another project's window on the same folder ── */
  {
    const shared = tmp('shared');
    const folder = tmp('ws');
    const a = setup({ shared, folder });
    const ca = source('codex', [conv('w', { title: 'Two projects', createdAt: now0, lastUserAt: now0 }), conv('plain', { title: 'Ordinary' })]);
    a.entries.push({ id: 'codex', source: ca });
    const listA = L.createSessionList(a.host, { now });
    await listA.refresh();
    listA.addTemporary('codex', 'w');
    const b = setup({ shared, folder });
    b.vscode.workspace.workspaceFile = b.vscode.Uri.file(path.join(tmp('wsfile'), 'two.code-workspace'));
    const cb = source('codex', [conv('w', { title: 'Two projects', createdAt: now0, lastUserAt: now0 }), conv('plain', { title: 'Ordinary' })]);
    b.entries.push({ id: 'codex', source: cb });
    const listB = L.createSessionList(b.host, { now });
    await listB.refresh();
    eq([listB.project().key !== listA.project().key, listB.isTemporary('codex', 'w'), listB.temporaryIds('codex'), allRows(listB)], [true, true, ['w'], ['plain']],
      'a window of another project on the same folder also takes it as temporary and leaves it out of its list');
    b.control.setTabs([tab('w')], 0);
    await listB.refresh({ relist: true });
    b.control.setTabs([], 0);
    clock = now0 + MIN;
    b.control.fireTabs({});
    await listA.refresh();
    eq([said(b, /Temporary conversation "Two projects" was closed/).length, listA.store().record('codex', 'w').temp.closedAt, listB.store().record('codex', 'w').temp],
      [1, now0 + MIN, null], 'the window that closed it shows the notice, and the countdown is stored under the project where it became temporary');
    listB.keepTemp('["codex","w"]');
    await listA.refresh();
    eq([listA.isTemporary('codex', 'w'), listB.isTemporary('codex', 'w')], [false, false], 'Keep there makes it ordinary in both');
    listA.dispose();
    listB.dispose();
  }

  /* ── One with no title, as a Codex thread the user never named, which the list shows as (untitled): its notices, its
     line above the list and Make Temporary... name it by its agent, as the list's other notices do, never by its id ── */
  {
    const t = setup();
    const UNNAMED = '0000bbbb-0000-4000-8000-00000000bb01';
    const OPEN = '0000bbbb-0000-4000-8000-00000000bb02';
    const fresh = { title: '', createdAt: now0, lastUserAt: now0 };
    const codex = source('codex', [conv(UNNAMED, fresh), conv(OPEN, fresh)]);
    codex.label = 'Codex';
    let fail = 'the disk is full';
    const run = codex.runSessionAction;
    codex.runSessionAction = async (action, ids, args) => {
      if (action !== 'delete' || !fail) return run(action, ids, args);
      codex.calls.push([action, ids, args]);
      return { results: ids.map((x) => ({ sessionId: x, outcome: 'failed', reason: fail })) };
    };
    t.entries.push({ id: 'codex', source: codex });
    const list = L.createSessionList(t.host, { now });
    await list.refresh();
    list.addTemporary('codex', UNNAMED);
    t.control.setTabs([tab(UNNAMED)], 0);
    await list.refresh({ relist: true });
    t.control.setTabs([], 0);
    clock = now0 + MIN;
    await list.refresh();
    const k = `["codex","${UNNAMED}"]`;
    const line = () => (list.model().temps.find((x) => x.key === k) || {}).text || '';
    eq([said(t, /was closed\. It will be deleted in 10 minutes\./).map((x) => x.message), line()],
      [['An untitled temporary Codex conversation was closed. It will be deleted in 10 minutes.'], 'An untitled Codex conversation will be deleted in 10 minutes.'],
      'closed, its notice and its line above the list name it by its agent');
    list.deleteTempNow(k);
    await list.deleteDueTemps();
    eq([t.control.state.said.filter((x) => x.kind === 'error').map((x) => x.message), line()],
      [['Couldn’t delete an untitled Codex conversation: the disk is full'], 'An untitled Codex conversation couldn’t be deleted.'],
      'a delete that fails says so of it the same way, in the notice and in its line');
    fail = '';
    list.deleteTempNow(k);
    await list.deleteDueTemps();
    await list.refresh({ relist: true });
    list.keepTemp(k);
    eq(said(t, /has already been deleted/).map((x) => x.message), ['An untitled Codex conversation has already been deleted.'], 'Keep pressed after it was deleted names it the same way');
    t.control.setTabs([tab(OPEN)], 0);
    await list.refresh({ relist: true });
    t.control.answer('Make an untitled Codex conversation temporary?', 'Make Temporary');
    eq([await list.act('makeTemp', [`["codex","${OPEN}"]`]), list.isTemporary('codex', OPEN)], ['done', true], 'Make Temporary... asks about one with no title by its agent');
    eq(t.control.state.said.filter((x) => `${x.message}`.includes(UNNAMED) || `${x.message}`.includes(OPEN)).map((x) => x.message), [],
      'no notice or dialog names either by its id');
    list.dispose();
  }
};
