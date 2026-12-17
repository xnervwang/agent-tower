// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An MCP server's form on a Codex page stands in the message box's place while it waits, as Codex's own page draws
 * its requests there (codex-timeline.js settleForms):
 *  - a form from any server but codex_settings goes under Work locally, right over the box, as the settings card does,
 *    leaving a line in the log where it was asked, and back in the log once answered;
 *  - one request at a time: when several forms wait, each keeps its line in the log, the latest is over the box, and
 *    the others are out of the page (hidden in the log) until their turn comes; an approval or a question of Codex's
 *    that waits goes first;
 *  - the dock is as wide, and the box's row of buttons the same, as with the settings card (codex-timeline.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const { el, icon, findIn } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const TL = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');

/* The selectors of every rule in `css` whose declarations include `decl`. */
function selectorsWith(css, decl) {
  const out = [];
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /\n([^\n{}][^{}]*?)\s*\{([^{}]*)\}/g;
  for (let m = re.exec(bare); m; m = re.exec(bare)) if (m[2].includes(decl)) out.push(...m[1].split(/,\s*\n/).map((s) => s.trim()));
  return out;
}
/* Every rule of `css` as [selectors, declarations]. */
function rules(css) {
  const out = [];
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /\n([^\n{}][^{}]*?)\s*\{([^{}]*)\}/g;
  for (let m = re.exec(bare); m; m = re.exec(bare)) out.push([m[1].split(/,\s*\n/).map((s) => s.trim()), m[2].trim()]);
  return out;
}
const parentOf = (n) => Object.defineProperty(n, 'parentElement', { get() { return this.parent; } });
const label = (n) => (n ? n.textContent : undefined);

const SETTINGS_FIELDS = { scope: { type: 'string', title: 'Scope', oneOf: [{ const: 'now', title: 'Now' }, { const: 'save', title: 'Save' }, { const: 'no', title: 'No' }] },
  max_concurrent_subagents: { type: 'integer', title: 'Subagent limit', default: 3, minimum: 1, maximum: 12 } };
const SETTINGS_ASK = { type: 'question', requestId: 'q1', server: 'codex_settings', message: 'Update my settings?\n\nSubagent limit · 3 → 3',
  schema: { type: 'object', required: Object.keys(SETTINGS_FIELDS), properties: SETTINGS_FIELDS }, at: 2 };
const formAsk = (requestId, server, at) => ({ type: 'question', requestId, server, message: `${server}: Which page should I open?`,
  schema: { type: 'object', required: ['page'], properties: { page: { type: 'string', title: 'Page' } } }, at });
const start = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const itemsOf = (events) => vm.reduceAll([{ type: 'turnStart', turnId: 't', at: 1 }, ...events], start(), 1000).items.filter((it) => it.kind === 'question');
const settled = (requestId, action = 'decline') => ({ type: 'questionSettled', requestId, action, at: 9 });

/* The page as chat.js leaves an MCP server's form: its card in the log among other rows, the dock with Work locally
   and the message box. */
function page() {
  const log = el('main');
  log.id = 'log';
  const dock = el('div');
  dock.id = 'dock';
  dock.insertBefore = (k, ref) => { if (k.parent) k.remove(); k.parent = dock; dock.children.splice(dock.children.indexOf(ref), 0, k); };
  const where = el('div', 'cx-where');
  const box = el('form');
  box.id = 'composer';
  dock.append(where, box);
  const entries = [];
  const card = (item) => {
    const entry = { el: parentOf(el('div', 'question')), heading: el('div', 'perm-title'), form: el('form', 'q-form'), actions: el('div', 'perm-actions'),
      submit: el('button', 'q-submit'), cancel: el('button', 'q-cancel'), item };
    entry.el.append(entry.heading, entry.form, entry.actions);
    log.append(el('div', 'row'), entry.el);
    entries.push(entry);
    return entry;
  };
  const pg = CT.create({ el, icon, entries: () => entries, head: () => null, now: () => 0, api: { postMessage() {} }, dock: () => dock });
  const paint = (entry, item) => { entry.item = item; pg.paintRequest(entry, item); };
  const cards = () => dock.children.filter((n) => /\bquestion\b/.test(n.className));
  /* A waiting form's line in the log, where it was asked. */
  const waitLine = (entry) => { const i = log.children.indexOf(entry.el); const s = i > 0 ? log.children[i - 1] : null; return s && /\bq-slot\b/.test(s.className) && !s.hidden ? label(findIn(s, /\bcx-form-wait\b/)) : null; };
  /* The waiting forms' lines in the log, top to bottom. */
  const waitLines = () => log.children.filter((n) => /\bq-slot\b/.test(n.className) && !n.hidden).map((n) => label(findIn(n, /\bcx-form-wait\b/)));
  return { log, dock, where, box, entries, card, paint, cards, waitLine, waitLines, pg };
}

