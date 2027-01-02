// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * media/claude-chat.js, the part of the chat page for the panel look (a Claude Code or an OpenCode page) and for a
 * Claude Code page alone: where the page loads it; that media/chat.js makes it on those two pages, not on a Codex page,
 * and puts it in the list hook() asks; the modules it gives chat.js by name, null where a page has none; the pure
 * function it holds; and the hooks chat.js asks for in place of its branches on the page in the items and in the drawing
 * of a call's row (Run in background on a call's card): each given on the pages its branch was for, each doing what that
 * branch did, and chat.js keeping its shared way where hook() gives null. A stand-in page runs chat.js's own functions
 * around those hooks on each of the three pages.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const pageFiles = require('../../src/ui/page-files.js');
const chatText = require('./page-text');
const fake = require('./codex-fake-page.js');

const { fakeEl } = fake;
/* An element as the page makes one, which also takes appendChild. */
const el = (tag, cls, text) => { const e = fake.el(tag, cls, text); e.appendChild = (k) => { e.append(k); return k; }; return e; };

const SRC = chatText.script();
/* claude-chat.js's own text, to tell what it makes from what chat.js makes: one of the files the page's script is cut
   into, each starting with its licence. */
const OWN = SRC.split(/(?=^\/\/ BSD 3-Clause License$)/m)[chatText.files('script').indexOf('claude-chat.js')];
const P = require('../../media/chat.js');
const CC = require('../../media/claude-chat.js');

/* The modules claude-chat.js gives chat.js by name: each one a window module on a Claude Code page alone, or on the
   panel look's two pages. */
const NAMES = ['AAL', 'AP', 'CALLHEAD', 'CAS', 'CD', 'CE', 'CEW', 'CESC', 'CFD', 'CG', 'CLEAD', 'CLR', 'CN', 'CSAY', 'DC',
  'DN', 'DPV', 'EF', 'EFOLD', 'EQ', 'ES', 'FR', 'HD', 'HR', 'IB', 'MARKS', 'MF', 'ML', 'MN', 'MPK', 'MR', 'MS', 'NB', 'NBR',
  'NL', 'PERCH', 'PL', 'RC', 'RL', 'RN', 'RR', 'RW', 'RX', 'SC', 'SCT', 'SP', 'SPROG', 'SR', 'SRM', 'TN', 'VR', 'WF', 'WO',
  'WS'].sort();
/* The hooks of the panel look, on both of its pages, and those of a Claude Code page alone. */
const LOOK_HOOKS = ['artifactLineIn', 'askLines', 'backgroundFailed', 'backgroundStopped', 'blockActions', 'declinedReason', 'failedOut', 'fieldsBoxEnd',
  'headerFocus', 'markTip', 'nameCardChange', 'nameRowChange', 'outLines', 'outWarnings', 'problemsRow', 'textFigures',
  'timeSpans', 'wholeRowLine'];
const CLAUDE_HOOKS = ['agentGoesOn', 'alwaysWords', 'answerPlaces', 'answerUntitled', 'answeredCardGoes', 'askDeclined', 'askLines',
  'askTabs', 'askedCount', 'cardBoxes', 'cardQuestion', 'changeOpensItself', 'escapedWords',
  'figuresModel', 'fileRowWords', 'findingsCard', 'firedHeadRoom', 'firedPrompt', 'headNoTip', 'mcpCallRow',
  'ownCallRow', 'paintLiveBox', 'powerShellOut', 'runsUnasked', 'sandboxWarns', 'sentTimeMoved', 'shellRefused',
  'stampedMeta', 'stoppedLastCall', 'toolNotes'];

/* The window the part reads its modules from: each module chat.js reads by name stands for itself, so the test can
   tell which one a name was given. */
const MODULE_OF = {};
for (const m of OWN.matchAll(/^ {2}const (\w+) = (?:AGENT === 'Claude Code'|LOOK === 'panel')(?: && \w+)? (?:&& window\.(\w+) \? window\.\2 : null|\? window\.(\w+) \|\| null : null);$/gm)) MODULE_OF[m[1]] = m[2] || m[3];
/* The window chat.js gives the part (S.window). */
const win = { getComputedStyle: () => ({ marginTop: '2px', marginBottom: '3px' }) };
for (const mod of Object.values(MODULE_OF)) win[mod] = { module: mod };
Object.assign(win.ToolFileRow || {}, { escaped: (t) => `<${t}>`, keepsWhole: () => false, isWhole: () => false });
Object.assign(win.ClaudeRequestCard || {}, { nameOfFile: (p) => P.pathParts(p).name });

