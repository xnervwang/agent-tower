// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the conversation host does with a Claude Code supervisor's requests (src/agent-host/host-supervisors.js), with a
 * stand-in for the host's moduleApi and its own call always confirmed:
 *   - resume: a conversation the host has open whose tab the user closed (no window attached) is given the message with
 *     no tab opened; with --tab a window opens its tab behind and the message goes without waiting for a page; with
 *     --show the window opens it in front and the message goes once the page attached; one a window shows is refused,
 *     naming that window;
 *   - send: a message to a conversation no window shows goes to it in the host, and no window is asked to show it; one
 *     shown goes straight in too; the end of the turn it starts is told to the supervisor, counted from when the
 *     message reached the conversation;
 *   - open: started in the host with no tab whether or not a window has the folder as its first folder, ticked for the
 *     supervisor, its lead, before its first message is delivered; --tab and --show refused with nothing started while
 *     no window has it first; one whose first message is not delivered is still reported opened, under its session id,
 *     and ticked; a temporary one is registered as the host's, with no window asked;
 *   - archive: every conversation named goes to a window, one at work as one idle, as the session list's Archive
 *     archives a running one; one archived already is answered so;
 *   - draft: the windows showing the supervisor are asked before those showing the conversation, and the answer says
 *     whose window took it;
 *   - a request only the user may make is refused when the latest message typed in the supervisor is one Agent Tower
 *     typed there for someone else (src/supervisors/typed.js), and carried out once the user has typed after it.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SUP = '5a000000-0000-4000-8000-0000000000a1';
const M = '5a000000-0000-4000-8000-0000000000b2';
const IDLE = '5a000000-0000-4000-8000-0000000000c3';
/* One the host does not have open: not running, in no tab. */
const NR = '5a000000-0000-4000-8000-0000000000d4';

