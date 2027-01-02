// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel (src/supervisors/view.js): the heading "<title> manages N
 * conversations, M not open: leads L, observes K" with the switches and their hovers, Select all and Clear greyed out
 * while they would change nothing, and the line saying that a tick makes the conversation a supervisor; only the open conversations listed, grouped by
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

  /* ── Only the open ones; another agent's under its agent ── */
  const m0 = view.model(svc({ 'codex:S1': sup(['codex:C1']) }, { 'codex:C1': { lead: 'codex:S1', term: 1 } }), front, { windows });
  eq(m0.groups.map((g) => [g.name, g.rows.map((r) => r.title)]), [['Codex', ['Zeta open', 'Other supervisor', 'In window two', 'Alpha open']]],
    'only open conversations are listed; a Codex conversation goes in the group of its agent, whichever window shows it, the last active first');

  /* ── Claude Code conversations by window ── */
  {
    const cid = (n) => `c0de0000-0000-4000-8000-00000000000${n}`;
    const cl = (n, title, minutes, extra = {}) => ({ key: cid(n), sourceId: 'claude-code', sessionId: cid(n), label: 'Claude Code', title, open: true, activity: 'stopped',
      lastActiveAt: NOW - minutes * 60000, supervises: true, ...extra });
    const rowsOf = [conv('S1', 'Lead desk', true, 0), cl(1, 'Here, older', 30), cl(2, 'Here, newer', 2), cl(3, 'In window two', 5), cl(4, 'In no window', 1), cl(5, 'Here, ticked', 40),
      conv('A1', 'Codex in budget', true, 1),
      { key: 'opencode:O1', sourceId: 'opencode', sessionId: 'O1', label: 'OpenCode', title: 'OpenCode in budget', open: true, activity: 'stopped', lastActiveAt: NOW, supervises: true }];
    const wins2 = [{ pid: 11, name: 'budget [SSH: box]', folders: ['/w/budget'], sessions: ['codex:S1', cid(1), cid(2), cid(5), 'codex:A1', 'opencode:O1'] },
      { pid: 12, name: '', folders: [], sessions: [cid(3)] }];
    const mg = view.model({ ...svc({ 'codex:S1': sup([cid(5)]) }), sessions: () => rowsOf }, front, { windows: wins2 });
    eq(mg.groups.map((g) => [g.name, g.rows.map((r) => r.title)]),
      [['budget', ['Here, ticked', 'Here, newer', 'Here, older']], ['Window with no folder', ['In window two']], ['Claude Code', ['In no window']], ['Codex', ['Codex in budget']],
        ['OpenCode', ['OpenCode in budget']]],
      'Claude Code conversations go by the window that shows them, the front one\'s first and named without [SSH: …], one with no folder so named; after them '
        + 'a group per agent, Codex and OpenCode ones in theirs although a window shows them; ticked first, then the last active');
    const hg = view.body(mg);
    eq([hg.includes('<span class="gname">budget</span><span class="gkind">VS Code window, Claude Code only</span><span class="count">'),
      hg.includes('title="Every Claude Code conversation that the VS Code window budget shows, except supervisors"'),
      hg.includes('<span class="gname">Codex</span><span class="count">'), (hg.match(/class="gkind"/g) || []).length],
    [true, true, true, 2], 'a window\'s group says after its name that it is a VS Code window and holds only Claude Code; an agent\'s group says nothing more');
  }
  eq([m0.count, m0.closed], [1, 1], 'a ticked one that is not open is counted, not listed');
  const h0 = view.body(m0);
  /* A supervisor's gold crown icon, as its chat tab has it while no dot is on it (chat/src/host/logo.js). */
  const logo = require(path.join(root, 'chat', 'src', 'host', 'logo.js'));
  const gold = (engine) => { const d = logo.tabDrawings(path.join(root, 'chat'), engine); return d ? d.stewardStopped.dark : ''; };
  const STEWARD = (engine) => `<span class="steward" role="img" aria-label="supervisor">${gold(engine)}</span>`;
  eq([h0.includes(`<b><span class="t">Lead desk</span>${STEWARD('codex')}</b> <span class="said">manages 1 conversation, <span class="not-open" data-why="1 of the 1 conversations on this list is not open and not listed below. One that isn&#39;t open counts toward the list&#39;s limit of 100 active conversations only while it is active otherwise.">1 not open</span></span>`),
    /1 ticked conversation is not open, so it is not listed below\. <button data-act="untickClosed">Untick it<\/button>/.test(h0)], [true, true],
  'the heading names the supervisor with its gold crown icon and counts the list, how many are not open with when those count toward the limit; a line unticks them');
  /* With the service's count of the active ones (service.js activeOf), the heading gives it after the count. */
  const ma = view.model(svc({ 'codex:S1': sup(['codex:C1', 'codex:A1', 'codex:A2']) }, {}, { activeOf: () => ['codex:A1', 'codex:A2'] }), front, { windows });
  eq([ma.active, view.body(ma).includes('<span class="said">manages 3 conversations, <span class="active" data-why="2 of the 3 conversations on this list are active: open, at work, waiting for you, asking you a question in its plan, '
    + 'running background work it started, put on the list in the last hour, or active in the last hour. Once the list has 100 active conversations, no conversation can join it; one already on it stays when it becomes active again, so this count can exceed 100 for a while. The others don&#39;t count toward the limit.">2 active</span>, ')],
  [2, true], 'the heading counts the active ones after the whole list, its hover saying what is active and that the limit of 100 counts only those');
  const allActive = view.model(svc({ 'codex:S1': sup(['codex:A1', 'codex:A2']) }, {}, { activeOf: () => ['codex:A1', 'codex:A2'] }), front, { windows });
  eq([allActive.active, view.body(allActive).includes('class="active"'), /<span class="said">manages 2 conversations(<\/span>|: )/.test(view.body(allActive))], [2, false, true],
    'with every conversation on the list active, the heading gives the count alone, as before');
  eq([gold('codex') === logo.tabDrawings(path.join(root, 'chat'), 'codex').stewardStopped.light, new RegExp(`<path d="${logo.TAB_STEWARD.crown}" fill="#FFD84A"`).test(gold('codex')), /<circle/.test(gold('codex'))], [true, true, false],
    "the icon is the one of a started conversation with no dot, the same in both themes, in gold");
  /* Its page open, its program stopped (window.js programStopped): the framed supervisor icon, filled again once it
     runs. */
  {
    const stoppedList = list.map((c) => (c.key === 'codex:S1' ? { ...c, programStopped: true } : c));
    const h = view.body(view.model({ ...svc({ 'codex:S1': sup(['codex:C1']) }), sessions: () => stoppedList }, front, { windows }));
    const framed = logo.tabDrawings(path.join(root, 'chat'), 'codex').stewardClosed;
    eq([h.includes(framed.dark) || h.includes(`<span class="dk">${framed.dark}</span>`), h.includes(gold('codex')), h0.includes(gold('codex'))], [true, false, true],
      "a supervisor whose page is open but whose program has stopped has its framed crown icon; running, the filled one");
  }
  const CLAUDE_LEAD = 'c1a0de00-0000-4000-8000-000000000009';
  const claudeFront = view.body(view.model({ ...svc({ [CLAUDE_LEAD]: sup(['codex:A1']) }), sessions: () => [
    { key: CLAUDE_LEAD, sourceId: 'claude-code', sessionId: CLAUDE_LEAD, label: 'Claude Code', title: 'Claude lead', open: true, activity: 'stopped', lastActiveAt: NOW, supervises: true },
    list[0]] }, { sourceId: 'claude-code', sessionId: CLAUDE_LEAD }, { windows: [] }));
  eq([claudeFront.includes(`<span class="t">Claude lead</span>${STEWARD('claude')}</b>`), STEWARD('claude') !== STEWARD('codex'),
    gold('claude').includes(`fill="${logo.towerBlocks(path.join(root, 'chat')).top.fill}"`)], [true, true, true],
    "each agent's supervisor has its own, in its agent's colour: Claude Code's orange for Claude Code");
  const AG_LEAD = 'a9a0de00-0000-4000-8000-00000000000a';
  const agFront = view.body(view.model({ ...svc({ [`antigravity:${AG_LEAD}`]: sup(['codex:A1']) }), sessions: () => [
    { key: `antigravity:${AG_LEAD}`, sourceId: 'antigravity', sessionId: AG_LEAD, label: 'Antigravity', title: 'Antigravity lead', open: true, activity: 'stopped', lastActiveAt: NOW, supervises: true },
    list[0]] }, { sourceId: 'antigravity', sessionId: AG_LEAD }, { windows: [] }));
  eq([agFront.includes(`<span class="t">Antigravity lead</span>${STEWARD('antigravity')}</b>`), /#E25FCF/.test(gold('antigravity')), gold('antigravity').includes(logo.TAB_STEWARD.crown), /#808080/i.test(agFront)],
    [true, true, true, false], "an Antigravity supervisor has its gold crown on its magenta square, and no grey anywhere");
  eq([/title="Ticks every conversation listed and every one opened later\. Supervisors are never ticked\."><input type="checkbox" data-switch="all">/.test(h0),
    /title="Ticks every conversation that starts from now on, except supervisors\. Conversations open now keep their ticks\."><input type="checkbox" data-switch="new">/.test(h0)], [true, true],
  'the two switches have their hovers');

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
  const hs1 = view.body(view.model({ ...svc(tbl1), sessions: () => [list[0], list[5]] }, front, { windows }));
  eq([/<input type="checkbox" data-group="s:Codex" data-mixed="1" title="Every conversation in Codex that is not a supervisor"><span class="gname">Codex<\/span><span class="count">1\/4<\/span>/.test(h1),
    /<label class="ghead" data-why="Every conversation here is a supervisor"><input type="checkbox" data-group="s:Codex" disabled>/.test(hs1)], [true, true],
  'a group\'s box with its count, part ticked, and greyed out when every conversation in it is a supervisor');
  eq([/<span class="box" data-why="This conversation is a supervisor, and a supervisor is not managed by another"><input type="checkbox" data-key="codex:O2" disabled/.test(h1),
    h1.includes(`>Other supervisor${STEWARD('codex')}</a><span class="by" data-why="This conversation is a supervisor, and a supervisor is not managed by another">a supervisor</span>`)], [true, true],
  'a supervisor\'s box is greyed out, its hover on a wrapper, and its row says "a supervisor" after the title, with the same hover');
  {
    const ALL_ON = 'All, including new ones is on, so every conversation that is not a supervisor is ticked. Turn it off to tick them one by one.';
    const hAll = view.body({ ...m1, all: true });
    eq([hAll.includes(`<span class="box" data-why="${ALL_ON}"><input type="checkbox" data-key="codex:A1" checked disabled aria-label="${ALL_ON}">`)
      || hAll.includes(`<span class="box" data-why="${ALL_ON}"><input type="checkbox" data-key="codex:A1" disabled aria-label="${ALL_ON}">`),
    hAll.includes(`<label class="ghead" data-why="${ALL_ON}"><input type="checkbox" data-group="s:Codex"`)], [true, true],
    'with All, including new ones on, a greyed-out box says why in its hover, a row\'s and a group\'s');
  }
  /* The bell is drawn, not the emoji: a machine without a colour emoji font draws it as a box. No crown is drawn. */
  const MARK_EMOJI = /[\u{1F451}\u{1F514}\u{1F4E9}\u{1F6CE}\u2709\u23F3]/u;
  eq([h0, h1, view.body(view.model(svc(tbl1), front, { windows, unreadOf: (rows) => new Set(rows.map((c) => c.key)) }))].map((h) => MARK_EMOJI.test(h)), [false, false, false],
    'the panel draws no crown, bell, envelope or hourglass emoji, in the heading, a supervisor\'s row or an unread row');
  eq([h0, h1].map((h) => /class="crown"|M3 12\.5h10/.test(h)).concat(/crown/i.test(fs.readFileSync(path.join(root, 'src', 'supervisors', 'view.js'), 'utf8'))), [false, false, false],
    'nor any drawing of a crown');

  /* ── A ticked row ── */
  list.find((c) => c.key === 'codex:A1').plan = planFile('A1', [{ title: 'Port the lexer', state: 'doing' }, { title: 'Pick a name', state: 'waiting', waitingOn: 'user', question: 'Which name?' }]);
  const leadsOf = { 'codex:A1': { lead: 'codex:S1', term: 1, at: NOW }, 'codex:A2': { lead: 'codex:O2', term: 1, at: NOW } };
  const m2 = view.model(svc({ 'codex:S1': sup(['codex:A1', 'codex:A2']), 'codex:O2': sup(['codex:A2']) }, leadsOf), front, { windows, planOf: (f) => require(path.join(root, 'src', 'supervisors', 'notices.js')).planOf(f) });
  const a1 = m2.groups[0].rows.find((r) => r.key === 'codex:A1'), a2 = m2.groups[0].rows.find((r) => r.key === 'codex:A2');
  eq([a1.role, a1.doing, a1.questions, a2.role, m2.observed], ['lead', ['Port the lexer'], 1, 'observer', 1], 'a ticked row has its role, its plan\'s doing row and how many questions it asks');
  const h2 = view.body(m2);
  eq([/<span class="role lead" data-why="This supervisor leads it: only the lead acts on a conversation, and the other supervisors that manage it observe it">Lead<\/span>/.test(h2),
    /<span class="doing">Port the lexer<\/span><span class="questions">1 question for you<\/span>/.test(h2),
    /<span class="role observer" data-why="Led by &quot;Other supervisor&quot;; this supervisor only observes it and does not act on it">Observer<\/span>/.test(h2),
    /<span class="take" data-why="Makes this supervisor its lead once you confirm; &quot;Other supervisor&quot; then observes it"><button data-lead="codex:A2">Lead it from here<\/button><\/span>/.test(h2),
    /manages 2 conversations: leads 1, observes 1<\/span>/.test(h2)], [true, true, true, true, true],
  'a ticked row shows its doing row, its questions, Lead or Observer and Lead it from here, each with its hover; the heading says how many it leads and observes');
  eq(/<span class="eyes"[^>]*>.*<span class="pophead">Also managed by 1 other supervisor<\/span><span class="poplead"><a href="#" data-open="codex:O2">Other supervisor<\/a><span class="tag">lead<\/span><\/span>/.test(h2), true,
    'the eye lists the other supervisors, the lead first and marked, each a link');
  const pending = view.model(svc({ 'codex:S1': sup(['codex:A2']), 'codex:O2': sup(['codex:A2']) }, { 'codex:A2': { lead: 'codex:O2', term: 1, pending: { to: 'codex:S1', at: NOW } } }), front, { windows });
  const hp = view.body(pending);
  eq([/data-why="Being handed over to this supervisor; it leads it once &quot;Other supervisor&quot; has sent its hand-over note">Observer/.test(hp), /<button data-lead="codex:A2" disabled>/.test(hp)], [true, true],
    'while it is being handed over to this supervisor the hover says so and the button is greyed out');

  /* ── An unread reply as the session list has it ── */
  {
    const marked = view.model(svc({}), front, { windows, unreadOf: (rows) => new Set(rows.filter((c) => c.key === 'codex:A2').map((c) => c.key)) });
    const a2 = marked.groups.flatMap((g) => g.rows).find((r) => r.key === 'codex:A2');
    eq([a2.unseen, /data-open="codex:A2"[^>]*>Alpha open<\/a><span class="env" title="Reply not read yet"/.test(view.body(marked))], [true, true],
      'a conversation the session list shows unread, marked so by the user or with a reply nobody has seen, has the envelope in the panel too');
    const asked = [];
    const many = Array.from({ length: 60 }, (_, i) => conv('M' + i, 'Many ' + i, true, i));
    const p = view.create({ vscode: { commands: { executeCommand: async () => {} }, window: {} },
      host: { api: { unreadOf: (src, ids) => { asked.push([src, ids.length]); return ids.filter((id) => id === 'M7'); } } },
      front: () => front, service: () => ({ ...svc({}), sessions: () => [list[0], ...many] }) });
    const m7 = p.model().groups.flatMap((g) => g.rows).find((r) => r.key === 'codex:M7');
    eq([m7 && m7.unseen, asked.map((a) => a[0]), asked.every((a) => a[1] <= 50), asked.reduce((n, a) => n + a[1], 0)], [true, ['codex', 'codex'], true, 60],
      'the panel asks the session list, through the core, about the rows it draws, at most 50 at a time');
  }

  /* ── A title is cut in its place ── */
  eq(/\.name\{[^}]*flex:0 1 auto[^}]*overflow:hidden;text-overflow:ellipsis\}/.test(fs.readFileSync(path.join(root, 'src', 'supervisors', 'view.js'), 'utf8'))
    && /\.when\{[^}]*flex:0 0 auto\}/.test(fs.readFileSync(path.join(root, 'src', 'supervisors', 'view.js'), 'utf8')), true,
  'a long title is cut with an ellipsis on its line, and the envelope and the time keep their place on the line');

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
  const full = view.body(view.model(svc({ 'codex:S1': sup(['codex:A1']) }, {}, { fullFor: () => 'full' }), front, { windows }));
  eq(/<p class="full" data-why="Active: open, at work, waiting for you, asking you a question in its plan, running background work it started, put on the list in the last hour, or active in the last hour\. A conversation that is none of these doesn&#39;t count toward the limit, whichever agent it is\.">This list has 100 active conversations, the most it can have; untick one, or wait until one is no longer active\.<\/p>/.test(full), true,
    'a list that takes no more says it has 100 active conversations, with what counts as active');

  /* ── Empty states ── */
  const alone = { ...svc({}), sessions: () => [list[0]] };
  eq([view.body(view.model({ ...svc({}), sessions: () => [] }, null)), view.body(view.model(alone, front)).includes('<p class="empty">No other conversation is open in a VS Code window or running in the background.</p>')],
    ['<p class="empty">Open a conversation. The conversations ticked here are the ones it manages.</p>', true],
    'with nothing in front, and with no other open conversation, which counts the ones that run in the background with no window');
  eq(/<span class="t">This new conversation<\/span>/.test(view.body(view.model({ ...svc({}), sessions: () => [{ ...list[0], title: '' }], titleOf: () => '' }, front))), true,
    'a conversation in front with no title yet is "This new conversation" at the start of the heading');

  /* ── Supervisor at the top: whose list the panel shows ── */
  {
    const tblS = { 'codex:O2': sup(['codex:A2']) };
    const ms = view.model(svc(tblS), front, { windows });
    eq(ms.choose && [ms.choose.subject, ms.choose.list.map((c) => [c.key, c.name, c.agent])],
      ['', [['codex:O2', 'Other supervisor', 'Codex'], ['codex:S1', 'Lead desk', 'Codex'], ['codex:A1', 'Zeta open', 'Codex'], ['codex:W1', 'In window two', 'Codex']]],
      'Supervisor offers the supervisors first, then the open conversations that can supervise, the last active first; not one another supervisor manages, nor one that is not open');
    const hs = view.body(ms);
    eq([hs.startsWith('<div class="pick"><label>Supervisor <select data-subject title="The conversation whose list this is"><option value="" selected>The conversation in front</option>'),
      hs.includes('<option value="codex:O2">Other supervisor (Codex)</option>'), /<span class="who"><b><span class="t">/.test(hs)], [true, true, true],
    'it comes first, with "The conversation in front" chosen and each other one as "<title> (<agent>)", the hover on the box rather than on the heading');
    const chosen = view.model(svc(tblS), front, { windows, subject: 'codex:O2' });
    const hc = view.body(chosen);
    eq([chosen.front.key, chosen.choose.subject, chosen.count, chosen.groups.flatMap((g) => g.rows.map((r) => [r.key, r.ticked])).filter((x) => x[0] === 'codex:S1' || x[1]),
      hc.includes('<option value="codex:O2" selected>Other supervisor (Codex)</option>'), /<b><span class="t">Other supervisor<\/span>[^]*?<\/b> <span class="said">manages 1 conversation: observes 1<\/span>/.test(hc)],
    ['codex:O2', 'codex:O2', 1, [['codex:A2', true], ['codex:S1', false]], true, true],
    'once one is chosen the panel is about it: its heading and its ticks, with the conversation in front a row to tick');
    const gone = view.model(svc(tblS), front, { windows, subject: 'codex:nowhere' });
    eq([gone.front.key, gone.choose && gone.choose.subject], ['codex:S1', ''], 'a chosen one that can no longer supervise leaves the panel about the conversation in front');
    const none = view.model(alone, front);
    /* The conversation in front with nobody on its list: Clear greyed out, as it would untick nothing, and a line that
       says what a tick does; Select all greyed out once nothing it would tick is listed. */
    const fresh = view.model(svc({}), front, { windows });
    const hf = view.body(fresh);
    eq([/<b><span class="t">Lead desk<\/span><\/b> <span class="said">manages no conversations<\/span>/.test(hf),
      hf.includes('<span class="box" data-why="No conversation is on this list, so there is nothing to untick"><button data-act="clear" disabled>Clear</button></span>'),
      hf.includes('<button data-act="selectAll">Select all</button>'),
      hf.includes('<p class="hint">Tick a conversation below to make "Lead desk" its supervisor.</p>')],
    [true, true, true, true], 'with an empty list the heading says it manages no conversations, Clear is greyed out with why, and a line says a tick makes it a supervisor');
    const every = ['codex:A1', 'codex:A2', 'codex:W1', 'codex:O2'];
    const full = view.body(view.model(svc({ 'codex:S1': sup(every) }), front, { windows }));
    eq([full.includes('<span class="box" data-why="Every conversation listed below is ticked already or is a supervisor"><button data-act="selectAll" disabled>Select all</button></span>'),
      full.includes('<button data-act="clear">Clear</button>'), full.includes('class="hint"')], [true, true, false],
    'with every listed row ticked, Select all is greyed out with why, Clear is not, and the line about the first tick is gone');
    const untitled = view.body(view.model({ ...svc({}), titleOf: () => '', sessions: () => list.map((c) => (c.key === 'codex:S1' ? { ...c, title: 'New conversation' } : c)) }, front, { windows }));
    eq([/<span class="t">This new conversation<\/span>/.test(untitled), untitled.includes('<p class="hint">Tick a conversation below to make this new conversation its supervisor.</p>')], [true, true],
      'an untitled one is "This new conversation" at the start of the heading and "this new conversation" in the line');
    eq([none.choose, /data-subject/.test(view.body(none))], [null, false], 'with no other conversation to choose, there is no Supervisor box');
    const empty = view.body(view.model(svc(tblS), null, { windows }));
    eq(/^<div class="pick">.*<\/div><p class="empty">Open a conversation\./s.test(empty), true, 'with nothing in front it is offered above the line that says so');
  }

  /* ── A conversation in front that cannot be a supervisor ── */
  {
    const plainCodex = { ...conv('N1', 'Plain Codex', true, 0), supervises: false };
    const cs = (c) => ({ ...svc({}), sessions: () => [c], titleOf: () => '' });
    eq([view.body(view.model(cs(plainCodex), { sourceId: 'codex', sessionId: 'N1' })),
      view.body(view.model(cs({ ...plainCodex, title: '' }), { sourceId: 'codex', sessionId: 'N1' })),
      view.body(view.model(cs({ key: 'other-agent:Z1', sourceId: 'other-agent', sessionId: 'Z1', label: 'Other Agent', title: '', open: true, supervises: false }), { sourceId: 'other-agent', sessionId: 'Z1' }))],
    ['<p class="empty">"Plain Codex" is a Codex conversation, which cannot be a supervisor. To have it managed, bring a conversation that can be a supervisor to the front and tick it there.</p>',
      '<p class="empty">The tab in front is a Codex conversation, which cannot be a supervisor. To have it managed, bring a conversation that can be a supervisor to the front and tick it there.</p>',
      '<p class="empty">The tab in front is an Other Agent conversation, which can neither be a supervisor nor be managed.</p>'],
    'it is named by its title, or "The tab in front" with none, with its agent, and whether a supervisor can manage it');
  }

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
  'Lead it from here asks for confirmation, then says when the current lead will hand the conversation over, with a [hh:mm] time in front as other notices have');
  said.length = 0;
  acting.panel.tick = async () => ({ outcome: 'full', reason: 'this list is full' });
  await panel.act({ type: 'tick', key: 'codex:A1', on: true });
  eq([said.length, said[0] && said[0][0], said[0] && stamp.test(said[0][1]), said[0] && said[0][1].replace(stamp, '')], [1, 'info', true, 'Not ticked: this list is full.'],
    'a tick refused says so with the time before it');
  /* Supervisor at the top: a choice there is where the ticks go, until "The conversation in front" is chosen again. */
  const ticked = [];
  acting.panel.tick = async (me, k, on) => { ticked.push([me, k, on]); return { outcome: 'ticked' }; };
  await panel.act({ type: 'subject', key: 'codex:O2' });
  await panel.act({ type: 'tick', key: 'codex:S1', on: true });
  const whose = panel.model().front.key;
  await panel.act({ type: 'subject', key: '' });
  await panel.act({ type: 'tick', key: 'codex:A1', on: true });
  eq([ticked, whose, panel.model().front.key], [[['codex:O2', 'codex:S1', true], ['codex:S1', 'codex:A1', true]], 'codex:O2', 'codex:S1'],
    'a tick goes to the supervisor chosen under Supervisor, and to the conversation in front once that is chosen again');
  /* Lead it from here names conversations by their titles, of any length: the question keeps to what fits on the
     screen (src/long-dialog.js), Show Details opens it whole and asks again, and Take over then takes the lead. */
  {
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const { MORE } = require(path.join(root, 'src', 'long-dialog.js'));
    const { probe, longAsked } = require(path.join(root, 'test', 'lib', 'long-dialog-probe.js'));
    const longTitle = `Alpha open ${'with a very long title '.repeat(20)}`.trim();
    list.push(conv('L9', longTitle, true, 2));
    const { vscode: v2 } = fake.create();
    const pr = probe(v2);
    let led = 0;
    const longPanel = view.create({ vscode: v2, front: () => front, service: () => ({ ...acting, panel: { ...acting.panel, leadFromHere: async () => { led++; return { outcome: 'taken' }; } } }) });
    pr.script(MORE);
    await longPanel.act({ type: 'lead', key: 'codex:L9' });
    eq([pr.calls.length, led], [2, 0], 'Lead it from here of a long title: Show Details then Cancel takes nothing');
    pr.calls.length = 0;
    pr.script(MORE, 'Take over');
    await longPanel.act({ type: 'lead', key: 'codex:L9' });
    longAsked(eq, pr, { label: 'Lead it from here of a long title', whole: [longTitle] });
    eq(led, 1, 'Lead it from here of a long title: Take over on the question asked again takes the lead');
    pr.restore();
    list.pop();
  }
  const page = view.shell('', 'n0nce', 'csp');
  eq([/select\[data-subject\]'\)\) \{[^}]*vscode\.postMessage\(\{ type: 'subject', key: t\.value \}\)/.test(page), /if \(picking\(\)\) held = e\.data\.html/.test(page)], [true, true],
    'the page sends the choice, and keeps a new list back while the box is open so that it does not close under the pointer');
  eq([/var agentTowerKit = \(function/.test(page), /agentTowerKit\.labels\(\{ mark: \['data-sup-why', '1'\]/.test(page),
    /background:var\(--vscode-editorHoverWidget-background/.test(page), /border:1px solid var\(--vscode-editorHoverWidget-border/.test(page),
    /closest\('\[data-why\], \[title\]'\)[\s\S]*if \(t\.title\) t\.dataset\.why = t\.title; t\.removeAttribute\('title'\);[\s\S]*tips\.show\(t, t\.dataset\.why\)/.test(page), /const apply = \(html\) => \{ away\(\);/.test(page)],
  [true, true, true, true, true, true],
  'an explanation on data-why, and the title of anything else, moved to data-why so that the browser shows none of its own, shows in a box the page draws in VS Code\'s hover colours, and a new list takes it away');
};
