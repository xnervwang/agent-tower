// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The alarm clock of a conversation a scheduled task will send its prompt to (src/scheduled-tasks/alarms.js targetsOf,
 * the one place that says which conversations have it): a task that sends to a conversation and is active, approved
 * for its revision, not expired, and has a time to come gives its conversation the mark; a paused task, one waiting for
 * approval, a rejected one, a one-time task that ran, was missed or expired, one whose run now is its one run, one that
 * starts a new conversation each time and one this window only reads give none; nothing has it while
 * agentTower.chat.scheduledTasks or agentTower.chat.runInBackground is off. Several tasks of one conversation give one
 * mark.
 *
 * The window (src/scheduled-tasks/window.js alarms, page.targets) follows the host's list: a task paused, resumed,
 * deleted or changed by the host, and the settings turned off, change the marks at once, and its listeners are told
 * only when they changed. Through the views (src/views.js), the session list's rows carry `alarm` for those
 * conversations (src/session-list.js rowView), the row draws the clock before its title (src/page/session-row.js),
 * the filter menu's Scheduled keeps exactly those rows and counts them (src/page/session-list-page.js), and the core
 * hands the chat pages the same conversations for their tab titles (src/host.js scheduledTasks.targets). The titles
 * the supervisors see and the title width check never have it.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const A = require(path.join(root, 'src', 'scheduled-tasks', 'alarms.js'));
  const ALARM = '\u23F0';
  const NOW = Date.UTC(2026, 11, 22, 18, 0);
  const item = (id, sessionId, { engine = 'claude', status = 'active', approval = 'approved', revision = 1, approved = revision, kind = 'conversation',
    readOnly = null, expiresAt = null, schedule = { type: 'cron', cron: '3 9 * * 1-5' }, runNowSlot = 0 } = {}) => ({
    task: { format: 1, id, revision, name: `Task ${id}`, machine: 'm-here', tz: 'UTC', schedule, expiresAt, prompt: 'p',
      target: kind === 'new' ? { kind: 'new', engine, cwd: '/w' } : { kind, key: `${engine}:${sessionId}`, engine, sessionId, cwd: '/w' },
      approval: { state: approval, revision: approved, at: 0 } },
    state: { status, pausedReason: status === 'paused' ? 'user' : null, ...(runNowSlot ? { runNowSlot } : {}) }, lastRuns: [], unseen: 0, readOnly, next: [] });
  const AT = { type: 'at', at: '2026-12-23T09:00' };

  /* ── Which conversations have it ── */
  {
    const list = { on: true, tasks: [
      item('a00000000001', 'c-run'),
      item('a00000000002', 'c-paused', { status: 'paused' }),
      item('a00000000003', 'c-pending', { status: 'pending', approval: 'pending' }),
      item('a00000000004', 'c-changed', { revision: 2, approved: 1 }),
      item('a00000000005', 'c-rejected', { status: 'cancelled', approval: 'rejected' }),
      item('a00000000006', 'c-done', { status: 'done', schedule: AT }),
      item('a00000000007', 'c-missed', { status: 'missed', schedule: AT }),
      item('a00000000008', 'c-expired', { status: 'expired' }),
      item('a00000000009', 'c-lapsed', { expiresAt: NOW - 1 }),
      item('a0000000000a', 'c-once', { schedule: AT }),
      item('a0000000000b', 'c-now', { schedule: AT, runNowSlot: NOW }),
      item('a0000000000c', '', { kind: 'new', engine: 'codex' }),
      item('a0000000000d', 'c-other', { readOnly: 'machine-other' }),
      item('a0000000000e', 'c-two', { status: 'paused' }), item('a0000000000f', 'c-two'), item('a00000000010', 'c-two'),
      item('a00000000011', 'x-run', { engine: 'codex' }), item('a00000000012', 'ses_run', { engine: 'opencode' }), item('a00000000013', 'g-run', { engine: 'antigravity' }),
      item('a00000000014', 'c-later', { expiresAt: NOW + 3600e3 }),
    ] };
    eq(A.targetsOf(list, { on: true, background: true, now: NOW }),
      ['antigravity:g-run', 'claude:c-later', 'claude:c-once', 'claude:c-run', 'claude:c-two', 'codex:x-run', 'opencode:ses_run'],
      'an active task approved for its revision, not expired and with a time to come marks its conversation, of each agent; paused, waiting for approval or changed since, '
      + 'rejected, done, missed, expired, a one-time task whose run now is its one run, one that starts new conversations and one of another machine do not; several tasks of one conversation mark it once');
    eq([A.targetsOf(list, { on: false, background: true, now: NOW }), A.targetsOf(list, { on: true, background: false, now: NOW }), A.targetsOf(null, { on: true, background: true }),
      A.targetsOf({ tasks: 'x' }, { on: true, background: true }), A.targetsOf({ tasks: [null, {}, { task: {}, state: {} }] }, { on: true, background: true })],
    [[], [], [], [], []], 'with scheduled tasks or background running off nothing has it, and a list that is not one gives nothing');
    eq([A.keyOf('codex', 'x-1'), A.keyOf('', 'x-1'), A.keyOf('codex', '')], ['codex:x-1', '', ''], 'a mark is named <engine>:<session id>');
  }

  /* ── The window ── */
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  /* The stand-in scheduler on a window's link, as in 66f-scheduled-window.js. */
  const scheduler = (tasks) => {
    const notes = new Set(), connects = new Set();
    const s = { tasks, made: 0, lists: 0,
      link: () => {
        s.made++;
        return {
          running: async () => true,
          module: async (name) => {
            const op = name.replace(/^schedules\./, '');
            if (op === 'list') { s.lists++; return { tasks: JSON.parse(JSON.stringify(s.tasks)), on: true, newConversations: true, machine: 'm-here' }; }
            return {};
          },
          onConnect: (fn) => { connects.add(fn); return { dispose: () => connects.delete(fn) }; },
          onModuleEvent: (fn) => { notes.add(fn); return { dispose: () => notes.delete(fn) }; },
          dispose() {},
        };
      },
      note: (id) => { for (const fn of [...notes]) fn('schedules.changed', { id }); },
    };
    return s;
  };
  const settle = () => wait(40);
  {
    fake.fresh(root);
    const { vscode, control } = fake.create();
    const undo = fake.install(vscode);
    control.state.config['agentTower.chat.scheduledTasks'] = true;
    const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
    const sch = scheduler([item('b00000000001', 'c-1'), item('b00000000002', 'x-1', { engine: 'codex', status: 'paused' })]);
    const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/w'], rows: () => [], others: () => [],
      front: () => ({}), link: sch.link, base: tmp('alarm-window'), now: () => NOW, machine: 'm-here', stopped: () => false, autostart: null, pollMs: 3600e3 });
    await settle();
    let told = 0;
    const sub = w.alarms.onDidChange(() => { told++; });
    eq([w.alarms.keys(), w.page.targets(), w.alarms.has('claude-code', 'c-1'), w.alarms.has('codex', 'x-1'), w.alarms.has('claude-code', 'x-1'), Object.isFrozen(w.alarms.keys())],
      [['claude:c-1'], ['claude:c-1'], true, false, false, true],
      'once the list is read, the active task\'s conversation has the clock, by its source id as the session list names it, and the paused one\'s does not');
    const step = async (what) => { const n = told; what(); await settle(); return [w.alarms.keys(), told - n]; };
    eq(await step(() => { sch.tasks[0].state.status = 'paused'; sch.note('b00000000001'); }), [[], 1], 'paused, its conversation loses it at once, and the listeners are told once');
    eq(await step(() => { sch.tasks[0].state.status = 'active'; sch.note('b00000000001'); }), [['claude:c-1'], 1], 'resumed, it has it again');
    eq(await step(() => { sch.note('b00000000001'); }), [['claude:c-1'], 0], 'a change that leaves the marks as they were tells no one');
    eq(await step(() => { sch.tasks[1].state.status = 'active'; sch.note('b00000000002'); }), [['claude:c-1', 'codex:x-1'], 1], 'the other one resumed, both have it');
    eq(await step(() => { sch.tasks.shift(); sch.note('b00000000001'); }), [['codex:x-1'], 1], 'a task deleted, by the user or as a one-time task removed days after it ran, takes it away');
    eq(await step(() => { sch.tasks.push(item('b00000000003', 'c-9', { schedule: AT })); sch.note('b00000000003'); }), [['claude:c-9', 'codex:x-1'], 1], 'a new task gives it');
    eq(await step(() => { sch.tasks[1].state.runNowSlot = NOW; sch.note('b00000000003'); }), [['codex:x-1'], 1], 'Run now on that one-time task takes it away: it has no time to come');
    eq(await step(() => { sch.tasks[1].state.status = 'done'; delete sch.tasks[1].state.runNowSlot; sch.note('b00000000003'); }), [['codex:x-1'], 0], 'nor once its run made it done');
    eq(await step(() => { control.state.config['agentTower.chat.runInBackground'] = false; control.changeConfig(['agentTower.chat.runInBackground']); }), [[], 1],
      'background running turned off takes every clock away, as no task runs then');
    eq(await step(() => { control.state.config['agentTower.chat.runInBackground'] = true; control.changeConfig(['agentTower.chat.runInBackground']); }), [['codex:x-1'], 1], 'and on again gives it back');
    eq(await step(() => { control.state.config['agentTower.chat.scheduledTasks'] = false; control.changeConfig(['agentTower.chat.scheduledTasks']); }), [[], 1],
      'scheduled tasks turned off take every clock away');
    eq(await step(() => { control.state.config['agentTower.chat.scheduledTasks'] = true; control.changeConfig(['agentTower.chat.scheduledTasks']); }), [['codex:x-1'], 1], 'and turned on again, the list read again gives them back');
    sub.dispose();
    w.dispose();
    eq(w.alarms.keys(), [], 'a window let go has none');
    undo();
    fake.fresh(root);
  }

  /* ── Through the views: the session list's rows, the row, the filter and the core ── */
  {
    const sch = scheduler([item('c00000000001', 'x-1', { engine: 'codex' }), item('c00000000002', 'x-2', { engine: 'codex', status: 'paused' })]);
    const b = boot(root, tmp, { config: { 'agentTower.chat.scheduledTasks': true },
      viewOptions: { scheduledTasks: { link: sch.link, machine: 'm-here', autostart: null, pollMs: 3600e3, now: () => NOW } } });
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file('/w'), name: 'w', index: 0 }];
    const ev = new fake.EventEmitter();
    const conv = (id, title) => ({ sessionId: id, title, cwd: '/w', activity: 'stopped', createdAt: NOW - 9e6, lastActiveAt: NOW - 1e6, lastUserAt: NOW - 1e6, lastReplyAt: NOW - 1e6 });
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'], listSessions: async () => ({ sessions: [conv('x-1', 'Nightly build'), conv('x-2', 'Release notes'), conv('x-3', 'Plain one')], cursor: null }),
      onDidChangeSessions: ev.event, sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true, own: [] } });
    const sent = [];
    const view = { visible: true, badge: undefined, webview: { options: {}, html: '', cspSource: 'x', asWebviewUri: (u) => `webview:${u.path}`,
      postMessage: async (m) => { sent.push(m); return true; }, onDidReceiveMessage: () => ({ dispose() {} }) },
      onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }) };
    const until = async (test, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = test(); if (v || Date.now() > end) return v; await wait(20); } };
    await until(() => b.control.state.webviews['agentTower.sessions']);
    b.control.state.webviews['agentTower.sessions'].resolveWebviewView(view);
    const rowsNow = () => { const m = sent.filter((x) => x && x.type === 'model').pop(); return m ? m.model.sections.flatMap((s) => s.rows) : []; };
    const marked = () => rowsNow().filter((r) => r.alarm === true).map((r) => r.id).sort();
    eq(await until(() => (marked().join() === 'x-1' ? marked() : null)), ['x-1'], 'the session list\'s row of the active task\'s conversation carries the clock, and only it');
    eq(rowsNow().map((r) => r.title).filter((t) => t.includes(ALARM)), [], 'and no row\'s title has it: it is drawn, never part of the title');
    eq(b.api.scheduledTasks.targets(), ['codex:x-1'], 'the core hands the chat pages the same conversation, for its tab title');

    /* The page's filter and the row it draws, from the same rows. */
    const page = vm.createContext({ document: { getElementById: () => null } });
    vm.runInContext(fs.readFileSync(path.join(root, 'src', 'page', 'session-row.js'), 'utf8'), page);
    vm.runInContext(fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8'), page);
    const mk = (tag) => {
      const n = { tagName: tag, children: [], dataset: {}, style: {}, attrs: {}, _text: '', className: '', hidden: false,
        classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); },
          toggle(c, on) { if (on === undefined) on = !this.set.has(c); if (on) this.set.add(c); else this.set.delete(c); return on; }, contains(c) { return this.set.has(c); } },
        append(...k) { for (const x of k) if (x != null) this.children.push(x); }, appendChild(x) { this.children.push(x); return x; },
        replaceChildren(...k) { this.children = k.filter((x) => x != null); },
        setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; }, getAttribute(k) { return this.attrs[k]; },
        addEventListener() {}, get firstChild() { return this.children[0] || null; } };
      Object.defineProperty(n, 'textContent', { get() { return n._text + n.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); }, set(v) { n._text = String(v); n.children = []; } });
      return n;
    };
    const document = { createElement: mk, createElementNS: (_, tag) => mk(tag), createTextNode: (t) => t, getElementById: () => null };
    const R = page.agentTowerSessionRow;
    const paint = R.createRowPainter({ ...R.kit(document), themeColor: () => '', setLogo() {}, term: () => '', restricted: () => false, sig: () => '' });
    const find = (n, cls) => (n.className && String(n.className).split(' ').includes(cls) ? n : n.children.filter((c) => typeof c === 'object').map((c) => find(c, cls)).find(Boolean) || null);
    const clock = JSON.stringify(R.ALARM);
    const drawn = () => rowsNow().filter((row) => {
      const r = paint.makeRow();
      paint.fillRow(r, row, 'ungrouped');
      const c = find(r, 'sl-alarm'), svg = c && c.children.find((x) => x.tagName === 'svg');
      return !!c && !c.hidden && !!svg && svg.attrs.class === 'sl-clock' && JSON.stringify(svg.children.map((p) => [p.attrs.class, p.attrs.d])) === clock && c.title === 'A scheduled task sends its prompt to this conversation';
    }).map((r) => r.id).sort();
    const titled = () => rowsNow().filter((row) => { const r = paint.makeRow(); paint.fillRow(r, row, 'ungrouped'); return find(r, 'sl-title').textContent.includes(ALARM); }).length;
    const kept = () => rowsNow().filter((r) => page.keeps(r, page.filterOf({ scheduled: true }), false)).map((r) => r.id).sort();
    const count = () => page.filterCounts(rowsNow(), () => true).scheduled;
    const same = () => [drawn(), kept(), count(), b.api.scheduledTasks.targets().map((k) => k.slice(k.indexOf(':') + 1)).sort()];
    eq([same(), titled()], [[['x-1'], ['x-1'], 1, ['x-1']], 0],
      'the row draws the clock (a drawing in colour, its parts filled by their classes, needing no emoji font) before its title, in an element of its own with its hover, for the rows the filter\'s Scheduled keeps and counts, which are the conversations the core gives the tab titles');
    const more = async (what, want) => { what(); return until(() => (marked().join() === want ? same() : null)) || same(); };
    eq(await more(() => { sch.tasks[0].state.status = 'paused'; sch.note('c00000000001'); }, ''), [[], [], 0, []], 'paused: no row draws it, the filter keeps none, and the tabs have none');
    eq(await more(() => { sch.tasks[0].state.status = 'active'; sch.tasks[1].state.status = 'active'; sch.note('c00000000001'); }, 'x-1,x-2'),
      [['x-1', 'x-2'], ['x-1', 'x-2'], 2, ['x-1', 'x-2']], 'resumed, both rows and both tabs have it again, and the filter keeps both');
    eq(await more(() => { sch.tasks.shift(); sch.note('c00000000001'); }, 'x-2'), [['x-2'], ['x-2'], 1, ['x-2']], 'a task deleted takes it from its conversation everywhere at once');
    b.close();
  }

  /* ── What the supervisors and the width check see ── */
  {
    const SL = require(path.join(root, 'src', 'supervisor-label.js'));
    const TR = require(path.join(root, 'chat', 'src', 'host', 'title-record.js'));
    const part = SL.summaryPart([{ lead: true, sourceId: 'codex', sessionId: 'x-1', title: `${ALARM} Nightly build` }], { leads: [{ sourceId: 'codex', sessionId: 'x-2', title: `Wake ${ALARM} me` }] }, { sourceId: 'codex', sessionId: 'x-0' });
    eq([part.lead.title, part.leading[0].title], ['Nightly build', 'Wake me'], 'a title that carries the clock reaches the supervisors without it');
    const long = 'x'.repeat(TR.MAX_WIDTH - 1);
    eq([TR.cleanTitle(`${ALARM} ${long}`), TR.checkWidth(TR.cleanTitle(`${ALARM} ${long}`)), TR.cleanTitle(`\u23F3 ${ALARM} Notes \u{1F514}`)], [long, '', 'Notes'],
      'the title width check counts a title without the clock, as without the other marks');
  }
};
