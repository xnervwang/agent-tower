// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A background command's title on the agent map of a Claude Code or OpenCode conversation, as the Claude Code panel
 * shows it: the whole description its Bash call was given, on its row (which the sheet cuts to the row's width), in its
 * hover text and over its details, which wrap it to at most three lines. The engine keeps the whole description where
 * the program names the task by the start of it (src/engines/claude/background.js wholeName()), the agent map keeps it
 * (src/host/agent-map.js), and the page (media/chat.js workItem, taskRow) draws it whole. A Codex conversation keeps the
 * Codex card, its title cut to 120 characters. The page's functions are taken as they are and run here on a small
 * stand-in for the document's elements; the ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..', '..');
const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(MEDIA, 'agent-map-detail.css'), 'utf8');
const C = require('../../media/composer.js');
const MX = require('../../media/agent-map-detail.js');
const B = require(path.join(ROOT, 'src', 'engines', 'claude', 'background.js'));
const agentMap = require(path.join(ROOT, 'chat', 'src', 'host', 'agent-map.js'));

const T0 = Date.parse('2026-12-14T10:00:00.000Z');
const SESSION = '5e4d3c2b-1a09-4f8e-9d7c-6b5a49382716';
/* 130 characters: past the 120 the page cut a title to. */
const LONG = 'Sleep for fifteen minutes and then print a marker so that the background task row has a long title that cannot fit on one line';
/* Past the 200 characters the engine kept of a name. */
const LONGER = `${LONG}, then check the marker again after the first one, write what it found to the log, and keep the log open for the next step of the job`;
/* Past what the agent map keeps of one (1000). */
const HUGE = Array.from({ length: 40 }, (_, i) => `step ${i + 1} of the long job runs here`).join(', ');

test('the engine runs a background command under the whole description of its call, past 200 characters too', () => {
  assert.ok(LONG.length > 120 && LONG.length < 200 && LONGER.length > 200 && HUGE.length > 1000, 'the descriptions are as long as the test needs');
  const w = B.createWork({ now: () => T0 });
  const sys = (subtype, fields) => ({ type: 'system', subtype, session_id: SESSION, ...fields });
  const titles = [];
  /* The program names each task by the start of the description, ending in "...", or by the whole of it; the call has
     the whole description. */
  const cases = [['tu1', 'b1', LONG, `${LONG.slice(0, 100)}...`], ['tu2', 'b2', LONGER, `${LONGER.slice(0, 100)}…`], ['tu3', 'b3', LONGER, LONGER],
    ['tu4', 'b4', HUGE, `${HUGE.slice(0, 100)}...`]];
  for (const [toolId, taskId, description, shown] of cases) {
    w.call(toolId, 'Bash', { command: 'sleep 900; echo done', description, run_in_background: true });
    const evs = w.system(sys('task_started', { task_id: taskId, tool_use_id: toolId, description: shown, is_backgrounded: true, task_type: 'local_bash' }));
    titles.push(...evs.filter((e) => e.type === 'background').map((e) => e.title));
  }
  assert.equal(titles.length, 4, 'each runs');
  assert.deepEqual(titles.slice(0, 3), [LONG, LONGER, LONGER], 'under the whole description, whether the program cut it or not');
  assert.equal(titles[3].length, 1000, 'one past what the agent map keeps is kept to that');
  assert.equal(titles[3], `${HUGE.slice(0, 999)}…`);
});

test('the agent map keeps a background command\'s whole title', () => {
  const m = agentMap.mapOf({ title: 'T', activity: 'working', background: [{ kind: 'command', id: 'tu2', title: LONGER, command: 'sleep 900; echo done', since: T0 }] }, null,
    { engine: agentMap.BACKGROUND_STOPS });
  assert.equal(m.background.length, 1);
  assert.equal(m.background[0].command, LONGER, 'the title the dialog shows');
  assert.equal(m.background[0].commandLine, 'sleep 900; echo done');
});

/* ---------- the page ---------- */

/* The text of the page from `from` to the end of the block it opens (its closing brace at the same indent). */
function block(from) {
  const at = PAGE.indexOf(from);
  assert.ok(at >= 0, `chat.js has ${from}`);
  const end = PAGE.indexOf('\n  }\n', at);
  assert.ok(end > at, `the end of ${from}`);
  return PAGE.slice(at, end + 4);
}
function line(re, what) {
  const m = re.exec(PAGE);
  assert.ok(m, `chat.js has ${what}`);
  return m[0];
}
const SOURCE = () => [
  line(/\n {2}const CMD_SHOWN = [^\n]+\n/, 'CMD_SHOWN'),
  line(/\n {2}const CMD_HOVER = [^\n]+\n/, 'CMD_HOVER'),
  line(/\n {2}const MAP_WORDS = [^\n]+\n[^\n]+\n/, 'MAP_WORDS'),
  line(/\n {2}const TASK_WORDS = [^\n]+\n/, 'TASK_WORDS'),
  line(/\n {2}const cutTo = [^\n]+\n/, 'cutTo'),
  block('  function metaParts(meta, parts) {'),
  block('  function cardTitle(c, meta) {'),
  block('  function mapCard(kind, dot, title, meta, note, tag) {'),
  block('  function workItem(e) {'),
  block('  function kindOf(e) {'),
  block('  function asRow(c, meta, nums, first) {'),
  block('  function taskRow(e, title, notes) {'),
  block('  function tickedMeta(parts) {'),
].join('\n');

