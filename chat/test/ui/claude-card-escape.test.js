// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Esc with the focus on a waiting Claude Code request card, out of its box for other words, as the Claude Code panel's
 * card takes the key (media/claude-request-card.js cardEscape, media/chat.js):
 *   - on any of its answers, Yes, the second answer or No, and on the card itself, the request is declined as Esc in
 *     the box declines it (escapeFromDeny): answered no without the box's words, which ends the turn, so that its row
 *     says Declined; the words go to the message box; the turn is not stopped, also where Esc does not stop turns
 *   - nothing happens on a card folded to its title, or for a held key's repeats
 *   - with Alt held, with the focus in a text field, in the message box or elsewhere, or on another page, Esc does
 *     what the page's Esc does
 * The page's own code is run on stand-in elements.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const C = require('../../media/composer.js');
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

test('cardEscape: declines from the card, takes a held key and a folded card\'s, leaves the rest to the page', () => {
  assert.equal(RC.cardEscape({ onCard: true }), 'decline', 'on the card');
  assert.equal(RC.cardEscape({ onCard: true, folded: true }), 'claim', 'a folded card: the key taken, nothing done');
  assert.equal(RC.cardEscape({ onCard: true, repeat: true }), 'claim', 'a held key\'s repeat: taken, nothing done');
  assert.equal(RC.cardEscape({ onCard: true, repeat: true, folded: true }), 'claim', 'both');
  assert.equal(RC.cardEscape({ onCard: true, alt: true }), '', 'Alt held: the page\'s');
  assert.equal(RC.cardEscape({ onCard: true, repeat: true, alt: true }), 'claim', 'a repeat is taken before the modifier is looked at');
  assert.equal(RC.cardEscape({ onCard: true, inText: true }), '', 'in a text field on the card: the page\'s');
  assert.equal(RC.cardEscape({ onCard: true, inText: true, repeat: true }), '', 'a text field\'s repeat too');
  assert.equal(RC.cardEscape({}), '', 'off the card');
  assert.equal(RC.cardEscape(), '', 'nothing given');
});

/* The page's handler of Esc, from its first line to the keys after Esc, run on stand-ins. */
const HEAD = "document.addEventListener('keydown', (e) => {";
const HANDLER = slice('  /* Esc closes the open box or list, and otherwise declines the request', '\n    /* The agent map covers the page');
const BODY = HANDLER.slice(HANDLER.indexOf(HEAD) + HEAD.length);
const NAMES = ['openPermission', 'dockedAsk', 'C', 'infoBox', 'bgEl', 'subMenu', 'ctxBox', 'menu', 'outlineOpen', 'outlineEl', 'head', 'composerSet',
  'CESC', 'NEW_LOOK', 'document', 'P', 'foldedAsks', 'escapeFromDeny', 'mapDetail', 'showDetail', 'closeInfo', 'closeSubMenu', 'closeCtxBox',
  'closeMenu', 'closeOutline', 'stopTurn', 'answer', 'answerAsk', 'AGENT', 'LOOK', 'input', 'canFocus', 'selectedInLog', 'mapOn', 'setMapView'];

function page(o = {}) {
  const calls = [];
  const input = { tagName: 'TEXTAREA', value: o.draft || '', focused: false, sel: null, events: [],
    dispatchEvent(ev) { this.events.push(ev.type); }, focus() { this.focused = true; }, setSelectionRange(a, z) { this.sel = [a, z]; } };
  const button = (decision) => ({ tagName: 'BUTTON', dataset: { decision, ...(decision === 'deny' ? { esc: 'Esc' } : {}) } });
  const decide = [button('allowOnce'), button('allowSession'), button('deny')];
  const field = { tagName: 'TEXTAREA' };
  const inCard = new Set([...decide, field]);
  const card = { tagName: 'DIV', contains: (x) => x === card || inCard.has(x) };
  inCard.add(card);
  const entry = { el: card, decide, approvalCard: !!o.approval, sent: false, denyBox: { value: o.words || '', hidden: false },
    item: { kind: 'permission', requestId: 'r1', decision: null } };
  const focus = o.focus === 'input' ? input : o.focus === 'field' ? field : o.focus === 'card' ? card
    : o.focus === 'body' ? { tagName: 'BODY' } : decide[{ yes: 0, second: 1, no: 2 }[o.focus || 'yes']];
  const rec = (name) => (...a) => { calls.push(name); return undefined; };
  const env = {
    openPermission: (at) => (at === undefined || card.contains(at) ? entry : null), dockedAsk: () => null, C,
    infoBox: { hidden: !o.infoOpen }, bgEl: { open: false }, subMenu: { hidden: true }, ctxBox: { hidden: true }, menu: null, outlineOpen: false, outlineEl: { hidden: true },
    head: { status: o.status || 'running' }, composerSet: { escapeStops: o.stops === undefined ? true : o.stops },
    CESC: o.rc === undefined ? RC : o.rc, NEW_LOOK: o.newLook === undefined ? true : o.newLook, document: { activeElement: focus }, P,
    foldedAsks: o.folded ? ['r1'] : [],
    escapeFromDeny: o.realDeny ? o.realDeny(input, calls) : (en) => { calls.push(`escapeFromDeny ${en.item.requestId}`); return o.took === undefined ? true : o.took; },
    mapDetail: '', showDetail: rec('showDetail'), closeInfo: rec('closeInfo'), closeSubMenu: rec('closeSubMenu'), closeCtxBox: rec('closeCtxBox'),
    closeMenu: rec('closeMenu'), closeOutline: rec('closeOutline'), stopTurn: rec('stopTurn'),
    answer: (en, d, op) => calls.push(`answer ${d}${op && op.withoutWords ? ' without words' : ''}`), answerAsk: rec('answerAsk'),
    AGENT: 'Claude Code', LOOK: 'panel', input, canFocus: () => true, selectedInLog: () => false,
    mapOn: !!o.map, setMapView: (on) => calls.push(`setMapView ${on}`),
  };
  const onKey = new Function(...NAMES, `return (e) => {${BODY}};`)(...NAMES.map((n) => env[n]));
  const ev = { key: 'Escape', ctrlKey: !!o.ctrl, metaKey: !!o.meta, altKey: !!o.alt, repeat: !!o.repeat, isComposing: false, defaultPrevented: false, prevented: false,
    preventDefault() { this.prevented = true; } };
  onKey(ev);
  return { calls, prevented: ev.prevented, input };
}