/* What chat.js gives the part as it makes it, in place of its own. */
const calls = [];
function given(over = {}) {
  return {
    AGENT: 'Claude Code', LOOK: 'panel', window: win, P, O: { mcpAsk: () => null }, C: { backgroundAgentLine: (child, waits) => `goes on ${child.childId} ${waits}` },
    api: { postMessage: (m) => calls.push(['post', m]) }, el, put: (node, text) => { node.textContent = text; }, inFolder: (p) => String(p).replace(/^\/work\//, ''),
    CWDS: ['/work'], winCwds: [], CLAUDE_ALWAYS: "Yes, and don't ask again", nodes: new Map(), turnLast: new Map(),
    callFiguresInto: (entry, item) => calls.push(['figures', item.id]), replyActions: (entry) => calls.push(['acts', entry.id]),
    ownRow: (item) => ({ own: item.id }), fill: (entry, item) => calls.push(['fill', item.id]), childWaits: (id) => `waits ${id}`,
    scheduleEnd: () => {}, ...over,
  };
}
const made = (agent, over) => CC.create(given({ AGENT: agent, ...over }));
const fns = (part) => Object.keys(part).filter((k) => typeof part[k] === 'function').sort();

/* hook() and PAGE_PARTS as chat.js has them, with the part a page of `agent` makes; a Codex page makes none. */
function hooksOf(agent, over) {
  const from = SRC.indexOf('\n  const PAGE_PARTS = [];\n');
  const to = SRC.indexOf('\n  }\n', SRC.indexOf('\n  function hook(name) {\n', from)) + 4;
  const { PAGE_PARTS, hook } = new Function(`${SRC.slice(from, to)}\nreturn { PAGE_PARTS, hook };`)();
  if (agent !== 'Codex') PAGE_PARTS.push(made(agent, over));
  return hook;
}
const PAGES = ['Claude Code', 'OpenCode', 'Codex'];
/* chat.js's function `name`, up to the closing brace at its own indent. */
function fnSrc(name) {
  const m = new RegExp(`\\n( *)function ${name}\\([^)]*\\) \\{\\n[\\s\\S]*?\\n\\1\\}\\n`).exec(SRC.slice(SRC.indexOf('\n(function () {\n')));
  assert.ok(m, `function ${name} in chat.js`);
  return m[0];
}
/* The text of chat.js's section headed `head`. */
function section(head) {
  const at = SRC.indexOf(`\n  /* ---------- ${head} ---------- */\n`);
  assert.ok(at > 0, head);
  return SRC.slice(at, SRC.indexOf('\n  /* ---------- ', at + 10));
}

test('the page loads claude-chat.js right after plan-notes.js and right before chat.js, which makes it', () => {
  const names = pageFiles.SCRIPTS.map((e) => e[1]);
  const at = names.indexOf('claude-chat.js');
  assert.ok(at > 0, 'claude-chat.js is in SCRIPTS');
  assert.equal(pageFiles.SCRIPTS[at][0], 'media');
  assert.equal(names[at - 1], 'plan-notes.js');
  assert.equal(names[at + 1], 'chat.js');
  assert.deepEqual(pageFiles.chatParts('script').map((e) => e[1]).slice(-2), ['claude-chat.js', 'chat.js'], 'one of the files chat.js is cut into');
});

test('chat.js makes it on a Claude Code and an OpenCode page, not on a Codex page, and puts it in the list hook() asks', () => {
  const MADE = /\n {2}const CLK = LOOK === 'panel' && window\.ClaudeChat \? window\.ClaudeChat\.create\(\{([^}]*)\}\) : null;\n {2}if \(CLK\) PAGE_PARTS\.push\(CLK\);\n/;
  const m = MADE.exec(SRC);
  assert.ok(m, 'one line makes it, the next puts it in PAGE_PARTS');
  assert.equal(SRC.split('\n  const CLK = ').length, 2, 'made once');
  assert.ok(SRC.indexOf(m[0]) > SRC.indexOf('\n  function hook(name) {\n'), 'after PAGE_PARTS and hook()');
  const names = m[1].split(',').map((s) => s.trim()).filter(Boolean);
  assert.ok(names.includes('AGENT') && names.includes('LOOK'), 'create is given AGENT');
  assert.ok(names.includes('window'), 'and the window its modules are read from');
  const rest = names.filter((n) => n !== 'AGENT' && n !== 'LOOK' && n !== 'window');
  for (const [agent, look, makes] of [['Claude Code', 'panel', true], ['OpenCode', 'panel', true], ['Codex', 'codex', false]]) {
    const seen = [];
    const part = { names: {} };
    const w = { ClaudeChat: { create: (S) => { seen.push(S); return part; } } };
    const run = new Function('window', 'AGENT', 'LOOK', ...rest, `const PAGE_PARTS = [];${m[0]}return { CLK, PAGE_PARTS };`);
    const { CLK, PAGE_PARTS } = run(w, agent, look, ...rest.map((n) => `the page's ${n}`));
    assert.equal(seen.length, makes ? 1 : 0, `${agent}: made`);
    if (!makes) { assert.equal(CLK, null); assert.deepEqual(PAGE_PARTS, []); continue; }
    assert.equal(seen[0].AGENT, agent);
    assert.equal(seen[0].LOOK, look);
    assert.equal(seen[0].window, w);
    for (const n of rest) assert.equal(seen[0][n], `the page's ${n}`, `${n} given`);
    assert.equal(CLK, part);
    assert.deepEqual(PAGE_PARTS, [part]);
  }
});

