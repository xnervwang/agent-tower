// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The empty page of a Claude Code or OpenCode conversation as the Claude Code panel's new look draws its own
 * (media/claude-empty-page.css, media/recent-ages.js): the wordmark 1.6 times the chat's text size high, 1.9 times it
 * on a page at least 52 times that wide and 480px high, the list under it moving down with it; a row of Recent
 * sessions under the pointer on the primary ink at 14% (11% in a light theme) with its time in that ink, dashed in the
 * focus colour with no fill in a high contrast theme; the rows' times worked out again once a minute, a focused row's
 * name for a screen reader keeping its time. A Codex page keeps chat.css's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-empty-page.css'), 'utf8');
const CHAT_CSS = chatText.style();
const PAGE = chatText.script();
const RecentAges = require('../../media/recent-ages.js');
const { at } = require('./page-order');

/* Every rule of a sheet as [selector, declarations, inside], `inside` the @media prelude around it or ''. */
function rules(css) {
  const out = [];
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /(@media[^{]*)\{((?:[^{}]*\{[^{}]*\})*)\s*\}|([^{}@]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(plain))) {
    if (m[1]) for (const r of rules(m[2])) out.push([r[0], r[1], m[1].trim()]);
    else out.push([m[3].trim().replace(/\s+/g, ' '), m[4], '']);
  }
  return out;
}
const decls = (body) => Object.fromEntries(body.split(';').map((p) => /^\s*([-\w]+)\s*:\s*([\s\S]+?)\s*$/.exec(p)).filter(Boolean).map((m) => [m[1], m[2].replace(/\s+/g, ' ')]));
const RULES = rules(CSS);
const of = (sel, inside = '') => {
  const found = RULES.filter(([s, , w]) => s === sel && w === inside);
  assert.equal(found.length, 1, `one rule for ${sel} ${inside}`);
  return decls(found[0][1]);
};
const NOT_CODEX = 'body[data-look="panel"]';
const F = 'var(--vscode-chat-font-size, 13px)';

test('the sheet loads after chat.css, whose rules for the wordmark and the rows it replaces, and recent-ages.js before chat.js', () => {
  assert.ok(at('claude-empty-page.css') > at('chat.css'), 'after chat.css');
  assert.ok(at('recent-ages.js') >= 0 && at('recent-ages.js') < at('chat.js'), 'window.RecentAges is there when chat.js starts');
  for (const [s] of RULES) assert.ok(s.startsWith('body') && s.includes('[data-look="panel"]'), `a Codex page keeps chat.css's: ${s}`);
});

test("the wordmark is as high as the panel's, 1.6 times the text size, at most 11vw, and 1.9 times it on a page 52em wide and 480px high", () => {
  assert.equal(of(`${NOT_CODEX} #welcome`)['--wordmark-h'], `min(${F} * 1.6, 11vw)`);
  assert.equal(of(`${NOT_CODEX} #welcome`, '@media (min-height: 480px)')['--wordmark-h'],
    `clamp(min(${F} * 1.6, 11vw), (100vw - ${F} * 52 + 0.1px) * 999, ${F} * 1.9)`, 'the panel grows it inside @container (width >= 52em) with its page at least 480px high');
  assert.equal(of(`${NOT_CODEX} #welcome .wordmark`)['--wordmark'], 'var(--wordmark-h)', 'the mark, its gap and the name all follow it');
  assert.equal(of(`${NOT_CODEX} #welcome .welcome-words > .wordmark`)['margin-bottom'], 'calc(var(--wordmark-h) + 14px - var(--wordmark))',
    '14px under it, so that the list under it moves down as it grows');
  /* The same numbers as the panel's 172 by 24 wordmark: 20.8px high at 13px, 24.7px on a wide page. */
  const h = (fs13, vw, vh) => (vh >= 480 && vw - fs13 * 52 + 0.1 >= fs13 * 1.9 / 999 ? fs13 * 1.9 : Math.min(fs13 * 1.6, vw * 0.11));
  assert.deepEqual([262, 393, 566, 675, 676, 786].map((w) => Math.round(h(13, w, 799) * 10) / 10), [20.8, 20.8, 20.8, 20.8, 24.7, 24.7]);
  assert.equal(Math.round(h(13, 786, 470) * 10) / 10, 20.8, 'a page under 480px high keeps it');
  assert.equal(Math.round(h(13, 180, 799) * 10) / 10, 19.8, 'at most 11% of a narrow page');
});

