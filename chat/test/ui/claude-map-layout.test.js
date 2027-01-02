// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Agent map of a Claude Code or OpenCode conversation as the Claude Code panel's new look lays it out
 * (media/chat.js meItem, mapTree, meDetail, plainHead; media/agent-map-detail.css): under the title a line saying how
 * many subagents there are, or that agents and tasks show here while there is none and no background task; this
 * conversation's row with no section heading over it, "This session" without a title, its dot, a semibold title and a
 * chevron, its second line "Main agent", the model and the context in use, "0 tokens in context" before the first
 * reply; its subagents' rows under it; the background tasks under "N background tasks"; a click on this conversation's
 * row shows its details. The dialog stands near the top of the page, 520px wide. A Codex conversation keeps a map of
 * its own, its row "This conversation" without a title. The page's functions are taken as they are and run here on a
 * small stand-in for the document's elements.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

const KIT = require('../../media/kit.js');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = chatText.script();
const CSS = fs.readFileSync(path.join(MEDIA, 'agent-map-detail.css'), 'utf8');
const LOOK = fs.readFileSync(path.join(MEDIA, 'claude-look.css'), 'utf8');

/* The text of the page from `from` to the end of the block it opens (its closing brace at the same indent). */
function block(from) {
  const at = PAGE.indexOf(from);
  assert.ok(at >= 0, `chat.js has ${from}`);
  const end = PAGE.indexOf('\n  }\n', at);
  assert.ok(end > at, `the end of ${from}`);
  return PAGE.slice(at, end + 4);
}
/* The page's line or lines that `re` matches. */
function line(re, what) {
  const m = re.exec(PAGE);
  assert.ok(m, `chat.js has ${what}`);
  return m[0];
}
const SOURCE = () => [
  line(/\n {2}const ME_STATE = [^\n]+\n/, 'ME_STATE'),
  line(/\n {2}const ME_NAME = [^\n]+\n/, 'ME_NAME'),
  line(/\n {2}const ME_KEY = [^\n]+\n/, 'ME_KEY'),
  line(/\n {2}const MAP_EMPTY = [^\n]+\n/, 'MAP_EMPTY'),
  line(/\n {2}const ME_COUNTS = [\s\S]*?\]\]\);\n/, 'ME_COUNTS'),
  line(/\n {2}const SUBS_LABEL = [^\n]+\n/, 'SUBS_LABEL'),
  line(/\n {2}const listOf = [^\n]+\n/, 'listOf'),
  line(/\n {2}const meTokens = [^\n]+\n/, 'meTokens'),
  line(/\n {2}const meDot = [^\n]+\n/, 'meDot'),
  line(/\n {2}const subState = \(e\) => [\s\S]*?'working'\);\n/, 'subState'),
  block('  function metaParts(meta, parts) {'),
  block('  function mapCard(kind, dot, title, meta, note, tag) {'),
  block('  function mapSection(cls, label, count, note, items, cmd) {'),
  block('  function meItem(m) {'),
  block('  function meDetail(m) {'),
  block('  function mapTree(m, subs) {'),
  block('  function plainHead(s, words) {'),
].join('\n');