test('it gives chat.js the modules chat.js reads by these names, null where the page has none and on a Codex page', () => {
  assert.deepEqual(Object.keys(MODULE_OF).sort(), NAMES, 'each made in claude-chat.js, once');
  for (const n of NAMES) {
    assert.equal(OWN.split(`\n  const ${n} = `).length, 2, `${n} made in claude-chat.js`);
    assert.equal(SRC.split(`\n  const ${n} = `).length, 2, `${n} made nowhere else`);
  }
  const m = /\n {2}const \{\n((?: {4}\w+ = null,\n)+) {2}\} = CLK \? CLK\.names : \{\};\n/.exec(SRC);
  assert.ok(m, 'chat.js takes them from the part, each null when it has none');
  const taken = m[1].trim().split('\n').map((l) => l.trim().replace(/ = null,$/, ''));
  assert.deepEqual(taken, [...taken].sort(), 'one a line, sorted');
  assert.ok(SRC.indexOf(m[0]) > SRC.indexOf('\n  if (CLK) PAGE_PARTS.push(CLK);\n'), 'right after the part is made');
  for (const agent of ['Claude Code', 'OpenCode']) {
    const { names } = made(agent);
    assert.deepEqual(Object.keys(names).sort(), NAMES);
    assert.deepEqual(taken, NAMES, 'chat.js takes every name the part gives');
    for (const n of NAMES) {
      const lookWide = new RegExp(`\\n {2}const ${n} = LOOK === 'panel'`).test(OWN);
      assert.equal(names[n], agent === 'Claude Code' || lookWide ? win[MODULE_OF[n]] : null, `${agent}: ${n}`);
    }
  }
  const run = new Function('CLK', `${m[0]}return { ${NAMES.join(', ')} };`);
  for (const [n, v] of Object.entries(run(null))) assert.equal(v, null, `a Codex page's ${n}`);
  for (const [n, v] of Object.entries(made('Claude Code', { window: {} }).names)) assert.equal(v, null, `${n} without its module`);
});

