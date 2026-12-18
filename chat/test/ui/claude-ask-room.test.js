// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room of a Claude Code question's card over the message box (media/claude-ask-room.js and .css), as the Claude
 * Code panel's new look sizes its card: the steps of the view it is under, the card's room and its questions' box,
 * which alone scrolls, the marks for more of the box above and below, and the row under the box that says how many
 * answers it cuts and whose button scrolls on to them. The figures are the panel's, read in a window 1242px wide.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../../media/claude-ask-room.js');
const { STYLES, SCRIPTS } = require('../../src/ui/page-files.js');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-ask-room.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const rule = (sel) => {
  const at = CSS.indexOf(`${sel} {\n`);
  assert.ok(at >= 0, `claude-ask-room.css has ${sel}`);
  return CSS.slice(at, CSS.indexOf('}', at));
};
const CARD = 'body[data-agent="Claude Code"] .question.cc-ask.cc-tabs.docked:not(.settled)';

test('the steps of the view a card is under, as the panel lists them', () => {
  assert.deepEqual(R.TIERS, [600, 480, 400, 360, 330, 300]);
  assert.deepEqual(R.tiersOf(797), []);
  assert.deepEqual(R.tiersOf(697), []);
  assert.deepEqual(R.tiersOf(597), [600]);
  assert.deepEqual(R.tiersOf(497), [600]);
  assert.deepEqual(R.tiersOf(397), [600, 480, 400]);
  assert.deepEqual(R.tiersOf(299), [600, 480, 400, 360, 330, 300]);
  assert.deepEqual(R.tiersOf(470, 1.25), [600, 480, 400], 'with larger text, a step below 600 comes sooner, up to 600');
  assert.deepEqual(R.tiersOf(650, 1.25), [], 'and never above 600');
});

test('a question has words besides its title with more than one paragraph or a paragraph too long for a title', () => {
  assert.equal(R.hasText('Tea or coffee?'), false);
  assert.equal(R.hasText('x'.repeat(240)), false);
  assert.equal(R.hasText('x'.repeat(241)), true);
  assert.equal(R.hasText('Some background.\n\nTea or coffee?'), true);
  assert.equal(R.hasText('One line\nand the next of the same paragraph?'), false);
});

/* The panel's box over its question of four answers and Other, 271px high from 135.5, its words' rows as read there,
   scrolled `by`. */
const LABELS = [[331, 350.5], [379.5, 399], [428, 447.5], [476.5, 496], [524.5, 544]];
const ANSWERS = [[330.9, 379.4], [379.4, 427.8], [427.8, 476.2], [476.2, 524.6], [524.6, 556.1]];
const at = (list, by = 0) => list.map(([top, bottom]) => ({ top: top - by, bottom: bottom - by }));

test('the row says how many answers are below what shows, then how many above once none is below', () => {
  assert.deepEqual(R.moreOf(135.5, 271, 0, at(LABELS), undefined), { above: 0, below: 3 }, 'three under the box');
  assert.deepEqual(R.wordsOf({ above: 0, below: 3 }), { n: 3, words: '3 more options', down: true });
  assert.deepEqual(R.wordsOf({ above: 0, below: 1 }), { n: 1, words: '1 more option', down: true });
  assert.deepEqual(R.wordsOf({ above: 2, below: 0 }), { n: 2, words: '2 more options', down: false });
  assert.deepEqual(R.wordsOf({ above: 0, below: 0 }), { n: 0, words: '', down: false });
  assert.deepEqual(R.moreOf(135.5, 271, 150, at(LABELS, 150), 14), { above: 0, below: 0 }, 'scrolled down to its end, every answer shows');
  assert.equal(R.moreOf(135.5, 450, 0, at(LABELS), undefined), null, 'no row while every answer fits');
  assert.equal(R.moreOf(135.5, 408, 0, at(LABELS), undefined), null, 'within a pixel');
  assert.equal(R.moreOf(135.5, 400, 0, at(LABELS), 14), null, 'with the row shown, the box would hold every answer without it: no row');
  assert.notEqual(R.moreOf(135.5, 390, 0, at(LABELS), 14), null, 'and it stays while they would not fit');
});