test('Esc on any of a Claude Code or OpenCode card\'s answers, or on the card, declines it as Esc in its box does, without stopping the turn', () => {
  for (const focus of ['yes', 'second', 'no', 'card']) {
    const r = page({ focus });
    assert.deepEqual([r.calls, r.prevented], [['escapeFromDeny r1'], true], `the focus on ${focus}: the card's Esc, the key taken`);
  }
  assert.deepEqual(page({ stops: false }).calls, ['escapeFromDeny r1'], 'where Esc does not stop turns, the same: not a denial with the box\'s words');
  assert.deepEqual(page({ status: 'idle' }).calls, ['escapeFromDeny r1'], 'a request left waiting while the page reads the turn as idle, the same');
});

test('a folded card, and a held key\'s repeats, take the key and do nothing', () => {
  const said = (o) => { const r = page(o); return [r.calls, r.prevented]; };
  assert.deepEqual(said({ folded: true }), [[], true], 'folded: nothing declined, the turn not stopped');
  assert.deepEqual(said({ repeat: true }), [[], true], 'a repeat: nothing');
  assert.deepEqual(page({ repeat: true, folded: true, stops: false }).calls, [], 'either way, where Esc does not stop turns too');
});

test('elsewhere, and on other pages, Esc does what the page\'s Esc does', () => {
  for (const [o, why] of [[{ alt: true }, 'Alt held'], [{ focus: 'input' }, 'the focus in the message box'], [{ focus: 'body' }, 'nothing on the page focused'],
    [{ focus: 'field' }, 'the focus in a text field on the card'], [{ newLook: false }, 'the classic look'], [{ rc: null }, 'a Codex page'],
    [{ approval: true }, 'a card asking to approve a tool\'s call'], [{ took: false }, 'a card whose Esc declines nothing']]) {
    const r = page(o);
    assert.deepEqual([r.calls.filter((c) => c !== 'escapeFromDeny r1'), r.prevented], [['stopTurn'], true], `${why}: the turn is stopped`);
  }
  assert.deepEqual(page({ focus: 'input', stops: false }).calls, ['answer deny'], 'the message box, where Esc does not stop turns: declined as before');
  assert.deepEqual(page({ infoOpen: true }).calls, ['closeInfo', 'closeSubMenu', 'closeCtxBox'], 'an open box is closed first, the request left waiting');
  const ctrl = page({ ctrl: true });
  assert.deepEqual([ctrl.calls, ctrl.prevented], [[], false], 'Ctrl+Esc: not the page\'s key at all');
});

test('over the agent map view, Esc with nothing open on it shows the conversation, and an open box is closed first', () => {
  const r = page({ map: true, focus: 'body' });
  assert.deepEqual([r.calls, r.prevented], [['setMapView false'], true], 'nothing focused: the conversation, the request left waiting');
  assert.deepEqual(page({ map: true, infoOpen: true }).calls, ['closeInfo', 'closeSubMenu', 'closeCtxBox'], 'an open box: closed, the view kept');
});

test('with the page\'s own escapeFromDeny: the words go to the message box and the request is answered no without them', () => {
  const fn = slice('  function escapeFromDeny(entry) {', "\n  /* As in Claude Code's panel, the message box takes the focus back 100 ms");
  const realDeny = (input, calls) => new Function('CESC', 'NEW_LOOK', 'C', 'head', 'composerSet', 'input', 'answer', `${fn}\nreturn escapeFromDeny;`)(
    RC, true, C, { status: 'running' }, { escapeStops: true }, input, (en, d, op) => calls.push(`answer ${d}${op && op.withoutWords ? ' without words' : ''}`));
  const r = page({ focus: 'second', words: 'use t2 instead', draft: 'draft words', realDeny });
  assert.deepEqual(r.calls, ['answer deny without words'], 'declined without the words, not stopped');
  assert.deepEqual([r.input.value, r.input.focused, r.input.sel, r.input.events], ['draft words\nuse t2 instead', true, [26, 26], ['input']],
    'the words on a line after the draft, the focus at their end');
  const empty = page({ focus: 'yes', draft: 'draft words', realDeny });
  assert.deepEqual([empty.calls, empty.input.value, empty.input.focused], [['answer deny without words'], 'draft words', true], 'an empty box: the draft as it was');
});

test('the card takes Esc on a Claude Code and an OpenCode page alike, a Codex page keeping its own', () => {
  assert.match(PAGE, /const CESC = LOOK === 'panel' && window\.ClaudeRequestCard \? window\.ClaudeRequestCard : null;/);
  assert.match(PAGE, /const onCard = CESC && NEW_LOOK && \(act === 'abort' \|\| act === 'deny'\) \? openPermission\(document\.activeElement\) : null;/);
  assert.doesNotMatch(slice('  function escapeFromDeny(entry) {', "\n  /* As in Claude Code's panel, the message box takes the focus back 100 ms"), /\bRC\b/, 'escapeFromDeny asks nothing of the Claude Code page alone');
});
