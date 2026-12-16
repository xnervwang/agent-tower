// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel (src/supervisors/view.js), drawn as Claude Code Plus draws its own: the heading "Managed by
 * <title>: N, M not open, K observed" with the switches and their hovers; only the open conversations listed, grouped by
 * the VS Code window that shows them, the window of the conversation in front first, then by agent, each group with a
 * box that ticks it whole and its count; a ticked row with its plan's doing row and questions for the user, Lead or
 * Observer with their hovers, and Lead it from here, greyed out while a hand-over is under way; a supervisor's row
 * greyed out with why; an eye listing the other supervisors, the lead first; a conversation managed by another
 * supervisor drawn greyed out with who leads and observes it; a window whose build is older than the list's writer
 * greyed out with Reload Window; a full list; and the titles, which wrap rather than push the envelope and the time
 * onto a second line.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
  const dir = tmp('panel-plans');
  const planFile = (id, nodes) => { const f = path.join(dir, `${id}.json`); fs.writeFileSync(f, JSON.stringify({ nodes })); return f; };
  const conv = (id, title, open, minutesAgo, extra = {}) => ({ key: `codex:${id}`, sourceId: 'codex', sessionId: id, label: 'Codex', title, open,
    activity: 'stopped', lastActiveAt: minutesAgo === null ? 0 : NOW - minutesAgo * 60000, supervises: true, ...extra });
  const list = [conv('S1', 'Lead desk', true, 0), conv('A1', 'Zeta open', true, 1, { activity: 'working' }), conv('A2', 'Alpha open', true, 50),
    conv('C1', 'Old one', false, 3 * 24 * 60), conv('W1', 'In window two', true, 7), conv('O2', 'Other supervisor', true, 3)];
  const svc = (tbl, leadsOf = {}, more = {}) => ({ sessions: () => list, titleOf: (k) => (list.find((c) => c.key === k) || {}).title || '', roomOf: () => [],
    state: () => ({ table: tbl, leads: leadsOf }), now: () => NOW, ...more });
  const sup = (manages, extra = {}) => ({ manages, names: {}, all: false, since: {}, ...extra });
  const front = { sourceId: 'codex', sessionId: 'S1' };
  const windows = [{ pid: 11, name: 'budget [SSH: box]', folders: ['/w/budget'], sessions: ['codex:S1', 'codex:A1', 'codex:A2'] },
    { pid: 12, name: '', folders: [], sessions: ['codex:W1'] }];

  /* ── Only the open ones, by window ── */
  const m0 = view.model(svc({ 'codex:S1': sup(['codex:C1']) }, { 'codex:C1': { lead: 'codex:S1', term: 1 } }), front, { windows });
  eq(m0.groups.map((g) => [g.name, g.rows.map((r) => r.title)]), [['budget', ['Alpha open', 'Zeta open']], ['Window with no folder', ['In window two']], ['Codex', ['Other supervisor']]],
    'only open conversations are listed: by the window that shows them, the front one\'s first and its name without [SSH: …], one with no folder so named, then by agent');
  eq([m0.count, m0.closed], [1, 1], 'a ticked one that is not open is counted, not listed');
  const h0 = view.body(m0);
  eq([/Managed by <\/span><b><span class="t">Lead desk<\/span><span class="crown"> 👑<\/span><\/b><span>: 1, <span class="not-open" title="1 of the 1 conversations on this list is not open and not listed below\. They still count toward the list&#39;s limit of 100\.">1 not open<\/span><\/span>/.test(h0),
    /1 ticked conversation is not open, so it is not listed below\. <button data-act="untickClosed">Untick it<\/button>/.test(h0)], [true, true],
  'the heading names the supervisor with its crown and counts the list, how many are not open with why that still counts; a line unticks them');
  eq([/title="Ticks every conversation listed and every one opened later\. Supervisors are never ticked\."><input type="checkbox" data-switch="all">/.test(h0),
    /title="Ticks every conversation that starts from now on, except supervisors\. Conversations open now keep their ticks\."><input type="checkbox" data-switch="new">/.test(h0)], [true, true],
  'the two switches have Claude Code Plus\'s hovers');

  /* ── Agents in a fixed order ── */
  {
    const mixed = [conv('S1', 'Lead desk', true, 0), { ...conv('X1', 'Codex newest', true, 0), key: 'codex:X1' },
      { key: 'opencode:O1', sourceId: 'opencode', sessionId: 'O1', label: 'OpenCode', title: 'OpenCode one', open: true, activity: 'stopped', lastActiveAt: NOW, supervises: true },
      { key: 'C1aude00-0000-4000-8000-000000000001', sourceId: 'claude-code', sessionId: 'C1aude00-0000-4000-8000-000000000001', label: 'Claude Code', title: 'Claude oldest', open: true,
        activity: 'stopped', lastActiveAt: NOW - 3600000, supervises: true }];
    const mm = view.model({ ...svc({}), sessions: () => mixed }, front, { windows: [] });
    eq(mm.groups.map((g) => g.name), ['Claude Code', 'Codex', 'OpenCode'], 'the agents\' groups come Claude Code, Codex, OpenCode, whichever was active last');
  }

  /* ── Groups ── */
  const tbl1 = { 'codex:S1': sup(['codex:A1']), 'codex:O2': sup(['codex:A2']) };
  const m1 = view.model(svc(tbl1), front, { windows });
  const h1 = view.body(m1);
  eq([/<input type="checkbox" data-group="w:11" data-mixed="1" title="Every conversation in budget that is not a supervisor"><span class="gname">budget<\/span><span class="count">1\/2<\/span>/.test(h1),
    /<label class="ghead" title="Every conversation here is a supervisor"><input type="checkbox" data-group="s:Codex" disabled>/.test(h1)], [true, true],
  'a group\'s box with its count, part ticked, and greyed out when every conversation in it is a supervisor');
  eq(/<span class="box" title="This conversation is a supervisor, and a supervisor is not managed by another"><input type="checkbox" data-key="codex:O2" disabled/.test(h1), true,
    'a supervisor\'s box is greyed out, its hover on a wrapper');

  /* ── A ticked row ── */
  list.find((c) => c.key === 'codex:A1').plan = planFile('A1', [{ title: 'Port the lexer', state: 'doing' }, { title: 'Pick a name', state: 'waiting', waitingOn: 'user', question: 'Which name?' }]);
  const leadsOf = { 'codex:A1': { lead: 'codex:S1', term: 1, at: NOW }, 'codex:A2': { lead: 'codex:O2', term: 1, at: NOW } };
  const m2 = view.model(svc({ 'codex:S1': sup(['codex:A1', 'codex:A2']), 'codex:O2': sup(['codex:A2']) }, leadsOf), front, { windows, planOf: (f) => require(path.join(root, 'src', 'supervisors', 'notices.js')).planOf(f) });
  const a1 = m2.groups[0].rows.find((r) => r.key === 'codex:A1'), a2 = m2.groups[0].rows.find((r) => r.key === 'codex:A2');
  eq([a1.role, a1.doing, a1.questions, a2.role, m2.observed], ['lead', ['Port the lexer'], 1, 'observer', 1], 'a ticked row has its role, its plan\'s doing row and how many questions it asks');
  const h2 = view.body(m2);
  eq([/<span class="role lead" title="This supervisor leads it: only the lead acts on a conversation, and the other supervisors that manage it observe it">Lead<\/span>/.test(h2),
    /<span class="doing">Port the lexer<\/span><span class="questions">1 question for you<\/span>/.test(h2),
    /<span class="role observer" title="Led by &quot;Other supervisor&quot;; this supervisor only observes it and does not act on it">Observer<\/span>/.test(h2),
    /<span class="take" title="Makes this supervisor its lead once you confirm; &quot;Other supervisor&quot; then observes it"><button data-lead="codex:A2">Lead it from here<\/button><\/span>/.test(h2),
    /: 2, 1 observed<\/span>/.test(h2)], [true, true, true, true, true], 'its words and hovers are Claude Code Plus\'s');
  eq(/<span class="eyes"[^>]*>.*<span class="pophead">Also managed by 1 other supervisor<\/span><span class="poplead"><a href="#" data-open="codex:O2">Other supervisor<\/a><span class="tag">lead<\/span><\/span>/.test(h2), true,
    'the eye lists the other supervisors, the lead first and marked, each a link');
  const pending = view.model(svc({ 'codex:S1': sup(['codex:A2']), 'codex:O2': sup(['codex:A2']) }, { 'codex:A2': { lead: 'codex:O2', term: 1, pending: { to: 'codex:S1', at: NOW } } }), front, { windows });
  const hp = view.body(pending);
  eq([/title="Being handed over to this supervisor; it leads it once &quot;Other supervisor&quot; has sent its hand-over note">Observer/.test(hp), /<button data-lead="codex:A2" disabled>/.test(hp)], [true, true],
    'while it is being handed over to this supervisor the hover says so and the button is greyed out');

  /* ── A title wraps in its place ── */
  eq(/\.name\{[^}]*flex:0 1 auto[^}]*white-space:normal;overflow-wrap:anywhere\}/.test(fs.readFileSync(path.join(root, 'src', 'supervisors', 'view.js'), 'utf8'))
    && /\.when\{[^}]*flex:0 0 auto\}/.test(fs.readFileSync(path.join(root, 'src', 'supervisors', 'view.js'), 'utf8')), true,
  'a long title wraps within its place, and the envelope and the time keep theirs on the line');

  /* ── A conversation another supervisor manages ── */
  const mm = view.model(svc({ 'codex:O2': sup(['codex:S1']) }, { 'codex:S1': { lead: 'codex:O2', term: 1 } }), front, { windows });
  const hm = view.body(mm);
  eq([mm.why, /<p class="led">Led by <a href="#" data-open="codex:O2">Other supervisor<\/a><\/p>/.test(hm), /data-key="codex:A1" disabled/.test(hm),
    /This conversation is managed by <a href="#" data-open="codex:O2">Other supervisor<\/a>, so it cannot be a supervisor and the boxes here are greyed out\./.test(hm)],
  ['managed', true, true, true], 'it is drawn greyed out, with who leads it as a link');

  /* ── An earlier build than the list's writer; a full list ── */
  const stale = view.body(view.model(svc({ 'codex:S1': sup([]) }, {}, { dir: (() => { const d = tmp('stale-table'); fs.writeFileSync(path.join(d, table.FILE), JSON.stringify({ version: table.VERSION + 1, table: {} })); return d; })() }), front, { windows }));
  eq([/This window runs an earlier build of Agent Tower than the one that wrote the supervisors' list.*<button data-act="reload">Reload Window<\/button>/.test(stale), /data-act="selectAll" disabled/.test(stale)], [true, true],
    'a window of an earlier build than the one that wrote the list says so, greys the list out and offers Reload Window');
  const full = view.body(Object.assign(view.model(svc({ 'codex:S1': sup([]) }), front, { windows }), { full: true }));
  eq(/<p class="full" title="In use: open, at work, waiting for you, asking you a question in its plan, running background work it started, or put on the list in the last hour\.">This list is full at 100 conversations, all of them in use; untick one first\.<\/p>/.test(full), true,
    'a full list says so, with what counts as in use');

  /* ── Empty states ── */
  const alone = { ...svc({}), sessions: () => [list[0]] };
  eq([view.body(view.model({ ...svc({}), sessions: () => [] }, null)), view.body(view.model(alone, front)).includes('<p class="empty">No other conversation is open in a VS Code window or running in the background.</p>')],
    ['<p class="empty">Open a conversation. The conversations ticked here are the ones it manages.</p>', true],
    'with nothing in front, and with no other open conversation, which counts the ones that run in the background with no window');
  eq(/<span class="t">this new conversation<\/span>/.test(view.body(view.model({ ...svc({}), sessions: () => [{ ...list[0], title: '' }], titleOf: () => '' }, front))), true,
    'a conversation in front with no title yet is "this new conversation"');

  /* ── What the user does ── */
  const opened = [], ticks = [], picked = [], said = [];
  let answer = 'Take over';
  const acting = { ...svc({ 'codex:S1': sup(['codex:A2']), 'codex:O2': sup(['codex:A2']) }, leadsOf),
    panel: { selectAll: async (me, ks) => { picked.push(ks); }, tick: async (me, k, on) => { ticks.push([k, on]); return { outcome: on ? 'ticked' : 'unticked' }; },
      leadFromHere: async () => ({ outcome: 'pending', lead: 'codex:O2' }) } };
  const ed = { commands: { executeCommand: async (...a) => { opened.push(a); } },
    window: { showWarningMessage: async (...a) => { said.push(['warn', a[0]]); return answer; }, showInformationMessage: async (t) => { said.push(['info', t]); } } };
  const panel = view.create({ vscode: ed, front: () => front, service: () => acting });
  await panel.act({ type: 'open', key: 'codex:O2' });
  await panel.act({ type: 'open', key: 'codex:nothere' });
  eq(opened, [['agentTower.openConversation', { sourceId: 'codex', sessionId: 'O2', title: 'Other supervisor' }]], 'a click on a name opens it, and only one the panel names');
  await panel.act({ type: 'selectAll' });
  eq(picked.map((ks) => ks.slice().sort()), [['codex:A1', 'codex:A2', 'codex:W1']], 'Select all ticks the listed rows that are not supervisors');
  await panel.act({ type: 'lead', key: 'codex:A2' });
  const stamp = /^\[\d\d:\d\d(?: [^\]]+)?\] /;
  eq([said.length, said[0], said[1][0], said[1][1].replace(stamp, ''), stamp.test(said[1][1])],
    [2, ['warn', 'Have "Lead desk" lead "Alpha open"? It is led by "Other supervisor" now; that one becomes an observer.'],
      'info', '"Other supervisor" hands "Alpha open" over first; the lead changes once its note is sent, or in 10 minutes.', true],
  'Lead it from here asks in Claude Code Plus\'s words, and says when the lead hands it over first, with the time before it as other notices have');
  said.length = 0;
  acting.panel.tick = async () => ({ outcome: 'full', reason: 'this list is full' });
  await panel.act({ type: 'tick', key: 'codex:A1', on: true });
  eq([said.length, said[0] && said[0][0], said[0] && stamp.test(said[0][1]), said[0] && said[0][1].replace(stamp, '')], [1, 'info', true, 'Not ticked: this list is full.'],
    'a tick refused says so with the time before it');
};