test("over Learn Claude Code the wordmark is as high as on the empty page and 21px over the checklist, as the panel's over its own, whose rules come first by their weight", () => {
  /* In the panel's new look, [data-look=new] .logo>div>svg is as tall as .welcome>div>svg and has 20px below it, then
     the block's 1px bottom edge; the block's -12px margin cancels the column's 12px gap. Its checklist has no margin of
     its own. */
  assert.doesNotMatch(CHAT_CSS, /#welcome:has\(> #learn:not\(\[hidden\]\)\)[^{]*\{[^}]*--wordmark\s*:/, 'no wordmark of its own size over Learn Claude Code');
  /* chat.css's rules for the wordmark over Learn Claude Code name two ids, this sheet's one. */
  assert.match(CHAT_CSS, /\n#welcome:has\(> #learn:not\(\[hidden\]\)\) \.welcome-words > \.wordmark \{\n\s*margin-bottom: 20px;\n\}/);
  assert.match(CHAT_CSS, /\n#welcome:has\(> #learn:not\(\[hidden\]\)\) > \.welcome-words \{\n\s*margin-bottom: -12px;\n\}/, 'the block\'s negative margin cancels the gap after it');
  const learnTop = /\n#learn \{\n([^}]*)\}/.exec(CHAT_CSS)[1];
  assert.match(learnTop, /\n\s*margin-top: 0;\n/, 'the checklist has no margin of its own above it');
  assert.match(CHAT_CSS, /\n#welcome > \.welcome-words::after \{\n\s*content: "";\n\s*height: 1px;\n\}/, 'the block\'s 1px end');
  assert.match(CHAT_CSS, /\n#welcome \{\n[^}]*\n\s*gap: 12px;\n/, 'the 12px gap the block\'s negative margin cancels');
  assert.equal(20 + 1 - 12 + 12 + 0, 21);
  for (const [s] of RULES) assert.equal((s.match(/#/g) || []).length, s.includes('#recent') || s.includes('#welcome') ? 1 : 0, s);
});

test("a row under the pointer is on the primary ink at 14%, 11% in a light theme, its time in that ink; dashed with no fill in high contrast", () => {
  const row = `${NOT_CODEX} #recent .recent-row:hover`;
  assert.deepEqual(of(row), { '--welcome-quiet': 'var(--welcome-ink)', background: 'color-mix(in srgb, var(--welcome-ink) 14%, transparent)' });
  assert.deepEqual(of('body.vscode-light[data-look="panel"] #recent .recent-row:hover'), { background: 'color-mix(in srgb, var(--welcome-ink) 11%, transparent)' });
  assert.deepEqual(of('body.vscode-high-contrast[data-look="panel"] #recent .recent-row:hover'), { background: 'var(--at-fill-hover)' },
    "none in a dark high contrast theme, the list's hover fill in a light one");
  assert.deepEqual(of('body.vscode-high-contrast[data-look="panel"] #recent .recent-row:hover:not(:focus-visible)'),
    { outline: '1px dashed var(--at-accent)', 'outline-offset': '-1px' }, 'the focus colour, unless the keys put the focus on it');
  assert.match(CHAT_CSS, /\n#recent \.recent-meta \{[^}]*color: var\(--welcome-quiet\);/, 'the time takes the quiet ink the row sets');
  assert.match(CHAT_CSS, /\nbody\.vscode-high-contrast-light\[data-look="panel"\] \{\n\s*--at-fill-hover: var\(--vscode-list-hoverBackground\);/);
});

/* A row's parts with what keep() uses of them. */
function fakeRow(label) {
  const attrs = { 'aria-label': label };
  return { row: { getAttribute: (k) => (k in attrs ? attrs[k] : null), setAttribute: (k, v) => { attrs[k] = String(v); } }, meta: { textContent: '' } };
}
function clock() {
  const timers = [];
  return { timers, setInterval: (fn, ms) => { timers.push({ fn, ms, on: true }); return timers.length - 1; }, clearInterval: (id) => { timers[id].on = false; } };
}

test('the times are worked out again once a minute, and a focused row keeps the name it had while the focus stays', () => {
  assert.equal(RecentAges.EVERY, 60000, 'as often as the panel');
  const c = clock();
  let now = 10 * 60e3;
  const a = fakeRow('One, 2m'), b = fakeRow('Two, 7m');
  a.meta.textContent = '2m';
  b.meta.textContent = '7m';
  let focused = null;
  const stop = RecentAges.keep([{ ...a, at: now - 2 * 60e3, label: (w) => `One, ${w}` }, { ...b, at: now - 7 * 60e3, label: (w) => `Two, ${w}` }],
    { age: (t) => `${Math.floor((now - t) / 60e3)}m`, focused: (r) => r === focused, setInterval: c.setInterval, clearInterval: c.clearInterval });
  assert.equal(c.timers.length, 1);
  assert.equal(c.timers[0].ms, 60000);
  now += 60e3;
  c.timers[0].fn();
  assert.deepEqual([a.meta.textContent, b.meta.textContent], ['3m', '8m'], 'each row\'s time a minute on');
  assert.deepEqual([a.row.getAttribute('aria-label'), b.row.getAttribute('aria-label')], ['One, 3m', 'Two, 8m']);
  focused = a.row;
  now += 60e3;
  c.timers[0].fn();
  assert.equal(a.meta.textContent, '4m');
  assert.equal(a.row.getAttribute('aria-label'), 'One, 4m', 'the first time worked out with the focus on it, as the panel');
  now += 60e3;
  c.timers[0].fn();
  assert.equal(a.meta.textContent, '5m', 'its time on screen goes on');
  assert.equal(a.row.getAttribute('aria-label'), 'One, 4m', 'its name keeps its time while the focus stays');
  assert.equal(b.row.getAttribute('aria-label'), 'Two, 10m');
  focused = null;
  now += 60e3;
  c.timers[0].fn();
  assert.equal(a.row.getAttribute('aria-label'), 'One, 6m', 'and takes the time again once the focus is gone');
  stop();
  assert.equal(c.timers[0].on, false, 'stopped');
  assert.equal(RecentAges.keep([], { age: () => '1m', setInterval: c.setInterval, clearInterval: c.clearInterval })(), undefined);
  assert.equal(c.timers.length, 1, 'no clock for no rows');
});

/* paintRecent of chat.js on a page of `agent`, with recent-ages.js and a clock of the test's. */
class Box {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.className = ''; this.text = ''; this.hidden = false; this.parentElement = null; }
  get textContent() { return this.text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); }
  set textContent(v) { this.children = []; this.text = String(v); }
  get classList() { const self = this; return { toggle(c, on) { self[`has_${c}`] = !!on; } }; }
  get title() { return this.attrs.title || ''; }
  set title(v) { this.attrs.title = String(v); }
  append(...n) { for (const c of n) { if (c && typeof c === 'object') c.parentElement = this; this.children.push(c); } }
  replaceChildren(...n) { this.children = []; this.text = ''; this.append(...n); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener() {}
}
function pageOf(agent) {
  const start = PAGE.indexOf('\n  const RECENT_SHOWN = ');
  const end = PAGE.indexOf('\n  }\n', PAGE.indexOf('function paintRecent(items) {', start)) + 4;
  const welcome = new Box('div'), recent = new Box('div');
  welcome.append(recent);
  const c = clock();
  const state = { now: 30 * 60e3, active: null };
  const ages = { EVERY: RecentAges.EVERY, keep: (rows, o) => RecentAges.keep(rows, { ...o, setInterval: c.setInterval, clearInterval: c.clearInterval }) };
  const sandbox = {
    AGENT: agent, KIT: { age: (t, n) => `${Math.floor((n - t) / 60e3)}m` }, hostNow: () => state.now, stamp: (ms) => `stamp ${ms}`,
    $: (id) => ({ recent, welcome }[id] || null), el: (tag, cls, text) => { const e = new Box(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; },
    api: { postMessage() {} }, window: { RecentAges: ages }, document: { hasFocus: () => true, get activeElement() { return state.active; } },
    /* The day's tip, drawn again once the list has rows (tower-tips.test.js). */
    recentListed: false, towerTip: null, paintTip() {},
  };
  vm.runInNewContext(`${PAGE.slice(start, end)}\nthis.paintRecent = paintRecent;`, sandbox);
  return { paint: sandbox.paintRecent, recent, c, state };
}
const metaOf = (row) => row.children.find((x) => x.className === 'recent-meta');

test('the empty page keeps its rows\' times current on every agent\'s page, but for one that waits for you', () => {
  const p = pageOf('Claude Code');
  const items = [{ id: 'a', title: 'Mine', agent: 'Claude Code', at: p.state.now - 6 * 60e3 }, { id: 'b', title: 'Theirs', agent: 'OpenCode', at: p.state.now - 7 * 60e3 },
    { id: 'c', title: 'Waits', agent: 'Claude Code', at: p.state.now - 60e3, waiting: true }];
  p.paint(items);
  const rows = p.recent.children.filter((x) => x.className === 'recent-row');
  assert.deepEqual(rows.map((r) => metaOf(r).textContent), ['6m', '7m', 'Needs input']);
  assert.equal(p.c.timers.length, 1, 'one clock');
  p.state.now += 6 * 60e3;
  p.c.timers[0].fn();
  assert.deepEqual(rows.map((r) => metaOf(r).textContent), ['12m', '13m', 'Needs input'], 'the times move on; Needs input stays');
  assert.deepEqual(rows.map((r) => r.getAttribute('aria-label')), ['Mine, 12m', 'Theirs, OpenCode, 13m', 'Waits, needs input']);
  p.paint(items.slice(0, 1));
  assert.deepEqual(p.c.timers.map((t) => t.on), [false, true], 'the list drawn again stops the old clock and starts its own');
  p.paint([]);
  assert.deepEqual(p.c.timers.map((t) => t.on), [false, false], 'and an empty one none');
  const cx = pageOf('Codex');
  cx.paint(items);
  assert.equal(cx.c.timers.length, 1, 'a Codex page\'s list too, as its rows are drawn alike');
});

test("the line under the wordmark is as wide as the panel's tip, 21.5em and 28em on a page 52em wide, its lines balanced, with each page's own room at its sides", () => {
  assert.deepEqual(of(`${NOT_CODEX} #welcome .welcome-words > p`), { 'max-width': 'min(21.5em, calc(100% - 40px))', 'text-wrap': 'balance', color: 'var(--welcome-quiet)' });
  assert.deepEqual(of(`${NOT_CODEX}[data-agent="Claude Code"] #welcome .welcome-words > p`), { 'max-width': 'min(21.5em, calc(100% - 8px))' });
  assert.deepEqual(of(`${NOT_CODEX} #welcome .welcome-words > p`, '@media (min-width: 52em)'), { 'max-width': 'min(28em, calc(100% - 40px))' });
  assert.deepEqual(of(`${NOT_CODEX}[data-agent="Claude Code"] #welcome .welcome-words > p`, '@media (min-width: 52em)'), { 'max-width': 'min(28em, calc(100% - 8px))' });
  const START = fs.readFileSync(path.join(ROOT, 'media', 'claude-start-scroll.css'), 'utf8');
  assert.match(CHAT_CSS, /#welcome p \{[^}]*max-width: min\(520px, calc\(100% - 40px\)\)/, 'the side room an OpenCode page keeps');
  assert.match(START, /body\[data-agent="Claude Code"\] #welcome p \{[^}]*max-width: min\(520px, calc\(100% - 8px\)\)/, 'the side room a Claude Code page keeps');
  /* Both rules outweigh the ones they replace (#welcome p, body[data-agent="Claude Code"] #welcome p: one id, one or
     two classes, two or three tags) and the Claude Code page's comes last among equals. */
  const order = RULES.map(([s]) => s);
  assert.ok(order.indexOf(`${NOT_CODEX}[data-agent="Claude Code"] #welcome .welcome-words > p`) > order.indexOf(`${NOT_CODEX} #welcome .welcome-words > p`));
  assert.ok(at('claude-empty-page.css') > at('claude-start-scroll.css'), 'after the sheet whose line width it narrows');
});
