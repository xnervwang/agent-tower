// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The second answer of a Claude Code question's card (media/claude-ask-always.js, wired in media/chat.js ccAskCard,
 * fill and answerAsk): a button after Submit answer, shown while the question waits and its request offers a grant,
 * "Yes, and don't ask again" for a grant that names nothing and the words of a request's second answer for one that
 * names rules, as the Claude Code panel's card has them. Pressing it sends the card's answers as they are, with
 * `always` and the place the grant goes to, without waiting for every question to be answered, as the panel's card
 * does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fakeEl } = require('./codex-fake-page');
const AA = require('../../media/claude-ask-always.js');
const P = require('../../media/chat.js');
const { grantOffer } = require('../../../src/engines/claude/mapper.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

function mk(tag, cls, text) {
  const e = fakeEl(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  e.toggleAttribute = (k, on) => { if (on) e.setAttribute(k, ''); else e.removeAttribute(k); return !!on; };
  return e;
}
/* A question card's answer row with its main button, as ccAskCard has it. */
function card() {
  const actions = mk('div', 'perm-actions');
  const submit = mk('button', 'primary q-submit', 'Submit answer');
  const cancel = mk('button', 'q-cancel', 'Cancel');
  actions.append(submit, cancel);
  return { el: mk('div', 'question cc-ask'), actions, submit, cancel, sent: false };
}
const NAMED = [{ type: 'addRules', rules: [{ toolName: 'AskUserQuestion' }], behavior: 'allow', destination: 'localSettings' }];
const named = grantOffer({ permission_suggestions: NAMED });
const o = (kept = '') => ({ P, agent: 'Claude Code', kept });

test('the button stands right after Submit answer, hidden until the card is filled, and presses only while shown', () => {
  const entry = card();
  let pressed = 0;
  const b = AA.make(mk, entry, () => { pressed++; });
  assert.deepEqual(entry.actions.children.map((c) => c.className), ['primary q-submit', 'q-always', 'q-cancel']);
  assert.equal(b.type, 'button');
  assert.equal(b.hidden, true);
  b.click();
  assert.equal(pressed, 0, 'a hidden button does nothing');
  AA.paint(b, entry, { grant: {}, decision: null }, o());
  b.click();
  b.disabled = true;
  b.click();
  assert.equal(pressed, 1, 'once shown, a click presses it, but not while it is disabled');
});

test('a grant that names nothing reads "Yes, and don\'t ask again", as the panel\'s card words it', () => {
  const entry = card();
  const b = AA.make(mk, entry, () => {});
  AA.paint(b, entry, { grant: {}, decision: null }, o());
  assert.equal(b.hidden, false);
  assert.equal(b.textContent, "Yes, and don't ask again");
  assert.equal(entry.el.getAttribute(AA.MARK), '', 'the card is marked, which gives the button a row of its own and takes that row from the questions\' box');
  assert.deepEqual(AA.sent({ grant: {} }, P, 'userSettings'), { always: true }, 'and it names no place to keep it in');
});

test('a grant that names rules says what it allows and where; the place is the one last chosen, if the grant offers it', () => {
  const entry = card();
  const b = AA.make(mk, entry, () => {});
  const item = { grant: named, decision: null };
  AA.paint(b, entry, item, o());
  assert.equal(b.textContent, 'Yes, allow AskUserQuestion for this project (just you)');
  assert.deepEqual(AA.sent(item, P, ''), { always: true, destination: 'localSettings' });
  AA.paint(b, entry, item, o('userSettings'));
  assert.equal(b.textContent, 'Yes, allow AskUserQuestion for all projects');
  assert.deepEqual(AA.sent(item, P, 'userSettings'), { always: true, destination: 'userSettings' });
});

test('no grant, or the question answered, and there is no second answer', () => {
  const entry = card();
  const b = AA.make(mk, entry, () => {});
  AA.paint(b, entry, { grant: {}, decision: null }, o());
  AA.paint(b, entry, { grant: {}, decision: 'answered' }, o());
  assert.equal(b.hidden, true);
  assert.equal(entry.el.getAttribute(AA.MARK), null);
  AA.paint(b, entry, { decision: null }, o());
  assert.equal(b.hidden, true, 'a request that suggests nothing, as the program sends with its questions, has none');
});

/* chat.js's answerAsk, run on a fake card: what it posts to the host. */
function answerAskOf(posted) {
  const a = PAGE.indexOf('  function answerAsk(entry, accepting, opts) {');
  const z = PAGE.indexOf('\n  }\n', a);
  assert.ok(a > 0 && z > a, 'the page has answerAsk with its options');
  const src = PAGE.slice(a, z + 4);
  // eslint-disable-next-line no-new-func
  return new Function('api', 'answerText', 'noteAsks', 'AAL', 'P', 'keptPlace', `${src}\nreturn answerAsk;`)(
    { postMessage: (m) => posted.push(m) }, () => 'words', () => {}, AA, P, () => 'userSettings');
}
function asked(grant) {
  const entry = card();
  entry.ccTabs = true;
  entry.item = { requestId: 'cr-q7', grant, decision: null };
  entry.values = () => ({ q0: '' });
  entry.nextQuestion = () => 1;
  entry.showQuestion = () => { entry.wentOn = true; };
  entry.askAlways = AA.make(mk, entry, () => {});
  AA.paint(entry.askAlways, entry, entry.item, o());
  return entry;
}

test('the button sends the answers as they stand, with always and the place, and does not go on to the next question', () => {
  const posted = [];
  const answerAsk = answerAskOf(posted);
  const entry = asked(named);
  entry.submit.disabled = true;
  answerAsk(entry, true, { always: true });
  assert.deepEqual(posted, [{ type: 'question', requestId: 'cr-q7', action: 'accept', values: { q0: '' }, always: true, destination: 'userSettings' }]);
  assert.equal(entry.wentOn, undefined, 'it does not go on to the question still unanswered');
  assert.equal(entry.askAlways.disabled, true);
  answerAsk(entry, true, { always: true });
  assert.equal(posted.length, 1, 'once sent it sends nothing more');
});

test('Submit answer still goes on to the next question first, and a card with no second answer sends nothing for it', () => {
  const posted = [];
  const answerAsk = answerAskOf(posted);
  const entry = asked(undefined);
  entry.submit.disabled = true;
  answerAsk(entry, true, { always: true });
  answerAsk(entry, true);
  assert.deepEqual(posted, []);
  entry.submit.disabled = false;
  answerAsk(entry, true);
  assert.equal(entry.wentOn, true, 'the main button goes on to the next question first');
  assert.deepEqual(posted, []);
});
