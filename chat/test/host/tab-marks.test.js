// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A chat tab's state dot (its icon), the bell on its icon while a reply is unread with no mark in its title, and a
   supervisor's gold letter icon, with no crown in its title. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const { ChatEditorProvider } = require('../../src/host/chat-editor');
const { createSessionManager } = require('../../src/host/session-manager');
const { uriOf } = require('../../src/host/agenttower-source');
const { tabIcons, stewardOf } = require('../../src/host/logo');
const marks = require('../../../src/title-marks');
const envelope = require('../../../src/envelope');
const { createSupervisorMarks } = require('../../src/host/supervisor-marks');
const { createPlanAsks, dotOf } = require('../../src/host/plan-asks');

const ROOT = path.join(__dirname, '..', '..');
const A = 'ses_tabmarks0000000000000a';

function setup(title = 'Saved title') {
  const convs = [];
  const manager = createSessionManager({
    info: async (id) => ({ id, title, cwd: '/w', status: 'idle' }),
    makeConversation: async () => {
      const listeners = new Set();
      const c = { on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, fire: (e) => listeners.forEach((f) => f(e)), send() {}, abort() {}, dispose() {} };
      convs.push(c);
      return c;
    },
  });
  let theme = 2;
  const look = new Set();
  const set = (tag) => Object.fromEntries(['stopped', 'working', 'waiting'].map((st) => [st, { light: `${st}${tag}-l`, dark: `${st}${tag}-d` }]));
  /* The plain icons, and those with the bell of a reply nobody has read. */
  const icons = set(''), unread = set('-unread');
  const env = { window: { get activeColorTheme() { return { kind: theme }; }, onDidChangeActiveColorTheme: (fn) => { look.add(fn); return { dispose: () => look.delete(fn) }; } } };
  /* As extension.js titles a chat tab and picks its icon. */
  const provider = new ChatEditorProvider({
    manager,
    show: () => ({ dispose() {} }),
    focus: () => {},
    label: (s) => marks.withoutMarks(s.title),
    iconFor: (a, s) => (s && s.unseen ? unread : icons)[a === 'working' || a === 'waiting' ? a : 'stopped'],
    onDidChangeLook: (fn) => envelope.onEnvelopeChange(env, fn),
  });
  return { manager, provider, convs, icons, unread, setTheme: (k) => { theme = k; for (const fn of [...look]) fn(); }, looks: () => look.size };
}

const open = (provider, uri, panel) => provider.resolveCustomEditor(provider.openCustomDocument(uri), panel);

test('the tab icon follows working, waiting and stopped; an unread reply puts the bell on it until seen, and nothing after the title', async () => {
  const s = setup();
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  assert.strictEqual(panel.title, 'Saved title');
  assert.strictEqual(panel.iconPath, s.icons.stopped);
  s.convs[0].fire({ type: 'turnStart', at: 1 });
  assert.strictEqual(panel.iconPath, s.icons.working);
  s.convs[0].fire({ type: 'permission', requestId: 'p1', request: { tool: 'bash' } });
  assert.strictEqual(panel.iconPath, s.icons.waiting);
  s.convs[0].fire({ type: 'permissionSettled', requestId: 'p1', decision: 'allowOnce' });
  assert.strictEqual(panel.iconPath, s.icons.working);
  s.convs[0].fire({ type: 'turnEnd', reason: 'endTurn', at: 5 });
  assert.strictEqual(panel.iconPath, s.unread.stopped, 'a reply not read is the stopped icon with the bell');
  assert.strictEqual(panel.title, 'Saved title', 'and no mark after the title');
  s.setTheme(1);
  assert.deepStrictEqual([panel.iconPath, panel.title], [s.unread.stopped, 'Saved title'], 'a light theme draws the same');
  panel.setActive(false);
  panel.setActive(true);
  assert.deepStrictEqual([panel.iconPath, panel.title], [s.icons.stopped, 'Saved title'], 'coming to the front takes the bell away');
  panel.dispose();
  assert.strictEqual(s.looks(), 0, 'the theme listener goes with the tab');
});

