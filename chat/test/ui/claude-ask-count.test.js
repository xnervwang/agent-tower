// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How many are answered on Claude Code's question card, "1 of 2 answered" at the right end of the main button, as the
 * Claude Code panel's new look writes it (media/claude-look.css, media/chat.js pageQuestions): at 12/13 of the chat's
 * size in a regular weight with figures of one width, never broken, in the panel's quiet ink while the button cannot be
 * pressed and in the button's own colour once it can, with nothing faded; on the button's words' baseline, in a layer
 * over the button whose hidden copy of the button's words keeps their room, so that the count goes to a second line the
 * layer cuts off when the two do not fit, and the button keeps its height; the button's words 30px in and the count
 * 8px from its right edge, the button's border among them. A Codex page and an OpenCode page keep the count as they
 * draw it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fakeEl, el } = require('./codex-fake-page');
const pageFiles = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
/* The chat's text size the lengths below are worked out at, the usual one. */
const TEXT = 13;

/* The rules of `css` in order, { media, selector, decl } for each selector of each rule outside @keyframes. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const split = (head) => {
    const parts = [];
    let depth = 0, cur = '';
    for (const ch of head) {
      if (ch === '(' || ch === '[') depth++;
      if (ch === ')' || ch === ']') depth--;
      if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
    }
    return [...parts, cur].map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
  };
  const read = (body, media) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (head.startsWith('@media')) read(inner, head.replace(/^@media\s*/, ''));
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(';')) {
          const at = part.indexOf(':');
          if (at > 0) decl[part.slice(0, at).trim()] = part.slice(at + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of split(head)) out.push({ media, selector, decl });
      }
      i = j;
    }
  };
  read(text, '');
  return out;
}
const LOOK_RULES = rulesOf(LOOK);
const CHAT_RULES = rulesOf(CHAT_CSS);
const of = (rules, selector) => Object.assign({}, ...rules.filter((r) => r.selector === selector && !r.media).map((r) => r.decl));

const P = 'body:not([data-agent="Codex"])';
const BUTTON = `${P} .question.cc-ask.cc-tabs .perm-actions button.q-submit`;
const LAYER = `${BUTTON} > .q-count:not(:empty)`;
const COPY = `${BUTTON} > .q-count::before`;
const WORDS = `${BUTTON} > .q-count > .q-count-words`;
const SPACE = `${WORDS}::before`;
const LIT = `${P} .question.cc-ask.cc-tabs .perm-actions button.q-submit:enabled > .q-count > .q-count-words`;

/* The specificity of a selector as [ids, classes and attributes and pseudo-classes, types and pseudo-elements]; the
   argument of :not() counts, :not itself does not. */
