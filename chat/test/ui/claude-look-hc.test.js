// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code panel's new look in a high contrast theme, for the parts of a Claude Code or OpenCode page where it
 * differs from a dark or light one (media/claude-look.css): an Edit's −N in the panel's error ink in a dark high
 * contrast theme; the row of the menu of places with the focus on the list's hover fill; the question card's answers 2px
 * apart and 5px over and under each, their round buttons 18px and framed by the control's edge until picked; the answer
 * with the focus inside a 2px ring of the focus colour. In every theme the answer with the focus, where a click leaves
 * it, is the one ringed rather than its round button, and once an answer of a question is picked the focus goes on to
 * the next question with it (media/chat.js pageQuestions).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fakeEl } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* The parts of selector list `head` between its commas outside brackets. */
function topLevel(head) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur] : out;
}
/* The style sheet's rules outside @media blocks, in order: { selector, decl } for each selector of each rule. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let i = 0;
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
      for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ selector, decl });
    }
    i = j;
  }
  return out;
}
const RULES = rulesOf(CSS);
const CHAT_RULES = rulesOf(CHAT_CSS);
/* What the rules for `selector` set, the later over the earlier. */
const of = (selector, rules = RULES) => Object.assign({}, ...rules.filter((r) => r.selector === selector).map((r) => r.decl));
const P = 'body:not([data-agent="Codex"])';
const HC = 'body.vscode-high-contrast:not([data-agent="Codex"])';
const HCD = 'body.vscode-high-contrast:not(.vscode-high-contrast-light):not([data-agent="Codex"])';
const ANSWER = '.question.cc-ask.cc-tabs:not(.settled) .q-field .q-option';

test('in a dark high contrast theme an Edit\'s −N is in the panel\'s error ink; a light one keeps the deleted colour mixed into the text colour', () => {
  const t = of(HCD);
  assert.equal(t['--cc-error-fg'], 'oklch(from var(--vscode-errorForeground) calc(l + .01) max(c, .17) max(h - max(0, h - 20) * clamp(round(up, .07 - c, 1), 61 - h, 1), 17 * round(up, .07 - c, 1)) / 1)',
    'the theme\'s error colour .01 lighter, at a chroma of at least .17, its hue held at 20 at most under 61');
  assert.equal(t['--cc-error-text'], 'oklch(from var(--cc-error-fg) clamp(.76, l, .82) max(c, .12) h / 1)');
  assert.equal(t['--cc-removed-text'], 'var(--cc-error-text)');
  assert.equal(t['--cc-added-text'], 'oklch(from var(--cc-diff-add) min(l, .82) max(c, .15) h / 1)', 'the green as it was');
  assert.equal(of(P)['--cc-removed-text'], 'color-mix(in srgb, var(--cc-diff-del) 60%, var(--cc-primary))', 'what a light high contrast theme uses');
  assert.equal(RULES.filter((r) => /vscode-high-contrast-light(?!\))/.test(r.selector) && '--cc-removed-text' in r.decl).length, 0, 'which no rule for it changes');
  /* The card's counts are drawn this way on every page (body[data-agent]). */
  const COUNTS = 'body[data-agent] .permission:not(.settled) .cc-file-effect .n-del';
  assert.equal(of(COUNTS).color, 'var(--cc-removed-text)');
  const held = RULES.filter((r) => /\.n-del$/.test(r.selector) && r.selector !== COUNTS);
  assert.ok(held.length > 0 && held.every((r) => /^body\.vscode-(dark|light)[:[]/.test(r.selector)), 'the lightness held on the card only in a dark or light theme, not in a high contrast one');
});

test('in a high contrast theme the row of the menu of places with the focus is on the list\'s hover fill, inside its ring of the accent', () => {
  assert.equal(of(`${HC} .cc-place-item:focus`).background, 'var(--vscode-list-hoverBackground)');
  assert.equal(of(`${P} .cc-place-item:focus`)['box-shadow'], 'inset 0 0 0 1px var(--at-accent)', 'the ring every theme draws');
  assert.equal(of('body.vscode-high-contrast', CHAT_RULES)['--at-accent'], 'var(--vscode-focusBorder)', 'the accent there the focus colour');
});