test('the button scrolls on to the first answer cut at the box\'s foot, 16px under its top, else by the box less 32px, or back up', () => {
  assert.equal(R.stepOf(135.5, 271, 0, at(ANSWERS), 3), 379.4 - 135.5 - 16);
  assert.equal(R.stepOf(135.5, 271, 0, at([[140, 420]]), 1), 271 - 32, 'an answer that is nearly at the top');
  assert.equal(R.stepOf(135.5, 271, 120, at(ANSWERS, 120), 0), 0, 'none below: back to the top');
});

test('the card\'s room, as the panel works it out from its view, its height including its padding and edge', () => {
  const card = rule(CARD);
  assert.match(card, /--rows: 36;/);
  assert.match(card, /--around: 118px;/);
  assert.match(card, /--room: max\(var\(--view, 100vh\) \* \.7, min\(var\(--rows\) \* var\(--vscode-chat-font-size, 13px\), var\(--view, 100vh\) - var\(--around\)\)\);/);
  assert.match(card, /max-height: calc\(var\(--room\) \+ 2 \* \(10px \+ 1px\)\);/);
  assert.match(rule(`${CARD}[data-view-under~="600"]`), /--around: 90px;/);
  assert.match(rule(`${CARD}[data-view-under~="600"][data-view-under~="400"]`), /--around: 82px;/);
  assert.match(rule(`${CARD}[data-view-under~="600"][data-view-under~="360"]`), /--around: 74px;/);
  /* The panel's figures: views of 797, 697 and 497px give rooms of 557.9, 487.9 and 407px. */
  const room = (view, around) => Math.max(view * 0.7, Math.min(36 * 13, view - around));
  assert.ok(Math.abs(room(797, 118) - 557.9) < 0.01 && Math.abs(room(697, 118) - 487.9) < 0.01 && room(497, 90) === 407);
});

test('only the questions\' box scrolls, its height leaving room for the row under it and the separate row of the second answer\'s button (claude-ask-always.js)', () => {
  const box = rule(`${CARD} .q-form`);
  assert.match(box, /--q-em: calc\(var\(--vscode-chat-font-size, 13px\) \* 1\.1\);/);
  assert.match(box, /max-height: calc\(clamp\(4 \* var\(--q-em\), var\(--room\) - 8\.5 \* var\(--q-em\), var\(--list-cap\)\) - var\(--count-row, 0px\) - var\(--always-row, 0px\)\);/);
  assert.match(box, /overflow-y: auto;[\s\S]*scroll-padding-block: 16px;[\s\S]*scrollbar-gutter: stable;/);
  assert.match(rule(`${CARD}[data-question-text] .q-form`), /max-height: calc\(max\(4 \* var\(--q-em\), var\(--room\) - 8\.5 \* var\(--q-em\)\) - var\(--count-row, 0px\) - var\(--always-row, 0px\)\);/);
  assert.match(rule(`${CARD}[data-more-row]`), /--count-row: round\(1\.7 \* var\(--vscode-chat-font-size, 13px\) - 8px, 1px\);/);
  /* The panel's figures with a question of a long paragraph: rooms of 557.9, 487.9, 468 and 407px, the row 14px. */
  const cap = (room, row) => Math.max(4 * 14.3, room - 8.5 * 14.3) - row;
  for (const [room, row, want] of [[557.9, 0, 436.35], [487.9, 14, 352.35], [468, 14, 332.45], [407, 14, 271.45]]) assert.ok(Math.abs(cap(room, row) - want) < 0.01, `${room}: ${want}`);
});