test("once no turn runs, a plan question asked after the user's last message turns the tab's dot red", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-tab-asks-'));
  try {
    const convs = [];
    const manager = createSessionManager({
      info: async (id) => ({ id, title: 'Plan', cwd: '/w', status: 'idle' }),
      makeConversation: async () => {
        const listeners = new Set();
        const c = { on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, fire: (e) => listeners.forEach((f) => f(e)), send() {}, abort() {}, dispose() {} };
        convs.push(c);
        return c;
      },
    });
    const icons = { stopped: 'stopped', working: 'working', waiting: 'waiting', background: 'background' };
    const asks = createPlanAsks({ dir: () => dir });
    /* Draws the tab as extension.js does, taking a change of the plan bar's summary of this conversation as a change of
       its plan. */
    const plans = new Map();
    const provider = new ChatEditorProvider({
      manager,
      show: () => ({ dispose() {} }),
      focus: () => {},
      iconFor: (a, s) => icons[dotOf(a, asks.asks(s))],
      onDidChangeLook: (fn, id) => { plans.set(id, fn); return { dispose: () => plans.delete(id) }; },
    });
    const panel = control.panel();
    await open(provider, uriOf(A), panel);
    assert.strictEqual(panel.iconPath, 'stopped');
    assert.ok(plans.has(A), "the tab follows its own conversation's plan");
    const c = convs[0];
    c.fire({ type: 'userMessage', text: 'Rename the module', at: Date.parse('2026-12-05T10:00:00Z') });
    c.fire({ type: 'turnStart', at: Date.parse('2026-12-05T10:00:01Z') });
    const plan = (asked, question) => fs.writeFileSync(path.join(dir, `${A}.json`), JSON.stringify({ nodes: [{ title: 'New name', state: 'waiting', waitingOn: 'user', question, asked }] }));
    plan('2026-12-05T10:02:00Z', 'Which name?');
    plans.get(A)();
    assert.strictEqual(panel.iconPath, 'working', 'while the turn runs the dot stays green');
    c.fire({ type: 'turnEnd', reason: 'endTurn', at: Date.parse('2026-12-05T10:03:00Z') });
    assert.strictEqual(panel.iconPath, 'waiting', 'the turn is over and the plan has a question');
    c.fire({ type: 'userMessage', text: 'Call it parser', at: Date.parse('2026-12-05T10:05:00Z') });
    assert.strictEqual(panel.iconPath, 'stopped', 'the answer is the last message now');
    plan('2026-12-05T10:06:00Z', 'Parser or reader?');
    plans.get(A)();
    assert.strictEqual(panel.iconPath, 'waiting', 'a new question while nothing runs, noticed through the plan summary');
    panel.dispose();
    assert.strictEqual(plans.has(A), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a title that already carries the bell an earlier build put after it, an envelope or a crown shows without them, unread or not', async () => {
  const s = setup('Report \u{1F4E9} draft \u{1F451} \u{1F514}');
  const panel = control.panel();
  await open(s.provider, uriOf(A), panel);
  assert.strictEqual(panel.title, 'Report draft');
  s.convs[0].fire({ type: 'turnEnd', reason: 'endTurn', at: 5 });
  assert.deepStrictEqual([panel.title, panel.iconPath], ['Report draft', s.unread.stopped], 'unread: the bell on the icon, none after the title');
  s.convs[0].fire({ type: 'turnStart', at: 6 });
  s.convs[0].fire({ type: 'turnEnd', reason: 'aborted', at: 7 });
  assert.deepStrictEqual([panel.title, panel.iconPath], ['Report draft', s.unread.stopped], 'a stopped turn leaves the earlier unread reply unread');
  for (const old of ['Report \u{1F514}\uFE0F', 'Report \u{1F514}\uFE0E', '\u{1F514} Report']) assert.strictEqual(marks.withoutMarks(old), 'Report', `${JSON.stringify(old)}: an earlier build's bell in either form is taken off`);
});

test("a supervisor's tab: its state's gold-framed letter icon while the table names it, and no crown in its title", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-steward-'));
  const table = path.join(dir, 'stewards.json');
  const supervisorMarks = createSupervisorMarks({ file: table });
  const write = (stewards) => { fs.writeFileSync(`${table}.tmp`, JSON.stringify({ version: 5, stewards })); fs.renameSync(`${table}.tmp`, table); };
  let temporary = false;
  const convs = [];
  const manager = createSessionManager({
    info: async (id) => ({ id, title: 'Report', cwd: '/w', status: 'idle' }),
    makeConversation: async () => {
      const listeners = new Set();
      const c = { on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, fire: (e) => listeners.forEach((f) => f(e)), send() {}, abort() {}, dispose() {} };
      convs.push(c);
      return c;
    },
  });
  const icons = Object.fromEntries(['stopped', 'working', 'waiting', 'background'].flatMap((st) => [[st, st], [stewardOf(st), stewardOf(st)]]));
  const unread = Object.fromEntries(Object.keys(icons).map((k) => [k, `${k}+bell`]));
  /* As extension.js titles a chat tab and picks its icon. */
  const provider = new ChatEditorProvider({
    manager,
    show: () => ({ dispose() {} }),
    focus: () => {},
    label: (s) => {
      const t = marks.withoutMarks(s.title);
      return temporary ? marks.withTemporary(t) : t;
    },
    iconFor: (a, s) => { const st = dotOf(a, false); return (s && s.unseen ? unread : icons)[s && supervisorMarks.has(s.sessionId) ? stewardOf(st) : st]; },
    onDidChangeLook: (fn) => supervisorMarks.onDidChange(() => fn()),
  });
  try {
    const panel = control.panel();
    await open(provider, uriOf(A), panel);
    assert.strictEqual(panel.title, 'Report');
    assert.strictEqual(panel.iconPath, 'stopped');
    write({ [`opencode-plus:${A}`]: { manages: ['3f2b6c1e-0000-4000-8000-00000000000a'] } });
    assert.strictEqual(supervisorMarks.check(), true);
    assert.strictEqual(panel.iconPath, 'stewardStopped', 'the table names it, so the tab takes the supervisor\'s icon at once');
    assert.strictEqual(panel.title, 'Report', 'and its title has no crown');
    convs[0].fire({ type: 'turnStart', at: 1 });
    assert.strictEqual(panel.iconPath, 'stewardWorking', 'a running turn: the supervisor\'s icon with the green dot');
    convs[0].fire({ type: 'turnEnd', reason: 'endTurn', at: 2 });
    assert.strictEqual(panel.title, 'Report', 'an unread reply puts no mark after the title');
    assert.strictEqual(panel.iconPath, 'stewardStopped+bell', "the supervisor's icon with the bell");
    write({});
    supervisorMarks.check();
    assert.strictEqual(panel.iconPath, 'stopped+bell', 'off the table, the plain icon with the bell');
    write({ [`opencode-plus:${A}`]: { manages: [], all: true } });
    supervisorMarks.check();
    assert.strictEqual(panel.iconPath, 'stewardStopped+bell');
    panel.setActive(false);
    panel.setActive(true);
    assert.deepStrictEqual([panel.title, panel.iconPath], ['Report', 'stewardStopped'], 'once the reply is seen, the bell goes');
    temporary = true;
    write({ [`opencode-plus:${A}`]: { manages: [], newSince: 1 } });
    supervisorMarks.check();
    assert.strictEqual(supervisorMarks.has(A), true);
    convs[0].fire({ type: 'turnStart', at: 3 });
    convs[0].fire({ type: 'turnEnd', reason: 'endTurn', at: 4 });
    assert.strictEqual(panel.title, '\u23F3 Report', 'a temporary supervisor: the hourglass before the title and nothing after it');
    assert.strictEqual(panel.iconPath, 'stewardStopped+bell', 'its unread reply on its icon');
    panel.dispose();
  } finally {
    supervisorMarks.dispose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("tab icons: the agent's letter, a green dot for a turn or background work, a red one for a wait, filled once started and framed otherwise, written once", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-icons-'));
  try {
    const files = tabIcons(ROOT, dir);
    const states = ['stopped', 'working', 'waiting', 'background', 'closed', 'closedWorking', 'closedWaiting'];
    assert.deepStrictEqual(Object.keys(files), [...states, ...states.map(stewardOf)], "each state's, then a supervisor's of each");
    const read = (f) => fs.readFileSync(f, 'utf8');
    const dot = (f) => ((/<circle [^>]*fill="(#[^"]+)" stroke="#000000"/.exec(read(f))) || [])[1] || '';
    /* OpenCode's O: filled while started, framed otherwise; one green dot for a turn and for background work alone. */
    const dots = ['', '#22c55e', '#ef4444', '#22c55e', '', '#22c55e', '#ef4444'];
    assert.deepStrictEqual(Object.keys(files).map((s) => dot(files[s].dark)), [...dots, ...dots], "a supervisor's with the same dots");
    assert.match(read(files.stewardStopped.dark), /^<svg [^>]*><rect x="0" y="0" width="24" height="24" rx="4" fill="#[0-9A-F]{6}"\/><g transform="[^"]+"><path d="[^"]+" fill="#FFD84A" stroke="#FFD84A" stroke-width="2" stroke-linejoin="round"\/><\/g><\/svg>$/,
      "a supervisor's: the filled square and a gold crown on it, no letter and no frame");
    assert.match(read(files.stopped.dark), /<rect x="0" y="0" width="24" height="24" rx="4" fill="#[0-9A-F]{6}"\/><g transform="[^"]+"><path d="[^"]+" fill="none" stroke="#FFFFFF"/);
    assert.match(read(files.closed.dark), /<rect [^>]*fill="none" stroke="#[0-9A-F]{6}"/);
    assert.doesNotMatch(read(files.working.dark), /currentColor/);
    for (const f of [files.stopped.light, files.working.dark]) assert.match(path.basename(f), /^tab-(stopped|working)-(light|dark)-[0-9a-f]{10}\.svg$/);
    const before = fs.statSync(files.working.dark).mtimeMs;
    const again = tabIcons(ROOT, dir);
    assert.deepStrictEqual(again, files);
    assert.strictEqual(fs.statSync(files.working.dark).mtimeMs, before);
    assert.strictEqual(tabIcons('/no/such/extension', dir), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