test('in a high contrast theme the answers are 2px apart and 5px over and under each, their round buttons 18px, framed by the control\'s edge until picked', () => {
  const a = of(`${HC} ${ANSWER}`);
  assert.deepEqual([a['--q-mark'], a['padding-block']], ['max(18px, round(calc(var(--vscode-chat-font-size, 13px) * 1.1), 2px))', '5px']);
  assert.equal(of(`${HC} ${ANSWER} + .q-option`)['margin-top'], '2px');
  assert.equal(of(`${HC} ${ANSWER} > input:not(.q-other):not(:checked)`)['border-color'], 'var(--cc-control-border)');
  assert.equal(of('body.vscode-high-contrast:not([data-agent="Codex"])')['--cc-control-border'], 'var(--vscode-contrastBorder)');
  /* Picked, the button is the main button: its edge, filled with its colour, a dot of its words' colour 40% across;
     on a dark high contrast theme's card the text colour with the page's colour for its words. */
  const on = of(`${ANSWER} > input[type="radio"]:checked`, CHAT_RULES);
  assert.deepEqual([on['border-color'], on.background], ['var(--vscode-button-border, var(--at-main-button-fill))',
    'radial-gradient(circle closest-side, var(--at-main-button-text) 0 40%, var(--at-main-button-fill) calc(40% + 0.5px))']);
  const card = of(`${HCD} .question.cc-ask.cc-tabs.docked:not(.settled)`);
  assert.deepEqual([card['--at-main-button-fill'], card['--at-main-button-text']], ['var(--cc-main-fill)', 'var(--cc-main-text)']);
  /* The row's grid gives the button a column of its size. */
  assert.match(of(ANSWER, CHAT_RULES)['grid-template-columns'], /var\(--q-mark\)/);
});

test('the answer with the focus is ringed, not its round button: 1px of the quiet ink, the accent from the keys, 2px of the focus colour in a high contrast theme', () => {
  assert.equal(of(`${P} ${ANSWER} > input:not(.q-other):focus`).outline, 'none');
  const ring = of(`${P} ${ANSWER}:has(> input:not(.q-other):focus)`);
  assert.deepEqual([ring.outline, ring['outline-offset']], ['1px solid var(--cc-quiet)', '-1px']);
  assert.equal(of(`${P} ${ANSWER}:has(> input:not(.q-other):focus-visible)`)['outline-color'], 'var(--at-accent)');
  const hc = of(`${HC} ${ANSWER}:has(> input:not(.q-other):focus)`);
  assert.deepEqual([hc.outline, hc['outline-offset']], ['2px solid var(--vscode-focusBorder)', '-2px']);
  /* Later and with a class more than the dark and light rings, the high contrast ring wins over both. */
  const at = (s) => RULES.findIndex((r) => r.selector === s);
  assert.ok(at(`${HC} ${ANSWER}:has(> input:not(.q-other):focus)`) > at(`${P} ${ANSWER}:has(> input:not(.q-other):focus-visible)`));
});

test('none of these rules applies to a Codex page except the error text colour on its request card, for the counts and the change\'s red', () => {
  const mine = RULES.filter((r) => /vscode-high-contrast/.test(r.selector) && /\.cc-place-item|\.q-option|--cc-error/.test(r.selector + JSON.stringify(r.decl)));
  assert.ok(mine.length >= 5);
  for (const r of mine) assert.match(r.selector, /:not\(\[data-agent="Codex"\]\)|^body\.vscode-high-contrast:not\(\.vscode-high-contrast-light\)\[data-agent="Codex"\] \.permission$/, r.selector);
});

/* ---------- the focus going on to the next question (pageQuestions, run over fake elements) ---------- */

