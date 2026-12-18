// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long shell command of one line folded in its call's box on a Claude Code or OpenCode page
 * (media/claude-command-fold.js and its sheet), as the Claude Code panel's new look folds it: its first four rows, one
 * more when that is all that is left, else Show more and Open in editor under it; Show more shows the whole command,
 * under Show less, which folds it again; Open in editor and a click on the folded words open the command itself in an editor
 * (chat/src/ui/chat-panel.js, part 'command').
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CF = require('../../media/claude-command-fold.js');
const { at } = require('./page-order');
const vm = require('../../src/ui/view-model');
const { ChatPanel, commandOfInput } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-command-fold.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const HOST = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const rule = (sel) => {
  const i = CSS.indexOf(`${sel} {`);
  assert.ok(i >= 0, `no rule for ${sel}`);
  return CSS.slice(CSS.indexOf('{', i) + 1, CSS.indexOf('}', i));
};

/* The seven prints of one line the Claude Code panel was seen folding, 251 characters. */
const LONG = `python3 -c "${Array.from({ length: 7 }, (_, i) => `print('alpha-beta-gamma-delta-${i + 1}');`).join(' ')}"`;

test('a command of one line folds once it is longer than three rows of forty characters', () => {
  assert.equal(CF.LONG, 120);
  assert.equal(CF.takes('x'.repeat(120)), false);
  assert.equal(CF.takes('x'.repeat(121)), true);
  assert.equal(CF.takes(`${'x'.repeat(120)}   \n`), false, 'its end\'s spaces and break do not count');
  assert.equal(CF.takes(`${'x'.repeat(100)}\n${'y'.repeat(100)}`), false, 'a command of several lines does not fold so');
  assert.equal(CF.takes(LONG), true);
  assert.equal(CF.takes(null), false);
});

test('it shows four rows, and all of them once Show more is pressed', () => {
  assert.deepEqual([0, 1, 2].map(CF.shownRows), [4, 99999, 99999]);
});

test('one row more than it shows is shown with it; more than that hidden gives Show more, and a press Show less alone', () => {
  assert.deepEqual(CF.footOf(0, 0), { spare: false, more: false, less: false }, 'a box not laid out shows nothing under it');
  assert.deepEqual(CF.footOf(4, 0), { spare: false, more: false, less: false });
  assert.deepEqual(CF.footOf(5, 0), { spare: true, more: false, less: false }, 'its fifth row shows rather than a row of buttons');
  assert.deepEqual(CF.footOf(6, 0), { spare: false, more: true, less: false });
  assert.deepEqual(CF.footOf(20, 1), { spare: false, more: false, less: true }, 'all of it shows: Show less alone');
  assert.deepEqual(CF.footOf(500, 1), { spare: false, more: false, less: true }, 'however long it is');
});

/* Just enough of a page for paint(): elements with classes, a style of custom properties, children and click
   listeners, the command's height as `rows` rows of 16.5px with 3px over and under them. */
function fakePage(rows) {
  const frames = [];
  const observed = [];
  let focused = null;
  const win = {
    getComputedStyle: () => ({ lineHeight: '16.5px', paddingTop: '3px', paddingBottom: '3px' }),
    requestAnimationFrame: (fn) => frames.push(fn),
    ResizeObserver: class { constructor(fn) { this.fn = fn; } observe(t) { observed.push([this, t]); } },
  };
  const doc = { defaultView: win };
  const make = (tag) => {
    const classes = new Set();
    const props = new Map();
    const listeners = {};
    const e = {
      tagName: tag.toUpperCase(),
      ownerDocument: doc,
      dataset: {},
      children: [],
      parentNode: null,
      hidden: false,
      type: '',
      textContent: '',
      get className() { return [...classes].join(' '); },
      set className(v) { classes.clear(); for (const c of String(v).split(/\s+/).filter(Boolean)) classes.add(c); },
      classList: {
        add: (...c) => c.forEach((x) => classes.add(x)),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
        toggle: (c, on) => { if (on === undefined ? !classes.has(c) : on) classes.add(c); else classes.delete(c); },
        contains: (c) => classes.has(c),
      },
      style: {
        setProperty: (k, v) => props.set(k, v),
        removeProperty: (k) => props.delete(k),
        getPropertyValue: (k) => props.get(k) || '',
      },
      get isConnected() { return true; },
      append: (...n) => { for (const k of n) { k.parentNode = e; e.children.push(k); } },
      addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
      click: () => { for (const fn of listeners.click || []) fn({ stopPropagation() {}, detail: 1 }); },
      focus: () => { focused = e; },
    };
    return e;
  };
  doc.createElement = make;
  const box = make('div');
  const pre = make('pre');
  box.append(pre);
  Object.defineProperty(pre, 'scrollHeight', { get: () => (rows.value ? rows.value * 16.5 + 6 : 0) });
  return { win, box, pre, frames, observed, focused: () => focused };
}

