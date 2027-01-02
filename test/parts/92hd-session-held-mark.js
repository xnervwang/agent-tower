// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation Agent Tower's background process holds with no tab open and nothing running or waiting in it, the
 * process this window runs its conversations in (src/session-list.js `inHost`): its row ends in the background
 * process's icon, the server-process codicon's drawing, and its hover says it is open there with no tab, when it stops and what starts
 * it again (rowView `held`, heldWords), whether it is in Recently closed or not. For each agent the chat pages run
 * there: Claude Code's at its program's own stop, the others' at the host's, as the registry says
 * (src/engines/registry.js stopsUnshownProgram). A row held there that runs a turn, background work or waits, one open
 * in a tab here, one open in another VS Code window, one closed that nothing holds, and one its agent runs with no tab
 * but not in that process have neither the icon nor those lines. The minutes the hover gives are the host's and Claude
 * Code's program's own (src/agent-host/host.js IDLE_CONVERSATION_MS, src/engines/claude/conversation.js IDLE_STOP_MS).
 */
const path = require('path');

const DAY = 24 * 3600e3;
const BG = 'the Agent Tower background process';
const WHERE = 'Open in the Agent Tower background process, no tab open';
const STOPS = (m) => `Stops once no window has shown it for ${m} minutes with nothing to do; a message from another conversation or a scheduled task starts it again`;
const AGENTS = [['claude-code', 'Claude Code', 5], ['codex', 'Codex', 30], ['antigravity', 'Antigravity', 30], ['opencode', 'OpenCode', 30]];