test("an MCP server's form waits in the message box's place with its line in the log, and goes back once answered", () => {
  const p = page();
  const [asked] = itemsOf([formAsk('f1', 'docs', 3)]);
  const e = p.card(asked);
  const before = [...p.log.children];
  p.paint(e, asked);
  assert.deepEqual(p.dock.children, [p.where, e.el, p.box], 'under Work locally, right over the message box');
  assert.ok(e.el.classList.contains('docked'), 'marked as chat.js marks a card it docks, for the log drawn anew');
  assert.ok(e.el.classList.contains('cx-asking') && e.el.classList.contains('cx-form'), 'the card the box rules look for');
  const slot = p.log.children[1];
  assert.ok(/\bq-slot\b/.test(slot.className) && !slot.hidden, 'its place in the log kept and shown');
  assert.equal(label(findIn(slot, /\bcx-form-wait\b/)), 'docs requests information');
  assert.equal(findIn(e.el, /\bcx-form-wait\b/), undefined, 'the line is in the log, not on the card');
  p.paint(e, asked);
  assert.deepEqual(p.dock.children, [p.where, e.el, p.box], 'drawn again, it stays');
  assert.equal(p.log.children.length, before.length, 'one place kept');
  for (const action of ['decline', 'accept', 'cancel']) {
    const q = page();
    const [a] = itemsOf([formAsk('f1', 'docs', 3)]);
    const c = q.card(a);
    const rows = [...q.log.children];
    q.paint(c, a);
    const [done] = itemsOf([formAsk('f1', 'docs', 3), { ...settled('f1', action), ...(action === 'accept' ? { answer: { page: 'a' } } : {}) }]);
    q.paint(c, done);
    assert.deepEqual(q.log.children, rows, `${action}: back where it was asked, the kept place gone`);
    assert.deepEqual(q.dock.children, [q.where, q.box], `${action}: the dock as it was`);
    assert.ok(!c.el.classList.contains('docked'));
    assert.equal(label(findIn(findIn(c.el, /\bcx-form-line\b/), /\bcx-line-label\b/)), 'docs requested information', `${action}: its row alone`);
  }
});

test('the dock and the message box under a waiting form look as they do under the settings card', () => {
  const S = 'body.cx-tl #dock:has(> .question.cx-settings.cx-asking:not([hidden])) > #composer';
  const F = 'body.cx-tl #dock:has(> .question.cx-form.cx-asking:not([hidden])) > #composer';
  const all = rules(TL);
  const forSettings = all.filter(([sels]) => sels.some((s) => s.startsWith(S)));
  assert.ok(forSettings.length >= 8, 'the settings card\'s rules for the box');
  for (const [sels, decl] of forSettings) {
    for (const s of sels.filter((x) => x.startsWith(S))) {
      const twin = F + s.slice(S.length);
      assert.ok(sels.includes(twin), `${twin} in the rule of ${s}`);
    }
    assert.ok(decl.length > 0);
  }
  const dockRule = all.find(([sels]) => sels.includes('body.cx-tl #dock > .question.cx-settings.docked'));
  assert.ok(dockRule && dockRule[0].includes('body.cx-tl #dock > .question.cx-form.docked'), 'as wide as the box in the dock, like the settings card');
  assert.ok(selectorsWith(TL, 'display: none !important').includes('body.cx-tl #log .question.cx-form-queued'), 'a form waiting its turn is out of the page');
  /* No rule for the form or settings cards selects an element by a sibling (no + or ~ combinator). */
  for (const [sels] of all) for (const s of sels) if (/cx-form|cx-settings/.test(s)) assert.ok(!/[+~]/.test(s.replace(/:not\([^)]*\)/g, '')), s);
});

