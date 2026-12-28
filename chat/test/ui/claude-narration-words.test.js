// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A thought the model wrote as narration, its words to the user between its steps (Claude Code's engine marks its
 * reasoning event `narration`, src/engines/claude/mapper.js thoughtMarkOf), drawn as the Claude Code panel's new look
 * draws one: as the model's words, not as a thinking row.
 *
 *   - its row is a reply's row: the time line over its words and, after them in the quiet ink, " · summary", with no
 *     Thinking, no caret, no fold and no Copy or Bookmark, which the panel puts only under a message with text; a
 *     thought without the mark, or a narration with no words, is drawn as before;
 *   - a thought whose words streamed into a thinking row and that is marked once its block is whole is drawn again in
 *     its place as the model's words: one row, not two;
 *   - Copy and the list of bookmarks leave it out, as the panel's take only a message's text; the export writes it as
 *     the model's words, as the program calls such a block the agent's words;
 *   - with it as the turn's last row, Focus view's fold before it no longer says the model is thinking;
 *   - it is a step of its turn, as the panel's row of it is: a dot on the turn's line in the middle of its words' first
 *     line, under its time line, its words where a call's are, and the line joining it to the steps before and after
 *     it, calls and Focus view's folded rows; a reply's words stay off the line, before a call too.
 *
 * The page's rows are cut out of media/chat.js and run over a stand-in log. Ids and words are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const CE = require('../../media/claude-export.js');
const BP = require('../../media/bookmarks-panel.js');
const { copyPick } = require('../../src/host/transcript.js');
const { fakeEl, el } = require('./codex-fake-page');
const { logRows } = require('./log-rows');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const M = require('../../../src/engines/claude/mapper.js');
const vmod = require('../../src/ui/view-model.js');
const TURN = require('../../../test/vscode/chat/helper/stand-in-turns/claude-narration-words.js');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const PROSE = fs.readFileSync(path.join(ROOT, 'media', 'claude-reply-prose.css'), 'utf8');
const STYLE = chatText.style();
const TAIL = fs.readFileSync(path.join(ROOT, 'media', 'claude-reply-tail.css'), 'utf8');

function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + 1);
  assert.ok(a >= 0 && b > a, `chat.js has the part from ${JSON.stringify(from.trim().slice(0, 60))}`);
  return PAGE.slice(a, b);
}
/* The page's narrationSaid and NARRATION_HINT, which the page part of media/chat.js defines among its first constants. */
const HELPERS = () => slice('\n  const narrationSaid = ', '\n  /* The messages sent while a turn runs wait at the end of the log');
const said = () => new Function('P', `${HELPERS()}\nreturn { narrationSaid, NARRATION_HINT };`)(P);

/* The stand-in page's document, and an element of it, with the DOM calls the rows' code makes beyond codex-fake-page's. */
const doc = { createElement: (tag) => node(tag), createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; },
  createElementNS: (ns, tag) => node(tag) };
function node(tag = 'div', cls = '', text) {
  const e = fakeEl(tag);
  e.ownerDocument = doc;
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  e.appendChild = (k) => { e.append(k); return k; };
  e.insertBefore = (k, ref) => {
    if (!ref) return e.appendChild(k);
    if (k.parent) k.remove();
    k.parent = e;
    e.children.splice(e.children.indexOf(ref), 0, k);
    return k;
  };
  Object.defineProperty(e, 'nextSibling', { get() { return e.nextElementSibling; } });
  return e;
}
const all = (n, out = []) => { for (const c of n.children || []) { out.push(c); all(c, out); } return out; };
const has = (n, cls) => String(n.className || '').split(/\s+/).includes(cls);

/*
 * The page's rows of a Claude Code page, from create and fill to upsert and redrawRow, with a thinking row's own parts
 * (paintThought, followThoughts, thoughtModelInto) and a row's time line (metaRow, callFiguresInto). `head.status` says
 * whether the turn runs; `rendered` has the rows whose words were put to be drawn, `acts` those given Copy and Bookmark.
 */