test('the box is marked with more of it above or below, in the quiet ink, and fades there; the row is the panel\'s', () => {
  assert.match(rule(`${CARD} .q-form.q-more-above`), /--fade-top: var\(--fade, 16px\);\n\s*border-top-color: var\(--at-ink-quiet\);/);
  assert.match(rule(`${CARD} .q-form.q-more-below`), /--fade-bottom: var\(--fade, 16px\);\n\s*border-bottom-color: var\(--at-ink-quiet\);/);
  assert.match(CSS, /mask-image: linear-gradient\(#0000004d, #000 var\(--fade-top, 0px\) calc\(100% - var\(--fade-bottom, 0px\)\), #0000004d\);/);
  const row = rule(`${CARD} .q-more-options`);
  assert.match(row, /height: var\(--count-row\);\n\s*margin-block: -8px 8px;/);
  const step = rule('body[data-agent="Claude Code"] .question.cc-ask.cc-tabs .q-more-step');
  assert.match(step, /margin: 2px;\n\s*padding: 1px 6px;[\s\S]*color: var\(--at-ink-read\);\n\s*font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* \.85\);\n\s*font-weight: 500;/);
  assert.match(rule(`${CARD}[data-view-under~="360"] .q-more-options`), /display: none;/);
});

test('the page holds the card through this file once the card is filled, after the file whose view it uses', () => {
  assert.match(PAGE, /dockAsk\(entry, !decided\);\n(?:(?!\n\s*break;)[\s\S])*?\n\s*if \(entry\.ccTabs && typeof window !== 'undefined' && window\.ClaudeAskRoom\) window\.ClaudeAskRoom\.paint\(entry\.el, entry\.form, document\);/);
  const scripts = SCRIPTS.map((f) => f[1]);
  const styles = STYLES.map((f) => f[1]);
  assert.ok(scripts.indexOf('claude-ask-room.js') > scripts.indexOf('claude-command-cap.js') && scripts.indexOf('claude-ask-room.js') < scripts.indexOf('chat.js'));
  assert.ok(styles.indexOf('claude-ask-room.css') > styles.indexOf('claude-folded-ask.css') && styles.indexOf('claude-folded-ask.css') > styles.indexOf('chat.css'));
});

/* ---------- a card held by paint over a page whose elements report the panel's figures ---------- */
function el(tag, cls) {
  const e = { tagName: tag.toUpperCase(), className: cls || '', children: [], parentNode: null, hidden: false, attrs: {}, dataset: {}, style: { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } },
    listeners: {}, isConnected: true, scrollTop: 0, scrollHeight: 0, clientHeight: 0, clientTop: 1, offsetHeight: 0, textContent: '', rect: { top: 0, bottom: 0 } };
  e.classList = { add: (c) => { if (!e.className.split(' ').includes(c)) e.className = `${e.className} ${c}`.trim(); }, remove: (...cs) => { e.className = e.className.split(' ').filter((x) => !cs.includes(x)).join(' '); },
    contains: (c) => e.className.split(' ').includes(c), toggle: (c, on) => { if (on) e.classList.add(c); else e.classList.remove(c); return on; } };
  e.setAttribute = (k, v) => { e.attrs[k] = String(v); };
  e.getAttribute = (k) => (k in e.attrs ? e.attrs[k] : null);
  e.removeAttribute = (k) => { delete e.attrs[k]; };
  e.toggleAttribute = (k, on) => { if (on) e.attrs[k] = ''; else delete e.attrs[k]; };
  e.append = (...ks) => { for (const k of ks) { if (typeof k === 'string') { e.textContent += k; continue; } k.parentNode = e; e.children.push(k); e.textContent += k.textContent; } };
  e.replaceChildren = () => { e.children = []; e.textContent = ''; };
  e.after = (k) => { const p = e.parentNode; k.parentNode = p; p.children.splice(p.children.indexOf(e) + 1, 0, k); };
  e.remove = () => { const p = e.parentNode; if (p) p.children.splice(p.children.indexOf(e), 1); e.parentNode = null; };
  e.addEventListener = (t, fn) => { (e.listeners[t] = e.listeners[t] || []).push(fn); };
  e.removeEventListener = () => {};
  e.getBoundingClientRect = () => e.rect;
  const all = () => { const out = []; const walk = (x) => { for (const c of x.children) { out.push(c); walk(c); } }; walk(e); return out; };
  e.querySelectorAll = (sel) => {
    if (sel === '.q-field') return all().filter((c) => c.classList.contains('q-field'));
    if (sel === '.q-option > span:not(.q-num):not(.q-hint)') return all().filter((c) => c.tagName === 'SPAN' && c.parentNode.classList.contains('q-option') && !c.classList.contains('q-num') && !c.classList.contains('q-hint'));
    if (sel === '.q-option') return all().filter((c) => c.classList.contains('q-option'));
    if (sel === '.q-card-head .q-tab') return all().filter((c) => { if (!c.classList.contains('q-tab')) return false; for (let x = c.parentNode; x && x !== e; x = x.parentNode) if (x.classList.contains('q-card-head')) return true; return false; });
    throw new Error(`selector ${sel}`);
  };
  e.querySelector = (sel) => (sel === 'legend' ? all().find((c) => c.tagName === 'LEGEND') || null : null);
  e.closest = (sel) => { for (let x = e; x; x = x.parentNode) if (sel === '.q-more-step' && x.classList.contains('q-more-step')) return x; return null; };
  return e;
}
function held(question) {
  const doc = {
    createElement: (t) => el(t),
    getElementById: () => null,
    body: { offsetHeight: 0 },
    defaultView: { innerHeight: 797, getComputedStyle: () => ({ fontSize: '13px' }), setTimeout: (fn) => { fn(); return 1; } },
  };
  const card = el('div', 'question cc-ask cc-tabs docked');
  const qBox = el('div', 'q-box');
  const form = el('form', 'q-form');
  const field = el('fieldset', 'q-field');
  const legend = el('legend');
  legend.textContent = question;
  field.append(legend);
  for (const [i, [top, bottom]] of ANSWERS.entries()) {
    const row = el('label', 'q-option');
    row.rect = { top, bottom };
    const words = el('span');
    words.rect = { top: LABELS[i][0], bottom: LABELS[i][1] };
    row.append(el('span', 'q-num'), el('input'), words);
    field.append(row);
  }
  form.append(field);
  qBox.append(form);
  card.append(qBox);
  Object.assign(form, { clientHeight: 271, scrollHeight: 421, rect: { top: 134.5, bottom: 407.5 } });
  R.paint(card, form, doc);
  return { card, form, qBox, doc };
}

