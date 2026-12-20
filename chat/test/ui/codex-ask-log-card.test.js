// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that a Codex page answers the model's questions in a reply in one place only, as Codex's own page does: the
 * card over the message box (media/codex-ask.js), which steers the answers into the turn that asked. The question card
 * chat.js draws for those questions in the log (createAsk) gives way there to the questions' words: nothing of it that
 * can be picked is left showing (media/codex-ask.css), and it sends nothing, so no answer waits in the queue for a turn
 * that is waiting on it. A question Codex's card cannot answer, and the card on the other pages, are unchanged: a pick
 * is sent as the next message.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const A = require('../../media/asks.js');
const CA = require('../../media/codex-ask.js');
const { el: fakeEl, fire } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-ask.css'), 'utf8');

/* chat.js's question form, the answered row's box and the card of questions in a reply, as the page has them. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a);
  assert.ok(a > 0 && b > a, `the page has ${from.trim()}`);
  return PAGE.slice(a, b);
}
const FORM = slice('  function questionForm(entry, item) {', '\n  /* Several questions on Claude Code');
const BOX = slice('  function answeredRow(entry) {', '\n  /* Show all options');
const ASK = slice('  function createAsk(entry, item) {', '\n  function create(item) {');

/* The elements of codex-fake-page with the few calls these functions make beyond it. */
function el(tag, cls, text) {
  const e = fakeEl(tag, cls, text);
  e.appendChild = (k) => { e.append(k); return k; };
  e.replaceWith = (k) => {
    const p = e.parent;
    if (!p) return;
    if (k.parent) k.remove();
    k.parent = p;
    p.children.splice(p.children.indexOf(e), 1, k);
    e.parent = null;
  };
  e.querySelectorAll = (sel) => {
    const out = [];
    const walk = (x) => { for (const c of x.children) { if (sel === 'input' ? c.tagName === 'INPUT' : false) out.push(c); walk(c); } };
    walk(e);
    return out;
  };
  return e;
}
const inputsOf = (node, out = []) => { for (const c of node.children) { if (c.tagName === 'INPUT') out.push(c); inputsOf(c, out); } return out; };

/* The card for `item` on a page of `agent`, and what the page posted to its host. */
function card(agent, item) {
  const posted = [];
  const make = new Function('el', 'A', 'api', 'AGENT', 'window', 'metaRow', 'stampIn', 'stamp', 'clock', 'restoreAnswer', 'answerText', 'paintAllOptions',
    'askedWords', 'pageQuestions', 'put', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${FORM}\n${BOX}\n${ASK}\nreturn { createAsk, fillAsk, sendAsk };`);
  const metaRow = () => { const meta = el('div', 'meta'); const time = el('span', 'time'); meta.appendChild(time); return { meta, time }; };
  const none = () => {};
  const pg = make(el, A, { postMessage: (m) => posted.push(m) }, agent, { CodexAsk: CA }, metaRow, none, () => '', () => '', none, () => '', none, () => ({}), none, none);
  const entry = { item: null };
  pg.createAsk(entry, item);
  entry.item = item;
  pg.fillAsk(entry, item);
  /* Picks `word` as a click on its option would: the radio checked and the form told of the change. */
  const pick = (word) => {
    const i = inputsOf(entry.form).find((x) => x.value === word);
    assert.ok(i, `the card offers ${word}`);
    i.checked = true;
    fire(entry.form, 'change', { target: i });
  };
  return { entry, posted, pick, send: () => pg.sendAsk(entry) };
}

const QUESTIONS = [{ id: 'q0', title: 'Which color?', options: ['Red', 'Green', 'Blue'] }];
/* The questions as the Codex engine gives them (src/engines/codex/native.js questions()): Codex's card answers them by
   the message's id. Without that id, Codex's card has nothing to answer them by. */
const asked = (detail = { itemId: 'm1', questions: QUESTIONS }) => ({ id: 'questions:m1', kind: 'other', otherKind: 'agentMessage', title: 'Codex asks: Which color?',
  status: 'done', text: 'Which color?\n- Red\n- Green\n- Blue', detail, turn: 1, at: 1000 });

test("on a Codex page the log's card of questions Codex's own card answers sends nothing: a pick, or Send, posts no message to queue", () => {
  assert.ok(CA.askOf(asked()), "Codex's card answers these questions");
  const c = card('Codex', asked());
  c.pick('Red');
  c.send();
  assert.deepEqual(c.posted, [], 'no message for the queue, which the turn waiting on the answer would never read');
  assert.equal(c.entry.form.inert, true, 'nothing in it takes a click or a key');
});

test("on a Codex page, once the questions' words are drawn, nothing of the log's card that can be picked is left showing", () => {
  const hidden = new Set([...CSS.matchAll(/body\.cx-tl \.question\.q-async:has\(> \.cx-ask-text\) > \.([\w-]+)/g)].map((m) => m[1]));
  assert.ok(hidden.size, 'codex-ask.css hides parts of the card');
  const c = card('Codex', asked());
  const shown = c.entry.el.children.map((k) => String(k.className).split(/\s+/)[0]).filter((cls) => cls !== 'meta' && !hidden.has(cls));
  assert.deepEqual(shown, [], "only the row's time stays beside the questions' words; the form and its box are put away");
});

test("a question Codex's card cannot answer, and the card on the other pages, still send a pick as the next message", () => {
  const bare = asked({ questions: QUESTIONS });
  assert.equal(CA.askOf(bare), null, 'with no message id Codex has no card for it');
  for (const [agent, item] of [['Codex', bare], ['Claude Code', asked()], ['OpenCode', asked()]]) {
    const c = card(agent, item);
    assert.equal(c.entry.form.inert, false, agent);
    c.pick('Green');
    assert.deepEqual(c.posted, [{ type: 'send', text: 'Green' }], agent);
  }
});