function page() {
  const code = [
    /\n {2}let headComing = null;\n[^]*?\n {2}const streaming = [^\n]*\n/.exec(PAGE)[0],
    HELPERS(),
    slice('\n  const thinking = new Set();', '\n  /* Entries whose last, still open code block was drawn plain'),
    slice('\n  function metaRow(cls, stamped) {', '\n  /* The time each turn\'s message was sent'),
    slice('\n  function callFiguresInto(entry, item) {', '\n  /* The tag on a request or tool'),
    /* The narration's own row, which a page without it does not have: its rows are then drawn as the page drew them. */
    PAGE.includes('\n  function createNarration(entry) {') ? slice('\n  function createNarration(entry) {', '\n  function create(item) {') : '',
    slice('\n  function create(item) {', '\n  /* ---------- Run in background on a call\'s card ---------- */'),
    slice('\n  function fill(entry, item) {', '\n  /* Shows Rewind and Fork from here on a user message'),
    slice('\n  function upsert(item) {', '\n  /* ---------- links to other conversations ---------- */'),
  ].join('\n');
  const log = node('div', 'log');
  log.root = true;
  const head = { status: 'idle' };
  const rendered = [];
  const acts = [];
  const errors = [];
  const document = { ...doc, body: node('body') };
  document.body.root = true;
  const env = {
    P, AGENT: 'Claude Code', LOOK: 'panel', NEW_LOOK: true, head, log, document, SVG_NS: 'http://www.w3.org/2000/svg',
    nodes: new Map(), ordered: [], userEntries: [], turnLast: new Map(), toRender: new Set(), plainOpen: new Set(), resetting: false,
    entriesDrawn: 0, staged: node('div'), cardRows: new WeakMap(), statusEl: node('div', 'status'), queuedEl: node('div', 'queued'),
    el: (tag, cls, text) => node(tag, cls, text), icon: (n) => node('span', `codicon codicon-${n}`),
    api: { postMessage() {} }, console: { error: (e) => errors.push(e) }, keepQueuedLast() {}, packSoon() {}, markLines() {},
    hostNow: () => 0, partsOff: () => [], put: (n, t) => { if (n.textContent !== t) n.textContent = t; },
    stampIn: (target, item) => { target.textContent = `at ${item.at}`; }, stamp: (ms) => `${ms}`,
    replyActions: (e) => acts.push(e.item.id), paintRun() {}, pace: { schedule: (e) => rendered.push(e.item.id) },
    scheduleRender: (e) => rendered.push(e.item.id),
    /* The page's textGrew with no turn being written (head idle): the row takes all its text and is drawn. */
    textGrew: (e) => { e.text = e.full; rendered.push(e.item.id); }, CT: null, RO: null, CM: null, C: { subagentShare: () => '' },
    markSubOut() {}, markFocusOut() {}, view: { focus: false }, scheduleSide() {}, schedulePin() {}, refillChildCalls() {},
    pageHookOf: (given) => pageHook({ AGENT: 'Claude Code', ...given }),
  };
  const names = Object.keys(env);
  /* The hooks of a Claude Code page's part (claude-chat.js), with the page's own functions they call. */
  const rows = new Function(...names, `const hook = pageHookOf({ el, put, P, api, callFiguresInto, replyActions });\n${code}\nreturn { upsert, thinking };`)(...names.map((k) => env[k]));
  const row = (id) => log.children.find((c) => c.dataset.id === id);
  return { ...env, upsert: rows.upsert, thinking: rows.thinking, rendered, acts, errors, row, ids: () => log.children.map((c) => c.dataset.id) };
}

/* Whether `r` is drawn as the model's words: a reply's row with its time line, its words and the hint after them. */
function saysWords(r) {
  assert.equal(r.tagName, 'DIV', 'not a details element');
  assert.ok(['msg', 'reply', 'tl', 'narration'].every((c) => has(r, c)), r.className);
  assert.deepEqual(r.children.map((c) => c.className), ['meta', 'md', 'narration-hint'], 'the time line, then the words, then the hint');
  assert.equal(r.children[2].textContent, '\u00a0\u00b7\u00a0summary');
  for (const n of all(r)) {
    assert.ok(n.tagName !== 'SUMMARY' && !has(n, 'label') && !has(n, 'thought-caret') && !has(n, 'reply-acts'), `no ${n.tagName}.${n.className} in it`);
  }
}

test('a thought the model wrote as narration, with words, is one the page draws as its words; no other thought is', () => {
  const { narrationSaid, NARRATION_HINT } = said();
  assert.equal(narrationSaid({ kind: 'reasoning', text: 'I will run the tests next.', narration: true }), true);
  assert.equal(narrationSaid({ kind: 'reasoning', text: 'Weighing the two caps.' }), false, 'a thought without the mark');
  assert.equal(narrationSaid({ kind: 'reasoning', text: '  ', narration: true }), false, 'a narration with no words, as the panel needs words');
  assert.equal(narrationSaid({ kind: 'text', text: 'They pass.', narration: true }), false);
  assert.equal(narrationSaid(null), false);
  assert.equal(NARRATION_HINT, 'summary');
});

