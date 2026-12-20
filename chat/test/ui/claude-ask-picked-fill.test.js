// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The fill of the answers on Claude Code's question card in the Claude Code panel's new look (media/chat.css, media/
 * chat.js pageQuestions): a picked answer has no fill of its own; the one under the pointer is on the hover fill, and so
 * is the one just picked for the 300 ms before the card goes on to the next question, marked q-confirming. Not for a
 * pick on the last question, of Other, or of a question of several answers, which do not go on; the mark goes with a
 * new pick, and once the card goes on, shows another question or the answer is sent. A Codex page's card is not marked.
 * The page's own pageQuestions runs over fake elements, its timers run when the test says.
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
const PAGER = (PAGE.match(/ {2}function pageQuestions\(entry, boxes, labels, isAnswered\) \{[\s\S]*?\n {2}\}\n/) || [''])[0];
const SHEETS = [['chat.css', chatText.style()], ['claude-look.css', fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8')]];

/* The rules of `css` outside @ blocks, one { selector, decl, at } for each selector of each rule, `at` its place. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let i = 0, n = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open < 0) break;
    const head = text.slice(i, open).trim();
    let depth = 1, j = open + 1;
    while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
    if (!head.startsWith('@')) {
      const decl = {};
      for (const part of text.slice(open + 1, j - 1).split(';')) {
        const at = part.indexOf(':');
        if (at > 0) decl[part.slice(0, at).trim()] = part.slice(at + 1).trim().replace(/\s+/g, ' ');
      }
      n++;
      let depthSel = 0, cur = '';
      const parts = [];
      for (const ch of head) {
        if (ch === '(' || ch === '[') depthSel++;
        if (ch === ')' || ch === ']') depthSel--;
        if (ch === ',' && depthSel === 0) { parts.push(cur); cur = ''; } else cur += ch;
      }
      parts.push(cur);
      for (const s of parts) out.push({ selector: s.trim().replace(/\s+/g, ' '), decl, at: n });
    }
    i = j;
  }
  return out;
}
const RULES = Object.fromEntries(SHEETS.map(([f, css]) => [f, rulesOf(css)]));
const CHAT = RULES['chat.css'];
const of = (selector, rules = CHAT) => Object.assign({}, ...rules.filter((r) => r.selector === selector).map((r) => r.decl));
const ANSWER = '.question.cc-ask.cc-tabs:not(.settled) .q-field .q-option';

test('no rule fills a picked answer of the new look\'s card', () => {
  /* A rule for the answer's row itself, picked: its selector ends at the row's :has() with :checked in it. */
  for (const [f, rules] of Object.entries(RULES)) {
    for (const r of rules.filter((x) => /\.cc-tabs\b/.test(x.selector) && /\.q-option:has\([^()]*:checked[^()]*\)$/.test(x.selector))) {
      assert.ok(!('background' in r.decl) && !('background-color' in r.decl), `${f}: ${r.selector} sets ${JSON.stringify(r.decl)}`);
    }
  }
  /* The rule that brightens a picked answer's description stays, and sets only its colour. */
  assert.deepEqual(Object.keys(of(`${ANSWER}:has(input:checked) .q-hint`)), ['color']);
});

test('the answer under the pointer and the one just picked share the hover fill, in one rule', () => {
  const hover = CHAT.find((r) => r.selector === `${ANSWER}:hover` && 'background' in r.decl);
  const confirming = CHAT.find((r) => r.selector === `${ANSWER}.q-confirming`);
  assert.ok(hover && confirming, 'both are in the sheet');
  assert.equal(hover.at, confirming.at, 'the same rule');
  assert.equal(confirming.decl.background, 'var(--at-fill-hover, var(--pill-hover))');
  /* Only while the card waits: an answered card's rows are not filled by it. */
  assert.ok(/:not\(\.settled\)/.test(confirming.selector));
});