test('a long command folds in its box, with Show more and Open in editor under it, and unfolds at a press', () => {
  const rows = { value: 20 };
  const page = fakePage(rows);
  const entry = { inBox: page.box, inPre: page.pre };
  const opened = [];
  CF.paint(entry, LONG, { win: page.win, open: () => opened.push('command') });
  assert.ok(page.box.classList.contains('cmd-folds'));
  assert.ok(page.box.classList.contains('cmd-cut'));
  assert.equal(page.pre.style.getPropertyValue('--rows'), '4');
  assert.equal(page.pre.style.getPropertyValue('--spare'), '0');
  const foot = entry.cmdFoot;
  assert.equal(foot.parentNode, page.box, 'the row is in the box, under the command');
  assert.equal(foot.className, 'cmd-foot');
  const [more, less, open] = foot.children;
  assert.deepEqual([more.textContent, less.textContent, open.textContent], ['Show more', 'Show less', 'Open in editor']);
  assert.deepEqual([more.type, less.type, open.type], ['button', 'button', 'button']);
  assert.deepEqual([more.dataset.unfold, less.dataset.unfold], ['more', 'less']);
  assert.deepEqual([foot.hidden, more.hidden, less.hidden], [false, false, true]);
  assert.equal(page.observed.length, 1, 'its size is watched, to be measured again as it changes');

  more.click();
  assert.equal(entry.cmdPresses, 1);
  assert.equal(page.pre.style.getPropertyValue('--rows'), '99999');
  assert.deepEqual([more.hidden, less.hidden], [true, false], 'all its rows show: Show less alone');
  assert.equal(page.focused(), less, 'the focus goes to Show less once Show more is hidden');
  assert.ok(!page.box.classList.contains('cmd-cut'));

  less.click();
  assert.equal(entry.cmdPresses, 0);
  assert.equal(page.pre.style.getPropertyValue('--rows'), '4');
  assert.deepEqual([more.hidden, less.hidden], [false, true]);
  assert.equal(page.focused(), more);

  open.click();
  assert.deepEqual(opened, ['command']);
  assert.equal(CF.folds(entry), true, 'a click on its words opens the command, not the call\'s input');
});

test('it is measured again once laid out, and keeps its presses while the command stays the same', () => {
  const rows = { value: 0 };
  const page = fakePage(rows);
  const entry = { inBox: page.box, inPre: page.pre };
  CF.paint(entry, LONG, { win: page.win });
  assert.equal(entry.cmdFoot.hidden, true, 'nothing under a box not laid out yet');
  rows.value = 5;
  const [observer, target] = page.observed[0];
  observer.fn([{ target }]);
  assert.equal(page.frames.length, 1, 'measured in the next frame, not while the size is being told');
  page.frames.shift()();
  assert.equal(page.pre.style.getPropertyValue('--spare'), '1', 'a fifth row shows rather than the row of buttons');
  assert.equal(entry.cmdFoot.hidden, true);
  rows.value = 30;
  page.frames.length = 0;
  observer.fn([{ target }]);
  page.frames.shift()();
  assert.equal(entry.cmdFoot.hidden, false);
  entry.cmdFoot.children[0].click();
  CF.paint(entry, LONG, { win: page.win });
  assert.equal(entry.cmdPresses, 1, 'drawn again with the same command, it stays unfolded');
  CF.paint(entry, `${LONG} # changed`, { win: page.win });
  assert.equal(entry.cmdPresses, 0, 'another command starts folded');
});