test("drawn, a narration is a row of the model's words: its time line over them and \u201c\u00b7 summary\u201d after them, nothing of a thinking row's, no Copy or Bookmark", () => {
  const pg = page();
  pg.upsert({ id: 'k1', kind: 'reasoning', turn: 't1', at: 1000, text: 'I will run the tests next.', narration: true, rowModel: 'Opus 5.5' });
  pg.upsert({ id: 'k2', kind: 'reasoning', turn: 't1', at: 2000, text: 'Weighing the two caps.', rowModel: 'Opus 5.5' });
  pg.upsert({ id: 'k3', kind: 'reasoning', turn: 't1', at: 3000, text: '', narration: true, durationMs: 4000 });
  assert.deepEqual(pg.errors, []);
  const r = pg.row('k1');
  saysWords(r);
  assert.match(r.children[0].textContent, /^at 1000.*Opus 5\.5/, "the time line carries the model, as a reply's does");
  assert.deepEqual(pg.rendered.filter((id) => id === 'k1'), ['k1'], 'its words are drawn');
  assert.deepEqual(pg.acts, [], 'no Copy and no Bookmark under it');
  assert.match(PAGE, /const said = \(c\) => \(c\.contains\('msg'\) && c\.contains\('reply'\) && !c\.contains\('narration'\)\) \|\| c\.contains\('said-note'\);/,
    'nor the room of their row as the last reply of its turn (markLines)');
  for (const id of ['k2', 'k3']) {
    const t = pg.row(id);
    assert.equal(t.tagName, 'DETAILS', `${id} is a thinking row`);
    assert.ok(has(t, 'reasoning') && t.children[0].tagName === 'SUMMARY' && all(t).some((n) => has(n, 'label')), id);
  }
});

test('a thought whose words streamed into a thinking row, marked once its block is whole, is drawn again in its place as the model\'s words: one row', () => {
  const pg = page();
  pg.head.status = 'running';
  pg.upsert({ id: 'k0', kind: 'reasoning', turn: 't1', at: 1000, text: 'Weighing the two caps.' });
  pg.upsert({ id: 'k1', kind: 'reasoning', turn: 't1', at: 2000, text: 'Now I run' });
  assert.equal(pg.row('k1').tagName, 'DETAILS', 'while its words stream it is a thinking row');
  const was = pg.nodes.get('k1');
  pg.upsert({ id: 'k1', kind: 'reasoning', turn: 't1', at: 2000, text: 'Now I run the tests.', narration: true });
  assert.deepEqual(pg.errors, []);
  assert.deepEqual(pg.ids(), ['k0', 'k1'], 'one row for it, in its place');
  saysWords(pg.row('k1'));
  assert.notEqual(pg.nodes.get('k1'), was, 'drawn anew');
  assert.equal(pg.nodes.get('k1').el, pg.row('k1'));
  assert.deepEqual(pg.ordered.map((e) => e.item.id), ['k0', 'k1']);
  assert.equal(pg.turnLast.get('t1'), pg.nodes.get('k1'), 'the last row of its turn');
  assert.ok(![...pg.thinking].some((e) => e.item && e.item.id === 'k1'), 'no longer a thought still coming in');

  /* Marked with rows after it, it keeps its place and leaves the turn's last row as it was. */
  const pg2 = page();
  pg2.upsert({ id: 'k0', kind: 'reasoning', turn: 't1', at: 1000, text: 'Weighing.' });
  pg2.upsert({ id: 'k1', kind: 'reasoning', turn: 't1', at: 2000, text: 'Now I run the tests.' });
  pg2.upsert({ id: 'k2', kind: 'reasoning', turn: 't1', at: 3000, text: 'Then the lint.' });
  pg2.upsert({ id: 'k1', kind: 'reasoning', turn: 't1', at: 2000, text: 'Now I run the tests.', narration: true });
  assert.deepEqual(pg2.ids(), ['k0', 'k1', 'k2']);
  saysWords(pg2.row('k1'));
  assert.deepEqual(pg2.ordered.map((e) => e.item.id), ['k0', 'k1', 'k2']);
  assert.equal(pg2.turnLast.get('t1'), pg2.nodes.get('k2'));
});

