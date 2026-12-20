// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Parts of Claude Code's question card as the Claude Code panel's new look draws them, with the card built and filled by
 * the page's own code (media/chat.js create and fill for a question, questionForm, askedText, pageQuestions,
 * oneQuestionTab, ccAskCard) and the rules of media/chat.css and media/claude-look.css:
 *   the main button     no border, its 1px edge a ring inside it, 5px above and below and its words 30px in; its fill
 *                       kept under the pointer; in a high contrast theme its words a little bolder, its edge the
 *                       contrast border, the focus colour under the pointer, the focus ring 2px off it
 *   the fold button     named Collapse, and Expand once folded, for the pointer and a screen reader alike, on a Claude
 *                       Code page only
 *   the keys' rings     the fold and cancel buttons ringed inside their edge; a header ringed round it on its ::after
 *   one question        its header cut to nothing while the open card's question fits, the row of buttons over the
 *                       card's top right corner; shown again while it does not fit
 *   the question's words in paragraphs: the question large, long, or plain as the panel sets them
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fakeEl } = require('./codex-fake-page');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CHAT_CSS = chatText.style();
const LOOK_CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');

/* ---------- the sheets ---------- */

/* The declarations of the rule whose selector is exactly `selector` in `css`, as { property: value }; null when there
   is none. Comments are dropped first. */
function rule(css, selector) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const want = selector.replace(/\s+/g, ' ').trim();
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1].replace(/\s+/g, ' ').trim() !== want) continue;
    const out = {};
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
    return out;
  }
  return null;
}
const CC = 'body[data-look="panel"]';
const HC = 'body.vscode-high-contrast[data-look="panel"]';
const SUBMIT = '.question.cc-ask.cc-tabs .perm-actions button.q-submit';

test('the main button has no border, 5px above and below and its words 30px in, its edge a ring inside it', () => {
  const box = rule(CHAT_CSS, SUBMIT);
  assert.ok(box, 'chat.css sizes the card\'s main button');
  assert.equal(box['border-width'], '0');
  assert.equal(box['padding-top'], '5px');
  assert.equal(box['padding-bottom'], '5px');
  assert.equal(rule(LOOK_CSS, `${CC} ${SUBMIT}`)['padding-inline'], '30px 8px', 'its words 30px in, 8px kept at its right');
  assert.equal(rule(LOOK_CSS, `${CC} ${SUBMIT}:not(:disabled)`)['box-shadow'], 'inset 0 0 0 1px var(--at-accent)', 'its edge a 1px ring of the accent inside it');
  assert.equal(rule(LOOK_CSS, `body:not(.vscode-high-contrast)[data-look="panel"] ${SUBMIT}:enabled:hover`).background, 'var(--at-main-button-fill)',
    'under the pointer it keeps its fill');
});

test('in a high contrast theme the main button is bolder, edged by the contrast border, the focus colour under the pointer', () => {
  const rest = rule(LOOK_CSS, `${HC} ${SUBMIT}:not(:disabled)`);
  assert.ok(rest, 'one rule for a dark and a light high contrast theme alike');
  assert.equal(rest['box-shadow'], 'inset 0 0 0 1px var(--cc-control-border)');
  assert.equal(rest['-webkit-text-stroke-width'], '.04em');
  assert.equal(rule(LOOK_CSS, `${HC} ${SUBMIT}:enabled:hover:not(:focus)`)['box-shadow'], 'inset 0 0 0 1px var(--at-accent)');
  assert.equal(rule(LOOK_CSS, `${HC} ${SUBMIT}:focus-visible`)['outline-offset'], '2px');
  const dark = rule(LOOK_CSS, `body.vscode-high-contrast:not(.vscode-high-contrast-light)[data-look="panel"] ${SUBMIT}:not(:disabled)`);
  assert.ok(dark && !('box-shadow' in dark) && !('border-color' in dark), 'the dark high contrast rule leaves the edge to the one above');
});

