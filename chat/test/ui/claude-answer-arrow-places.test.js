// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When the second answer of Claude Code's request card has the arrow at its end (media/chat.js putGrant). As on the
 * Claude Code panel's new look, the arrow is how the menu of places the grant may be kept in opens, so it is drawn only
 * when the request offers more than one place: a grant with one place or none, or one the engine offers no choice for,
 * is words alone, with no arrow and no room kept for one at the answer's right end. A click on the arrow opens that
 * menu and does not answer; nothing else opens from it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const P = require('../../media/chat.js');
const M = require('../../../src/engines/claude/mapper');
const { el, fire, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const PLACE_KEYS = 'Left or Right arrow changes where this is saved';

/* The source of the page from `from` up to `to`. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a > 0 && b > a, `the page has ${from.trim()}`);
  return PAGE.slice(a, b);
}

/* The page's putGrant, run on a fake document; `opened` gets each [entry, anchor] the menu of places is opened with,
   `rc` stands for the page's request-card file (null on a page without it). */
function grantPainter(opened, rc = RC) {
  return new Function('el', 'document', 'RC', 'NB', 'openPlaces', 'PLACE_KEYS', `${slice('  function putGrant(entry, grant) {', '  const PLACE_KEYS')}\nreturn putGrant;`)(
    el, fakeDocument(), rc, null, (entry, anchor) => opened.push([entry, anchor]), PLACE_KEYS);
}

/* The second answer of a Claude Code card for engine request `req`, the grant kept in `place`, painted as the page
   paints it in the new look: { second, entry }. */
function paint(req, place, opened = [], rc = RC) {
  const entry = { decide: [el('button'), el('button'), el('button')], places: P.grantPlaces(req) };
  entry.place = place || (entry.places.length ? P.firstPlace(entry.places, '', req.allowSession && req.allowSession.destination) : '');
  grantPainter(opened, rc)(entry, P.allowLabel(req, 'Claude Code', entry.places.length ? entry.place : ''));
  return { second: entry.decide[1], entry };
}
const kinds = (node) => node.children.map((c) => c.className);

/* Requests as the Claude Code engine gives them (src/engines/claude/mapper.js permissionOf), from the program's
   suggestions for what allowing the call keeps. */
const RULE = M.permissionOf({ tool_name: 'Bash', input: { command: 'touch a1.txt' }, permission_suggestions: [
  { type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'touch a1.txt' }], behavior: 'allow', destination: 'localSettings' }] });
const FOLDER = M.permissionOf({ tool_name: 'Read', input: { file_path: '/w/other/notes.txt' }, permission_suggestions: [
  { type: 'addDirectories', directories: ['/w/other'], destination: 'session' }] });
const MODE = M.permissionOf({ tool_name: 'Bash', input: { command: 'ls' }, permission_suggestions: [
  { type: 'setMode', mode: 'plan', destination: 'session' }] });