test('a short command, or one of three short lines, is left as it was, and a folded one is unfolded', () => {
  const rows = { value: 30 };
  const page = fakePage(rows);
  const entry = { inBox: page.box, inPre: page.pre };
  CF.paint(entry, 'ls -la', { win: page.win });
  assert.ok(!page.box.classList.contains('cmd-folds'));
  assert.equal(entry.cmdFoot, undefined);
  CF.paint(entry, LONG, { win: page.win });
  CF.paint(entry, 'echo one\necho two\necho three', { win: page.win });
  assert.ok(!page.box.classList.contains('cmd-folds'));
  assert.equal(page.pre.style.getPropertyValue('--rows'), '');
  assert.equal(entry.cmdFoot.hidden, true);
  assert.equal(CF.folds(entry), false);
});

test('chat.js folds a shell call\'s command on a Claude Code or OpenCode page after writing it, and a folded box opens the command', () => {
  assert.match(PAGE, /const CFD = AGENT !== 'Codex' && window\.ClaudeCommandFold \? window\.ClaudeCommandFold : null;/);
  const sw = PAGE.indexOf("if (SW && shellBox) SW.paint(entry.inPre, monitorCmd || shownInput(entry, item.input), item.name !== 'PowerShell');");
  const fold = PAGE.indexOf("if (CFD && ccShell) CFD.paint(entry, shownInput(entry, item.input), { win: window, bash: item.name !== 'PowerShell', open: () => { if (entry.item) api.postMessage({ type: 'openToolPart', itemId: entry.item.id, part: 'command' }); } });");
  assert.ok(sw > 0 && fold > sw, 'after the command is written');
  assert.match(PAGE, /else if \(CFD\) CFD\.clear\(entry\);/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'openToolPart', itemId: entry\.item\.id, part: part === 'input' && CFD && CFD\.folds\(entry\) \? 'command' : part \}\);/);
});

test('the host opens a shell call\'s command alone, in a tab labelled Command', async () => {
  assert.equal(commandOfInput(JSON.stringify({ command: LONG, description: 'Print seven long lines' })), LONG);
  assert.deepEqual([commandOfInput('{"path": "a"}'), commandOfInput('not json'), commandOfInput(undefined)], ['', '', '']);
  assert.match(HOST, /if \(msg\.part === 'command'\) \{\n\s*const command = item \? commandOfInput\(item\.input\) : '';/);

  const vscode = createFakeVscode();
  let shown;
  const opened = new Promise((resolve) => { shown = resolve; });
  vscode.workspace.openTextDocument = async (uri) => ({ uri, languageId: 'plaintext' });
  vscode.languages = { setTextDocumentLanguage: async (doc, id) => ({ ...doc, languageId: id }) };
  vscode.window.showTextDocument = async (doc) => { shown(doc); };
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine: 'claude' });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    const T = 1700000000000;
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
    s = vm.reduceAll([
      { type: 'turnStart', turnId: 't1', at: T },
      { type: 'toolCall', id: 'b1', name: 'Bash', input: { command: LONG, description: 'Print seven long lines' }, at: T + 1 },
    ], s, T + 1);
    chat.state = s;
    const id = chat.state.items.find((i) => i.kind === 'tool' && i.name === 'Bash').id;
    panel.fromPage({ type: 'openToolPart', itemId: id, part: 'command' });
    const doc = await opened;
    assert.match(doc.uri.path, /^\/[a-z0-9]+\/Command $/, 'labelled Command alone, as the Claude Code panel\'s new look labels a folded command');
    assert.equal(doc.languageId, 'claude-wrapped-text', 'in Plain Text (wrapped)');
    assert.equal(vscode.rec.providers.get('agent-tower-content').provideTextDocumentContent(doc.uri), LONG, 'the command alone, not the call\'s input');
  } finally { chat.dispose(); }
});