test('the fold and cancel buttons and the headers are ringed as the panel rings them with the keys\' focus', () => {
  const both = '.question.cc-ask.cc-tabs :is(.q-card-fold, .q-card-close):focus-visible';
  const ring = rule(LOOK_CSS, `${CC} ${both}`);
  assert.ok(ring);
  assert.equal(ring.outline, 'var(--at-focus-outline)');
  assert.equal(ring['outline-offset'], '-2px', 'inside its edge');
  assert.equal(ring.background, 'var(--at-fill-hover)');
  assert.equal(rule(LOOK_CSS, `${HC} ${both}`).background, 'none', 'no fill in a high contrast theme');
  assert.equal(rule(LOOK_CSS, `${CC} .question.cc-ask.cc-tabs .q-tab`).position, 'relative');
  assert.equal(rule(LOOK_CSS, `${CC} .question.cc-ask.cc-tabs .q-tab:focus-visible`).outline, 'none', 'a header has no ring of its own');
  const after = rule(LOOK_CSS, `${CC} .question.cc-ask.cc-tabs .q-tab:focus-visible::after`);
  assert.deepEqual([after.content, after.position, after.inset, after['border-radius'], after.outline, after['outline-offset']],
    ['""', 'absolute', '3px -4px 1px', '6px', 'var(--at-focus-outline)', '-2px']);
});

test('one question\'s header is cut while the card is open and fits, its row over the card\'s top right corner', () => {
  const ONE = '.question.cc-ask.cc-tabs.docked.q-one';
  assert.equal(rule(LOOK_CSS, `${CC} ${ONE}:not(.settled):not(.q-folded) .q-field legend`)['padding-right'], '56px');
  const cut = `${CC} ${ONE}[data-one-head="cut"]:not(.settled):not(.q-folded)`;
  assert.equal(rule(LOOK_CSS, cut).position, 'relative');
  const head = rule(LOOK_CSS, `${cut} > .q-card-head`);
  assert.deepEqual([head.position, head.top, head.right, head['container-type'], head.width, head.margin, head.padding],
    ['absolute', '8px', '8px', 'normal', 'auto', '0', '0']);
  const tab = rule(LOOK_CSS, `${cut} .q-tab.q-tab-one`);
  assert.deepEqual([tab.position, tab['clip-path'], tab.width, tab.height, tab.padding], ['absolute', 'inset(50%)', '1px', '1px', '0']);
  assert.equal(rule(LOOK_CSS, `${cut} .q-form`)['margin-top'], '0');
});

test('the question\'s paragraphs are set as the panel sets them', () => {
  const L = `${CC} .question.cc-ask.cc-tabs:not(.settled) .q-field legend`;
  assert.equal(rule(LOOK_CSS, L)['padding-right'], '6px');
  assert.deepEqual(rule(LOOK_CSS, `${L} > .q-ask-part`), { display: 'block', 'white-space': 'pre-line' });
  assert.equal(rule(LOOK_CSS, `${L} > .q-ask-part:not(:first-child)`)['margin-top'], '6px');
  assert.equal(rule(LOOK_CSS, `${L} > .q-ask-gap`).display, 'none');
  assert.deepEqual(rule(LOOK_CSS, `${L} > .q-ask-large[data-long]`), { 'font-size': 'var(--vscode-chat-font-size, 13px)', 'font-weight': '500', 'line-height': '1.45' });
  assert.deepEqual(rule(LOOK_CSS, `${L} > .q-ask-text`),
    { color: 'var(--at-ink-read, var(--vscode-foreground))', 'font-size': 'var(--vscode-chat-font-size, 13px)', 'font-weight': '400', 'line-height': '1.45' });
});

/* ---------- the page's code ---------- */

function slice(from, to, after = 0) {
  const a = PAGE.indexOf(from, after);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, `the page has ${from.trim().slice(0, 60)}`);
  return PAGE.slice(a, b);
}
const PARTS = slice('  const askedWords = (f) =>', '\n  /* P.inputText(raw) for a tool row');
const fillAt = PAGE.indexOf('  function fill(entry, item) {');
const CREATE_Q = slice("      case 'question': {\n        if (A.approvalChoices(item))", "      case 'compaction': {");
const FILL_Q = slice("      case 'question': {\n        if (entry.approvalCard)", "      case 'compaction': {", fillAt);

