// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row whose only place elsewhere is the agent's own background process: an `elsewhere` entry with `background`, as
 * Agent Tower's chat pages give one for a conversation Agent Tower's background process still has open in a window that
 * runs its conversations itself. Opening it, from a click or for another extension, sends 'open' to its source, whose
 * chat page asks that process to let go of it first (chat/src/host/host-let-go.js), rather than telling the user to close
 * it there (src/session-list.js opening). With another place besides, a terminal or another VS Code window, the row is
 * refused or brought forward as before, and a place with the same words but no `background` is refused as before. The
 * row ends in the server-process codicon's drawing, filled, its hover naming the background process, with no
 * not-allowed pointer; a row the official panel of this window has ends in the extensions codicon's, and the terminal
 * and the window keep theirs (src/page/session-row.js, session-row.css). The chat pages' source marks the place Claude Code's and Codex's engines
 * give for that process, and no other (chat/src/host/engine-source.js toSession).
 */
const fs = require('fs');
const path = require('path');

const BG = 'the Agent Tower background process';

/* Just enough of a document for the row painter (src/page/session-row.js kit()). */
function fakeDocument() {
  const make = (tag) => {
    const kids = [];
    const classes = new Set();
    const attrs = {};
    const e = {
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
    return e;
  };
  return { createElement: make, createElementNS: (ns, tag) => make(tag) };
}

module.exports = async ({ eq, tmp, root }) => {
  const { fakePid } = require(path.join(root, 'test', 'lib', 'fake-pids.js'));

  /* ── The chat pages' source marks the background process's place ── */
  {
    const { toSession } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
    const sessions = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const holders = require(path.join(root, 'src', 'engines', 'codex', 'holders.js'));
    const proc = tmp('no-proc');
    const p = (o) => Object.assign({ pid: fakePid(1), cwd: '/w', status: 'idle' }, o);
    const claude = (o, opts = {}) => sessions.placeOf(p(o), Object.assign({ home: '/h', tty: () => '', terminal: () => ({}) }, opts));
    const codex = (kind) => holders.placeOf(fakePid(2), kind, { proc, readLink: () => '' }).place;
    const places = [
      ['claude background', claude({ entrypoint: 'sdk-cli' }, { background: () => true })],
      ['codex background', codex('agentTowerBackground')],
      ['claude other window', claude({ entrypoint: 'sdk-cli' }, { drivenElsewhere: () => true })],
      ['claude -p run', claude({ entrypoint: 'sdk-cli' })],
      ['claude in a terminal', claude({ entrypoint: 'cli' })],
      ['claude elsewhere', claude({ entrypoint: 'other' })],
      ['codex other window', codex('agentTower')],
      ['codex exec', codex('exec')],
      ['vscode kind with those words', { kind: 'vscode', label: BG, detail: [], running: false }],
    ];
    const row = { id: '0b6e3c1a-2f4d-4a5b-8c9d-0e1f2a3b4c5d', title: 'Held', cwd: '/w', createdAt: 1, lastActiveAt: 2, status: 'idle', elsewhere: places.map((x) => x[1]) };
    const out = toSession(row, null).elsewhere || [];
    eq(places.map(([name], i) => [name, (out[i] || {}).background === true]),
      places.map(([name]) => [name, name === 'claude background' || name === 'codex background']),
      'the place Claude Code\'s engine and Codex\'s engine give for Agent Tower\'s background process is marked background, and no other place');
    eq([out[0] && out[0].label, out[1] && out[1].label, out[0] && out[0].kind], [sessions.TOWER_HOST_PLACE, 'Agent Tower background process', 'other'],
      'the marked places keep the words and the kind their engines give');
  }

  /* ── The list opens such a row here ── */
  const L = require(path.join(root, 'src', 'session-list.js'));
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const NOW = Date.now();
  const { vscode, control } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file('/w') }];
  const bg = (o) => Object.assign({ kind: 'other', label: BG, detail: [`pid ${fakePid(3)}`], running: false, background: true }, o);
  const term = { kind: 'terminal', label: 'terminal pts/3', detail: [], running: false };
  const win = { kind: 'vscode', label: 'another VS Code window', detail: [], running: false };
  const plain = { kind: 'other', label: BG, detail: [], running: false };
  const convs = [
    ['held', 'Held there', [bg()]],
    ['held-busy', 'Held there, busy', [bg({ running: true })]],
    ['held-term', 'Held there and in a terminal', [bg(), term]],
    ['held-window', 'Held there and in a window', [bg(), win]],
    ['plain', 'Same words, no mark', [plain]],
    ['truthy', 'Marked with a string', [bg({ background: 'yes' })]],
  ];
  const calls = [];
  const opened = [];
  const changed = new fake.EventEmitter();
  const conv = ([id, title, elsewhere], i) => ({ sessionId: `ses_d82d90000ffeFakeBackgrnd${i}`, title, cwd: '/w', running: false, activity: 'stopped',
    createdAt: NOW - 3600e3, lastActiveAt: NOW - 60000 - i, elsewhere, _id: id });
  const listed = convs.map(conv);
  const idOf = (name) => listed.find((c) => c._id === name).sessionId;
  const source = { protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions', 'shows'],
    listSessions: async () => ({ sessions: listed.map(({ _id, ...c }) => c), cursor: null }), onDidChangeSessions: changed.event,
    sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true },
    runSessionAction: async (action, ids, args) => { calls.push([action, ids, args]); return { results: ids.map((x) => ({ sessionId: x, outcome: 'done', reason: '' })) }; },
    shows: () => false };
  const entries = [{ id: 'claude-code', source }];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
  const list = L.createSessionList({ vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
    shared: (n) => path.join(tmp('background-shared'), n), asksOf: () => false, open: async (t) => { opened.push(t.sessionId); return 'sent'; }, settings: () => ({}) },
  { now: () => NOW, since: NOW - 400 * 24 * 3600e3 });
  const keyOf = (name) => JSON.stringify(['claude-code', idOf(name)]);
  const told = () => control.state.said.map((x) => x.message.replace(/^\[[^\]]*\] /, ''));
  await list.refresh();

  eq([await list.open(keyOf('held')), calls.slice(-1), told()], ['done', [['open', [idOf('held')], { where: 'tab' }]], []],
    'clicking a row held only by the agent\'s background process sends open to its source, which opens it here, and tells the user nothing');
  eq([await list.open(keyOf('held-busy')), (calls.slice(-1)[0] || [])[1], told()], ['done', [idOf('held-busy')], []],
    'so does one whose turn runs there: its tab says what runs there until that process lets go of it');
  const asked = await list.openFor('claude-code', idOf('held'));
  eq([asked.outcome, (calls.slice(-1)[0] || [])[1], told()], ['done', [idOf('held')], []], 'an extension that asks to open it gets it opened the same way');
  eq(list.opensHere('claude-code', idOf('held')), true, 'and the list says this window can open it for an answer');

  const before = calls.length;
  eq([await list.open(keyOf('held-term')), calls.length - before, told().slice(-1)],
    ['elsewhere', 0, ['"Held there and in a terminal" is open in terminal pts/3. Close it there first, so that two programs do not write the same conversation.']],
    'one also open in a terminal is not opened, and the user is told to close it in the terminal');
  eq([await list.open(keyOf('held-window')), opened, calls.length - before], ['sent', [idOf('held-window')], 0],
    'one also shown in another VS Code window is brought forward in that window');
  eq([await list.open(keyOf('plain')), calls.length - before, told().slice(-1)],
    ['elsewhere', 0, [`"Same words, no mark" is open in ${BG}. Close it there first, so that two programs do not write the same conversation.`]],
    'a place with the same words but no background mark is refused as any other program\'s');
  eq([await list.open(keyOf('truthy')), calls.length - before], ['elsewhere', 0], 'background counts only when it is true');

  /* ── The row's icon ── */
  const m = list.model();
  const rows = m.sections.flatMap((s) => s.rows);
  const by = (title) => rows.find((r) => r.title === title) || {};
  eq(convs.map(([, title]) => [title, by(title).away]),
    [['Held there', 'background'], ['Held there, busy', 'background'], ['Held there and in a terminal', 'terminal'], ['Held there and in a window', 'window'],
      ['Same words, no mark', 'terminal'], ['Marked with a string', 'terminal']],
    'a row held only by the background process has an icon of its own kind; with a terminal or a window besides it keeps theirs');
  eq([by('Held there').elsewhere, by('Held there').stripe, by('Held there').hover.split('\n').includes(`Open in ${BG}`)], [true, 'elsewhere', true],
    'it is still drawn as open somewhere else, and its hover says where');

  const Row = require(path.join(root, 'src', 'page', 'session-row.js'));
  const doc = fakeDocument();
  const painter = Row.createRowPainter(Object.assign(Row.kit(doc), { themeColor: () => '', setLogo: () => {}, term: () => '', restricted: () => false, sig: () => '' }));
  const drawn = (row) => {
    const r = painter.makeRow();
    painter.fillRow(r, Object.assign({ key: 'k', s: 'claude-code', title: 't', badges: [] }, row), 'ungrouped');
    const away = r._p.away;
    const svg = away.children[0];
    return { hidden: away.classList.contains('sl-hidden'), title: away.title, row: r.dataset.away,
      paths: svg ? svg.children.map((x) => x.getAttribute('d')) : [] };
  };
  eq([drawn({ away: 'background' }), drawn({ away: 'terminal' }).title, drawn({ away: 'window' }).title],
    [{ hidden: false, title: `Open in ${BG}`, row: 'background', paths: Row.ICONS['server-process'] || ['(none)'] }, 'Open in a terminal or another program', 'Open in another VS Code window'],
    'its icon is the server-process codicon\'s drawing, and resting the pointer on it says it is open in the Agent Tower background process');
  /* Each place has a drawing of its own: a terminal keeps the terminal, another window the window, and the official
     panel of this window the extensions codicon's, so that the icon tells where the row is open before its hover does. */
  const paths = ['window', 'terminal', 'background', 'panel'].map((away) => JSON.stringify(drawn(Object.assign({ away }, away === 'panel' ? { awayWhere: "Claude Code's panel in this window" } : {})).paths));
  eq([paths[0] === JSON.stringify(Row.ICONS.window), paths[1] === JSON.stringify(Row.ICONS.terminal), paths[3] === JSON.stringify(Row.ICONS.extensions || ['(none)']), new Set(paths).size],
    [true, true, true, 4], 'the four places each end the row in a drawing of their own: window, terminal, the background process and the official panel');
  const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-row.css'), 'utf8');
  eq([/\.sl-row\[data-away="terminal"\]\s*\{\s*cursor:\s*not-allowed;/.test(css), /data-away="background"[^{]*\{[^}]*not-allowed/.test(css)], [true, false],
    'the not-allowed pointer stays on rows open in a terminal or another program, and a row the background process holds keeps the hand');
  /* The two codicons are solid shapes, filled rather than stroked as the row's own line drawings are: a stroke along
     their outline would draw each edge twice. */
  const filled = /\.sl-away\[data-away="background"\] svg\.sl-icon,\s*\.sl-away\[data-away="panel"\] svg\.sl-icon\s*\{[^}]*fill:\s*currentColor;[^}]*stroke:\s*none;/.test(css);
  eq(filled, true, 'the background process\'s and the official panel\'s icons are filled in the text\'s colour, with no stroke');
  list.dispose();
};