module.exports = async ({ eq, tmp, root }) => {
  const Row = require(path.join(root, 'src', 'page', 'session-row.js'));
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));

  /* ── The minutes the hover gives ── */
  {
    const host = require(path.join(root, 'src', 'agent-host', 'host.js'));
    const claude = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
    const registry = require(path.join(root, 'src', 'engines', 'registry.js'));
    const H = L.HELD_MINUTES || {};
    eq([H.host * 60e3, H.program * 60e3], [host.IDLE_CONVERSATION_MS, claude.IDLE_STOP_MS],
      'the hover\'s minutes are the time the background process keeps a conversation no window shows, and the time Claude Code\'s program of one goes on');
    eq(registry.ENGINES.filter((d) => d.stopsUnshownProgram === true).map((d) => d.id), ['claude'],
      'only Claude Code\'s engine stops such a program before the background process lets the conversation go');
  }

  /* ── The rows ── */
  const now0 = 400 * DAY;
  let clock = now0;
  const { vscode, control } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('held-ws')) }];
  const shared = tmp('held-shared');
  const entries = [];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
  const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(), shared: (name) => path.join(shared, name),
    asksOf: () => 0, open: async () => 'sent', settings: () => ({}) };
  const bg = (running = false) => ({ kind: 'other', label: BG, detail: [], running, background: true });
  /* Each kind of row, by the end of its id: what its source says of it, and whether it has a tab here at first and at
     the end. */
  const KINDS = [
    ['held', 'Held, its tab closed', { live: true, elsewhere: [bg()] }, true, false],
    ['fresh', 'Held, never in a tab', { live: true, elsewhere: [bg()] }, false, false],
    ['work', 'Held, a turn running', { live: true, elsewhere: [bg(true)], activity: 'working', running: true }, true, false],
    ['wait', 'Held, waiting for a permission', { live: true, elsewhere: [bg(true)], activity: 'waiting', running: true, waitingFor: { kind: 'permission', tool: 'Bash' } }, true, false],
    ['side', 'Held, background work only', { live: true, elsewhere: [bg(true)], activity: 'background', running: true }, true, false],
    ['tab', 'Open in a tab here', { live: true }, true, true],
    ['window', 'Open in another window', { elsewhere: [{ kind: 'vscode', label: 'another VS Code window', detail: [], running: false }] }, false, false],
    ['closed', 'Closed, nothing holds it', {}, true, false],
    ['live', 'Its agent runs it elsewhere', { live: true }, false, false],
  ];
  const conv = (id, title, o) => Object.assign({ sessionId: id, title, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 30 * DAY,
    lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY }, o);
  for (const [id, label] of AGENTS) {
    const sessions = KINDS.map(([k, t, o]) => conv(`${id}-${k}`, `${label}: ${t}`, o));
    entries.push({ id, source: { protocol: 1, id, label, features: ['sessions', 'sessionImport', 'sessionSeen'], planDir: () => '',
      listSessions: async () => ({ sessions, cursor: null }), onDidChangeSessions: new fake.EventEmitter().event,
      sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true },
      runSessionAction: async (action, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
      importSessions: async () => ({ archived: [], groups: [], pinned: [], colors: {} }), noteSeen: () => {},
      sessionForTab: (tab) => (tab && tab.input && tab.input.source === id ? tab.input.sid : null) } });
  }
  const tabsOf = (at) => AGENTS.flatMap(([id]) => KINDS.filter((k) => k[at]).map(([k, t]) => ({ label: t, input: { source: id, sid: `${id}-${k}` } })));
  const list = L.createSessionList(host, { now: () => clock, since: now0 - 300 * DAY });
  control.setTabs(tabsOf(3), 0);
  await list.refresh();
  clock = now0 + 120e3;
  control.setTabs(tabsOf(4), 0);
  control.fireTabs();
  await list.refresh({ relist: true });
  const m = list.model();
  const sec = (k) => (m.sections.find((s) => s.key === k) || { rows: [] }).rows;
  const said = (r, minutes) => { const lines = String(r.hover || '').split('\n'); return lines.includes(WHERE) && lines.includes(STOPS(minutes)); };
  const anyHeldLine = (r) => String(r.hover || '').split('\n').some((l) => l === WHERE || /^Stops once no window has shown it/.test(l));
  for (const [id, label, minutes] of AGENTS) {
    const row = (k, s = 'ungrouped') => sec(s).find((r) => r.id === `${id}-${k}`) || {};
    eq([row('held').away, said(row('held'), minutes), row('fresh').away, said(row('fresh'), minutes)], ['background', true, 'background', true],
      `${label}: a row the background process holds idle with no tab ends in that process's icon, and its hover says it is open there with no tab, that it stops after ${minutes} minutes with no window and what starts it again`);
    eq([row('held', 'closed').away, said(row('held', 'closed'), minutes), row('fresh').stripe], ['background', true, 'live'],
      `${label}: so does its row in Recently closed, and one never in a tab here, which is not counted closed`);
    eq(['work', 'wait', 'side', 'tab', 'window', 'closed', 'live'].map((k) => [k, row(k).away || '', anyHeldLine(row(k))]),
      [['work', '', false], ['wait', '', false], ['side', '', false], ['tab', '', false], ['window', 'window', false], ['closed', '', false], ['live', '', false]],
      `${label}: one held there that runs a turn, waits or runs background work, one open in a tab here, one open in another window, one closed and one its agent runs elsewhere have no such icon and none of those lines`);
  }

  /* ── Drawn ── */
  {
    const make = (tag) => {
      const kids = [];
      const classes = new Set();
      const attrs = {};
      return {
        tagName: tag, dataset: {}, style: {}, title: '', tabIndex: 0, draggable: false, textContent: '',
        get className() { return [...classes].join(' '); },
        set className(v) { classes.clear(); for (const c of String(v).split(/\s+/).filter(Boolean)) classes.add(c); },
        classList: { toggle: (c, on) => { if (on === undefined ? !classes.has(c) : on) classes.add(c); else classes.delete(c); }, contains: (c) => classes.has(c) },
        get firstChild() { return kids[0] || null; },
        get children() { return kids; },
        append: (...xs) => { for (const x of xs) if (x && typeof x === 'object') kids.push(x); },
        appendChild: (x) => { kids.push(x); return x; },
        replaceChildren: (...xs) => { kids.length = 0; for (const x of xs) if (x && typeof x === 'object') kids.push(x); },
        setAttribute: (k, v) => { attrs[k] = String(v); },
        getAttribute: (k) => (k in attrs ? attrs[k] : null),
        removeAttribute: (k) => { delete attrs[k]; },
      };
    };
    const doc = { createElement: make, createElementNS: (ns, tag) => make(tag) };
    const painter = Row.createRowPainter(Object.assign(Row.kit(doc), { themeColor: () => '', setLogo: () => {}, term: () => '', restricted: () => false, sig: () => '' }));
    const held = sec('ungrouped').find((r) => r.id === 'codex-held') || {};
    const r = painter.makeRow();
    painter.fillRow(r, held, 'ungrouped');
    const svg = r._p.away.children[0];
    eq([r._p.away.classList.contains('sl-hidden'), r._p.away.title, svg ? svg.children.map((x) => x.getAttribute('d')) : [], r.classList.contains('sl-elsewhere'), r._p.stripe.className],
      [false, `Open in ${BG}`, Row.ICONS['server-process'], false, 'sl-stripe s-none'],
      'drawn, it ends in the server-process codicon\'s drawing named for the background process, and is neither dimmed nor striped as open somewhere else');
    eq(Row.rowName(Object.assign({}, held, { unread: false, time: '1d' })), `Open in ${BG}, Codex: Held, its tab closed, 1d`,
      'and its name for a screen reader, once its reply is read, says where it is open before its title');
  }
  list.dispose();
};
