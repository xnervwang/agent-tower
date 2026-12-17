// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The numbers on Claude Code's cards hidden while the focus is where a key types rather than answers, as the Claude Code
 * panel's new look hides them (media/claude-look.css): the 4 before the request card's box for other words while the
 * focus is in that box, and every answer's number of a question while the focus is on its last answer, Other, or in
 * Other's box. A hidden number keeps its room, so the words beside it do not move; the boxes keep their own names for a
 * screen reader, and the keys do what they did. No rule of it reaches a Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');
const { topLevel } = require('./css-rules');
const { fakeEl } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const BASE = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const DENY = 'body:not([data-agent="Codex"]) .permission:not(.settled) .perm-deny-row:focus-within .perm-key';
const ASK = 'body:not([data-agent="Codex"]) .question.cc-ask:not(.settled) .q-field:has(> .q-other-row:focus-within) > .q-option > .q-num';

/* Every rule of the sheet, also those inside @media and @container blocks: { selector, decl } for each selector. */
function everyRule(css) {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const head = m[1].trim();
    if (head.startsWith('@')) continue;
    const decl = {};
    for (const part of m[2].split(';')) {
      const at = part.indexOf(':');
      if (at > 0) decl[part.slice(0, at).trim()] = part.slice(at + 1).trim().replace(/\s+/g, ' ');
    }
    for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ selector, decl });
  }
  return out;
}
const LOOK_RULES = everyRule(LOOK);
const BASE_RULES = everyRule(BASE);
const of = (rules, selector) => Object.assign({}, ...rules.filter((r) => r.selector === selector).map((r) => r.decl));

/* chat.js's question form, run on stand-in elements as the page builds a Claude Code question card. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a);
  assert.ok(a > 0 && b > a, `the page has ${from.trim()}`);
  return PAGE.slice(a, b);
}
const FORM = slice('  function questionForm(entry, item) {', "\n  /* An answered question's row");
function el(tag, cls, text) {
  const e = fakeEl(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  e.appendChild = (k) => { e.append(k); return k; };
  e.insertBefore = (k, ref) => { if (k.parent) k.remove(); const i = ref ? e.children.indexOf(ref) : -1; k.parent = e; if (i < 0) e.children.push(k); else e.children.splice(i, 0, k); return k; };
  e.querySelectorAll = (sel) => { const out = []; const walk = (x) => { for (const c of x.children) { if (sel === 'input' && c.tagName === 'INPUT') out.push(c); walk(c); } }; walk(e); return out; };
  return e;
}
function askCard(ccTabs) {
  const words = (f) => ({ question: f.title || '', header: f.description || '' });
  const make = new Function('el', 'AGENT', 'askedWords', 'put', `${FORM}\nreturn { questionForm };`);
  const pg = make(el, 'Claude Code', words, (node, t) => { node.textContent = t; });
  const entry = { item: null, ccAsk: true, ccTabs, el: el('div', 'question cc-ask'), form: el('form', 'q-form'), actions: el('div', 'perm-actions'), submit: el('button', 'q-submit'), hint: el('div', 'prompt-hint') };
  entry.askHead = el('div', 'q-card-head');
  entry.askTitle = el('span', 'q-card-title');
  entry.askHead.append(entry.askTitle);
  entry.el.append(entry.askHead, entry.form, entry.actions);
  const options = (list) => list.map((o) => ({ value: o, label: o, description: `${o} words` }));
  pg.questionForm(entry, { requestId: 'req-dd7', fields: [
    { key: 'q1', type: 'choice', title: 'Which fruit?', description: 'Fruit', options: options(['Apple', 'Banana']), otherKey: 'q1:other' },
    { key: 'q2', type: 'multi', title: 'Which colours?', description: 'Colours', options: options(['Red', 'Blue', 'Green']), otherKey: 'q2:other' },
  ] });
  return entry;
}
const classes = (e) => String(e.className).split(/\s+/).filter(Boolean);

test("with the focus in the box for other words, the request card's 4 before it is hidden and keeps its room", () => {
  const rules = LOOK_RULES.filter((r) => r.selector === DENY);
  assert.equal(rules.length, 1, `claude-look.css has one rule for ${DENY}`);
  assert.deepEqual(rules[0].decl, { visibility: 'hidden' }, 'it hides the number and changes nothing else');
  /* The number's room is its own width, which hiding it does not take away: the box's words stay 30px in. */
  const key = of(LOOK_RULES, 'body:not([data-agent="Codex"]) .permission:not(.settled) .perm-deny-row .perm-key');
  assert.deepEqual([key.flex, key.width, key['min-width']], ['none', '16px', '16px']);
  /* The page's row: the number and the box side by side in one label, the box an input with a name of its own. */
  assert.match(PAGE, /entry\.denyRow = el\('label', 'perm-deny-row'\);\s*entry\.denyRow\.append\(el\('span', 'perm-key', String\(entry\.decide\.length \+ 1\)\), entry\.denyBox\);/);
  assert.match(PAGE, /entry\.denyBox = el\('input', 'perm-deny'\);\s*entry\.denyBox\.type = 'text';/);
  assert.match(PAGE, /entry\.denyBox\.setAttribute\('aria-label', `Tell \$\{told\} what to do instead\. Enter denies the request with these words\.`\);/,
    'the box is named by its own label, not by the number beside it');
});