/* A stand-in for the document's elements: what these functions use of them. */
class Text {
  constructor(t) { this.data = String(t); }
  get textContent() { return this.data; }
}
class Elem {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.className = ''; this.childNodes = []; this.dataset = {}; this.title = ''; }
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
  setAttribute() {}
  is(sel) { return sel.split('.').filter(Boolean).every((c) => this.classList.contains(c)); }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  querySelectorAll(sel) { return this.all().filter((c) => c.is(sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
function el(tag, cls, text) {
  const e = new Elem(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/* The page's workItem() on a page of agent `agent`. */
function page(agent) {
  const ctx = {
    AGENT: agent, LOOK: agent === 'Codex' ? 'codex' : 'panel', C, MX, el,
    icon: (name) => el('i', `codicon codicon-${name}`),
    hoverOn: (node, text) => { node.title = text || ''; },
    hostNow: () => T0 + 65000,
    rowOf: () => '',
    withStop: (c) => c,
    /* A Codex card's second line, which says when it started (timedMeta, fillMeta). */
    timedMeta: () => el('span', 'map-meta'),
  };
  vm.createContext(ctx);
  vm.runInContext(`${SOURCE()}\nthis.api = { workItem };`, ctx);
  return ctx.api;
}
const task = (title) => ({ key: `command:0:tu-${title.length}`, kind: 'command', id: `tu-${title.length}`, pid: 0, command: title, commandLine: 'sleep 900; echo done',
  title: '', startMs: T0, stop: 'engine', outputFile: '/x/tasks/b1.output' });

for (const agent of ['Claude Code', 'OpenCode']) {
  test(`${agent}: a background task's row has its whole description, and so has its hover text`, () => {
    const P = page(agent);
    for (const title of [LONG, LONGER]) {
      const w = P.workItem(task(title));
      const row = w.querySelector('map-card');
      assert.ok(row && row.is('map-row'), 'drawn as a row');
      const name = row.querySelector('map-name');
      assert.equal(name.textContent, title, 'its title whole: the sheet cuts it to the row\'s width');
      assert.equal(name.dataset.full, title);
      assert.equal(row.title.split('\n')[0], title, 'its hover text starts with the whole title');
      assert.ok(!row.title.includes('…'), 'with no cut in it');
      assert.equal(row.dataset.detail, task(title).key, 'a click shows its details');
    }
  });
}

test('Codex: a background terminal keeps the Codex card, its title cut to 120 characters', () => {
  /* withStop() is a stand-in that gives back the card itself. */
  const c = page('Codex').workItem(task(LONG));
  assert.ok(c.is('map-card') && !c.is('map-row'), 'a card, not a row');
  assert.equal(c.querySelector('map-name').textContent, `${LONG.slice(0, 119)}…`);
  assert.equal(c.dataset.detail, undefined, 'no details of its own');
});

test('the details of a background task have its whole title, at most three lines of it wrapped', () => {
  assert.match(PAGE, /el\('h3', 'map-title map-task-title', C\.commandTitle\(String\(task\.command \|\| ''\)\) \|\| kindOf\(task\)\)/, 'its title not cut on the page');
  assert.doesNotMatch(PAGE, /el\('h3', 'map-title[^']*', cutTo\(C\.commandTitle\(String\(task\.command/);
  const sel = 'body:not([data-agent="Codex"]) .map-top > .map-task-title';
  const at = CSS.indexOf(`\n${sel} {\n`);
  assert.ok(at >= 0, `a rule ${sel} in agent-map-detail.css`);
  const body = CSS.slice(CSS.indexOf('{', at) + 1, CSS.indexOf('}', at));
  const decl = Object.fromEntries(body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]));
  assert.deepEqual(decl, { display: '-webkit-box', '-webkit-box-orient': 'vertical', '-webkit-line-clamp': '3', 'line-clamp': '3', overflow: 'hidden', 'overflow-wrap': 'anywhere' },
    'as the panel\'s new look draws a card\'s title: wrapped, a long word broken, three lines at most');
});