const doc = { activeElement: null };
const inputsUnder = (node) => { const out = []; const walk = (x) => { for (const c of x.children) { if (c.tagName === 'INPUT') out.push(c); walk(c); } }; walk(node); return out; };
function mk(tag, cls, text) {
  const e = fakeEl(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  Object.defineProperty(e, 'parentElement', { get() { return this.parent; } });
  e.appendChild = (k) => { e.append(k); return k; };
  e.insertBefore = (k, ref) => { if (k.parent) k.remove(); const i = ref ? e.children.indexOf(ref) : -1; k.parent = e; if (i < 0) e.children.push(k); else e.children.splice(i, 0, k); return k; };
  e.replaceWith = (n) => { const p = e.parent; if (!p) return; if (n.parent) n.remove(); const i = p.children.indexOf(e); n.parent = p; p.children.splice(i, 1, n); e.parent = null; };
  const base = e.querySelector.bind(e);
  e.querySelector = (sel) => (sel === 'input:checked' ? inputsUnder(e).find((i) => i.checked) || null : base(sel));
  e.querySelectorAll = (sel) => {
    if (sel === 'input') return inputsUnder(e);
    const out = [];
    const walk = (x) => { for (const c of x.children) { if (c.className && String(c.className).split(/\s+/).includes(sel.replace(/^\./, ''))) out.push(c); walk(c); } };
    walk(e);
    return out;
  };
  e.focus = () => { doc.activeElement = e; };
  e.click = () => { if (e.tagName === 'BUTTON') doc.activeElement = e; for (const fn of (e.listeners.click || []).slice()) fn({ type: 'click', target: e, stopPropagation() {}, preventDefault() {} }); };
  return e;
}

/* A stand-in layout for one card: its top, the room the row of headers takes over the questions while shown (40px),
   how tall its content is with that row out of the way, and the card's room. The card reads its form 40px under its
   top padding while the row is shown, right at it while the row is cut. */
function layout(entry, { content, room }) {
  const card = entry.el;
  const L = { content, room };
  Object.defineProperty(card, 'scrollHeight', { configurable: true, get: () => L.content + (card.dataset.oneHead === 'cut' ? 0 : 40) });
  Object.defineProperty(card, 'clientHeight', { configurable: true, get: () => Math.min(L.room, L.content + (card.dataset.oneHead === 'cut' ? 0 : 40)) });
  card.clientTop = 1;
  card.scrollTop = 0;
  card.getBoundingClientRect = () => ({ top: 100, left: 16, right: 1226, bottom: 100 + card.clientHeight, width: 1210, height: card.clientHeight });
  entry.form.getBoundingClientRect = () => ({ top: 100 + 1 + 10 + (card.dataset.oneHead === 'cut' ? 0 : 40), left: 29, right: 1213, bottom: 0, width: 1184, height: 0 });
  return L;
}

/* A page of `agent` holding these parts; `measure` gives the page getComputedStyle, a ResizeObserver and frames that
   run when the test says so. */
function page(agent, measure) {
  const composer = mk('form', 'composer');
  const dock = mk('div');
  dock.append(composer);
  const nodes = new Map();
  const watched = [];
  const frames = [];
  class Watch { constructor(fn) { this.fn = fn; this.on = []; watched.push(this); } observe(n) { this.on.push(n); } disconnect() { this.on = []; this.off = true; } }
  const deps = {
    el: mk, icon: (n) => mk('span', `codicon codicon-${n}`), put: (node, text) => { if (node.textContent !== text) node.textContent = text; },
    AGENT: agent, LOOK: agent === 'Codex' ? 'codex' : 'panel', NEW_LOOK: true, dock, form: composer, nodes, api: { postMessage: () => {} }, noteAsks: () => {},
    A: { approvalChoices: () => null, selfAnswered: () => '', answeredInput: () => ({}) }, DECISION_WORDS: { answered: 'Answered', cancelled: 'Cancelled' },
    CG: null, CX: null, CH: null, stampIn: () => {}, stamp: () => '10:00:00', clock: () => '10:00:05', fromSubagent: () => {}, answerText: () => 'picked', paintSelfAnswer: () => {},
    fillApproval: () => {}, metaRow: () => { const meta = mk('div', 'meta'); const time = mk('span', 'time'); meta.append(time); return { meta, time }; },
    setTimeout: () => 0, clearTimeout: () => {}, document: doc, PERCH: null,
    getComputedStyle: measure ? () => ({ paddingTop: '10px' }) : undefined,
    ResizeObserver: measure ? Watch : undefined,
    requestAnimationFrame: measure ? (fn) => { frames.push(fn); return frames.length; } : undefined,
  };
  /* hook() as the page has it: on a Codex page the hooks of codex-chat.js. */
  deps.hook = pageHook(deps);
  const names = Object.keys(deps);
  const body = `${PARTS}
function create(entry, item) { switch (item.kind) {
${CREATE_Q}
} }
function fill(entry, item) { const prev = entry.item; entry.item = item; switch (item.kind) {
${FILL_Q}
} }
return { create, fill };`;
  const pg = new Function(...names, body)(...names.map((n) => deps[n]));
  const ask = (item, size) => {
    const entry = { id: item.id };
    pg.create(entry, item);
    nodes.set(item.id, entry);
    if (size) entry.size = layout(entry, size);
    pg.fill(entry, item);
    return entry;
  };
  const runFrames = () => { const due = frames.splice(0); for (const fn of due) fn(); return due.length; };
  return { ask, fill: pg.fill, watched, runFrames };
}

const choice = (key, question, header, options) => ({ key, type: 'choice', title: question, description: header, options: options.map((o) => ({ value: o, label: o })), otherKey: `${key}_custom` });
const ONE = { id: 'i1', kind: 'question', requestId: 'req-6a1', fields: [choice('q0', 'Which size?', 'Size', ['Small', 'Large'])] };
const TWO = { id: 'i2', kind: 'question', requestId: 'req-6a2', summary: 'Which drink? · Which colour?', fields: [choice('q0', 'Which drink?', 'Drink', ['Tea', 'Coffee']), choice('q1', 'Which colour?', 'Color', ['Red', 'Blue'])] };
const foldOf = (entry) => entry.askHead.children.find((c) => c.className === 'q-card-fold');
const legendOf = (entry, n = 0) => entry.form.children.filter((c) => c.tagName === 'FIELDSET')[n].children.find((c) => c.tagName === 'LEGEND');
const partsOf = (legend) => legend.children.map((c) => [c.className, c.textContent, 'long' in c.dataset]);

test('on a Claude Code page the fold button is named Collapse, and Expand once folded, for a screen reader too', () => {
  const card = page('Claude Code').ask({ ...TWO });
  const fold = foldOf(card);
  assert.deepEqual([fold.title, fold.getAttribute('aria-label'), fold.getAttribute('aria-expanded')], ['Collapse', 'Collapse', 'true']);
  fold.click();
  assert.deepEqual([fold.title, fold.getAttribute('aria-label'), fold.getAttribute('aria-expanded')], ['Expand', 'Expand', 'false']);
  fold.click();
  assert.deepEqual([fold.title, fold.getAttribute('aria-label')], ['Collapse', 'Collapse']);
});

test('on a Codex page the fold button keeps its words', () => {
  const card = page('Codex').ask({ ...TWO });
  const fold = foldOf(card);
  assert.deepEqual([fold.title, fold.getAttribute('aria-label')], ['Fold the question to its title', null]);
  fold.click();
  assert.deepEqual([fold.title, fold.getAttribute('aria-label')], ['Show the question', null]);
});

test('the question\'s words are set in paragraphs: the question large, marked long, or plain', () => {
  const long = `${'The report lists every table the export touched and how long each one took, '.repeat(4)}do you want it?`;
  const mid = 'When the export finishes we can keep the staging folder for a day so you can look at it; which do you want?';
  const item = { id: 'i3', kind: 'question', requestId: 'req-6a3', fields: [
    choice('q0', 'Which size?', 'Short', ['Small', 'Large']),
    choice('q1', mid, 'Mid', ['Keep', 'Remove']),
    choice('q2', 'The logs are kept next to the package.\n\nShould they go somewhere else?', 'Two', ['Yes', 'No']),
    choice('q3', long, 'Long', ['Yes', 'No']),
    choice('q4', 'First part.\n  \nSecond part, no question.', 'None', ['Yes', 'No']),
  ] };
  const card = page('Claude Code').ask(item);
  assert.deepEqual(partsOf(legendOf(card, 0)), [['q-ask-part q-ask-large', 'Which size?', false]]);
  assert.ok(mid.length > 100 && mid.length <= 240);
  assert.deepEqual(partsOf(legendOf(card, 1)), [['q-ask-part q-ask-large', mid, true]], 'over 100 characters, the question is marked long');
  assert.deepEqual(partsOf(legendOf(card, 2)), [['q-ask-part q-ask-text', 'The logs are kept next to the package.', false], ['q-ask-gap', '\n\n', false],
    ['q-ask-part q-ask-large', 'Should they go somewhere else?', false]], 'the paragraph that asks is the large one');
  assert.equal(legendOf(card, 2).textContent, 'The logs are kept next to the package.\n\nShould they go somewhere else?', 'the words read as written');
  assert.ok(long.length > 240);
  assert.deepEqual(partsOf(legendOf(card, 3)), [['q-ask-part q-ask-text', long, false]], 'over 240 characters, it is plain');
  assert.deepEqual(partsOf(legendOf(card, 4)).map((p) => p[0]), ['q-ask-part q-ask-text', 'q-ask-gap', 'q-ask-part q-ask-text'], 'no paragraph asks: both plain');
});

test('on a Codex page the question\'s words stay one text', () => {
  const card = page('Codex').ask({ id: 'i4', kind: 'question', requestId: 'req-6a4', fields: [{ key: 'q0', type: 'choice', title: 'Logs', description: 'The logs.\n\nMove them?', options: [{ value: 'y', label: 'Yes' }] }] });
  const legend = legendOf(card);
  assert.equal(legend.children.length, 0);
  assert.equal(legend.textContent, 'The logs.\n\nMove them?');
});

test('one question\'s header is cut while its open card fits, and shown while it does not', () => {
  const p = page('Claude Code', true);
  const card = p.ask({ ...ONE }, { content: 250, room: 360 });
  assert.equal(card.el.dataset.oneHead, 'cut', 'it fits: the header is cut as the card is filled');
  card.size.content = 370;
  p.watched[0].fn();
  assert.equal(card.el.dataset.oneHead, 'cut', 'nothing changes before the next frame');
  assert.equal(p.runFrames(), 1, 'a change of size is read in the next frame');
  assert.equal(card.el.dataset.oneHead, undefined, 'the questions no longer fit in 360px: the header is shown, the card scrolling');
  card.size.content = 340;
  p.watched[0].fn();
  p.watched[0].fn();
  assert.equal(p.runFrames(), 1, 'one frame for changes in the same frame');
  assert.equal(card.el.dataset.oneHead, 'cut', 'the card scrolls with the row shown, but 340px fit in 360px once the row is out of the way');
  card.size.content = 361;
  p.watched[0].fn();
  p.runFrames();
  assert.equal(card.el.dataset.oneHead, 'cut', 'a pixel over is taken as fitting');
  card.size.content = 362;
  p.watched[0].fn();
  p.runFrames();
  assert.equal(card.el.dataset.oneHead, undefined, 'two pixels over do not fit');
  assert.deepEqual(p.watched[0].on.map((n) => n === card.el ? 'card' : n === card.form ? 'form' : '?'), ['card', 'form'], 'the card and its questions are watched');
});

test('folded, the one question\'s header is never cut, and it is cut again once the card opens', () => {
  const p = page('Claude Code', true);
  const card = p.ask({ ...ONE }, { content: 200, room: 360 });
  assert.equal(card.el.dataset.oneHead, 'cut');
  foldOf(card).click();
  assert.equal(card.el.dataset.oneHead, undefined, 'folded');
  foldOf(card).click();
  assert.equal(card.el.dataset.oneHead, 'cut', 'open again');
});

test('a card of several questions keeps its headers, and an answered one is no longer watched', () => {
  const p = page('Claude Code', true);
  const two = p.ask({ ...TWO }, { content: 100, room: 360 });
  assert.equal(two.el.dataset.oneHead, undefined);
  assert.equal(p.watched.length, 0, 'only one question\'s card is watched');
  const one = p.ask({ ...ONE }, { content: 100, room: 360 });
  assert.equal(one.el.dataset.oneHead, 'cut');
  p.fill(one, { ...ONE, decision: 'answered' });
  assert.equal(one.el.dataset.oneHead, undefined, 'answered, back in the log: not cut');
  assert.equal(p.watched[0].off, true, 'and no longer watched');
});

test('without the means to measure, the header is left in its row', () => {
  const card = page('Claude Code').ask({ ...ONE });
  assert.equal(card.el.dataset.oneHead, undefined);
});