const PAGER = (PAGE.match(/ {2}function pageQuestions\(entry, boxes, labels, isAnswered\) \{[\s\S]*?\n {2}\}\n/) || [''])[0];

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
/* A card of two questions as the pager gets it, each with two answers and Other, and timers run only when the test says. */
function card() {
  const timers = [];
  const focusedOn = [];
  const form = mk('form', 'q-form');
  const boxes = [['Tea', 'Coffee'], ['Red', 'Blue']].map((answers, n) => {
    const box = mk('fieldset', 'q-field');
    for (const a of [...answers, '']) {
      const row = mk('label', a ? 'q-option' : 'q-option q-other-row');
      const i = mk('input');
      i.type = 'radio';
      i.name = `q${n}`;
      i.value = a;
      if (!a) i.dataset.other = `q${n}_custom`;
      i.focus = () => focusedOn.push(`${n}:${a || 'Other'}`);
      row.append(i);
      if (!a) { const other = mk('input', 'q-other'); other.type = 'text'; row.append(other); }
      box.append(row);
    }
    form.append(box);
    return box;
  });
  const entry = { el: mk('div', 'question cc-ask cc-tabs'), form, actions: mk('div', 'perm-actions'), submit: mk('button', 'q-submit'), ccTabs: true, askHead: mk('div', 'q-card-head'), askTitle: mk('span', 'q-card-title') };
  entry.askHead.append(entry.askTitle);
  entry.el.append(entry.askHead, form, entry.actions);
  const answered = (n) => boxes[n].children.some((r) => r.children[0].checked);
  const pageQuestions = new Function('el', 'put', 'setTimeout', 'clearTimeout', `${PAGER}\nreturn pageQuestions;`)(
    mk, (node, text) => { node.textContent = text; }, (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, () => {});
  pageQuestions(entry, boxes, ['Drink', 'Color'], answered);
  const input = (n, a) => boxes[n].children.map((r) => r.children[0]).find((i) => i.value === a);
  const fire = (type, target) => { for (const fn of (form.listeners[type] || []).slice()) fn({ type, target }); };
  return {
    entry, boxes, focusedOn, input,
    /* A click on answer `a` of question `n`: the focus on its button, then its change. */
    click(n, a) { const i = input(n, a); fire('focusin', i); i.checked = true; fire('change', i); },
    /* A pick with the focus elsewhere, as the number keys pick one from the message box. */
    pickAway(n, a) { const i = input(n, a); i.checked = true; fire('change', i); },
    leave() { fire('focusout', null); },
    tick() { const due = timers.splice(0); for (const t of due) t.fn(); return due.map((t) => t.ms); },
  };
}

test('the pager is read from the page', () => {
  assert.ok(PAGER.includes("entry.form.addEventListener('focusin', (e) => { focused = e.target; });"), 'it keeps what has the focus');
});

test('a click on an answer leaves the focus on it, and 300 ms later on the next question\'s first answer', () => {
  const c = card();
  c.click(0, 'Coffee');
  assert.deepEqual(c.focusedOn, [], 'nothing moves the focus at once');
  assert.deepEqual(c.tick(), [300]);
  assert.deepEqual(c.boxes.map((b) => !b.hidden), [false, true]);
  assert.deepEqual(c.focusedOn, ['1:Red'], 'the next question\'s first answer, not its Other text box');
});

test('the next question\'s picked answer takes the focus over its first', () => {
  const c = card();
  c.entry.showQuestion(1);
  c.pickAway(1, 'Blue');
  c.entry.showQuestion(0);
  c.click(0, 'Tea');
  c.tick();
  assert.deepEqual(c.focusedOn, ['1:Blue']);
});

test('with the focus not on the question, going on does not move it there', () => {
  const away = card();
  away.pickAway(0, 'Tea');
  assert.deepEqual(away.tick(), [300]);
  assert.deepEqual([away.boxes[1].hidden, away.focusedOn], [false, []], 'the next question shown, the focus left where it was');
  const left = card();
  left.click(0, 'Tea');
  left.leave();
  left.tick();
  assert.deepEqual(left.focusedOn, [], 'nor once it has left the questions before the 300 ms');
});