function specificity(sel) {
  const ids = (sel.match(/#[\w-]+/g) || []).length;
  const pe = (sel.match(/::[\w-]+/g) || []).length;
  const s = sel.replace(/::[\w-]+/g, '').replace(/:not\(/g, '(');
  const classes = (s.match(/\.[\w-]+/g) || []).length + (s.match(/\[[^\]]+\]/g) || []).length + (s.match(/:[\w-]+/g) || []).length;
  const types = (s.replace(/\[[^\]]+\]/g, '').replace(/[.#:][\w-]+/g, '').match(/(^|[\s>+~(])[a-z][\w-]*/gi) || []).length;
  return [ids, classes, types + pe];
}
const wins = (a, b) => { const x = specificity(a), y = specificity(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

/* `calc(var(--vscode-chat-font-size, 13px) * a / b)` and the like, worked out at the chat size TEXT, in px. */
function chatSize(value) {
  const e = value.replace(/var\(--vscode-chat-font-size, 13px\)/g, String(TEXT)).replace(/^calc\((.*)\)$/, '$1');
  assert.match(e, /^[\d.\s*/+-]+$/, `a size worked out from the chat's: ${value}`);
  return Function(`return (${e});`)();
}

test('the count is at 12/13 of the chat size in a regular weight, its figures of one width, kept on one line after a space', () => {
  const w = of(LOOK_RULES, WORDS);
  assert.equal(w['font-size'], 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)', "the panel's secondary size, from the chat's");
  assert.equal(chatSize(w['font-size']), 12, '12px at the usual chat size');
  assert.equal(w['font-weight'], '400');
  assert.equal(w['font-variant-numeric'], 'tabular-nums');
  assert.equal(w['white-space'], 'pre', 'never broken onto two lines');
  assert.equal(of(LOOK_RULES, SPACE).content, '" "', 'a space before its words, as the panel writes one, so it needs the same room');
});

test('in the quiet ink while the button cannot be pressed, in the button colour once it can, nothing faded', () => {
  assert.equal(of(LOOK_RULES, WORDS).color, 'var(--cc-quiet)', "the panel's quiet ink, its own colour and not the held button's faded one");
  assert.equal(of(LOOK_RULES, LIT).color, 'inherit', "once the button can be pressed, the button's words' colour");
  const layer = of(LOOK_RULES, LAYER);
  assert.equal(layer.opacity, '1', 'not faded, over the rule that draws it at .85 on the other pages');
  assert.equal(layer.color, 'inherit', 'the layer takes the button colour, which the words take once lit');
  /* The quiet ink is a token of each theme kind. */
  for (const sel of [P, `body.vscode-light${P.slice(4)}`, `body.vscode-high-contrast${P.slice(4)}`]) {
    assert.ok(of(LOOK_RULES, sel)['--cc-quiet'], `--cc-quiet is set for ${sel}`);
  }
  assert.equal(of(LOOK_RULES, `body.vscode-high-contrast${P.slice(4)}`)['--cc-quiet'], 'var(--vscode-descriptionForeground)', "in a high contrast theme the theme's description colour");
});

test('a layer over the button inside its padding: a hidden copy of the words first, the count at the far end of their line, on their baseline', () => {
  const b = of(LOOK_RULES, BUTTON);
  assert.equal(b.position, 'relative', 'the button holds the layer');
  const l = of(LOOK_RULES, LAYER);
  assert.deepEqual([l.position, l.inset, l.padding, l.margin], ['absolute', '0', 'inherit', '0'], "over the button, inside the button's own padding");
  assert.equal(of(CHAT_RULES, '.question.cc-ask .q-count')['align-self'], 'center', 'the page centres the count elsewhere');
  assert.equal(l['align-self'], 'stretch', 'the layer as tall as the button: centred, it would be as tall as its lines and a second line would show under the button');
  assert.deepEqual([l.display, l['flex-wrap'], l['place-content'], l['align-items'], l.gap], ['flex', 'wrap', 'flex-start space-between', 'baseline', '1em 8px'],
    "the copy and the count 8px apart at least, on one baseline, the count at the line's far end, a line that does not fit 1em further down");
  assert.equal(l.overflow, 'clip', 'a second line is cut off: the count is not shown at all where it does not fit');
  assert.equal(l['pointer-events'], 'none', 'a click goes to the button');
  assert.deepEqual([l['font-size'], l['font-weight']], ['inherit', 'inherit'], "the copy in the button's words' own font, as wide as they are");
  const copy = of(LOOK_RULES, COPY);
  assert.equal(copy.content, 'attr(data-beside-label) / ""', 'the copy is the words the page puts in data-beside-label, read out as nothing');
  assert.equal(copy.visibility, 'hidden');
  /* An empty count stays hidden by the page's own rule, which the layer's does not reach. */
  assert.ok(LAYER.endsWith(':not(:empty)'));
  assert.equal(of(CHAT_RULES, '.question.cc-ask .q-count:empty').display, 'none');
});

test("the button's words 30px in and the count 8px from its right edge, the button having no border", () => {
  assert.equal(of(CHAT_RULES, '.question.cc-ask.cc-tabs .perm-actions button.q-submit')['border-width'], '0', "the card's main button has no border, its edge a ring inside it");
  const [left, right] = of(LOOK_RULES, BUTTON)['padding-inline'].split(' ').map(parseFloat);
  assert.deepEqual([left, right], [30, 8]);
});

test('the rules are read after the page sheet, over its count rules, and none reaches a Codex page', () => {
  const styles = pageFiles.STYLES.map((s) => s[1]);
  assert.ok(styles.indexOf('chat.css') >= 0 && styles.indexOf('chat.css') < styles.indexOf('claude-look.css'), 'claude-look.css comes after chat.css');
  for (const old of ['.question.cc-ask .q-count', '.question.cc-ask.cc-tabs .perm-actions button.q-submit .q-count']) {
    assert.ok(CHAT_RULES.some((r) => r.selector === old), `chat.css has ${old}`);
    assert.ok(wins(LAYER, old), `the layer's rule wins over ${old}`);
  }
  for (const sel of [BUTTON, LAYER, COPY, WORDS, SPACE, LIT]) {
    const r = LOOK_RULES.filter((x) => x.selector === sel);
    assert.ok(r.length, `claude-look.css has ${sel}`);
    assert.ok(sel.startsWith(P), `${sel} stays off a Codex page`);
    assert.match(sel, /\.cc-tabs\b/, "only on a Claude Code page in the new look (cc-tabs), not on an OpenCode page's card");
  }
});

/* ---------- the page's own pageQuestions, on fake elements ---------- */

const from = PAGE.indexOf('  function pageQuestions(entry, boxes, labels, isAnswered) {');
const to = PAGE.indexOf("\n  /* One question on Claude Code's card", from);
assert.ok(from > 0 && to > from, 'the page has pageQuestions');
const PAGER = PAGE.slice(from, to);

/* A question card of `n` questions as ccAskCard leaves it for pageQuestions, on a Claude Code page in the new look
   (`tabs`) or not; answered(i) says whether question i is answered. */
function card(n, tabs, answered) {
  const timers = [];
  const deps = { el, put: (node, text) => { if (node.textContent !== text) node.textContent = text; }, setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout: () => {} };
  const pageQuestions = new Function(...Object.keys(deps), `${PAGER}\nreturn pageQuestions;`)(...Object.values(deps));
  const entry = { el: fakeEl('div'), form: fakeEl('form'), actions: fakeEl('div'), submit: fakeEl('button'), hint: fakeEl('div'), ccTabs: tabs };
  entry.actions.append(entry.submit);
  const boxes = Array.from({ length: n }, () => ({ hidden: false }));
  pageQuestions(entry, boxes, Array.from({ length: n }, (_, i) => `Q${i + 1}`), answered);
  return entry;
}
const wordsOf = (entry) => entry.qCount.querySelector('.q-count-words');

test("on a Claude Code page the count's words are in a span of their own inside the button, and the button's words are copied to data-beside-label", () => {
  const done = new Set([0]);
  const c = card(2, true, (i) => done.has(i));
  assert.equal(c.qCount.parentNode, c.submit, 'inside the main button');
  assert.equal(c.submit.textContent, 'Next question1 of 2 answered', 'the button reads its words, then the count');
  assert.ok(wordsOf(c), 'the count holds a span for its words');
  assert.equal(wordsOf(c).textContent, '1 of 2 answered');
  assert.equal(c.qCount.textContent, '1 of 2 answered', 'and nothing else');
  assert.equal(c.qCount.dataset.besideLabel, 'Next question', "the copy of the button's words");
  assert.equal(c.submit.disabled, false, 'the question shown is answered: Next question can be pressed');

  c.showQuestion(1);
  assert.equal(c.qCount.dataset.besideLabel, 'Submit answers', 'on the last one the copy follows the words');
  assert.equal(c.submit.textContent, 'Submit answers1 of 2 answered');
  assert.equal(c.submit.disabled, true, 'Submit answers waits for the other answer');
  assert.equal(wordsOf(c).textContent, '1 of 2 answered', 'the words kept in their span after the button is written again');
  assert.equal(c.qCount.children.length, 1, 'one span, not one more for each time the card is painted');
  c.paintPages();
  c.paintPages();
  assert.equal(c.qCount.children.length, 1);
  assert.equal(c.qCount.textContent, '1 of 2 answered');
});

test('the count follows the answers: a new count in a new span, none once all are answered', () => {
  const done = new Set([0]);
  const c = card(3, true, (i) => done.has(i));
  assert.equal(wordsOf(c).textContent, '1 of 3 answered');
  done.add(1);
  c.paintPages();
  assert.equal(c.qCount.textContent, '2 of 3 answered');
  assert.equal(wordsOf(c).textContent, '2 of 3 answered', 'the new count in its span');
  assert.equal(c.qCount.children.length, 1);
  done.add(2);
  c.paintPages();
  assert.equal(c.qCount.textContent, '', 'all answered: the count is empty, and the page hides an empty one');
  assert.equal(c.qCount.children.length, 0);
  assert.equal(c.submit.textContent, 'Submit answers');
});

test("a card that is not the new look's keeps its count beside the button, its words as they were", () => {
  const c = card(2, false, (i) => i === 0);
  assert.equal(c.qCount.parentNode, c.actions, 'beside the button');
  assert.equal(c.qCount.textContent, '1 of 2 answered');
  assert.equal(wordsOf(c), null, 'no span of its own');
  assert.equal(c.qCount.dataset.besideLabel, undefined, 'no copy of the button words');
});