test('the export writes a narration as the model\'s words; a thought that says how long it took stays its one line', () => {
  const said = 'I will read the client first.';
  const items = [
    { id: 'u1', kind: 'user', turn: 't1', text: 'Check the retries.', at: 0 },
    { id: 'k1', kind: 'reasoning', turn: 't1', text: said, narration: true, durationMs: 1500, at: 1 },
    { id: 'k2', kind: 'reasoning', turn: 't1', text: '', durationMs: 2400, at: 2 },
    { id: 'x1', kind: 'text', turn: 't1', text: 'It retries once.', at: 3 },
  ];
  const words = CE.exportText([{ id: 'x0', kind: 'text', turn: 't1', text: said, at: 1 }]).trim();
  const out = CE.exportText(items);
  assert.ok(out.includes(`\n\n${words}\n\n`), out);
  assert.ok(out.includes('Thought for 2s (ctrl+o to expand)'), 'the other thought');
  assert.equal(out.match(/Thought for/g).length, 1, out);
});

test('Copy and the list of bookmarks leave a narration out, as the panel takes only a message\'s text', () => {
  const items = [
    { id: 'k1', kind: 'reasoning', turn: 't1', text: 'I will read the client first.', narration: true, at: 1 },
    { id: 'x1', kind: 'text', turn: 't1', text: 'It retries once.', at: 2 },
  ];
  assert.equal(copyPick(items, '', { perMessage: true }).text, 'It retries once.');
  assert.equal(copyPick(items, '2', { perMessage: true }).notice, 'Only 1 assistant message available to copy');
  assert.equal(copyPick(items.slice(0, 1), '', { perMessage: true }).notice, 'No assistant message to copy');
  assert.deepEqual(BP.rowsOf(items, ['k1', 'x1']).map((r) => r.id), ['x1']);
});

test("with a narration as the turn's last row, Focus view's fold before it no longer says the model is thinking", () => {
  const code = slice('\n  function focusThinkingTurn() {', '\n  /* The rows of the calls whose command or agent still runs');
  const { narrationSaid } = said();
  const turn = (rows, head) => new Function('P', 'narrationSaid', 'head', 'ordered', `${code}\nreturn focusThinkingTurn();`)(P, narrationSaid, head, rows.map((item) => ({ item })));
  const running = { status: 'running', thinkingTokens: null };
  assert.equal(turn([{ kind: 'reasoning', turn: 't1', text: 'Now I run the tests.', narration: true }], running), null);
  assert.equal(turn([{ kind: 'reasoning', turn: 't1', text: 'Weighing.' }], running), 't1', 'a thought still is');
  assert.equal(turn([{ kind: 'reasoning', turn: 't1', text: 'Now I run the tests.', narration: true }], { ...running, thinkingTokens: 40 }), 't1',
    'and so is a thought Claude Code counts the tokens of');
});

test("a narration's words take the reply's prose, on a line with the hint after their last paragraph, the hint in the quiet ink at the panel's secondary size", () => {
  const rule = (sel) => {
    const at = PROSE.indexOf(`\nbody[data-look="panel"] ${sel} {`);
    assert.ok(at >= 0, `claude-reply-prose.css has ${sel}`);
    return PROSE.slice(at, PROSE.indexOf('}', at));
  };
  assert.match(rule('.msg.reply.narration > .md'), /display: inline;/);
  assert.match(rule('.msg.reply.narration > .md > p:last-child'), /display: inline;/);
  assert.match(rule('.msg.reply.narration > .md > p:last-child:not(:first-child)::before'), /content: "";[\s\S]*display: block;[\s\S]*height: \.65em;/,
    'the room over that paragraph, which its margin no longer keeps');
  assert.match(rule('.msg.reply.narration > .md:has(> :not(p):last-child) + .narration-hint'), /display: block;[\s\S]*margin-top: \.25em;/);
  assert.match(rule('.msg.reply.narration > .md:has(> :not(p):last-child) + .narration-hint > .narration-dot'), /display: none;/);
  const hint = rule('.narration-hint');
  assert.match(hint, /color: var\(--cc-quiet, var\(--vscode-descriptionForeground\)\);/);
  assert.match(hint, /font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);/);
  assert.match(hint, /user-select: none;/);
});