test('held, the card has its view and steps, the box its marks, and the row its words and arrow under the box', () => {
  const { card, form, qBox } = held('Tea or coffee?');
  assert.equal(card.style.props['--view'], '797px');
  assert.equal(card.getAttribute('data-view-under'), '');
  assert.equal(card.getAttribute('data-question-text'), null);
  assert.ok(form.classList.contains('q-more-below') && !form.classList.contains('q-more-above'));
  const row = qBox.children[1];
  assert.ok(row && row.className === 'q-more-options', 'the row right after the box');
  assert.deepEqual([row.getAttribute('aria-hidden'), card.getAttribute('data-more-row')], ['true', '']);
  const step = row.children[0];
  assert.equal(step.className, 'q-more-step');
  assert.equal(step.textContent, '3 more options');
  assert.equal(step.children[0].className, 'q-more-arrow cc-arrow-down');
  const down = { button: 0, prevented: false, preventDefault() { this.prevented = true; } };
  for (const fn of row.listeners.mousedown) fn(down);
  assert.equal(down.prevented, true, 'a press keeps the focus where it was');
  for (const fn of row.listeners.click) fn({ target: step });
  assert.equal(form.scrollTop, 379.4 - 135.5 - 16, 'on to Alpha two, cut at the foot');
});

test('a long question is marked as one with words besides its title; an answered card lets go', () => {
  const { card, form, qBox, doc } = held('x'.repeat(300));
  assert.equal(card.getAttribute('data-question-text'), '');
  card.classList.add('settled');
  R.paint(card, form, doc);
  assert.deepEqual([qBox.children.length, card.getAttribute('data-more-row'), card.getAttribute('data-view-under'), card.style.props['--view']], [1, null, null, undefined]);
  assert.ok(!form.classList.contains('q-more-below'));
});