const EDITS = M.permissionOf({ tool_name: 'Edit', input: { file_path: '/w/p/a.txt', old_string: 'a', new_string: 'b' }, permission_suggestions: [
  { type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });

test('a grant the user may keep in one of several places ends in the arrow, which opens the menu of those places', () => {
  for (const [name, req] of [['a rule', RULE], ['a folder', FOLDER]]) {
    assert.deepEqual(P.grantPlaces(req), ['localSettings', 'userSettings', 'projectSettings', 'session'], `${name}: the engine offers the four places`);
    const opened = [];
    const { second, entry } = paint(req, '', opened);
    assert.deepEqual(kinds(second), ['perm-words', 'perm-more opens-places'], `${name}: the words, then the arrow at the answer's end`);
    const more = second.children[1];
    assert.equal(more.title, (P.allowLabel(req, 'Claude Code', entry.place).parts.find((p) => p.k === 'u') || {}).title, `${name}: the arrow's hover is the place's`);
    assert.equal(second.getAttribute('aria-description'), P.allowLabel(req, 'Claude Code', entry.place).readOut, `${name}: the keys that change the place are told to a screen reader, and the folder in full where the answer shortens it`);
    assert.ok(second.getAttribute('aria-description').startsWith(PLACE_KEYS), `${name}: the keys first`);
    const ev = fire(more, 'click');
    assert.deepEqual(opened, [[entry, more]], `${name}: a click on the arrow opens the menu under it`);
    assert.deepEqual([ev.prevented, ev.stopped], [true, true], `${name}: and goes no further, so it does not answer`);
  }
});

test('a grant with no choice of place is words alone, with no arrow', () => {
  for (const [name, req] of [
    ['one place offered', { ...RULE, places: [RULE.places[3]] }],
    ['no places from the engine', { ...RULE, places: undefined }],
  ]) {
    assert.deepEqual(P.grantPlaces(req), [], `${name}: nothing to choose`);
    const grant = P.allowLabel(req, 'Claude Code', '');
    assert.ok(grant && grant.parts && !RC.plainGrant(req), `${name}: the answer is still drawn in its parts`);
    const opened = [];
    const { second } = paint(req, '', opened);
    assert.deepEqual(kinds(second), ['perm-words'], `${name}: no arrow after the words`);
    assert.equal(second.querySelector('.perm-more'), null, `${name}: nothing to click at the answer's end`);
    assert.equal(second.querySelector('.perm-place-at'), null, `${name}: nor is the place a menu's anchor`);
    assert.equal(second.getAttribute('aria-description'), null, `${name}: and no keys to change it are told`);
  }
  assert.ok(RC.plainGrant(EDITS), 'all edits and deletes for this session alone is plain words, painted without putGrant');
  /* A switch to plan mode alone the panel does not name: its words alone, with no parts to paint (claude-grant-words.test.js). */
  assert.deepEqual(P.allowLabel(MODE, 'Claude Code', ''), { text: "Yes, and don't ask again", title: '' }, 'a mode the panel keeps for this session alone is not named');
});

test('the arrow goes once the choice does, and comes back with it', () => {
  const opened = [];
  const putGrant = grantPainter(opened);
  const entry = { decide: [el('button'), el('button'), el('button')], places: P.grantPlaces(RULE), place: 'localSettings' };
  putGrant(entry, P.allowLabel(RULE, 'Claude Code', 'localSettings'));
  assert.deepEqual(kinds(entry.decide[1]), ['perm-words', 'perm-more opens-places']);
  entry.places = [];
  putGrant(entry, P.allowLabel({ ...RULE, places: undefined }, 'Claude Code', ''));
  assert.deepEqual(kinds(entry.decide[1]), ['perm-words'], 'the same words with no choice: the arrow is gone');
  entry.places = P.grantPlaces(RULE);
  putGrant(entry, P.allowLabel(RULE, 'Claude Code', 'localSettings'));
  assert.deepEqual(kinds(entry.decide[1]), ['perm-words', 'perm-more opens-places'], 'and back once the places are offered again');
});

test("without the page's request-card file the menu cannot open, so there is no arrow either", () => {
  const { second } = paint(RULE, 'localSettings', [], null);
  assert.deepEqual(kinds(second), ['perm-words']);
});

test("the answer keeps room at its right end only for the arrow, as the panel's does", () => {
  const rule = (head) => {
    const i = LOOK.indexOf(`${head} {\n`);
    assert.ok(i >= 0, `claude-look.css has ${head}`);
    return { at: i, body: LOOK.slice(LOOK.indexOf('{', i) + 1, LOOK.indexOf('}', i)).trim() };
  };
  const SECOND = 'body[data-agent="Claude Code"]:not([data-agent="Codex"]) .permission:not(.settled) .perm-actions > button[data-decision="allowSession"]';
  const ARROWED = 'body:not([data-agent="Codex"]) .permission:not(.settled) .perm-actions > button[data-decision]:has(> .perm-more)';
  const BASE = 'body[data-agent] .permission:not(.settled, .cx-link) .perm-actions > button[data-decision]';
  const [second, arrowed, base] = [rule(SECOND), rule(ARROWED), rule(BASE)];
  assert.equal(second.body, 'padding-right: 4px;', "the second answer 4px in from its right end, as the panel's");
  assert.equal(arrowed.body, 'padding-right: 26px;', 'and 26px while it ends in the arrow');
  assert.match(base.body, /padding: 5px 8px;/, 'the other answers 8px');
  assert.ok(base.at < second.at && second.at < arrowed.at, 'in that order, so that each wins over the one before, being as heavy');
  /* [ids, classes and attributes, types] of a selector, for the two that set the second answer's right padding. */
  /* :not() with a list counts as its most specific argument; each argument here is one class, so the first gives the
     count. */
  const one = (s) => s.replace(/:not\(([^()]*),[^()]*\)/g, ':not($1)');
  const weight = (x) => { const s = one(x); return [0, (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!not\(|has\()[a-z-]+/g) || []).length, (s.match(/(^|[\s>])[a-z]+/g) || []).length]; };
  assert.deepEqual([weight(BASE), weight(SECOND), weight(ARROWED)], [[0, 5, 2], [0, 6, 2], [0, 6, 2]]);
  assert.ok(SECOND.startsWith('body[data-agent="Claude Code"]'), 'only on a Claude Code page');
  assert.doesNotMatch(PAGE, /target\.closest\('\.perm-more'\)/, "the conversation's clicks have no other way in through the arrow");
  assert.doesNotMatch(PAGE, /'perm-grant'|grantOpen|grantText/, 'and no list opens under the answer');
});