test('two forms waiting at once: the latest is over the box, the other is out of the page until its turn, with its line in the log', () => {
  for (const [first, second, names] of [
    [SETTINGS_ASK, formAsk('f2', 'docs', 3), ['codex_settings', 'docs']],
    [formAsk('f1', 'docs', 2), formAsk('f2', 'wiki', 3), ['docs', 'wiki']],
  ]) {
    const p = page();
    const [a1] = itemsOf([first]);
    const e1 = p.card(a1);
    p.paint(e1, a1);
    assert.deepEqual(p.cards(), [e1.el], `${names[0]} alone: over the box`);
    const [b1, b2] = itemsOf([first, second]);
    const e2 = p.card(b2);
    p.paint(e1, b1);
    p.paint(e2, b2);
    assert.deepEqual(p.cards(), [e2.el], `${names.join(' and ')}: one card over the box, the latest`);
    assert.deepEqual(p.dock.children, [p.where, e2.el, p.box]);
    assert.ok(e1.el.classList.contains('cx-form-queued') && p.log.children.includes(e1.el), `${names[0]} waits its turn in the log, out of the page`);
    assert.ok(!e1.el.classList.contains('docked'));
    assert.equal(p.waitLine(e1), `${names[0]} requests information`, `${names[0]}'s line in the log`);
    assert.deepEqual(p.waitLines(), [`${names[0]} requests information`, `${names[1]} requests information`], 'each one\'s line in the log, where it was asked');
    p.paint(e1, b1);
    p.paint(e2, b2);
    assert.deepEqual(p.cards(), [e2.el], 'drawn again, the same');
    assert.equal(p.log.children.filter((n) => /\bq-slot\b/.test(n.className)).length, 2, 'one place kept for each');
    /* Once the latest is answered, it is the other one's turn. */
    const [c1, c2] = itemsOf([first, second, settled(second.requestId)]);
    p.paint(e2, c2);
    p.paint(e1, c1);
    assert.deepEqual(p.cards(), [e1.el], `${names[1]} answered: ${names[0]} over the box`);
    assert.ok(!e1.el.classList.contains('cx-form-queued'));
    assert.deepEqual(p.waitLines(), [`${names[0]} requests information`]);
    assert.equal(label(findIn(findIn(e2.el, /\bcx-form-line\b/), /\bcx-line-label\b/)), `${names[1]} requested information`);
    const [d1] = itemsOf([first, second, settled(second.requestId), settled(first.requestId)]);
    p.paint(e1, d1);
    assert.deepEqual(p.cards(), [], 'both answered: none over the box');
    assert.ok(!p.log.children.some((n) => /\bq-slot\b/.test(n.className) && !n.hidden), 'no waiting place left');
  }
});

test('an approval or a question of Codex\'s that waits goes first; the form takes the box\'s place once the approval or question is answered', () => {
  for (const kind of ['approval', 'question']) {
    const p = page();
    const other = kind === 'approval'
      ? { el: parentOf(el('div', 'permission')), item: { kind: 'permission', decision: null, id: 'p1' } }
      : { el: parentOf(el('div', 'question docked')), item: { kind: 'question', decision: null, id: 'q9' }, ccAsk: true };
    if (kind === 'approval') p.log.append(other.el); else p.dock.insertBefore(other.el, p.where);
    p.entries.push(other);
    const [asked] = itemsOf([formAsk('f1', 'docs', 3)]);
    const e = p.card(asked);
    p.paint(e, asked);
    assert.ok(!p.cards().includes(e.el), `${kind} waiting: the form is not over the box`);
    assert.ok(e.el.classList.contains('cx-form-queued'), `${kind} waiting: the form is out of the page until its turn`);
    assert.equal(p.waitLine(e), 'docs requests information', 'its line in the log');
    other.item = { ...other.item, decision: kind === 'approval' ? 'allow' : 'answered' };
    if (kind === 'question') other.el.remove();
    p.pg.paintRequest(other, other.item);
    assert.deepEqual(p.dock.children, [p.where, e.el, p.box], `${kind} answered: the form over the box`);
    assert.ok(!e.el.classList.contains('cx-form-queued'));
    assert.deepEqual(p.waitLines(), ['docs requests information']);
  }
});