test("with the focus on Other or in its box, none of the question's answers shows its number", () => {
  const rules = LOOK_RULES.filter((r) => r.selector === ASK);
  assert.equal(rules.length, 1, `claude-look.css has one rule for ${ASK}`);
  assert.deepEqual(rules[0].decl, { visibility: 'hidden' }, 'it hides the numbers and changes nothing else');
  /* What the rule reaches on the card the page builds: each question a .q-field whose own children are its answers,
     each answer's number its first child, and Other the last answer, holding its pick and its box. */
  for (const ccTabs of [true, false]) {
    const card = askCard(ccTabs);
    const fields = card.form.children.filter((c) => classes(c).includes('q-field'));
    assert.equal(fields.length, 2, 'one field for each question');
    for (const f of fields) {
      const answers = f.children.filter((c) => classes(c).includes('q-option'));
      const other = answers[answers.length - 1];
      assert.ok(classes(other).includes('q-other-row'), 'Other is the last answer of the question, a child of its field');
      assert.equal(answers.filter((a) => classes(a).includes('q-other-row')).length, 1, 'one Other for each question');
      for (const a of answers) {
        assert.equal(a.tagName, 'LABEL');
        assert.ok(classes(a.children[0]).includes('q-num'), 'each answer starts with its number');
      }
      assert.deepEqual(answers.map((a) => a.children[0].textContent), answers.map((_, i) => String(i + 1)), 'numbered from 1, Other too');
      const inOther = other.children.filter((c) => c.tagName === 'INPUT');
      assert.deepEqual(inOther.map((i) => [i.type, String(i.className)]), [[f === fields[0] ? 'radio' : 'checkbox', ''], ['text', 'q-other']],
        "Other's row holds its pick and its box, so the focus on either is the focus within it");
      assert.equal(inOther[1].getAttribute('aria-label'), 'Your own answer', "Other's box keeps its own name for a screen reader");
    }
  }
});

test('hiding a number takes no room from the words: no rule takes a number out of the layout', () => {
  const number = /\.(perm-key|q-num)$/;
  for (const [name, rules] of [['claude-look.css', LOOK_RULES], ['chat.css', BASE_RULES]]) {
    for (const r of rules.filter((x) => number.test(x.selector))) {
      if (r.decl.visibility) assert.ok([DENY, ASK].includes(r.selector) && r.decl.visibility === 'hidden', `${name}: ${r.selector} is one of the two rules that hide a number`);
      if (r.decl.display === 'none') assert.match(r.selector, /\.settled/, `${name}: ${r.selector} drops the numbers only once the card is answered`);
      assert.ok(!('content' in r.decl), `${name}: ${r.selector} leaves the number's words as they are`);
    }
  }
});

test('the keys do what they did: a digit typed in either box is typed, and 4 still takes the focus to the box', () => {
  const fns = slice('  function inTextField(el) {', '\n  /* Whether Enter answers');
  const { keysAnswer } = new Function(`${fns}\nreturn { keysAnswer };`)();
  const box = { tagName: 'TEXTAREA' };
  assert.equal(keysAnswer({ tagName: 'INPUT', type: 'text' }, box, 60000, false), false, 'with the focus in a box on a card, 1 to 9 are typed into it');
  assert.equal(keysAnswer({ tagName: 'BUTTON' }, box, 0, false), true, 'with the focus on an answer, they answer');
  assert.match(PAGE, /if \(entry && AGENT !== 'Codex' && e\.key === \(entry\.choiceKey \? entry\.denyKey : '4'\) && !entry\.denyBox\.hidden && !entry\.denyBox\.disabled && entry\.el\.contains\(entry\.denyBox\)\) \{ e\.preventDefault\(\); entry\.denyBox\.focus\(\); return; \}/,
    "4 takes the focus to the box, whose number then hides, on a Claude Code or OpenCode page");
});

test('no rule of it reaches a Codex page, and the sheet comes after the page\'s own', () => {
  for (const s of [DENY, ASK]) assert.ok(s.startsWith('body:not([data-agent="Codex"]) '), `${s} leaves a Codex page out`);
  const names = pageFiles.STYLES.filter((s) => s[0] === 'media').map((s) => s[1]);
  assert.ok(names.includes('chat.css') && names.indexOf('claude-look.css') > names.indexOf('chat.css'), 'claude-look.css is loaded after chat.css');
});