module.exports = async ({ eq, tmp, root, wait }) => {
  const { createHostSupervisors } = require(path.join(root, 'src', 'agent-host', 'host-supervisors.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const typed = require(path.join(root, 'src', 'supervisors', 'typed.js'));
  const leads = require(path.join(root, 'src', 'supervisors', 'leads.js'));
  const sessionStore = require(path.join(root, 'src', 'session-store.js'));
  const { projectOf } = require(path.join(root, 'src', 'agent-host', 'schedule-temps.js'));
  const until = async (f, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(25); } };

  const shared = tmp('host-sup-requests');
  const dir = path.join(shared, 'supervisors');
  const project = tmp('host-sup-project');
  const other = tmp('host-sup-other');
  const listeners = new Set();
  const log = { delivered: [], actions: [], opened: [], created: [], attachedAt: [], leadAt: [], actionOpts: [] };
  /* What a delivery to a conversation the host just created finds in the table: whether the supervisor manages it, and
     its lead. */
  let made = new Set();
  let refuse = '';
  /* Whether no window takes a request to open a tab (window-actions.js run(): each says notHere, or none is open). */
  let noWindow = false;
  /* Which window list (window-actions.js `tier`) took a draft: 0 the supervisor's, 1 the conversation's, -1 another. */
  let draftTier = 0;
  /* Host records by host key: attached is how many windows have a chat page of it open. */
  const recs = new Map([[`claude:${SUP}`, { attached: 1 }], [`claude:${M}`, { attached: 0 }], [`claude:${IDLE}`, { attached: 1 }]]);
  const rows = new Map([SUP, M, IDLE, NR].map((id) => [id, { key: id, sourceId: 'claude-code', sessionId: id, engine: 'claude', title: id === SUP ? 'Lead' : id.slice(-3),
    cwd: project, activity: 'stopped', running: true, lastUserAt: 0, lastActiveAt: 0, plan: '', open: true, shown: true, supervises: true }]));
  const api = {
    onEvent(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    hostKeyOf: (sourceId, sessionId) => (sourceId === 'claude-code' && sessionId ? `claude:${sessionId}` : ''),
    engineOfSource: (s) => (s === 'claude-code' ? 'claude' : ''),
    sourceIdOf: () => 'claude-code',
    sessions: () => [...rows.values()].map((r) => ({ ...r })),
    record: (hk) => { const r = recs.get(hk); return r ? { key: hk, id: hk.slice(7), engine: 'claude', cwd: project, status: 'idle', state: 'stopped', attached: r.attached } : null; },
    open: async (id) => { log.opened.push(id); recs.set(`claude:${id}`, { attached: 0 }); return { key: `claude:${id}`, id }; },
    create: async (folder) => { const id = crypto.randomUUID(); log.created.push(folder); made.add(id); recs.set(`claude:${id}`, { attached: 0 }); return { key: `claude:${id}`, id, engine: 'claude' }; },
    deliver: async (hk, text) => {
      log.delivered.push([hk, text]); log.attachedAt.push((recs.get(hk) || {}).attached || 0);
      const id = hk.slice(7);
      if (made.has(id)) { const st = table.state(dir); log.leadAt.push([((st.table[SUP] || {}).manages || []).includes(id), leads.leadOf(st.table, st.leads, id) || '']); }
      if (refuse) return { outcome: 'notReceived', reason: refuse };
      return { outcome: 'submitted', reason: '' };
    },
    windowAction: async (name, args, opts) => {
      log.actions.push([name, args]);
      log.actionOpts.push([name, opts || {}]);
      if (name === 'draft') return { outcome: 'drafted', reason: '', tier: draftTier };
      if (name === 'openHere' && noWindow) return { outcome: 'noWindow' };
      /* The chat page a window opens attaches to the host's record a moment later. */
      if (name === 'openHere') { const hk = `claude:${args.sessionId}`; setTimeout(() => { if (recs.get(hk)) recs.get(hk).attached = 1; }, 30); }
      if (name === 'archive') return { outcome: 'done', reason: '', results: args.sessionIds.map((id) => ({ sessionId: id, outcome: 'archived', reason: '' })) };
      return { outcome: 'opened', reason: '' };
    },
    rename: async () => ({ outcome: 'done' }), close: () => true, setModel: async () => ({ outcome: 'set' }),
    handle: () => ({ dispose() {} }),
  };
  const sup = createHostSupervisors(api, { checks: { confirm: async () => true, forget() {} }, engines: ['claude'], shared, passMs: 3600000, log: () => {}, tempPassMs: 0 });
  await sup.start();
  const svc = sup.service();
  table.setManaged(SUP, [M, IDLE, NR], { [M]: 'b2', [IDLE]: 'c3', [NR]: 'd4' }, { dir, title: 'Lead', now: Date.now() });
  await svc.pass();

  /* A window's entry beside the table, as src/supervisors/window.js writes it; another live process stands for the window. */
  const windowEntry = (folders, sessions) => {
    fs.mkdirSync(path.join(dir, 'windows'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'windows', `${process.ppid}.json`), JSON.stringify({ at: Date.now(), pid: process.ppid, name: 'budget - project', folders, sessions }));
  };
  const ask = async (req) => {
    const id = crypto.randomUUID();
    const term = (table.state(dir).leads[req.to] || {}).term;
    fs.writeFileSync(path.join(dir, 'relay', `${id}.v4.json`), JSON.stringify(Object.assign({ id, at: Date.now(), seq: 1, steward: SUP, term, caller: SUP, via: 'command' }, req)));
    await svc.take();
    try { return JSON.parse(fs.readFileSync(path.join(dir, 'relay', `${id}.result.json`), 'utf8')); } catch (_) { return null; }
  };
  const SCRIPT = 'steward-relay.py';
  const resume = (to, text, how = {}) => ask(Object.assign({ action: 'resume', to, text, call: Object.assign({ tool: SCRIPT, text, to }, how) }, how));
  const send = (to, text) => ask({ action: 'send', to, text, call: { tool: 'supervise_relay', text, to, action: 'send', asked: false } });

  try {
    /* ── resume ── */
    windowEntry([project], [SUP, IDLE]);
    const r1 = await resume(M, 'Pick it up again.');
    eq([r1 && r1.outcome, r1 && r1.opened, r1 && r1.shown, log.opened, log.delivered.map(([k]) => k), log.actions.map(([n, a]) => [n, a.sessionId]), log.attachedAt],
      ['submitted', true, 'none', [], [`claude:${M}`], [], [0]],
      'a conversation the host has open with no window attached, its tab closed, is resumed with no tab: no window is asked to open it, and it gets the message in the host');
    log.delivered.length = 0; log.actions.length = 0; log.attachedAt.length = 0;
    const rt = await resume(M, 'And look at the logs.', { tab: true });
    eq([rt && rt.outcome, rt && rt.shown, log.actions.map(([n, a]) => [n, a.sessionId, a.open, a.by]), log.attachedAt],
      ['submitted', 'background', [['openHere', M, 'tab', 'Lead']], [0]],
      'with --tab a window is asked to open its tab behind the one in front, naming the supervisor, and the message goes without waiting for a page, which a tab behind has not');
    recs.get(`claude:${M}`).attached = 0;
    log.delivered.length = 0; log.actions.length = 0; log.attachedAt.length = 0;
    const rs = await resume(M, 'Show me the logs.', { show: true });
    eq([rs && rs.outcome, rs && rs.shown, log.actions.map(([n, a]) => [n, a.sessionId, a.open]), log.attachedAt],
      ['submitted', 'front', [['openHere', M, 'show']], [1]],
      'with --show the window opens it in front, and the message goes once its chat page attached, so that the page can keep it while its folder is not trusted');
    recs.get(`claude:${M}`).attached = 0;
    log.delivered.length = 0; log.actions.length = 0; log.attachedAt.length = 0;
    noWindow = true;
    const rw = await resume(M, 'Show me the notes.', { show: true });
    const rwt = await resume(M, 'And the other notes.', { tab: true });
    noWindow = false;
    eq([rw && rw.outcome, rw && rw.opened, rw && rw.shown, rw && rw.shownWhy, rwt && rwt.shown, rwt && rwt.shownWhy,
      log.actions.map(([n, a]) => [n, a.open]), log.delivered.map(([k]) => k)],
    ['submitted', true, 'none', `the VS Code window whose workspace holds ${project} did not open its tab`, 'none', `the VS Code window whose workspace holds ${project} did not open its tab`,
      [['openHere', 'show'], ['openHere', 'tab']], [`claude:${M}`, `claude:${M}`]],
    'with --show or --tab and no window that opens its tab, it gets the message in the host all the same, and the answer says that no tab opened and why, not that it is in front or behind');
    /* Which window opens the tab: one whose workspace holds the folder, first or not, or a folder above it, as the
       window a conversation opened from a notice or a list belongs in; with none, no window is asked. */
    const nearOf = (f) => require(path.join(root, 'src', 'folders.js')).realPath(f).length;
    const askedNear = async (folders) => {
      windowEntry(folders, [SUP, IDLE]);
      recs.get(`claude:${M}`).attached = 0;
      log.actions.length = 0; log.delivered.length = 0;
      const r = await resume(M, `Show the notes (${folders.length}).`, { show: true });
      return [r && r.shown, r && r.shownWhy, log.actions.filter(([n]) => n === 'openHere').map(([, a]) => [a.folder, a.near]), log.delivered.length];
    };
    eq(await askedNear([other, project]), ['front', undefined, [[project, nearOf(project)]], 1],
      'a window of a workspace of several folders that holds the folder second is asked to open its tab, with how closely the nearest window holds it');
    eq(await askedNear([path.dirname(project)]), ['front', undefined, [[project, nearOf(path.dirname(project))]], 1],
      'and so is one whose folder is above the conversation\'s');
    eq(await askedNear([other]), ['none', `no VS Code window has ${project} among its workspace folders or under one of them`, [], 1],
      'with no window whose workspace holds the folder, no window is asked, the message goes all the same, and the answer says why no tab opened');
    windowEntry([project], [SUP, IDLE]);
    log.delivered.length = 0; log.actions.length = 0; log.attachedAt.length = 0;
    const rn = await resume(NR, 'Clean up your scratch folder.');
    eq([rn && rn.outcome, rn && rn.opened, rn && rn.shown, log.opened, log.actions.length, log.delivered.map(([k, t]) => [k, t.split('\n').pop()])],
      ['submitted', true, 'none', [NR], 0, [[`claude:${NR}`, 'Clean up your scratch folder.']]],
      'one that is not running and in no tab is started in the host and given the message there, with no window asked to open it');
    log.delivered.length = 0; log.actions.length = 0; log.attachedAt.length = 0; log.opened.length = 0;
    const r2 = await resume(IDLE, 'Again.');
    eq([r2 && r2.outcome, r2 && r2.reason, log.delivered.length, log.actions.length],
      ['refused', 'the VS Code window "budget - project" already shows it; a plain send reaches it there while this supervisor leads it', 0, 0],
      'one a window shows is refused, naming the window that shows it');

    /* ── send ── */
    recs.get(`claude:${M}`).attached = 0;
    log.delivered.length = 0; log.actions.length = 0;
    const s1 = await send(M, 'Check the totals.');
    eq([s1 && s1.outcome, log.actions.map(([n, a]) => [n, a.sessionId]), log.delivered.map(([k, t]) => [k, t.split('\n').pop()]), log.attachedAt.slice(-1)],
      ['submitted', [], [[`claude:${M}`, 'Check the totals.']], [0]],
      'a message to a conversation no window shows reaches it in the host as it is, and no window is asked to open its tab');
    recs.get(`claude:${M}`).attached = 1;
    log.delivered.length = 0; log.actions.length = 0;
    const s2 = await send(M, 'And this.');
    eq([s2 && s2.outcome, log.actions.length, log.delivered.length], ['submitted', 0, 1], 'one a window shows gets it without being shown again');

    /* ── the end of the turn the message started ── */
    const signed = log.delivered[0][1];
    const came = Date.now() + 5;
    for (const fn of listeners) fn({ key: `claude:${M}`, id: M, engine: 'claude', ev: { type: 'userMessage', text: signed, at: came } });
    Object.assign(rows.get(M), { lastUserAt: came, activity: 'working' });
    await svc.pass();
    rows.get(M).activity = 'stopped';
    await svc.pass();
    await wait(2300);
    await svc.pass();
    const ended = log.delivered.filter(([k, t]) => k === `claude:${SUP}` && /finished its turn/.test(t));
    eq(ended.length, 1, 'a supervisor is told of the end of a turn its message started, though the message, which Claude Code counts as typed by the user, reached the conversation a moment after the relay handed it over');

    /* ── open ── */
    const open = (folder, text, how = {}) => ask(Object.assign({ action: 'open', to: folder, text, temp: false, call: Object.assign({ tool: SCRIPT, text, folder, temp: false }, how) }, how));
    log.actions.length = 0;
    const ot = await open(other, 'Start the report.', { tab: true });
    const os = await open(other, 'Start the report.', { show: true });
    eq([ot && ot.outcome, ot && ot.reason, os && os.outcome, os && os.reason, log.created],
      ['refused', `no VS Code window has ${other} among its workspace folders or under one of them, so no tab can open there; open it without a tab`, 'refused',
        `no VS Code window has ${other} among its workspace folders or under one of them, so no tab can open there; open it without a tab`, []],
      'with --tab or --show, a new conversation is not started in a folder no window\'s workspace holds, and the answer says to open it without a tab');
    const o1 = await open(other, 'Start the report.');
    eq([o1 && o1.outcome, o1 && o1.shown, log.created, log.actions.filter(([n]) => n === 'openHere').length, log.attachedAt.slice(-1), o1 && o1.ticked],
      ['submitted', 'none', [other], 0, [0], true],
      'with no tab it is started in the host though no window has that folder, its first message goes to it there, and it is ticked for the supervisor');
    eq(log.leadAt, [[true, SUP]], 'when its first message is delivered, the supervisor already manages it and leads it, so that the turn that message starts knows its lead');
    windowEntry([other], [SUP]);
    const o2 = await open(other, 'Start the report.');
    eq([o2 && o2.outcome, o2 && o2.shown, log.created, log.actions.filter(([n]) => n === 'openHere').length, log.attachedAt.slice(-1)], ['submitted', 'none', [other, other], 0, [0]],
      'and so with a window that has that folder first');
    /* ── opened, its first message not delivered ── */
    refuse = 'it waits for the user to approve a command';
    const o4 = await open(other, 'Start the summary.');
    refuse = '';
    eq([o4 && o4.outcome, o4 && o4.reason, o4 && o4.opened, typeof (o4 && o4.sessionId), o4 && o4.shown, o4 && o4.ticked, log.leadAt.slice(-1)],
      ['notReceived', 'it waits for the user to approve a command', true, 'string', 'none', true, [[true, SUP]]],
      'one started whose first message is not delivered is reported opened, with its session id, and ticked for the supervisor, so that it is resumed rather than opened again');
    /* ── a temporary one, the host's from the start ── */
    log.actions.length = 0;
    const o5 = await ask({ action: 'open', to: other, text: 'Count the rows.', temp: true, call: { tool: SCRIPT, text: 'Count the rows.', folder: other, temp: true } });
    const rec5 = o5 && o5.sessionId ? sessionStore.recordIn(path.join(shared, 'session-list'), projectOf(other), 'claude-code', o5.sessionId) : null;
    eq([o5 && o5.outcome, o5 && o5.temporary, log.actions.map(([n]) => n), rec5 && rec5.temp && rec5.temp.by, rec5 && rec5.temp && rec5.temp.closedAt],
      ['submitted', true, [], 'supervisorHost', 0],
      'a temporary one is registered as the host\'s to count down and delete, with no window asked to keep it, and is not closed while it may still be given messages');
    log.actions.length = 0;
    const o3 = await ask({ action: 'open', to: other, text: 'Start the notes.', temp: false, show: true, call: { tool: SCRIPT, text: 'Start the notes.', folder: other, temp: false, show: true } });
    eq([o3 && o3.outcome, o3 && o3.shown, log.actions.filter(([n]) => n === 'openHere').map(([, a]) => a.open), log.attachedAt.slice(-1)], ['submitted', 'front', ['show'], [1]],
      'with --show its tab opens in front first, and its first message is delivered once its chat page has attached');
    log.actions.length = 0;
    noWindow = true;
    const o6 = await ask({ action: 'open', to: other, text: 'Start the list.', temp: false, show: true, call: { tool: SCRIPT, text: 'Start the list.', folder: other, temp: false, show: true } });
    noWindow = false;
    eq([o6 && o6.outcome, o6 && o6.shown, o6 && o6.shownWhy, log.actions.filter(([n]) => n === 'openHere').map(([, a]) => a.open)],
      ['submitted', 'none', `the VS Code window whose workspace holds ${other} did not open its tab`, ['show']],
      'with --show and a window that has the folder first but does not open its tab after all, the conversation goes on with no tab, and the answer says so and why, not that it is in front');

    /* ── draft ── */
    /* Each with words of its own: the relay refuses a call it has already carried out. */
    const draft = (n) => ask({ action: 'draft', to: M, row: '2', text: `Yes, merge it (${n}).`, call: { tool: SCRIPT, text: `Yes, merge it (${n}).`, to: M, row: '2' } });
    log.actionOpts.length = 0;
    const where = [];
    for (const t of [0, 1, -1]) { draftTier = t; const r = await draft(t); where.push([r && r.outcome, r && r.where]); }
    eq([where, log.actionOpts.filter(([n]) => n === 'draft').map(([, o]) => [o.first, o.key])],
      [[['drafted', 'steward'], ['drafted', 'conversation'], ['drafted', 'other']], [[`claude:${SUP}`, `claude:${M}`], [`claude:${SUP}`, `claude:${M}`], [`claude:${SUP}`, `claude:${M}`]]],
      'a draft is asked first of the windows that show the supervisor, then of those that show the conversation, and the answer says whose window took it');

    /* ── archive ── */
    rows.get(M).activity = 'working';
    rows.get(SUP).lastUserAt = Date.now();
    await svc.pass();
    log.actions.length = 0;
    const a2 = await ask({ action: 'archive', to: M, ids: [M, IDLE], text: '', call: { tool: SCRIPT, text: '', ids: `${M} ${IDLE}` } });
    eq([a2 && a2.outcome, (a2 && a2.results || []).map((r) => [r.sessionId, r.outcome, r.reason]), log.actions.map(([n, a]) => [n, a.sessionIds])],
      ['submitted', [[M, 'archived', ''], [IDLE, 'archived', '']], [['archive', [M, IDLE]]]],
      'a conversation at work is archived as the idle one is: archiving only moves it in the session list, as its Archive button does');
    /* Archived in a project's record already, then run again, as a supervisor's resume does: it is at work, and the
       answer says it is archived rather than refusing it for that. No window is asked to archive it again. */
    const rec = sessionStore.createStore({ dir: path.join(shared, sessionStore.STORE_DIR), key: '5a5a5a5a5a5a5a5a', now: Date.now });
    rec.archive([['claude-code', M]], true);
    rec.flush();
    rec.dispose();
    await svc.pass();
    log.actions.length = 0;
    const a3 = await ask({ action: 'archive', to: M, ids: [M, IDLE], text: '', call: { tool: SCRIPT, text: '', ids: `${M} ${IDLE}` } });
    eq([a3 && a3.outcome, (a3 && a3.results || []).map((r) => [r.sessionId, r.outcome, r.reason]), log.actions.map(([n, a]) => [n, a.sessionIds])],
      ['submitted', [[M, 'archived', 'it is in Archived sessions already'], [IDLE, 'archived', '']], [['archive', [IDLE]]]],
      'a conversation at work that is archived already is answered as archived, saying so, and only the other goes to a window');
    const back = sessionStore.createStore({ dir: path.join(shared, sessionStore.STORE_DIR), key: '5a5a5a5a5a5a5a5a', now: Date.now });
    back.archive([['claude-code', M]], false);
    back.flush();
    back.dispose();
    rows.get(M).activity = 'stopped';

    /* ── a request only the user may make, after a text typed there for someone else ── */
    const answer = 'Stop managing the conversation b2.';
    const typedIn = (text) => { for (const fn of listeners) fn({ key: `claude:${SUP}`, id: SUP, engine: 'claude', ev: { type: 'userMessage', text, at: Date.now() } }); };
    typed.noteTyped(dir, answer);
    typedIn(answer);
    rows.get(SUP).lastUserAt = Date.now();
    await svc.pass();
    const drop = () => ask({ action: 'drop', to: IDLE, text: '', call: { op: 'drop', key: IDLE, value: '' } });
    const d1 = await drop();
    eq([d1 && d1.outcome, /the latest message there does not count: Agent Tower typed it into this conversation/.test((d1 && d1.reason) || ''), table.read(dir)[SUP].manages.includes(IDLE)],
      ['refused', true, true], 'a list change is refused when the latest message there is one Agent Tower typed for someone else, as an Answer view answer');
    typedIn('Stop managing c3, please.');
    const d2 = await until(async () => { const r = await drop(); return r && r.outcome === 'submitted' ? r : null; }, 3000);
    eq([d2 && d2.outcome, table.read(dir)[SUP].manages.includes(IDLE)], ['submitted', false], 'and carried out once the user has typed there after it');
    eq([typed.typedForOthers(dir, answer), typed.typedForOthers(dir, 'Never typed for anyone.')], [true, false], 'the record holds the texts typed for others alone');

    /* ── a Claude Code supervisor's request whose turn a notice or another conversation's message started ── */
    const take = () => ask({ action: 'take', to: IDLE, text: '', call: { op: 'take', key: IDLE, value: '' } });
    const cameIn = (text, extra = {}) => { for (const fn of listeners) fn({ key: `claude:${SUP}`, id: SUP, engine: 'claude', ev: Object.assign({ type: 'userMessage', text, at: Date.now() }, extra) }); };
    cameIn('Supervisor notice from Agent Tower, not a message from the user: "b2" finished its turn.');
    const t1 = await take();
    eq([t1 && t1.outcome, /only the user, typing in this supervisor conversation, can change its list\. The message before the call does not count: it is a supervisor notice/.test((t1 && t1.reason) || '')],
      ['refused', true], 'a list change is refused when a notice started the turn, though the user typed there in the last 30 minutes');
    cameIn('From "Build": the totals are in.\n\nThey match.', { synthetic: true, origin: 'peer' });
    const t2 = await take();
    eq([t2 && t2.outcome, /does not count: it is a message from another session/.test((t2 && t2.reason) || '')], ['refused', true], 'and so is one in a turn another session\'s message started');
    typedIn('Manage c3 again.');
    const t3 = await until(async () => { const r = await take(); return r && r.outcome === 'submitted' ? r : null; }, 3000);
    eq([t3 && t3.outcome, table.read(dir)[SUP].manages.includes(IDLE)], ['submitted', true], 'once the user types there, it is carried out');

    /* ── --said-at names the user's message ── */
    const model = (saidAt) => ask({ action: 'model', to: M, model: 'sonnet-x', effort: '', saidAt, call: { key: M, model: 'sonnet-x', effort: '' } });
    const typedAtNow = Date.now();
    typedIn('Use Sonnet for b2.');
    rows.get(SUP).lastUserAt = Date.now();
    await svc.pass();
    const m1 = await model(typedAtNow + 60000);
    eq([m1 && m1.outcome, /the message --said-at names is not one the user typed in this supervisor conversation/.test((m1 && m1.reason) || '')], ['refused', true],
      'a model change whose --said-at names no message the user typed there is refused');
    const m2 = await model(typedAtNow);
    eq(m2 && m2.outcome !== 'refused', true, 'and one that names the user\'s message is carried out');
  } finally {
    sup.dispose();
  }
};
