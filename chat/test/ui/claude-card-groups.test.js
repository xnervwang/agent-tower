// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a screen reader calls an open request's card on a Claude Code or OpenCode page, as the Claude Code panel's new
 * look groups its card (media/claude-card-groups.js, wired in media/chat.js): the card a group "Waiting for
 * permission", "Waiting for your review" for a plan or "Waiting for your answer" for a question; on a request's card
 * the words of its title and its parts up to its answers a group inside it, "Details of the request", with the fold
 * button before it and why it asks after it; an answered card neither. The card's parts stay where they are on the
 * page; the group takes them in for a screen reader. A Codex page names none of them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CG = require('../../media/claude-card-groups.js');
const { fakeEl } = require('./codex-fake-page');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-card-groups.css'), 'utf8');

const doc = { createElement: (tag) => fakeEl(tag) };
function el(tag, cls, text) {
  const e = fakeEl(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const named = (node) => [node.getAttribute('role'), node.getAttribute('aria-label')];

/* A request's card with its parts in the order chat.js makes them, and the parts other code puts in it later: the row
   under a long command (claude-command-cap.js), right after the command, and a file's line and note, right before the
   change's box (fileCardOf). */
function card() {
  const e = { el: el('div', 'permission') };
  e.meta = el('div', 'meta');
  e.heading = el('div', 'perm-title');
  e.fold = el('button', 'perm-fold');
  e.what = el('div', 'perm-what mono', 'npm test');
  e.boxes = el('div', 'perm-boxes');
  e.desc = el('div', 'perm-desc', 'Runs the tests.');
  e.reason = el('div', 'perm-reason', 'Claude asks because the command writes files.');
  e.detail = el('pre', 'perm-detail');
  e.path = el('div', 'perm-path');
  e.cardDiff = el('div', 'tool-diff perm-diff');
  e.actions = el('div', 'perm-actions');
  e.hint = el('div', 'prompt-hint');
  e.result = el('div', 'perm-result');
  e.el.append(e.meta, e.heading, e.what, e.boxes, e.desc, e.reason, e.detail, e.path, e.cardDiff, e.actions, e.hint, e.result);
  title(e);
  e.cmdRow = el('div', 'cmd-row');
  e.what.after(e.cmdRow);
  e.fileLine = el('div', 'perm-file');
  e.fileNote = el('div', 'perm-file-note');
  e.cardDiff.before(e.fileLine);
  e.cardDiff.before(e.fileNote);
  return e;
}
/* The title as each fill draws it anew: its words, then the fold button. */
function title(e) {
  e.label = el('span', 'perm-label', 'Allow this bash command?');
  e.toolName = el('span', 'tool-name');
  e.summary = el('span', 'perm-summary');
  e.from = el('span', 'from-sub');
  e.heading.replaceChildren(e.label, e.toolName, e.summary, e.from, e.fold);
}

/* The tree a screen reader is given, as Chromium builds it: an element's children are its own children that no other
   element takes in, then those it takes in (aria-owns), in that order; an element without a role is left out and its
   children take its place. Each node is [role, name, children]. */
function readerTree(root, all) {
  const byId = new Map(all.filter((n) => n.id).map((n) => [n.id, n]));
  const owned = new Set();
  for (const n of all) for (const id of String(n.getAttribute('aria-owns') || '').split(/\s+/).filter(Boolean)) owned.add(byId.get(id));
  const kids = (n) => [...n.children.filter((c) => !owned.has(c)), ...String(n.getAttribute('aria-owns') || '').split(/\s+/).filter(Boolean).map((id) => byId.get(id))];
  const walk = (n) => {
    const inner = kids(n).filter((c) => !c.hidden).flatMap(walk);
    const role = n.getAttribute('role') || (n.tagName === 'BUTTON' ? 'button' : '');
    return role ? [[role, n.getAttribute('aria-label') || n.className, inner]] : inner;
  };
  return walk(root);
}
function every(root) {
  const out = [];
  const walk = (n) => { out.push(n); for (const c of n.children) walk(c); };
  walk(root);
  return out;
}

test('an open card is named for what it waits for: a plan, a question, or any other request', () => {
  assert.equal(CG.waitingFor('permission'), 'Waiting for permission');
  assert.equal(CG.waitingFor('plan'), 'Waiting for your review');
  assert.equal(CG.waitingFor('question'), 'Waiting for your answer');
  assert.equal(CG.waitingFor(undefined), 'Waiting for permission');
  assert.equal(CG.DETAILS, 'Details of the request');
});

test("an open request's card is a group, and the details group right after its title takes in its parts up to its answers", () => {
  const e = card();
  CG.paintRequest(e, { pending: true, doc });
  assert.deepEqual(named(e.el), ['group', 'Waiting for permission']);
  const g = e.detailsGroup;
  assert.ok(g, 'the card has its details group');
  assert.deepEqual(named(g), ['group', 'Details of the request']);
  assert.equal(g.className, 'perm-details');
  assert.equal(g.previousElementSibling, e.heading, 'it is right after the title');
  assert.equal(g.children.length, 0, 'it holds nothing of its own');
  const want = [e.label, e.toolName, e.summary, e.from, e.what, e.cmdRow, e.boxes, e.desc, e.detail, e.path, e.fileLine, e.fileNote, e.cardDiff];
  assert.deepEqual(g.getAttribute('aria-owns').split(' '), want.map((n) => n.id), "the title's words, then each part to the change's box, but why it asks");
  assert.ok(want.every((n) => n.id.startsWith(CG.PREFIX)), 'each part is given an id');
  assert.equal(new Set(want.map((n) => n.id)).size, want.length, 'ids of their own');
  for (const n of [e.fold, e.meta, e.reason, e.actions, e.hint, e.result]) assert.ok(!g.getAttribute('aria-owns').split(' ').includes(n.id), `${n.className} stays out`);
});

test('a screen reader reads the fold button, the details with the change in them, then why it asks and the answers', () => {
  const e = card();
  CG.nameGroup(e.cardDiff, 'Proposed change');
  e.actions.append(el('button', 'primary', '1 Yes'), el('button', '', '3 No'));
  CG.paintRequest(e, { pending: true, doc });
  const tree = readerTree(e.el, every(e.el));
  assert.equal(tree.length, 1);
  const [role, name, inner] = tree[0];
  assert.deepEqual([role, name], ['group', 'Waiting for permission']);
  assert.deepEqual(inner.map((n) => n[1]), ['perm-fold', 'Details of the request', 'primary', ''], 'fold button, details, then the answers');
  const details = inner[1][2];
  assert.deepEqual(details.map((n) => n[1]), ['Proposed change'], 'the change is the one group in the details');
  /* With every part given a role of its own, the order a screen reader goes through them all. */
  const e2 = card();
  for (const n of every(e2.el)) if (n !== e2.el && n.tagName !== 'BUTTON') n.setAttribute('role', 'note');
  CG.paintRequest(e2, { pending: true, doc });
  const [, , inner2] = readerTree(e2.el, every(e2.el))[0];
  assert.deepEqual(inner2.map((n) => n[1]), ['meta', 'perm-title', 'Details of the request', 'perm-reason', 'perm-actions', 'prompt-hint', 'perm-result']);
  assert.deepEqual(inner2[1][2].map((n) => n[1]), ['perm-fold'], 'the title keeps only its fold button');
  assert.deepEqual(inner2[2][2].map((n) => n[1]), ['perm-label', 'tool-name', 'perm-summary', 'from-sub', 'perm-what mono', 'cmd-row', 'perm-boxes', 'perm-desc',
    'perm-detail', 'perm-path', 'perm-file', 'perm-file-note', 'tool-diff perm-diff']);
});

test('filled again, the group stays after the title and takes in the title drawn anew; a plan is named for its review', () => {
  const e = card();
  CG.paintRequest(e, { pending: true, doc });
  const g = e.detailsGroup;
  title(e);
  e.boxes.after(el('div', 'ask-plan-line'));
  CG.paintRequest(e, { pending: true, plan: true, doc });
  assert.equal(e.detailsGroup, g, 'the same group');
  assert.equal(g.previousElementSibling, e.heading);
  assert.deepEqual(named(e.el), ['group', 'Waiting for your review']);
  const ids = g.getAttribute('aria-owns').split(' ');
  assert.deepEqual(ids.slice(0, 4), [e.label, e.toolName, e.summary, e.from].map((n) => n.id), "the new title's words");
  assert.equal(ids.length, 14, 'and the line a plan adds');
  /* Moved away by other code, it goes back right after the title. */
  e.el.append(g);
  CG.paintRequest(e, { pending: true, doc });
  assert.equal(g.previousElementSibling, e.heading);
});

test('an answered card is no group and its details group takes nothing in; a card answered before it was drawn gets none', () => {
  const e = card();
  CG.paintRequest(e, { pending: true, doc });
  CG.paintRequest(e, { pending: false, doc });
  assert.deepEqual(named(e.el), [null, null]);
  assert.deepEqual(named(e.detailsGroup), [null, null]);
  assert.equal(e.detailsGroup.getAttribute('aria-owns'), null);
  assert.equal(e.detailsGroup.hidden, true);
  const tree = readerTree(e.el, every(e.el));
  assert.deepEqual(tree.map((n) => n[1]), ['perm-fold'], 'its parts are back where they are');
  const f = card();
  CG.paintRequest(f, { pending: false, doc });
  assert.equal(f.detailsGroup, undefined);
  assert.deepEqual(named(f.el), [null, null]);
});

test('a question is the group Waiting for your answer while it waits, none once answered', () => {
  const q = { el: el('div', 'question') };
  CG.paintQuestion(q, { pending: true });
  assert.deepEqual(named(q.el), ['group', 'Waiting for your answer']);
  CG.paintQuestion(q, { pending: false });
  assert.deepEqual(named(q.el), [null, null]);
});

test('the details group draws nothing and stays on a folded card, after chat.css', () => {
  const rule = /body:not\(\[data-agent="Codex"\]\) \.permission:not\(\.settled\) > \.perm-details:not\(\[hidden\]\) \{([^}]*)\}/.exec(SHEET);
  assert.ok(rule, 'the sheet has the rule for the group');
  for (const d of ['display: block;', 'position: absolute;', 'width: 0;', 'height: 0;', 'overflow: hidden;']) assert.ok(rule[1].includes(d), d);
  /* Its five classes, attributes and pseudo-classes outweigh the four of the rule that hides a folded card's parts. */
  assert.match(fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8'), /\.permission\.folded:not\(\.settled\) > :not\(\.perm-title\) \{\n  display: none;\n\}/);
  assert.ok(at('claude-card-groups.css') > at('chat.css'));
});

test('the page groups the card on a Claude Code or OpenCode page, not on a Codex one, and loads the file before chat.js', () => {
  assert.match(PAGE, /const CG = AGENT !== 'Codex' && window\.ClaudeCardGroups \? window\.ClaudeCardGroups : null;/);
  const call = PAGE.indexOf("if (CG) CG.paintRequest(entry, { pending: !decided, plan: typeof req.plan === 'string', doc: document, inBoxPlace });");
  const cap = PAGE.indexOf('window.ClaudeCommandCap.paint(entry.el, entry.what, document);');
  assert.ok(call > cap && cap > PAGE.indexOf("case 'permission': {", PAGE.indexOf('function fill(')), 'the request card is grouped in its fill, after the command row is in place');
  assert.match(PAGE.slice(call, PAGE.indexOf("case 'question': {", call)), /^[^\n]*\n\s*break;\n\s*\}\n\s*$/, 'last in it');
  assert.match(PAGE, /entry\.el\.className = `question\$\{decided[^\n]*\n\s*if \(CG\) CG\.paintQuestion\(entry, \{ pending: !decided \}\);/,
    "the question card after its class is set");
  assert.ok(at('claude-card-groups.js') >= 0 && at('claude-card-groups.js') < at('chat.js'));
});