test("claudeImageFile is claude-chat.js's, which the logic module asks for on a Claude Code page", () => {
  assert.equal(P.claudeImageFile, undefined, 'not the logic module\'s too');
  for (const ext of ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif', 'svg']) assert.equal(CC.claudeImageFile(`x.${ext}`), `x.${ext}`, ext);
  assert.equal(CC.claudeImageFile('a b.png'), '');
  assert.equal(CC.claudeImageFile('//host/a.png'), '');
  assert.deepEqual(P.imageLink('shots/a.png', 'chart', 'Claude Code'), { text: '[Image: chart]', title: '', file: true, link: true });
  assert.deepEqual(P.imageLink('shots/a.txt', '', 'Claude Code'), { text: '[Image]', title: 'Image blocked: shots/a.txt', file: false, link: false });
});

test('the panel look\'s hooks are on both of its pages, a Claude Code page\'s own on that page alone', () => {
  assert.deepEqual(fns(made('Claude Code')), [...new Set([...LOOK_HOOKS, ...CLAUDE_HOOKS])].sort(), "a Claude Code page's askLines its own, in place of the look's");
  assert.deepEqual(fns(made('OpenCode')), LOOK_HOOKS);
  assert.equal(hooksOf('Codex')('markTip'), null, 'a Codex page has no part to ask');
});

test('in the items and in a call\'s row chat.js asks for each hook where it branched on the page, and branches there no more', () => {
  const both = section('items') + section("Run in background on a call's card");
  for (const n of [...LOOK_HOOKS, ...CLAUDE_HOOKS]) assert.ok(both.includes(`hook('${n}')`), `chat.js asks for ${n}`);
  /* The guard of a Codex page's question card (cxShownField) is the Codex page's own branch. */
  const left = both.split('\n').filter((l) => /LOOK === 'panel'|AGENT [!=]== 'Claude Code'/.test(l) && l.trim() !== "if (LOOK === 'panel' || !ask || !ask.form) return null;");
  assert.deepEqual(left, [], 'no branch on the panel look or a Claude Code page is left there');
});

/* The stand-in page: chat.js's own functions around the hooks, run on each page with the hooks that page has. */
test('a row\'s time line: a Claude Code page boxes the time of a stamped row, a span\'s time has no delay on the panel look', () => {
  for (const agent of PAGES) {
    const hook = hooksOf(agent);
    const metaRow = new Function('el', 'hook', `${fnSrc('metaRow')}return metaRow;`)(el, hook);
    const row = metaRow('reply', true);
    if (agent === 'Claude Code') {
      assert.equal(row.stamp.className, 'stamp');
      assert.deepEqual(row.meta.children, [row.stamp]);
      assert.deepEqual(row.stamp.children, [row.time]);
    } else {
      assert.equal(row.stamp, undefined, agent);
      assert.deepEqual(row.meta.children, [row.time]);
    }
    assert.equal(metaRow('reply', false).stamp, undefined, 'not stamped');
    const stampIn = new Function('put', 'stamp', 'delayIn', 'stampedRow', 'hook', `${fnSrc('stampIn')}return stampIn;`)((n, t) => { n.textContent = t; }, () => '08:41:47', () => {}, () => {}, hook);
    const target = el('span', 'time');
    stampIn(target, { at: 1 }, '08:41:47\u219208:42:48');
    assert.equal(target.classList.contains('spans'), agent !== 'Codex', `${agent}: a span`);
    stampIn(target, { at: 1 }, '');
    assert.equal(target.classList.contains('spans'), false, 'a time alone');
  }
});

test('a Claude Code page alone measures its delays again from a message\'s new time, and gives a scheduled prompt\'s head room in its fold', () => {
  for (const agent of PAGES) {
    const hook = hooksOf(agent);
    const turnSent = new Map([[3, 100]]);
    const sentMoved = new Function('hook', 'turnSent', `${/\n {2}const sentMoved = [^\n]*\n(?: {4}[^\n]*\n)*/.exec(SRC)[0]}return sentMoved;`)(hook, turnSent);
    assert.equal(sentMoved({ kind: 'user', turn: 3, at: 100 }, { turn: 3, at: 120 }), agent === 'Claude Code', agent);
    assert.equal(sentMoved({ kind: 'user', turn: 3, at: 100 }, { turn: 3, at: 100 }), false, 'the same time');
    assert.equal(sentMoved(null, { turn: 3, at: 120 }), false, 'nothing drawn before');
    const firedRoom = new Function('hook', `${fnSrc('firedRoom')}return firedRoom;`)(hook);
    const meta = fakeEl('div');
    meta.getBoundingClientRect = () => ({ height: 18 });
    const entry = (fired) => ({ el: el('div', fired ? 'msg user fired' : 'msg user'), meta });
    assert.equal(firedRoom(entry(true)), agent === 'Claude Code' ? 23 : 0, agent);
    assert.equal(firedRoom(entry(false)), 0, 'a message you sent');
  }
});

test('a turn whose last row is a call you stopped ends with no Interrupted row on a Claude Code page alone', () => {
  for (const agent of PAGES) {
    const turnLast = new Map();
    const nodes = new Map();
    const hook = hooksOf(agent, { turnLast, nodes });
    const stoppedCallEnds = new Function('hook', 'focusFolds', `${fnSrc('stoppedCallEnds')}return stoppedCallEnds;`)(hook, () => false);
    const call = { item: { kind: 'tool', id: 'c1', name: 'Bash', state: 'error', outcome: 'interrupted', cut: true } };
    nodes.set('c1', call);
    turnLast.set(1, call);
    turnLast.set(2, { item: { kind: 'permission', toolItem: 'c1' } });
    turnLast.set(3, { item: { kind: 'text' } });
    const o = P.outcomeOf('Claude Code', call.item);
    const stopped = !!o && o.label === 'Interrupted';
    assert.ok(stopped, 'a call you stopped');
    assert.equal(stoppedCallEnds(1), agent === 'Claude Code' && stopped, `${agent}: the call`);
    assert.equal(stoppedCallEnds(2), agent === 'Claude Code' && stopped, `${agent}: its request stands for it`);
    assert.equal(stoppedCallEnds(3), false, 'a reply');
    assert.equal(stoppedCallEnds(4), false, 'no row');
  }
});

test("in Focus view a turn whose last call you stopped keeps its Interrupted row while that call is in a run, folded or shown, as on the panel", () => {
  for (const agent of PAGES) {
    const turnLast = new Map();
    const nodes = new Map();
    const hook = hooksOf(agent, { turnLast, nodes });
    const at = { focusMarked: false, focusRunOf: new Map() };
    const make = new Function('hook', 'turnLast', 'at', `${fnSrc('stoppedCallEnds')}${fnSrc('focusFolds').replace(/focusMarked/g, 'at.focusMarked').replace(/focusRunOf/g, 'at.focusRunOf')}return stoppedCallEnds;`);
    const stoppedCallEnds = make(hook, turnLast, at);
    const call = { item: { kind: 'tool', id: 'c1', name: 'Bash', state: 'error', outcome: 'interrupted', cut: true } };
    nodes.set('c1', call);
    turnLast.set(1, call);
    turnLast.set(2, { item: { kind: 'permission', id: 'p1', toolItem: 'c1' } });
    const claude = agent === 'Claude Code';
    const now = () => [stoppedCallEnds(1), stoppedCallEnds(2)];
    assert.deepEqual(now(), [claude, claude], `${agent}: Focus view off, the call's row ends the turn`);
    at.focusMarked = true;
    assert.deepEqual(now(), [claude, claude], `${agent}: Focus view on, the rows not yet in a run`);
    at.focusRunOf = new Map([['c1', 'c1'], ['p1', 'c1']]);
    assert.deepEqual(now(), [false, false], `${agent}: the call, or the request standing for it, in a run: the turn ends with its Interrupted row`);
    at.focusMarked = false;
    assert.deepEqual(now(), [claude, claude], `${agent}: Focus view off again`);
  }
  assert.match(fnSrc('focusFolds'), /return focusMarked && !!last && !!last\.item && focusRunOf\.has\(last\.item\.id\);/,
    'a run of Focus view, whether it is folded or shown (focusRunOf holds the rows of every run)');
  assert.match(fnSrc('focusRuns'), /for \(const id of line\.rows\) runOf\.set\(id, key\);/, 'every run, open or not');
});

test("each stopped turn's Interrupted row is drawn again as Focus view works out its runs, on a Claude Code page alone", () => {
  const ordered = [{ item: { kind: 'figures', id: 'f1', reason: 'aborted' } }, { item: { kind: 'figures', id: 'f2', reason: 'endTurn' } },
    { item: { kind: 'tool', id: 'c1', reason: 'aborted' } }, { item: null }, { item: { kind: 'figures', id: 'f3', reason: 'aborted' } }];
  for (const agent of PAGES) {
    const painted = [];
    const paintStopRows = new Function('ordered', 'paintInterrupted', 'hook', `${fnSrc('paintStopRows')}return paintStopRows;`)(ordered,
      (e, it) => painted.push([e === ordered.find((x) => x.item === it), it.id]), hooksOf(agent));
    paintStopRows();
    assert.deepEqual(painted, agent === 'Claude Code' ? [[true, 'f1'], [true, 'f3']] : [], `${agent}: the figures of each turn you stopped, with their entries, on a Claude Code page`);
  }
  const side = fnSrc('renderSide');
  assert.match(side, /\n {6}placeFocusLines\(out\);\n(?:[^\n]*\n)*? {6}for \(const e of entries\) if \(e\.item\) e\.el\.classList\.toggle\('focus-out', [^\n]*\);\n {6}focusMarked = focusing;\n {6}paintStopRows\(\);\n/,
    'once the runs are worked out and the rows marked, Focus view on or going off');
});

test('Bookmark under a reply says the Claude Code panel\'s words on the panel look, and the Codex page\'s own there', () => {
  for (const agent of PAGES) {
    const hook = hooksOf(agent);
    const marked = new Set();
    const MARK_TIP = /\n {2}const MARK_TIP = ([^\n]*);\n/.exec(SRC)[1];
    const paintMark = new Function('hook', 'marked', 'MP', `const MARK_TIP = ${MARK_TIP};${fnSrc('paintMark')}return paintMark;`)(hook, marked, null);
    const host = { item: { id: 'r1' }, markBtn: el('button', 'reply-act reply-mark') };
    host.markBtn.setAttribute('aria-label', 'made');
    paintMark(host);
    const panel = agent !== 'Codex';
    assert.equal(host.markBtn.title, panel ? 'Bookmark response' : 'Bookmark the reply; your bookmarks are listed with your messages', agent);
    assert.equal(host.markBtn.getAttribute('aria-label'), panel ? 'Bookmark response' : 'made');
    marked.add('r1');
    paintMark(host);
    assert.equal(host.markBtn.title, panel ? 'Remove bookmark' : 'Remove the bookmark');
    assert.equal(host.markBtn.getAttribute('aria-label'), panel ? 'Remove bookmark' : 'made');
    assert.equal(host.markBtn.getAttribute('aria-pressed'), 'true');
  }
});

test('the items\' hooks do what their branches did, on the pages those were for', () => {
  const cc = made('Claude Code');
  const oc = made('OpenCode');
  calls.length = 0;
  const focused = [];
  cc.headerFocus({ qPage: 2 }, 1, (n) => focused.push(n));
  oc.headerFocus({ qPage: 1 }, 1, (n) => focused.push(n));
  assert.deepEqual(focused, [2], 'a header that goes to another question takes the focus on to its answer');
  assert.equal(cc.askTabs(true), true);
  assert.equal(cc.askTabs(false), false);
  assert.equal(cc.powerShellOut({ name: 'PowerShell' }), true);
  assert.equal(cc.powerShellOut({ name: 'Bash' }), false);
  assert.equal(oc.outLines(true, { state: 'done' }), undefined, 'the page\'s ClaudeOutLines, which this window lacks');
  win.ClaudeOutLines = { lines: true };
  try {
    assert.equal(oc.outLines(true, { state: 'done' }), win.ClaudeOutLines);
    assert.equal(oc.outLines(true, { state: 'error' }), null);
    assert.equal(oc.outLines(false, { state: 'done' }), null);
  } finally { delete win.ClaudeOutLines; }
  const painted = [];
  win.ClaudeOutHints = { paintWarnings: (entry, warned, open) => { painted.push([entry, warned]); open(); } };
  win.ClaudeFailedOut = { takes: (name, exit, result) => name === 'Bash' && exit === true && result === 'boom', module: 'failed' };
  try {
    oc.outWarnings('row', 'warned', { id: 'c9' });
    assert.deepEqual(painted, [['row', 'warned']]);
    assert.deepEqual(calls.pop(), ['post', { type: 'openToolPart', itemId: 'c9', part: 'output' }]);
    assert.equal(oc.failedOut({ state: 'error', name: 'Bash' }, false, true, { exitAtEnd: true }, 'boom'), win.ClaudeFailedOut);
    assert.equal(oc.failedOut({ state: 'error', name: 'Bash' }, true, true, { exitAtEnd: true }, 'boom'), null, 'an ended call');
    assert.equal(oc.failedOut({ state: 'done', name: 'Bash' }, false, true, { exitAtEnd: true }, 'boom'), null);
  } finally { delete win.ClaudeOutHints; delete win.ClaudeFailedOut; }
});

test('a call\'s row\'s hooks do what their branches did, on the pages those were for', () => {
  const cc = made('Claude Code');
  const oc = made('OpenCode');
  calls.length = 0;
  cc.textFigures({ narration: true }, { id: 'n1', kind: 'reasoning' });
  cc.textFigures({}, { id: 'r1', kind: 'text' });
  cc.textFigures({}, { id: 't1', kind: 'reasoning' });
  oc.blockActions({ id: 'e1' }, { kind: 'text' });
  oc.blockActions({ id: 'e2' }, { kind: 'reasoning' });
  assert.deepEqual(calls.splice(0), [['figures', 'n1'], ['figures', 'r1'], ['acts', 'e1']]);
  assert.equal(cc.runsUnasked({ state: 'running' }, null, false), true);
  assert.equal(cc.runsUnasked({ state: 'running', permissionItem: 'p1' }, null, false), false);
  assert.equal(cc.runsUnasked({ state: 'running' }, {}, false), false);
  assert.equal(cc.runsUnasked({ state: 'done' }, null, false), false);
  assert.deepEqual(cc.ownCallRow({ id: 'c1' }), { own: 'c1' });
  assert.equal(cc.mcpCallRow({ name: 'mcp__github__search' }), true);
  assert.equal(cc.mcpCallRow({ name: 'Bash' }), false);
  assert.deepEqual(cc.findingsCard({ kind: 'tool', name: 'Bash' }), P.codeReview({ kind: 'tool', name: 'Bash' }, (p) => p, true));
  assert.equal(cc.askedCount({ item: { fields: [1, 2, 3] } }), 3);
  assert.equal(cc.askedCount({ item: {} }), 0);
  assert.equal(cc.askedCount(null), 0);
  assert.equal(cc.escapedWords('x'), '<x>', 'FR.escaped');
  assert.equal(cc.backgroundFailed({ name: 'Bash', state: 'done', backgroundOutcome: 'failed' }), true);
  assert.equal(oc.backgroundStopped({ name: 'Bash', state: 'done', backgroundOutcome: 'stopped' }), true);
  assert.equal(oc.backgroundStopped({ name: 'Bash', state: 'done', backgroundOutcome: 'failed' }), false);
  assert.equal(oc.backgroundFailed({ name: 'bash', state: 'done', backgroundOutcome: 'failed' }), true, "an OpenCode page's command that failed in the background says Failed too");
  assert.equal(oc.backgroundFailed({ name: 'bash', state: 'done', backgroundOutcome: 'stopped' }), false);
  assert.equal(oc.wholeRowLine({}, { none: true }, null, null), true, 'No problems reported');
  assert.equal(oc.wholeRowLine({ name: 'WebFetch', fetched: true }, null, {}, null), true, 'Fetched');
  assert.equal(oc.wholeRowLine({ name: 'WebFetch', fetched: false }, null, {}, null), false);
  const row = { el: el('div', 'tool diag-row tool-card') };
  oc.problemsRow(row, null, null);
  assert.equal(row.el.className, 'tool');
  oc.problemsRow(row, { rows: [1] }, null);
  assert.equal(row.el.className, 'tool diag-row tool-card');
  oc.problemsRow(row, { rows: [] }, null);
  assert.equal(row.el.className, 'tool diag-row');
  /* Elements whose append takes words as a text node, as the page's do. */
  const words = (tag, cls) => {
    const e = el(tag, cls);
    const append = e.append.bind(e);
    e.append = (...kids) => append(...kids.map((k) => (typeof k === 'string' ? Object.assign(fakeEl('#text'), { _text: k }) : k)));
    return e;
  };
  const act = el('a', 'artifact-act');
  const art = { artifactAct: act, outBox: el('div', 'tool-out') };
  el('div', 'tool').append(art.outBox);
  made('OpenCode', { el: words }).artifactLineIn(art);
  assert.equal(art.artifactLine.className, 'tool-artifact-line');
  assert.equal(art.outBox.previousElementSibling, art.artifactLine);
  assert.equal(art.artifactLine.textContent, ': ');
  assert.equal(act.parent.className, 'tool-artifact-tail');
  assert.equal(oc.declinedReason({ label: 'Declined', reason: 'not now' }, ''), 'not now');
  assert.equal(oc.declinedReason({ label: 'Declined', reason: 'not now' }, 'more'), '');
  assert.equal(oc.declinedReason(null, ''), '');
  win.ClaudeShellBox = { refused: (item) => item.refusedBy === 'hook' };
  win.ClaudeLiveBox = { paint: (...a) => calls.push(['live', a[2], a[4]]) };
  win.ClaudeToolNotes = { paint: (entry, item, o) => { o.refill(); } };
  try {
    assert.equal(cc.shellRefused({ refusedBy: 'hook' }), true);
    cc.paintLiveBox({}, { id: 'c2' }, true);
    cc.toolNotes({ item: { id: 'c3' } }, { id: 'c3' });
  } finally { delete win.ClaudeShellBox; delete win.ClaudeLiveBox; delete win.ClaudeToolNotes; }
  assert.deepEqual(calls.splice(0).map((c) => c.slice(0, 2)), [['live', true], ['fill', 'c3']]);
  const head = el('button', 'tool-head');
  head.setAttribute('title', 'Show');
  cc.headNoTip({ head });
  assert.equal(head.getAttribute('title'), null);
  assert.equal(cc.agentGoesOn({ state: 'done', child: { childId: 'a1' } }), 'goes on a1 waits a1');
  assert.equal(cc.agentGoesOn({ state: 'running', child: { childId: 'a1' } }), '');
  assert.equal(cc.figuresModel({ model: 'Opus 5.5', modelId: 'claude-opus' }), 'Opus 5.5');
  assert.equal(cc.figuresModel({ modelId: 'claude-opus' }), 'claude-opus');
  assert.equal(cc.firedPrompt({ item: { wakeup: true } }), true);
  assert.equal(cc.firedPrompt({ item: {} }), false);
  assert.equal(cc.firedPrompt({}), false);
});

test('the panel look asks a file\'s write or edit in the panel\'s words, on a page whose own part words no request (an Antigravity page)', () => {
  const { askLines } = made('Antigravity');
  for (const [kind, label] of [['write', 'Allow write to'], ['edit', 'Make this edit to']]) {
    const lines = { label: 'Allow', tool: 'write_to_file', what: 'notes/a.txt' };
    assert.deepEqual(askLines(lines, { kind, tool: 'write_to_file', path: '/w/notes/a.txt' }), { searchAsk: null, mcpAsk: null });
    assert.deepEqual([lines.label, lines.tool, lines.file], [label, 'a.txt?', 'a.txt'], kind);
  }
  const command = { label: 'Allow', tool: 'run_command', what: 'ls' };
  askLines(command, { kind: 'command', tool: 'run_command', command: 'ls' });
  assert.deepEqual(command, { label: 'Allow', tool: 'run_command', what: 'ls' }, 'a command keeps its words');
  const nowhere = { label: 'Allow', tool: 'write_to_file' };
  askLines(nowhere, { kind: 'write', tool: 'write_to_file' });
  assert.deepEqual(nowhere, { label: 'Allow', tool: 'write_to_file' }, 'and so does a write that names no file');
  assert.notEqual(made('Claude Code').askLines, askLines, "a Claude Code page asks with its own");
});

test('a request card\'s hooks do what their branches did on a Claude Code page', () => {
  const cc = made('Claude Code');
  const oc = made('OpenCode');
  const bash = cc.askLines({ label: '', tool: 'Bash', what: '' }, { tool: 'Bash', command: 'ls' }, []);
  assert.deepEqual(bash, { searchAsk: null, mcpAsk: null });
  const lines = { label: '', tool: 'Bash', what: '' };
  cc.askLines(lines, { tool: 'Bash', command: 'ls' }, []);
  assert.equal(lines.label, 'Allow this bash command?');
  assert.equal(lines.tool, '');
  const write = { label: '', tool: 'Write', what: '' };
  cc.askLines(write, { tool: 'Write', path: '/work/a/b.txt' }, []);
  assert.deepEqual([write.label, write.tool, write.file], ['Allow write to', 'b.txt?', 'b.txt']);
  const read = { label: '', tool: 'Read', what: 'x', detail: 'y' };
  cc.askLines(read, { tool: 'Read', kind: 'other', path: '/work/c.md' }, []);
  assert.deepEqual([read.label, read.tool, read.what, read.detail], ['Allow reading from', 'c.md?', '', '']);
  assert.equal(cc.cardQuestion({ tool: 'Bash' }, true), P.askedQuestion({ tool: 'Bash' }, true));
  assert.deepEqual(cc.cardBoxes({ tool: 'Bash' }, true), P.askedBoxes({ tool: 'Bash' }, true));
  assert.equal(cc.sandboxWarns({ outsideSandbox: true }), true);
  assert.equal(cc.sandboxWarns({}), false);
  assert.deepEqual(cc.answerPlaces({ tool: 'Bash' }), P.grantPlaces({ tool: 'Bash' }));
  assert.equal(cc.alwaysWords(), "Yes, and don't ask again");
  const answer = { decide: [el('button'), el('button')] };
  answer.decide[1].title = 'all of it';
  cc.answerUntitled(answer);
  assert.equal(answer.decide[1].title, '');
  assert.equal(cc.changeOpensItself(false, true), true, 'an open card in the new look');
  assert.equal(cc.changeOpensItself(true, true), false, 'answered');
  assert.equal(cc.changeOpensItself(false, false), false);
  const card = { el: el('div', 'permission') };
  cc.answeredCardGoes(card);
  assert.equal(card.el.hidden, true);
  assert.equal(cc.askDeclined(true, true, { decision: 'cancelled' }), true);
  assert.equal(cc.askDeclined(true, true, { decision: 'answered' }), false);
  assert.equal(cc.askDeclined(false, true, { decision: 'cancelled' }), false);
  const file = (f) => ({ name: 'Read', summary: `src/${f}`, file: { path: `src/${f}` } });
  const row = { summary: el('span', 'tool-sum'), dir: el('span', 'tool-dir') };
  cc.fileRowWords(row, file('a.txt'), { named: null, said: 'src/a.txt', where: 'src/a.txt', parts: { name: 'a.txt', rest: '', dir: 'src' }, search: false, FL: null });
  assert.deepEqual([row.summary.textContent, row.dir.hidden, row.summary.title], ['<a.txt>', false, '<src/a.txt>']);
  cc.fileRowWords(row, file('b.txt'), { named: null, said: 'b.txt', where: '', parts: null, search: false, FL: { TIPLESS: new Set(['Grep']) } });
  assert.deepEqual([row.summary.textContent, row.dir.hidden, row.summary.title], ['<b.txt>', true, '<src/b.txt>'], 'a tool with a hover');
  const notebook = { ...file('n.ipynb'), name: 'NotebookEdit' };
  cc.fileRowWords(row, notebook, { named: null, said: 'n', where: '', parts: null, search: false, FL: { TIPLESS: new Set(['NotebookEdit']) } });
  assert.equal(row.summary.title, '', 'a NotebookEdit\'s words have no hover');
  const named = [];
  const DN = { nameRow: (...a) => named.push(['row', a[3]]), nameCard: (...a) => named.push(['card', a[2]]) };
  const kept = win.ClaudeDiffName;
  win.ClaudeDiffName = DN;
  try {
    for (const [agent, part] of [['Claude Code', made('Claude Code')], ['OpenCode', made('OpenCode')]]) {
      part.nameRowChange({ diffBox: 'box' }, 'change', {});
      part.nameCardChange({ cardDiff: 'box' }, 'shown', { hasDiff: true }, { notApplied: true });
      const wf = part.names.WF;
      assert.deepEqual(named.splice(0), [['row', { wf, claude: agent === 'Claude Code' }], ['card', { wf, isNew: agent === 'Claude Code', notApplied: true }]], agent);
    }
  } finally { win.ClaudeDiffName = kept; }
  const ended = [];
  win.ClaudeBoxCap = { endOf: (box, end) => ended.push([box, end]) };
  try {
    oc.fieldsBoxEnd({ el: 'card' }, null, null, {});
    assert.deepEqual(ended, [['card', undefined]]);
  } finally { delete win.ClaudeBoxCap; }
});
