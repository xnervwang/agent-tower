// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the page sends when the user leaves a waiting Claude Code permission request, as the Claude Code panel does
 * (media/chat.js):
 *   - Stop sends only the stop (`abort`), whose call the program then reports as withdrawn before it ran, so that its
 *     row says Interrupted; the words in the request's deny box go to the message box, on a line after its draft, with
 *     the focus at their end, on an OpenCode page too, whose card has the box
 *   - Esc in the deny box answers the request no without those words (answer() with withoutWords), as the panel's No
 *     does on Esc, so that its row says Declined; the plan's comments still go with a plan's no
 * The page's own code is run on stand-in elements.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();

function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a > 0 && b > a, `the page has ${from.trim().slice(0, 60)}`);
  return PAGE.slice(a, b);
}

global.Event = global.Event || class { constructor(type) { this.type = type; } };
const field = (value) => ({ value, focused: false, sel: null, events: [],
  dispatchEvent(ev) { this.events.push(ev.type); }, focus() { this.focused = true; }, setSelectionRange(a, z) { this.sel = [a, z]; } });

test('Stop sends only the stop and gives the waiting request\'s words to the message box', () => {
  const fn = slice('  function stopTurn() {', '\n  stopBtn.addEventListener(');
  const run = (o = {}) => {
    const sent = [];
    const input = field(o.draft || '');
    const asked = o.none ? null : { approvalCard: !!o.approval, denyBox: { value: o.words || '', hidden: !!o.boxHidden } };
    /* No turn runs for it, so it marks none stopped (the box's placeholder, antigravity-page.test.js). */
    const stopTurn = new Function('AGENT', 'queuedNow', 'RC', 'CESC', 'NEW_LOOK', 'openPermission', 'input', 'api', 'running', 'placeholder',
      `let turnStopAsked = false;\n${fn}\nreturn stopTurn;`)(
      o.agent || 'Claude Code', o.queued || [], o.rc === undefined ? RC : o.rc, o.cesc === undefined ? RC : o.cesc, o.newLook === undefined ? true : o.newLook, () => asked, input,
      { postMessage: (m) => sent.push(m) }, () => false, () => {});
    stopTurn();
    return { sent, input, box: asked ? asked.denyBox.value : null };
  };
  const typed = run({ words: 'use t8', draft: 'draft words' });
  assert.deepEqual(typed.sent, [{ type: 'abort' }], 'only the stop is sent: no answer to the request');
  assert.deepEqual([typed.input.value, typed.input.focused, typed.input.sel, typed.input.events, typed.box],
    ['draft words\nuse t8', true, [18, 18], ['input'], 'use t8'], 'the words go after the draft on a line of their own, the focus at their end, the box left as it was');
  assert.deepEqual([run({ words: 'use t2' }).input.value], ['use t2'], 'into an empty message box, the words alone');
  const oc = run({ words: 'use t3', draft: 'draft', agent: 'OpenCode', rc: null });
  const held = run({ none: true, draft: 'draft', agent: 'OpenCode', rc: null, queued: [{ text: 'queued one' }, { text: 'queued two' }] });
  assert.deepEqual([held.sent, held.input.value, held.input.events], [[{ type: 'abort' }], 'draft', []],
    'an OpenCode page leaves the messages queued behind the turn in the queue: the message box keeps its draft alone');
  assert.deepEqual([oc.sent, oc.input.value, oc.input.focused], [[{ type: 'abort' }], 'draft\nuse t3', true], 'an OpenCode page alike');
  for (const [o, why] of [[{ words: '  ' }, 'a box of spaces'], [{ none: true }, 'no request waiting'], [{ words: 'x', boxHidden: true }, 'a request without the box'],
    [{ words: 'x', approval: true }, 'an approval card'], [{ words: 'x', agent: 'Codex', rc: null, cesc: null }, 'a Codex page'], [{ words: 'x', newLook: false }, 'the classic look']]) {
    const r = run({ ...o, draft: 'draft' });
    assert.deepEqual([r.sent, r.input.value, r.input.focused, r.input.events], [[{ type: 'abort' }], 'draft', false, []], `${why}: the stop alone, the message box untouched`);
  }
});

test('Esc in the box answers no without the box\'s words; a plan\'s comments still go', () => {
  const fn = slice('  function answer(entry, decision, opts) {', '\n  /* The numbers of a Claude Code command card');
  const run = (o = {}) => {
    const sent = [];
    const notes = new Map(o.notes ? [['r1', o.notes]] : []);
    /* CH, a Codex page's own module, unset as on a Claude Code page. */
    const answer = new Function('planNotes', 'P', 'CLOUD', 'CE', 'api', 'noteAsks', 'answerApproval', 'document', 'CH', 'fill', `${fn}\nreturn answer;`)(
      notes, P, null, null, { postMessage: (m) => sent.push(m) }, () => {}, () => sent.push('approval'), { activeElement: null }, null, () => {});
    const entry = { approvalCard: false, decide: [{ disabled: false }, { disabled: false }, { disabled: false }], item: { requestId: 'r1' },
      denyBox: { value: o.words || '', hidden: false, disabled: false, blur() {} }, places: [], place: '' };
    answer(entry, 'deny', o.opts);
    return sent[0];
  };
  assert.deepEqual(run({ words: 'use t6' }), { type: 'permission', requestId: 'r1', decision: 'deny', message: 'use t6' }, 'No carries the box\'s words');
  assert.deepEqual(run({ words: 'use t6', opts: { withoutWords: true } }), { type: 'permission', requestId: 'r1', decision: 'deny' }, 'Esc: no words, so the engine answers no and ends the turn');
  const comments = [{ selectedText: 'step 2', comment: 'skip it' }];
  assert.deepEqual(run({ words: 'use t6', notes: comments, opts: { withoutWords: true } }),
    { type: 'permission', requestId: 'r1', decision: 'deny', message: P.planFeedback('', comments) }, 'a plan\'s comments go without the words');
  /* The box's Esc gives that answer (escapeFromDeny). */
  assert.match(slice('  function escapeFromDeny(entry) {', "\n  /* As in Claude Code's panel, the message box takes the focus back 100 ms"),
    /input\.setSelectionRange\(input\.value\.length, input\.value\.length\);\n\s*answer\(entry, 'deny', \{ withoutWords: true, byEscape: true \}\);\n\s*return true;/);
});
