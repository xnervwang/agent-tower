// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code page follows the official Claude Code panel's design. In media/claude-card-gap.js and .css, the
 * request card and the button to jump to the latest message account for the fraction of the bottom bar's height beyond
 * the log's whole-pixel padding. The request card sits exactly 6px above the message box. In media/chat.js, allowLabel
 * uses "this tool" in place of the bold tool name when a grant covers exactly one whole MCP tool from a server other
 * than the panel's own. The tooltip shows the rule. In media/claude-folded-ask.css, the fold button sits at the end of
 * the folded question card's row. The hidden cancel button takes up no space.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const G = require(path.join(ROOT, 'media', 'claude-card-gap.js'));
const M = require(path.join(REPO, 'src', 'engines', 'claude', 'mapper.js'));
const P = require(path.join(ROOT, 'media', 'chat.js'));
const chatText = require('./page-text');

const CC = 'body[data-agent="Claude Code"]';
const CARD = `${CC} #log > .permission:not(.settled)`;
const JUMP = `${CC} #bottom.cc-holds-card #toBottom`;

/* ---------- the card's 6px, to a fraction of a pixel ---------- */

test('the card and the button to the latest message absorb the part of the bar\'s height beyond the log\'s padding', () => {
  const rules = rulesOf(read('claude-card-gap.css'));
  const card = of(rules, CARD);
  assert.equal(card.bottom, 'calc(var(--cc-card-gap) - var(--fade) + var(--cc-bar-rest, 0px))');
  assert.equal(card['margin-bottom'], 'calc(var(--cc-card-gap) - var(--fade) + var(--cc-bar-rest, 0px) - 1px)', 'its margin a pixel further still');
  assert.match(of(rules, JUMP).bottom, /^calc\(var\(--float-h, var\(--fade\)\) \+ var\(--cc-bar-rest, 0px\) - var\(--fade\) \+/);
  assert.equal(G.REST, '--cc-bar-rest');
});

test('with the rest, the card\'s bottom is 6px above the box\'s top whatever fraction of a pixel the bar\'s height has', () => {
  /* Heights are measured up from the bottom of the page. The log's padding is the bar's offsetHeight, rounded to whole
     pixels; the card's bottom is that padding plus its sticky inset; the box's top is the bar's height minus the strip
     at the bar's top. */
  const fade = 24, gap = 6;
  for (const [bar, whole] of [[145.5, 146], [145.49, 145], [126, 126], [165.01, 165], [164.75, 165]]) {
    const rest = parseFloat(G.restOf(bar, whole) || '0');
    const foot = whole + (gap - fade + rest);
    const boxTop = bar - fade;
    assert.ok(Math.abs(foot - boxTop - gap) < 1e-9, `bar ${bar} laid out at ${whole}: ${foot - boxTop}`);
    /* Without it the card would be off by the amount the bar's height was rounded by. */
    assert.equal(Math.round((whole + gap - fade - boxTop) * 100) / 100, Math.round((gap + whole - bar) * 100) / 100);
  }
  assert.equal(G.restOf(145.5, 146), '-0.5px');
  assert.equal(G.restOf(145.49, 145), '0.49px');
  assert.equal(G.restOf(126, 126), '', 'none for a bar of whole pixels');
  assert.equal(G.restOf(null, 126), '');
  assert.equal(G.restOf(145.5, undefined), '', 'nor for a bar not laid out');
});

function elementOf(id, classes = [], extra = {}) {
  const set = new Set(classes);
  const props = new Map();
  return { id, nodeType: 1, hidden: false, children: [], set, props,
    classList: { contains: (c) => set.has(c), toggle: (c, on) => { if (on) set.add(c); else set.delete(c); return !!on; }, add: (c) => set.add(c), remove: (c) => set.delete(c) },
    style: { getPropertyValue: (n) => props.get(n) || '', setProperty: (n, v) => props.set(n, v), removeProperty: (n) => props.delete(n) }, ...extra };
}

function pageOf() {
  const log = elementOf('log');
  const bar = elementOf('bottom', [], { offsetHeight: 146 });
  const jump = elementOf('toBottom');
  const byId = { log, bottom: bar, toBottom: jump };
  const doc = { body: { dataset: { agent: 'Claude Code' } }, getElementById: (id) => byId[id] || null };
  const observers = [];
  class Mutations { constructor(fn) { this.fn = fn; observers.push(this); } observe() {} disconnect() {} }
  const sized = [];
  let sizes = null;
  class Sizes {
    constructor(fn) { this.fn = fn; sizes = this; }
    observe(t) { sized.push(t); }
    unobserve(t) { const i = sized.indexOf(t); if (i >= 0) sized.splice(i, 1); }
    disconnect() { sized.length = 0; }
  }
  const mutate = (e) => { for (const o of observers) o.fn([{ type: 'childList', target: log, addedNodes: e ? [e] : [], removedNodes: [] }]); };
  const resize = (target, height) => sizes.fn([{ target, borderBoxSize: [{ blockSize: height, inlineSize: 700 }] }]);
  return { doc, log, bar, jump, sized, Mutations, Sizes, mutate, resize };
}

test('follow gives the held card and the button the bar\'s leftover fraction as the bar is resized, and removes it again', () => {
  const p = pageOf();
  const g = G.follow(p.doc, p.Mutations, p.Sizes);
  assert.deepEqual(p.sized, [p.bar], 'the bar\'s size followed from the start');
  p.resize(p.bar, 145.5);
  assert.equal(p.jump.props.get(G.REST), '-0.5px', 'the button has it with no card');
  const card = elementOf('', ['permission']);
  p.log.children.push(card);
  p.mutate(card);
  assert.equal(g.card(), card);
  assert.equal(card.props.get(G.REST), '-0.5px', 'a card that comes in has it at once');
  /* The box grows by a line of 19.5px: the bar is laid out at 166, its rest now under it. */
  p.bar.offsetHeight = 165;
  p.resize(p.bar, 165);
  assert.equal(card.props.has(G.REST), false, 'none for a bar of whole pixels');
  assert.equal(p.jump.props.has(G.REST), false);
  p.bar.offsetHeight = 166;
  p.resize(p.bar, 165.5);
  assert.equal(card.props.get(G.REST), '-0.5px');
  /* Resizing the card alone leaves the rest as it is. */
  p.resize(card, 39);
  assert.equal(card.props.get(G.REST), '-0.5px');
  card.set.add('settled');
  p.mutate(null);
  assert.equal(card.props.has(G.REST), false, 'answered, the card no longer has it');
  assert.equal(p.jump.props.get(G.REST), '-0.5px', 'the button keeps the bar\'s');
  g.stop();
  assert.equal(p.jump.props.has(G.REST), false, 'stop takes it back');
});

/* ---------- "this tool" ---------- */

/* A can_use_tool request for `tool`, with the program suggesting `rules` (each { toolName, ruleContent? }) for this
   project. */
const asking = (tool, rules) => M.permissionOf({ subtype: 'can_use_tool', tool_name: tool, input: { account: 'Rent', amount: 3 }, tool_use_id: 'toolu_fake_7c41',
  permission_suggestions: [{ type: 'addRules', rules, behavior: 'allow', destination: 'localSettings' }] });
const partsOf = (req) => P.allowLabel(req, 'Claude Code', 'localSettings').parts;

test('a grant of a whole MCP tool alone reads "this tool", with the rule as its tooltip, as in the panel\'s new look', () => {
  const tool = 'mcp__ledger__add_entry';
  const grant = P.allowLabel(asking(tool, [{ toolName: tool }]), 'Claude Code', 'localSettings');
  assert.deepEqual(grant.parts, [{ t: 'Yes, allow ' }, { t: 'this tool', k: 't', title: tool }, { t: ' for ' },
    { t: 'this project (just you)', k: 'u', title: 'Saves to .claude/settings.local.json (gitignored)' }]);
  assert.equal(grant.parts.map((p) => p.t).join(''), 'Yes, allow this tool for this project (just you)');
  assert.ok(!grant.parts.some((p) => p.k === 'b'), 'no name in bold');
  /* The old look builds the answer from `text`, which names the tool; so does a screen reader's read-out. */
  assert.equal(grant.text, `Yes, allow ${tool} for this project (just you)`);
  assert.match(grant.readOut, /1 in all: \(1\) "mcp__ledger__add_entry"$/);
  /* The panel also accepts a server name with a hyphen. */
  const dashed = 'mcp__my-ledger__add-entry';
  assert.equal(partsOf(asking(dashed, [{ toolName: dashed }]))[1].t, 'this tool');
});

test('any other grant names its rule', () => {
  const bold = (parts) => parts.filter((p) => p.k === 'b').map((p) => p.t);
  const said = (parts) => parts.some((p) => p.t === 'this tool');
  /* A rule with content. */
  const withContent = partsOf(asking('mcp__ledger__add_entry', [{ toolName: 'mcp__ledger__add_entry', ruleContent: 'Rent' }]));
  assert.equal(said(withContent), false);
  /* The panel's own servers keep the tool's name. */
  const own = 'mcp__claude-vscode__getDiagnostics';
  assert.deepEqual(bold(partsOf(asking(own, [{ toolName: own }]))), [own]);
  assert.equal(said(partsOf(asking('mcp__claude-in-chrome__navigate', [{ toolName: 'mcp__claude-in-chrome__navigate' }]))), false);
  /* A tool name longer than 40 characters, or a name that fails the panel's word check. */
  const long = `mcp__ledger__${'a'.repeat(41)}`;
  assert.equal(said(partsOf(asking(long, [{ toolName: long }]))), false);
  const dotted = 'mcp__ledger__add.entry';
  assert.equal(said(partsOf(asking(dotted, [{ toolName: dotted }]))), false);
  /* A rule for a different tool than the one asked about, two rules, or a tool not from an MCP server. */
  assert.equal(said(partsOf(asking('mcp__ledger__add_entry', [{ toolName: 'mcp__ledger__list' }]))), false);
  assert.equal(said(partsOf(asking('mcp__ledger__add_entry', [{ toolName: 'mcp__ledger__add_entry' }, { toolName: 'mcp__ledger__list' }]))), false);
  assert.equal(said(partsOf(asking('WebSearch', [{ toolName: 'WebSearch' }]))), false);
});

test('the answer draws "this tool" as a span of its own with its tooltip, in the answer\'s weight', () => {
  const page = chatText.script();
  const start = page.indexOf('function putGrant(entry, grant)');
  const body = page.slice(start, page.indexOf('\n  }\n', start));
  /* A piece that is not bold, the place or a count is a plain span with the piece's title. */
  assert.match(body, /if \(!p\.k\) return document\.createTextNode\(p\.t\);/, 'a piece with no kind is bare words');
  assert.match(body, /const s = el\(p\.k === 'b' \? 'b' : 'span', p\.k === 'u' \? .* : p\.k === 'n' \? 'perm-count' : '', p\.t\);/);
  assert.match(body, /if \(p\.title\) s\.title = p\.title;/);
});

/* ---------- the folded question card's fold button ---------- */

test('when folded, the question card\'s fold button has no space after it where the cancel button was', () => {
  const look = rulesOf(read('claude-look.css'));
  const sheet = rulesOf(read('claude-folded-ask.css'));
  const OPEN = 'body[data-look="panel"] .question.cc-ask.cc-tabs .q-card-fold';
  assert.equal(of(look, OPEN)['margin-right'], '6px', 'open, 6px between it and the cancel button');
  const FOLDED = `${CC} .question.cc-ask.cc-tabs.q-folded .q-card-fold`;
  assert.deepEqual(of(sheet, FOLDED), { 'margin-right': '0' });
  assert.ok(compare(specificity(FOLDED), specificity(OPEN)) > 0, 'over the open card\'s rule');
  assert.equal(of(sheet, `${CC} .question.cc-ask.cc-tabs.q-folded .q-card-close`).display, 'none', 'the cancel button it stands in place of');
});