test("the window step's turn of the stand-in program gives a thought, then a narration its words streamed into, marked once whole", async () => {
  const out = [];
  let n = 0;
  const S = 'a1a1a1a1-2222-4333-8444-955555555555';
  const base = () => ({ session_id: S, uuid: `u-${++n}` });
  const usage = { input_tokens: 3, output_tokens: 9 };
  const ctx = {
    id: (p) => `${p}_${++n}`, out: (r) => out.push(r), keep() {}, base, usage, model: 'claude-x', cwd: '/w',
    answer(blocks, stop) {
      const id = `msg_${++n}`;
      for (const b of blocks) out.push({ type: 'assistant', message: { model: 'claude-x', id, type: 'message', role: 'assistant', content: [b], stop_reason: stop, usage }, parent_tool_use_id: null, ...base() });
    },
    result(toolId, content, toolUseResult) {
      out.push({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content, is_error: false }] }, parent_tool_use_id: null, ...base(), tool_use_result: toolUseResult });
    },
    end(text, extra = {}) { out.push({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', total_cost_usd: 0.01, usage, num_turns: 1, result: text, ...base(), ...extra }); },
  };
  await TURN.play(ctx, '[turn:claude-narration-words] Check the retries.');
  const m = M.createMapper({ now: () => 0, jobs: null, durable: () => [] });
  m.feed({ type: 'system', subtype: 'init', session_id: S, model: 'claude-x', permissionMode: 'default', tools: ['Bash'] });
  m.startTurn('t1');
  const evs = out.flatMap((r) => m.feed(r));
  const items = vmod.reduceAll(evs, vmod.reduce(vmod.initialState(), { type: 'ui.agent', engine: 'claude' }), 2).items.filter((it) => it.turn === 't1' && it.kind !== 'figures');
  const { narrationSaid } = said();
  assert.deepEqual(items.map((it) => [it.kind, it.kind === 'reasoning' ? narrationSaid(it) : null]),
    [['reasoning', false], ['tool', null], ['reasoning', true], ['tool', null], ['text', null]]);
  assert.equal(items[2].text, TURN.STEPS.narration);
});

/* markLines run on its own on a Claude Code page over a log of `rows`, the working line and the queue after them, as
   log-end-room.test.js runs it; each row's place on its turn's line (data-steps), '' for none. */
function stepsOf(rows) {
  const from = PAGE.indexOf('  function markLines() {');
  const body = PAGE.slice(from, PAGE.indexOf('\n  }\n', from) + 4);
  const statusEl = el('div', '');
  statusEl.hidden = true;
  const queuedEl = el('div', '');
  const log = el('main', '');
  log.root = true;
  log.append(...rows, statusEl, queuedEl);
  for (const r of log.children) {
    r.hasAttribute = (k) => Object.prototype.hasOwnProperty.call(r.attrs, k);
    r.toggleAttribute = (k, on) => { if (on) r.attrs[k] = ''; else delete r.attrs[k]; return !!on; };
  }
  const document = { body: el('body', '') };
  new Function('document', 'log', 'earlierEl', 'statusEl', 'queuedEl', 'AGENT', 'P', 'cardRows', 'remarkRows', 'LB',
    `const LOOK = 'panel';\n${body}\nreturn markLines;`)(document, log, null, statusEl, queuedEl, 'Claude Code', P, new WeakMap(), () => new Set(), logRows(log))();
  return rows.map((r) => r.dataset.steps || '');
}

test("a narration is a step of its turn, on the line that joins it to the calls and folded rows before and after it; a reply's words stay off the line", () => {
  const user = () => el('div', 'msg user');
  const call = () => el('div', 'tool tl');
  const narration = () => el('div', 'msg reply tl narration');
  const reply = () => el('div', 'msg reply tl');
  const fold = () => el('div', 'focus-line tl');
  assert.deepEqual(stepsOf([user(), call(), narration(), call(), reply()]), ['', 'first', 'mid', 'last', ''], 'between two calls, the reply after them ending the line');
  assert.deepEqual(stepsOf([user(), el('details', 'reasoning tl'), call(), narration(), reply()]), ['', 'first', 'mid', 'last', ''], 'the last step before a reply');
  assert.deepEqual(stepsOf([user(), fold(), narration(), fold(), reply()]), ['', 'first', 'mid', 'last', ''], "between Focus view's folded rows");
  assert.deepEqual(stepsOf([user(), narration(), call()]), ['', 'first', 'last'], 'the first step of its turn');
  assert.deepEqual(stepsOf([user(), reply(), narration(), reply()]), ['', '', '', ''], 'alone between two replies: no line, as a step alone has none');
  const words = reply();
  assert.deepEqual(stepsOf([user(), words, call(), call()]), ['', '', 'first', 'last'], "a reply's words before a call are no step");
  assert.equal(words.classList.contains('remark'), false, 'nor a remark');
});