test('the hover fill is the panel\'s in each theme: 14% of the text colour, 11% in a light theme, none in high contrast, the list\'s hover fill in a light one', () => {
  assert.equal(of(':root')['--at-fill-hover'], 'color-mix(in srgb, var(--at-fg) 14%, transparent)');
  assert.equal(of('body.vscode-light')['--at-fill-hover'], 'color-mix(in srgb, var(--at-fg) 11%, transparent)');
  assert.equal(of('body.vscode-high-contrast')['--at-fill-hover'], 'transparent');
  assert.equal(of('body.vscode-high-contrast-light[data-look="panel"]')['--at-fill-hover'], 'var(--vscode-list-hoverBackground)');
});

/* ---------- the mark (pageQuestions, run over fake elements) ---------- */

function mk(tag, cls, text) {
  const e = fakeEl(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  e.insertBefore = (k, ref) => { if (k.parent) k.remove(); const i = ref ? e.children.indexOf(ref) : -1; k.parent = e; if (i < 0) e.children.push(k); else e.children.splice(i, 0, k); return k; };
  e.querySelectorAll = (sel) => {
    assert.equal(sel, 'input', 'the pager asks for the inputs of a question');
    const out = [];
    const walk = (x) => { for (const c of x.children) { if (c.tagName === 'INPUT') out.push(c); walk(c); } };
    walk(e);
    return out;
  };
  return e;
}

/* The questions of the card: [header, kind, answers]; a choice question ends with Other and its box for words. */
const QUESTIONS = [['Drink', 'radio', ['Tea', 'Coffee']], ['Sides', 'checkbox', ['Chips', 'Salad']], ['Color', 'radio', ['Red', 'Blue']]];

/* A card of the questions above as ccAskCard leaves it for the pager on a page of `agent`; its timers run on tick(),
   a cleared one not. */
function card(agent = 'Claude Code') {
  let next = 0;
  const timers = new Map();
  const form = mk('form', 'q-form');
  const boxes = QUESTIONS.map(([, kind, answers], n) => {
    const box = mk('fieldset', 'q-field');
    for (const a of kind === 'radio' ? [...answers, ''] : answers) {
      const row = mk('label', a ? 'q-option' : 'q-option q-other-row');
      const i = mk('input');
      i.type = kind;
      i.name = `q${n}`;
      i.value = a;
      if (!a) i.dataset.other = `q${n}_custom`;
      i.focus = () => {};
      row.append(mk('span', 'q-num', '1'), i, mk('span', null, a || 'Other'));
      if (!a) { const other = mk('input', 'q-other'); other.type = 'text'; row.append(other); }
      box.append(row);
    }
    form.append(box);
    return box;
  });
  const entry = { el: mk('div', 'question cc-ask'), form, actions: mk('div', 'perm-actions'), submit: mk('button', 'q-submit'), ccTabs: agent === 'Claude Code', askHead: mk('div', 'q-card-head'), askTitle: mk('span', 'q-card-title') };
  if (entry.ccTabs) entry.el.classList.add('cc-tabs');
  entry.askHead.append(entry.askTitle);
  entry.el.append(entry.askHead, form, entry.actions);
  const inputs = (n) => boxes[n].children.map((r) => r.children.find((c) => c.tagName === 'INPUT'));
  const answered = (n) => inputs(n).some((i) => i.checked);
  const pageQuestions = new Function('el', 'put', 'setTimeout', 'clearTimeout', 'AGENT', 'hook', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${PAGER}\nreturn pageQuestions;`)(
    mk, (node, text) => { node.textContent = text; }, (fn, ms) => { next++; timers.set(next, { fn, ms }); return next; }, (id) => { timers.delete(id); }, agent, pageHook({ AGENT: agent }));
  pageQuestions(entry, boxes, QUESTIONS.map(([h]) => h), answered);
  const tabs = (entry.ccTabs ? entry.askHead : form).children[0].children;
  const fire = (type, target) => { for (const fn of (form.listeners[type] || []).slice()) fn({ type, target }); };
  return {
    entry, boxes,
    shown: () => boxes.findIndex((b) => !b.hidden),
    /* The answers marked q-confirming, as "<question>:<answer>". */
    marked: () => boxes.flatMap((b, n) => b.children.filter((r) => r.classList.contains('q-confirming')).map((r) => `${n}:${inputs(n)[b.children.indexOf(r)].value || 'Other'}`)),
    /* A click on answer `a` of question `n`: it is picked, and its change goes up to the form. */
    pick(n, a) {
      const i = inputs(n).find((x) => x.value === a);
      if (i.type === 'radio') for (const o of inputs(n)) o.checked = false;
      i.checked = i.type === 'radio' ? true : !i.checked;
      fire('change', i);
    },
    header(n) { tabs[n].click(); },
    /* Runs the timers due, the 300 ms of the pick among them; their delays. */
    tick() { const due = [...timers.values()]; timers.clear(); for (const t of due) t.fn(); return due.map((t) => t.ms); },
  };
}

test('the pager marks the answer just picked and clears the mark', () => {
  assert.ok(PAGER.includes("confirming.classList.add('q-confirming');"), PAGER.slice(0, 200));
  assert.ok(PAGER.includes("if (confirming) confirming.classList.remove('q-confirming');"));
});

test('a pick that goes on is marked for its 300 ms, the mark gone once the card shows the next question', () => {
  const c = card();
  c.pick(0, 'Coffee');
  assert.deepEqual(c.marked(), ['0:Coffee'], 'Coffee alone, not Tea or Other');
  assert.equal(c.shown(), 0, 'still on the question picked');
  assert.deepEqual(c.tick(), [300]);
  assert.equal(c.shown(), 1, 'gone on');
  assert.deepEqual(c.marked(), [], 'no answer left marked, Coffee among them');
});

test('a pick that does not go on is not marked: on the last question, of Other, of a question of several answers', () => {
  const c = card();
  c.header(2);
  c.pick(2, 'Blue');
  assert.deepEqual(c.marked(), [], 'the last question');
  c.header(0);
  c.pick(0, '');
  assert.deepEqual(c.marked(), [], 'Other');
  c.header(1);
  c.pick(1, 'Salad');
  assert.deepEqual(c.marked(), [], 'a question of several answers');
  assert.deepEqual(c.tick(), [], 'and none of them goes on');
});

test('a second pick in the 300 ms is the answer, the mark and the wait staying with the first', () => {
  const c = card();
  c.pick(0, 'Tea');
  c.pick(0, 'Coffee');
  assert.deepEqual(c.marked(), ['0:Tea'], 'the mark stays on the first pick');
  assert.deepEqual(c.tick(), [300], 'one wait, the first pick\'s');
  assert.deepEqual(c.marked(), []);
  assert.equal(c.shown(), 1);
});

test('a header shown in the 300 ms keeps the wait, which then goes on from the question picked; Next question ends it', () => {
  const c = card();
  c.pick(0, 'Coffee');
  c.header(2);
  assert.equal(c.shown(), 2, 'the header\'s question shows');
  assert.deepEqual(c.marked(), ['0:Coffee'], 'the mark kept on the question picked');
  assert.deepEqual(c.tick(), [300], 'the wait runs on');
  assert.deepEqual([c.shown(), c.marked()], [1, []], 'and goes on to the question after the one picked');
  c.header(0);
  c.pick(0, 'Tea');
  c.entry.showQuestion(c.entry.nextQuestion());
  assert.deepEqual(c.marked(), [], 'by Next question');
  assert.deepEqual(c.tick(), [], 'the wait cleared with it');
});

test('the mark goes when the answer is sent in the 300 ms, the card not going on', () => {
  const c = card();
  c.pick(0, 'Coffee');
  c.entry.sent = true;
  assert.deepEqual(c.tick(), [300]);
  assert.deepEqual(c.marked(), []);
  assert.equal(c.shown(), 0);
});

test('a Codex page\'s card goes on after a pick with no answer marked', () => {
  const c = card('Codex');
  c.pick(0, 'Coffee');
  assert.deepEqual(c.marked(), []);
  assert.deepEqual(c.tick(), [300]);
  assert.equal(c.shown(), 1);
});
