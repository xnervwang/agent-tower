// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a subagent's parts on a Claude Code page, as the Claude Code panel's new look draws them:
 * - an Agent call's row, which opens to one box holding its prompt after the quiet word Prompt, with a caret after its
 *   description and no box for the call's fields or for the result the program handed back unless the call failed
 *   (media/claude-agent-prompt.js, wired at the end of fill in media/chat.js);
 * - the subagent filter's button: with no fill and as tall as its row once no subagent runs, and while one runs a
 *   fill 20px high with the focus ring 1px outside it (subagentsRun in composer.js, claude-sub-rows.css);
 * - the second line of a row in the agent map, kept on one line and cut with an ellipsis;
 * - in the agent map, a card's dot in the green of the tree's rows while what it shows runs, and the conversation's
 *   own ring, 3px wide (claude-map-states.css).
 * The prompts are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const AP = require('../../media/claude-agent-prompt.js');
const C = require('../../media/composer.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const PAGE = read('chat.js');
const CSS = read('claude-sub-rows.css');
const MAP = read('claude-map-states.css');
const flat = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
/* The declarations of the rule in `css` whose selector list is `sel`, or '' if there is none. */
function rule(css, sel) {
  const text = flat(css);
  const i = text.indexOf(`${sel} {`);
  if (i < 0) return '';
  return text.slice(i + sel.length + 2, text.indexOf('}', i)).trim();
}

/* ---------- a document just large enough for a row ---------- */

class Node {
  constructor(tag, cls = '') {
    this.tagName = tag;
    this.parent = null;
    this.children = [];
    this.hidden = false;
    this.textContent = '';
    this.attrs = {};
    const self = this;
    this.classes = new Set(String(cls).split(/\s+/).filter(Boolean));
    this.classList = {
      toggle(c, on) { if (on === undefined ? !self.classes.has(c) : on) self.classes.add(c); else self.classes.delete(c); },
      contains: (c) => self.classes.has(c),
    };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); } }
  append(...n) { for (const x of n) { x.parent = this; this.children.push(x); } }
  after(n) { const list = this.parent.children; n.parent = this.parent; list.splice(list.indexOf(this) + 1, 0, n); }
  remove() { const list = this.parent.children; list.splice(list.indexOf(this), 1); this.parent = null; }
  get nextElementSibling() { const list = this.parent ? this.parent.children : []; return list[list.indexOf(this) + 1] || null; }
}
const doc = { createElementNS: (ns, tag) => new Node(tag) };
function row() {
  const el = new Node('div', 'tool tl');
  const head = new Node('div', 'tool-head');
  const name = new Node('span', 'tool-name');
  const summary = new Node('span', 'tool-summary');
  const chev = new Node('span', 'chev');
  head.append(name, summary, chev);
  const inBox = new Node('div', 'tool-row tool-in');
  const inPre = new Node('pre');
  inBox.append(inPre);
  const outBox = new Node('div', 'tool-row tool-out');
  el.append(head, inBox, outBox);
  inPre.textContent = 'description: List expense files\nsubagent_type: general-purpose\nprompt: Count the files.\nrun_in_background: false';
  return { el, head, summary, inBox, inPre, outBox };
}
const write = (pre, text) => { pre.textContent = text; };
const field = (input, name) => { try { return (typeof input === 'string' ? JSON.parse(input) : input || {})[name]; } catch (_) { return undefined; } };
const call = (over = {}) => ({ kind: 'tool', id: 't1', name: 'Agent', state: 'done',
  input: JSON.stringify({ description: 'List expense files', subagent_type: 'general-purpose', prompt: 'Count the files in the expenses folder.', run_in_background: false }), ...over });

test('only a Claude Code Agent call with a prompt is drawn this way', () => {
  assert.equal(AP.promptOf(call(), 'Claude Code', field), 'Count the files in the expenses folder.');
  assert.equal(AP.promptOf(call({ name: 'Task' }), 'Claude Code', field), 'Count the files in the expenses folder.', 'and for Task, the tool\'s older name');
  assert.equal(AP.promptOf(call(), 'Codex', field), '', 'not on a Codex page');
  assert.equal(AP.promptOf(call(), 'OpenCode', field), '', 'nor on an OpenCode page');
  assert.equal(AP.promptOf(call({ name: 'Bash' }), 'Claude Code', field), '', 'nor another call');
  assert.equal(AP.promptOf(call({ input: JSON.stringify({ description: 'x', prompt: '  ' }) }), 'Claude Code', field), '', 'nor one with no prompt');
  assert.equal(AP.promptOf(null, 'Claude Code', field), '');
});