test("a narration's dot is the panel's resting dot, in the middle of its words' first line under its time line, on the line, its words where a call's are", () => {
  const R = rulesOf(STYLE);
  const N = 'body .msg.reply.tl.narration';
  const px = (v) => [...String(v).matchAll(/(-?[\d.]+)px/g)].reduce((n, m) => n + Number(m[1]), 0);
  const row = of(R, N);
  assert.equal(row['padding-left'], '20px', "its words where a call's are, with the line and the dot in the room at their left");
  /* Where its words start: the reply's room over its time line, the line's height and the room under it
     (claude-reply-tail.css). */
  const T = rulesOf(TAIL);
  const line = of(T, 'body[data-look="panel"] .msg.reply.tl.tl:not(.remark) > .meta');
  const under = px(line.margin.split(' ')[2]);
  assert.equal(px(line.height), 20);
  assert.equal(px(row['--words-top']), px(of(R, 'body .msg.reply.tl').padding.split(' ')[0]) + 20 + under, 'under the time line');
  assert.equal(px(of(R, `body[data-agent="Claude Code"] .msg.user + .msg.reply.tl.narration`)['--words-top']),
    px(of(T, 'body[data-agent="Claude Code"] .msg.user + .msg.reply.tl')['padding-top']) + 20 + under, 'right after your message, whose reply has more room over it');
  assert.equal(row['--words-mid'], '.5lh', "the middle of a line of words, as the panel's --dot-middle");
  assert.equal(of(R, `${N}:has(> .md > h1:first-child)`)['--words-mid'], '.93em', 'of a first heading, as the panel has it');
  assert.equal(of(R, `${N}:has(> .md > h2:first-child)`)['--words-mid'], '.82em');
  const dot = of(R, `${N}::before`);
  assert.equal(dot.display, 'block');
  assert.equal(dot.top, 'calc(var(--words-top) + var(--words-mid) - 3.5px)', 'its 7px dot centred there');
  assert.equal(dot.background, 'color-mix(in srgb, var(--cc-quiet, var(--muted)) var(--rest-ink, 64%), var(--at-bg, transparent))',
    "the panel's resting dot: its quiet ink 64% of the way from the page's ground");
  assert.equal(of(R, 'body.vscode-light .msg.reply.tl.narration::before')['--rest-ink'], '72%', 'in a light theme 72%');
  assert.equal(of(R, 'body.vscode-high-contrast .msg.reply.tl.narration::before')['--rest-ink'], '100%', 'and in a high contrast one the quiet ink itself');
  const rail = of(R, `${N}[data-steps]::after`);
  assert.equal(rail.display, 'block');
  assert.equal(rail['--dot-mid'], 'calc(var(--words-top) + var(--words-mid))', 'the line leaves the room around that dot');
  assert.equal(of(R, `${N}[data-steps="first"]::after`).top, 'calc(var(--dot-mid) + 7px)');
  assert.equal(of(R, `${N}[data-steps="mid"]::after`).top, '0');
  assert.equal(of(R, `${N}[data-steps="last"]::after`).height, 'calc(var(--dot-mid) - 7px)');
  /* Each outweighs the rule it replaces for a reply's row: no dot and no line, the old look's line from a reply's dot. */
  const beats = (mine, theirs) => assert.ok(compare(specificity(mine), specificity(theirs)) > 0, `${mine} over ${theirs}`);
  beats(`${N}::before`, 'body .msg.reply.tl::before');
  beats(`${N}[data-steps]::after`, 'body .msg.reply.tl::after');
  beats(`${N}[data-steps="first"]::after`, '.msg.reply.tl[data-line~="first"]::after');
  beats(`${N}[data-steps="mid"]::after`, '.msg.reply.tl[data-line~="first"]::after');
  beats(`${N}[data-steps="last"]::after`, '.msg.reply.tl[data-line~="last"]::after');
  beats(N, 'body .msg.reply.tl');
  /* Its words, time line and hint keep what they had: none of these rules sets an ink, a type or a size. */
  for (const r of R.filter((x) => x.selector.includes('.narration') && !x.selector.includes('.narration-'))) {
    assert.ok(!Object.keys(r.decl).some((k) => /^(color|font|font-size|font-family|line-height)$/.test(k)), `${r.selector} sets no ink or type`);
  }
});