test('the folded command and the row under it take the Claude Code panel\'s look', () => {
  const pre = rule('body:not([data-agent="Codex"]) .tool.cc-shell .tool-in.cmd-folds pre');
  for (const d of ['display: -webkit-box;', '-webkit-box-orient: vertical;', '-webkit-line-clamp: calc(var(--rows, 4) + var(--spare, 0));',
    'line-clamp: calc(var(--rows, 4) + var(--spare, 0));', 'max-height: none;', 'overflow: hidden;']) assert.ok(pre.includes(d), d);
  assert.match(rule('body:not([data-agent="Codex"]) .tool.cc-shell .tool-in.cmd-folds'), /flex-wrap: wrap;/);
  const foot = rule('body:not([data-agent="Codex"]) .tool.cc-shell .tool-in > .cmd-foot');
  for (const d of ['display: flex;', 'flex: 0 0 100%;', 'align-items: baseline;', 'column-gap: 10px;', 'row-gap: 8px;', 'margin-top: 3px;',
    'padding: 0 4px 0 calc(4px + 2ch);', 'color: var(--cc-quiet, var(--at-ink-quiet));', 'font-family: var(--mono);', 'font-size: var(--small);',
    'line-height: 1.5;', 'white-space: nowrap;', 'user-select: none;']) assert.ok(foot.includes(d), d);
  assert.match(rule('body:not([data-agent="Codex"]) :is(.cmd-foot, .cmd-mid) > :is(.cmd-more, .cmd-open)'), /font-family: var\(--at-page-font\);/);
  const more = rule('body:not([data-agent="Codex"]) :is(.cmd-foot, .cmd-mid) > .cmd-more');
  for (const d of ['margin: -4px 0 -4px -8px;', 'padding: 3px 5px 3px 7px;', 'border: 1px solid transparent;', 'border-radius: 6px;', 'background: transparent;']) assert.ok(more.includes(d), d);
  assert.match(rule('body:not([data-agent="Codex"]) :is(.cmd-foot, .cmd-mid) > .cmd-more::after'), /content: '\\eab4';\s*margin: 0 1px 0 3px;[\s\S]*font-size: 12px;/);
  assert.match(rule('body:not([data-agent="Codex"]) :is(.cmd-foot, .cmd-mid) > .cmd-more.cmd-less::after'), /content: '\\eab7';/);
  assert.match(rule('body:not([data-agent="Codex"]) :is(.cmd-foot, .cmd-mid) > .cmd-more:hover'), /color: var\(--cc-primary, var\(--vscode-foreground\)\);/);
  const open = rule('body:not([data-agent="Codex"]) :is(.cmd-foot, .cmd-mid) > .cmd-open');
  for (const d of ['order: 1;', 'margin: 0 0 0 auto;', 'text-decoration: underline color-mix(in srgb, currentColor 75%, transparent);', 'text-underline-offset: 2px;']) assert.ok(open.includes(d), d);
  assert.match(rule('body:not([data-agent="Codex"]).vscode-high-contrast :is(.cmd-foot, .cmd-mid) > .cmd-open'), /text-decoration-color: currentColor;/);
  assert.match(rule('body:not([data-agent="Codex"]).vscode-high-contrast :is(.cmd-foot, .cmd-mid) > .cmd-more'), /text-decoration: underline;/);
});

test('the page loads the module before chat.js and its sheet after the sheets whose rules for the box it replaces', () => {
  assert.ok(at('claude-command-fold.js') >= 0 && at('claude-command-fold.js') < at('chat.js'));
  for (const f of ['chat.css', 'claude-row-look.css', 'claude-call-marks.css']) assert.ok(at('claude-command-fold.css') > at(f), f);
});