/* ---------- a stand-in for the document's elements: what these functions use of them ---------- */
class Text {
  constructor(t) { this.data = String(t); }
  get textContent() { return this.data; }
}
class Elem {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.className = ''; this.childNodes = []; this.dataset = {}; this.attributes = {}; this.title = ''; }
  get children() { return this.childNodes.filter((n) => n instanceof Elem); }
  get classList() {
    const e = this;
    const now = () => e.className.split(/\s+/).filter(Boolean);
    return { add: (...c) => { e.className = [...new Set([...now(), ...c])].join(' '); }, contains: (c) => now().includes(c) };
  }
  set textContent(t) { this.childNodes = [new Text(t)]; }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  append(...xs) { for (const x of xs) this.childNodes.push(typeof x === 'string' ? new Text(x) : x); }
  replaceChildren(...xs) { this.childNodes = []; this.append(...xs); }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  /* `.a.b` alone, or `:scope > .a.b` for a child. */
  is(sel) { return sel.split('.').filter(Boolean).every((c) => this.classList.contains(c)); }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  querySelectorAll(sel) {
    const own = /^:scope > (.+)$/.exec(sel);
    return own ? this.children.filter((c) => c.is(own[1])) : this.all().filter((c) => c.is(sel));
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
function el(tag, cls, text) {
  const e = new Elem(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/* The page's map functions for a page of agent `agent`, with `head` and a model button naming the model `model`. A
   subagent's card is a stand-in that carries its key; `waits` marks one waiting on a request of its own. */
const listed = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
function page({ agent = 'Claude Code', head = null, model = 'Opus 5.5' } = {}) {
  const ctx = {
    AGENT: agent, LOOK: agent === 'Codex' ? 'codex' : 'panel', KIT, head, el,
    icon: (name) => el('i', `codicon codicon-${name}`),
    hoverOn: (node, text) => { node.title = text || ''; },
    cardTitle: () => '', fillMeta: () => {},
    mapModelName: () => model,
    subItem: (e) => { const c = el('div', 'map-card bg-row bg-subagent map-row'); c.dataset.detail = e.key; return c; },
    subWaiting: (e) => e.waits === true,
    /* A Claude Code page's states (media/claude-map-states.js), as chat.js has them on that page only. */
    MS: agent === 'Claude Code' ? require('../../media/claude-map-states.js') : null,
    entriesOf: (m) => (m ? [...listed(m.subagents), ...listed(m.background), ...listed(m.detached)] : []),
  };
  vm.createContext(ctx);
  vm.runInContext(`${SOURCE()}\nthis.api = { meItem, meDetail, mapTree, plainHead, mapSection, MAP_EMPTY, ME_KEY };`, ctx);
  return ctx.api;
}
/* The words of each part of a card's second line, without the dots between them. */
const partsOf = (meta) => meta.children.map((p) => p.childNodes.filter((n) => !(n instanceof Elem && n.is('map-sep'))).map((n) => n.textContent).join(''));
/* What the page's functions return comes from the context they run in; its arrays are compared as plain data. */
const plain = (x) => JSON.parse(JSON.stringify(x));
const map = (o = {}) => ({ me: { title: '', dot: 'stopped' }, background: [], subagents: [], ...o });

for (const agent of ['Claude Code', 'OpenCode']) {
  test(`${agent}: this conversation's row is "This session" without a title, says Main agent, the model and 0 tokens in context, and opens its details`, () => {
    const P = page({ agent, head: { contextUsed: 0 } });
    const c = P.meItem(map());
    assert.equal(c.querySelector('.map-name').textContent, 'This session', 'the Claude Code panel\'s word for a conversation without a title');
    assert.deepEqual(partsOf(c.querySelector('.map-meta')), ['Main agent', 'Opus 5.5', '0 tokens in context'], 'the context in use also before the first reply');
    assert.ok(c.is('map-main'), 'drawn as the panel\'s main row');
    assert.equal(c.dataset.detail, P.ME_KEY, 'a click shows its details');
    const go = c.querySelector(':scope > .map-go');
    assert.ok(go && go.querySelector('.codicon-chevron-right'), 'a chevron at its right');
    assert.ok(c.querySelector('.map-dot.dot-stopped'), 'its dot, which the sheet draws grey while it is idle');

    const used = page({ agent, head: { contextUsed: 23600 } }).meItem(map({ me: { title: 'Fix the build', dot: 'working' } }));
    assert.equal(used.querySelector('.map-name').textContent, 'Fix the build', 'a conversation with a title by its title');
    assert.deepEqual(partsOf(used.querySelector('.map-meta')), ['Main agent', 'Opus 5.5', '23.6k tokens in context']);
  });

  test(`${agent}: no section heading over this conversation's row; the line under the title counts the subagents, which hang under it`, () => {
    const P = page({ agent, head: { contextUsed: 0 } });
    const alone = P.mapTree(map(), []);
    assert.deepEqual(plain(alone.map((n) => n.className)), ['map-intro', 'map-section map-me map-tree']);
    assert.equal(alone[0].textContent, 'Agents and tasks show here while they run.', 'nothing runs: the Claude Code panel\'s sentence');
    assert.equal(alone[1].querySelector('.map-head'), null, 'no heading "This conversation"');
    assert.equal(alone[1].children.length, 1, 'its row alone');

    const subs = [{ key: 'subagent:a' }, { key: 'subagent:b' }];
    const two = P.mapTree(map({ subagents: subs }), subs);
    assert.equal(two[0].textContent, '2 agents');
    const kids = two[1].querySelector(':scope > .map-children');
    assert.ok(kids && kids.is('map-section') && kids.is('map-agents'), 'the subagents\' rows in a group under this conversation\'s row');
    assert.deepEqual(kids.children.map((k) => [k.className, k.children[0].dataset.detail]), [['map-child', 'subagent:a'], ['map-child', 'subagent:b']]);
    assert.equal(two[1].querySelector('.map-head'), null, 'and no heading for them either');
    assert.equal(P.mapTree(map({ subagents: subs.slice(0, 1) }), subs.slice(0, 1))[0].textContent, '1 agent');

    const busy = P.mapTree(map({ background: [{ key: 'command:1', kind: 'command' }] }), []);
    assert.deepEqual(plain(busy.map((n) => n.className)), ['map-section map-me map-tree'], 'a background task but no subagent: no line, as on the panel');
    /* What the list shows besides the panel's own rows counts as the panel's tasks do: a scheduled prompt that has not
       fired yet, a wake-up, a goal or a scheduled task is listed, so the sentence would say it is not. */
    for (const [k, v] of [['scheduled', [{ key: 'cron:1' }]], ['wakeups', [{ key: 'wake:1' }]], ['schedules', [{ key: 'schedule:a1a1a1a1a1a1', id: 'a1a1a1a1a1a1' }]], ['goal', { text: 'Ship it' }],
      ['detached', [{ key: 'detached:1' }]], ['sessions', [{ key: 'bg:1' }]]]) {
      const listed = P.mapTree(map({ [k]: v }), []);
      assert.deepEqual(plain(listed.map((n) => n.className)), ['map-section map-me map-tree'], `${k} listed but no subagent: no line that says nothing is listed`);
    }
  });

  test(`${agent}: this conversation's details say Idle or Working, the model and the context, and count the subagents by state`, () => {
    const P = page({ agent, head: { contextUsed: 0 } });
    const subs = [{ key: 'a' }, { key: 'b', waits: true }, { key: 'c', waits: true }, { key: 'd', ended: true, status: 'done' },
      { key: 'e', ended: true, status: 'failed' }, { key: 'f', ended: true, status: 'stopped' }, { key: 'g', parked: true }];
    const box = P.meDetail(map({ subagents: subs }));
    assert.ok(box.is('map-sub') && box.is('map-me-detail'));
    const [facts, counts, ...lines] = box.children;
    assert.deepEqual(partsOf(facts), ['Idle', 'Opus 5.5', '0 tokens in context']);
    assert.equal(counts.textContent, '7 agents');
    assert.deepEqual(lines.map((l) => [l.dataset.status, l.textContent, l.children[0].className]), [
      ['working', '1 working', 'map-dot dot-working'], ['waiting', '2 need input', 'map-dot dot-waiting'], ['parked', '1 waiting', 'map-dot dot-working'],
      ['finished', '1 finished', 'map-dot dot-idle'], ['failed', '1 failed', 'map-dot dot-failed'], ['stopped', '1 stopped', 'map-dot dot-idle']]);
    const one = P.meDetail(map({ me: { title: 'T', dot: 'working' }, subagents: [{ key: 'b', waits: true }] }));
    assert.equal(partsOf(one.children[0])[0], 'Working', 'while its turn runs');
    assert.equal(one.children[2].textContent, '1 needs input');
    assert.equal(P.meDetail(map()).children.length, 1, 'no subagent: no count');
  });
}

test("the background tasks of a Claude Code conversation go under the panel's line, \"N background tasks\", which keeps the heading's hover text", () => {
  const P = page();
  const s = P.plainHead(P.mapSection('map-work', 'Background tasks', 2, 'What they are.', [el('div', 'map-item'), el('div', 'map-item')]), '2 background tasks');
  assert.ok(s.is('map-tasks') && s.is('map-work'));
  const hd = s.querySelector(':scope > .map-head');
  assert.deepEqual([hd.className, hd.textContent, hd.title], ['map-head map-plain', '2 background tasks', 'What they are.']);
  assert.match(PAGE, /plainHead\(mapSection\('map-work', 'Background tasks', tasks\.length, TASKS_NOTE, tasks\.map\(workItem\)\), `\$\{tasks\.length\} background \$\{tasks\.length === 1 \? 'task' : 'tasks'\}`\)/);
});

test('a Codex conversation keeps a map of its own: its row under its heading, no Main agent, no token count before its first reply, no chevron', () => {
  const P = page({ agent: 'Codex', head: { contextUsed: 0, model: { short: 'gpt-5.5' } } });
  const c = P.meItem(map());
  assert.equal(c.querySelector('.map-name').textContent, 'This conversation', 'the name for a conversation without a title');
  assert.deepEqual(partsOf(c.querySelector('.map-meta')), ['gpt-5.5']);
  assert.equal(c.querySelector('.map-go'), null);
  assert.equal(c.dataset.detail, undefined);
  assert.match(PAGE, /if \(LOOK === 'codex'\) \{\n\s+body\.append\(mapSection\('map-me', 'This conversation', null, '', \[meItem\(m\)\]\)\);\n\s+if \(subs\.length\) body\.append\(mapSection\('map-agents', SUBS_LABEL, subs\.length, SUBS_NOTE, subs\.map\(subItem\)\)\);\n\s+\} else body\.append\(\.\.\.mapTree\(m, subs\)\);/);
  assert.match(PAGE, /if \(LOOK === 'panel' && mapDetail === ME_KEY\) \{[\s\S]{0,700}?body\.append\(meDetail\(m\)\);/, 'only the other two pages show this conversation\'s details');
});

/* The declarations of the rule in agent-map-detail.css whose selector is `sel` exactly, by property; `indent` for one
   inside an at-rule. */
function rule(sel, indent = '') {
  const at = CSS.indexOf(`\n${indent}${sel} {\n`);
  assert.ok(at >= 0, `a rule ${sel} in agent-map-detail.css`);
  const body = CSS.slice(CSS.indexOf('{', at) + 1, CSS.indexOf('}', at));
  return Object.fromEntries(body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]));
}
const NOT_CODEX = 'body[data-look="panel"]';
const HC = 'body.vscode-high-contrast[data-look="panel"]';
const SMALL = 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)';

test("the dialog near the top of the page, 520px wide, its title in 15px, as the panel's new look has its Agent map", () => {
  assert.deepEqual(rule(`${NOT_CODEX} #background > .bg-list`), { '--map-top': '8px', 'align-items': 'flex-start' });
  assert.ok(CSS.includes(`@media (min-height: 600px) {\n  ${NOT_CODEX} #background > .bg-list {\n    --map-top: 43px;\n  }\n}`), '43px under the top in a view at least 600px high');
  assert.deepEqual(rule(`${NOT_CODEX} .map-dialog`), { width: 'min(520px, calc(100vw - 32px))', 'min-width': '0',
    'max-height': 'calc(100vh - var(--map-top) - 8px)', margin: 'var(--map-top) 16px 8px', 'line-height': '1.5',
    'border-color': 'var(--at-float-border)', 'background-color': 'var(--at-raised)', 'box-shadow': 'var(--at-float-shadow)' });
  assert.deepEqual(rule(`${HC} .map-dialog`), { width: 'min(528px, calc(100vw - 32px))' }, 'in a high contrast theme the rows stay in line with the words');
  assert.equal(rule(`${NOT_CODEX} .map-top > .map-title`)['font-size'], 'calc(var(--vscode-chat-font-size, 13px) + 2px)');
  assert.equal(rule(`${NOT_CODEX} .map-body`)['scrollbar-color'], 'auto', 'its own 8px scroll bar lane, which a scroll bar colour would turn off');
});

test("the line under the title and the rows' second lines are in the dialog's quiet ink at 12/13 of the chat's size; this conversation's title semibold", () => {
  assert.deepEqual([rule(`${NOT_CODEX} .map-intro`).color, rule(`${NOT_CODEX} .map-intro`)['font-size'], rule(`${NOT_CODEX} .map-intro`)['margin-bottom']],
    ['var(--cc-dialog-quiet)', SMALL, '10px']);
  assert.deepEqual(rule(`${NOT_CODEX} :is(.map-tree, .map-tasks) .map-card > .map-meta`), { color: 'var(--cc-dialog-quiet)', 'font-size': SMALL });
  assert.deepEqual(rule(`${NOT_CODEX} .map-main .map-name`), { 'font-weight': '600' });
  assert.deepEqual(rule(`${NOT_CODEX} :is(.map-tree, .map-tasks) .map-row .map-name`), { 'font-weight': '500' });
  assert.equal(rule(`${NOT_CODEX} .map-main .map-dot.dot-stopped,\n${NOT_CODEX} .map-top > .map-dot.dot-stopped`).background, 'var(--cc-dialog-quiet)', 'a grey dot while it is idle');
  assert.deepEqual([rule(`${NOT_CODEX} .map-main > .map-go`).position, rule(`${NOT_CODEX} .map-main > .map-go`).right], ['absolute', '7px']);
  assert.equal(rule(`${NOT_CODEX} .map-tasks > .map-head.map-plain`).color, 'var(--cc-dialog-quiet)');
  assert.match(LOOK, /body\[data-look="panel"\] \{[\s\S]*?--cc-dialog-quiet: /, 'claude-look.css gives the quiet ink to both pages');
});

test("on an OpenCode page, the background tasks under Work left running line up with this conversation's row", () => {
  /* The page draws them as rows (taskRow) in a section of its own with its heading, which the Claude Code page's line
     (plainHead, map-tasks) does not replace. */
  assert.match(PAGE, /if \(e\.kind === 'command' && MX && LOOK === 'panel'\) return taskRow\(e, title, notes\);/);
  assert.match(PAGE, /if \(work\.length\) body\.append\(mapSection\('map-work', 'Work left running', work\.length, WORK_NOTE, work\.map\(workItem\)\)\);/);
  const ITEM = '.map-work:not(.map-tasks) > .map-item:has(> .map-card.map-row)';
  assert.deepEqual(rule(`${NOT_CODEX} ${ITEM}`), { 'align-self': 'stretch', 'align-items': 'stretch', 'max-width': 'none', margin: '0 -8px' });
  assert.deepEqual(rule(`${NOT_CODEX} .map-work:not(.map-tasks) > .map-item > .map-card.map-row`), { width: 'auto', 'max-width': 'none' },
    'not the 440px of a row elsewhere, which would end its chevron 46px short of this conversation\'s');
  assert.deepEqual(rule(`${HC} ${ITEM}`), { margin: '0' }, 'in line with the words in a high contrast theme');
  /* Both ends against this conversation's row, from the dialog's inside W wide: its row runs from -8 to W (the tree
     8px out to the left, no room of its own); a section keeps 8px of room at its right (chat.css), which the rows' -8px
     at both sides take back. In a high contrast theme the tree is in line with the words and the background tasks end
     8px short of its right, as a Claude Code page's do. */
  const CHAT = chatText.style();
  const section = /\n\.map-section \{[^}]*?padding: ([^;]+);/.exec(CHAT);
  assert.ok(section, 'chat.css gives a section its room');
  const [, right, , left] = section[1].split(/\s+/).map((v) => parseFloat(v));
  assert.deepEqual([left, right], [0, 8]);
  const tree = rule(`${NOT_CODEX} .map-section.map-tree`);
  assert.deepEqual([tree['margin-left'], tree.padding], ['-8px', '0']);
  const W = 486;
  const me = [-8, W];
  const rowAt = (m) => [left + m, W - right - m];
  assert.deepEqual(rowAt(-8), me, 'the same ends as this conversation\'s row');
  const tasks = rule(`${HC} .map-section.map-tasks`);
  assert.deepEqual(rowAt(0), [0, W - parseFloat(tasks['margin-right'])], 'in a high contrast theme, the ends of a Claude Code page\'s background tasks');
});

/* The selectors of a selector list, split at its commas outside parentheses. */
function selectorsOf(list) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === '(') depth++;
    else if (list[i] === ')') depth--;
    else if (list[i] === ',' && !depth) { out.push(list.slice(from, i)); from = i + 1; }
  }
  out.push(list.slice(from));
  return out.map((s) => s.trim()).filter(Boolean);
}

test('every rule of that part of the sheet leaves a Codex page alone', () => {
  const part = CSS.slice(CSS.indexOf('/* ---------- a Claude Code or OpenCode conversation\'s map'));
  const selectors = [...part.matchAll(/^([^\s@/}][^{]*)\{$/gm)].flatMap((m) => selectorsOf(m[1]));
  assert.ok(selectors.length > 30, 'the rules are found');
  const CLAUDE = /^body(\.vscode-high-contrast(-light)?)?\[data-agent="(Claude Code|OpenCode)"\](:not\(\.vscode-high-contrast\))? /;
  assert.deepEqual(selectors.filter((s) => !s.startsWith(NOT_CODEX) && !s.startsWith(HC) && !s.startsWith('body:not(.vscode-high-contrast)[data-look="panel"]')
    && !CLAUDE.test(s)), []);
});