test('opened, the row shows its prompt alone, a caret after its description and no result', () => {
  const e = row();
  const prompt = AP.promptOf(call(), 'Claude Code', field);
  assert.equal(AP.paint(e, prompt, { doc, write }), true);
  assert.equal(e.el.classList.contains(AP.ROW), true);
  assert.equal(e.inPre.textContent, 'Count the files in the expenses folder.', 'the IN box holds the prompt, not the call\'s four fields');
  assert.equal(e.inBox.hidden, false);
  assert.equal(e.outBox.hidden, true, 'the result the program handed back (agent id, usage) is not drawn');
  const caret = e.summary.nextElementSibling;
  assert.ok(caret && caret.classList.contains(AP.CARET), 'the caret comes right after the description');
  assert.equal(caret.attrs['aria-hidden'], 'true');
  AP.paint(e, prompt, { doc, write });
  assert.equal(e.head.children.filter((c) => c.classList.contains(AP.CARET)).length, 1, 'drawn again, it has one caret');
});

test('a failed Agent call keeps its result, and a row painted again with no prompt loses its caret', () => {
  const e = row();
  e.outBox.hidden = false;
  AP.paint(e, 'Do it.', { doc, write, failed: true });
  assert.equal(e.outBox.hidden, false, 'a failed call shows why');
  assert.equal(AP.paint(e, '', { doc, write }), false);
  assert.equal(e.el.classList.contains(AP.ROW), false);
  assert.equal(e.head.children.some((c) => c.classList.contains(AP.CARET)), false);
});

test('on a Claude Code page in the new look, fill ends by painting every call\'s row with claude-agent-prompt.js', () => {
  assert.match(PAGE, /const AP = AGENT === 'Claude Code' && window\.ClaudeAgentPrompt \? window\.ClaudeAgentPrompt : null;/);
  const i = PAGE.indexOf("if (AP) AP.paint(entry, NEW_LOOK ? AP.promptOf(item, AGENT, P.inputField) : ''");
  const end = PAGE.indexOf('if (CT) CT.paintTool(entry, item);\n        break;');
  assert.ok(i > 0 && end > i && end - i < 300, 'at the end of the tool case, after everything else that fill paints on a Claude Code page\'s row');
  assert.ok(at('claude-agent-prompt.js') >= 0 && at('claude-agent-prompt.js') < at('chat.js'), 'loaded before chat.js');
});

test('the prompt box is drawn as the panel\'s: its label read only by a screen reader, Prompt before the words, and no arrow at the end', () => {
  const box = 'body[data-agent="Claude Code"] .tool.agent-prompt > .tool-body > .tool-in';
  assert.match(rule(CSS, `${box} > .tool-row-label`), /position: absolute;.*clip-path: inset\(50%\);.*width: 1px;.*height: 1px;/);
  const pre = rule(CSS, `${box} pre`);
  assert.match(pre, /--column: clamp\(0px, \(100vw - 120px - 12em\) \* 999, 4\.2em\);/);
  assert.match(pre, /padding-left: var\(--column\);.*text-indent: calc\(-1 \* var\(--column\)\);.*font-family: inherit;.*font-size: var\(--vscode-chat-font-size, 13px\);/);
  assert.match(rule(CSS, `${box} pre::before`), /content: "Prompt" \/ "";.*min-width: var\(--column\);.*padding-right: 8px;.*text-indent: 0;.*font-weight: 500;/);
  assert.equal(rule(CSS, 'body[data-agent="Claude Code"] .tool.agent-prompt > .tool-head > .chev'), 'display: none;');
  assert.match(flat(CSS), /@media \(hover: hover\) \{ body\[data-agent="Claude Code"\] \.tool\.agent-prompt:not\(\.open\):not\(:hover\):not\(:focus-within\) > \.tool-head \.agent-caret \{ stroke: transparent; \}/);
});

test('the filter\'s button has its fill only while a subagent runs', () => {
  assert.equal(C.subagentsRun([{ childId: 'a', status: 'done' }, { childId: 'b', status: 'running' }]), true);
  assert.equal(C.subagentsRun([{ childId: 'a', status: 'done' }, { childId: 'b', status: 'error' }]), false);
  assert.equal(C.subagentsRun([]), false);
  assert.equal(C.subagentsRun(null), false);
  assert.match(PAGE, /subBtn\.classList\.toggle\('runs', C\.subagentsRun\(subViews\)\);/);
  const btn = 'body:not([data-agent="Codex"]) #tools #subBtn';
  assert.equal(rule(CSS, `${btn}:not(.runs)`), 'height: 26px; line-height: 26px;');
  assert.equal(rule(CSS, `${btn}:not(.runs):not(.filtered):not(:hover)`), 'background: transparent;');
  assert.equal(rule(CSS, `${btn}.runs`), 'height: 20px; line-height: 20px;');
  assert.equal(rule(CSS, `${btn}:focus-visible`), 'outline-offset: 1px;', 'its focus ring 1px outside it, not 2px inside as the row\'s other buttons');
  assert.ok(at('claude-sub-rows.css') > at('claude-footer-marks.css'), 'after the rule that puts the row\'s focus rings inside');
});

test('a row\'s second line in the agent map stays on one line, cut with an ellipsis', () => {
  assert.equal(rule(CSS, 'body:not([data-agent="Codex"]) :is(.map-tree, .map-tasks) .map-card.map-row > .map-meta:not(.map-nums)'),
    'display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; overflow-wrap: normal;');
  assert.ok(at('claude-sub-rows.css') > at('agent-map-detail.css'));
});

test('on a Claude Code or OpenCode page the filter\'s button has no margin of its own, parted from its neighbours by the row\'s gap', () => {
  assert.equal(rule(CSS, 'body:not([data-agent="Codex"]) #tools #subBtn'), 'margin: 0;');
  assert.match(flat(read('chat.css')), /\.pill \{[^}]*margin: 0 2px;/, 'the pill rule every page shares still gives a Codex page its margin');
});

test('a subagent\'s or a task\'s row in a Claude Code or OpenCode agent map is two lines: the title and its time, then the second line and the tokens', () => {
  const row = 'body:not([data-agent="Codex"]) :is(.map-tree, .map-tasks) .map-card.map-row';
  assert.equal(rule(CSS, row), 'display: flex; flex-flow: row wrap; align-items: baseline; column-gap: 10px; row-gap: 0;');
  assert.equal(rule(CSS, `${row}::after`), 'content: ""; order: 1; width: 100%;', 'a break between the first line and the second');
  assert.equal(rule(CSS, `${row} > .map-line`), 'flex: 1 1 0; min-width: 0;', 'the title takes the room its time leaves');
  assert.equal(rule(CSS, `${row} > .map-meta.map-nums`), 'display: contents;', 'the time and the tokens each on its own line');
  assert.match(flat(CSS), /\} body:not\(\[data-agent="Codex"\]\) :is\(\.map-tree, \.map-tasks\) \.map-card\.map-row > \.map-meta:not\(\.map-nums\) \{ order: 2; flex: 1 1 0; min-width: 0; \}/,
    'the second line taking the room the tokens leave, however long its words');
  assert.equal(rule(CSS, `${row} > .map-nums > .map-part:not(:first-child)`), 'order: 2; flex: none;',
    'the tokens after the second line, at the right');
  /* The row's grid, which a Codex page keeps, is in agent-map-detail.css, loaded before this file. */
  assert.match(flat(read('agent-map-detail.css')), /\.map-card\.map-row \{ display: grid;/);
  assert.ok(at('claude-sub-rows.css') > at('agent-map-detail.css'));
});

test('in the agent map a card that runs has the tree\'s green, and the conversation\'s own ring is 3px wide', () => {
  assert.equal(rule(MAP, 'body[data-agent="Claude Code"] .map-dialog .map-card .map-dot.dot-working'), 'background: var(--map-working-mark);');
  assert.match(flat(MAP), /--map-working-mark: #22c55e;/);
  assert.match(rule(MAP, 'body:not([data-agent="Codex"]) .map-main .map-dot.dot-background, body:not([data-agent="Codex"]) .map-top > .map-dot.dot-background'),
    /border: 0;.*box-shadow: inset 0 0 0 calc\(3px \/ 1\.71429\) #22c55e;.*scale: 1\.71429;/, 'a shadow, because unlike a border it is not rounded to whole pixels before the scale');
  /* chat.css's rule for every agent's page keeps var(--ok): OpenCode's and Codex's pages have green marks of their
     own. */
  assert.match(flat(read('chat.css')), /\.map-dot\.dot-working \{ background: var\(--ok\); \}/);
});
