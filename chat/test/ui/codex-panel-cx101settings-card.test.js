// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's suggestion of settings and an MCP server's form on a Codex page, as Codex's own page draws them:
 *  - the settings card's text word for word as on Codex's page (codex-timeline.js SETTINGS_WORDS);
 *  - a line in the log for each form, "<server> requests information" while it waits over the message box and its
 *    folded "<server> requested information" row once answered (paintFormLine);
 *  - under a waiting settings card, the information and sound buttons and the context ring, the rest of the message
 *    box's contents out of the page (display: none, codex-timeline.css).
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
const TLJS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');

/* The declarations of the rule with selector `sel` in `css`, or null. */
function rule(css, sel) {
  const at = css.indexOf(`\n${sel} {\n`);
  if (at < 0) return null;
  const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('\n}', at));
  return Object.fromEntries(body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).trim()]; }));
}
/* The selectors of every rule in `css` whose declarations include `decl`. */
function selectorsWith(css, decl) {
  const out = [];
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /\n([^\n{}][^{}]*?)\s*\{([^{}]*)\}/g;
  for (let m = re.exec(bare); m; m = re.exec(bare)) if (m[2].includes(decl)) out.push(...m[1].split(/,\s*\n/).map((s) => s.trim()));
  return out;
}
const parentOf = (n) => Object.defineProperty(n, 'parentElement', { get() { return this.parent; } });

/* The settings suggestion as the engine sends Codex's codex_settings request, through the view model. */
const SETTINGS_FIELDS = { scope: { type: 'string', title: 'Scope', oneOf: [{ const: 'now', title: 'Now' }, { const: 'save', title: 'Save' }, { const: 'no', title: 'No' }] },
  max_concurrent_subagents: { type: 'integer', title: 'Subagent limit', default: 3, minimum: 1, maximum: 12 } };
const SETTINGS_ASK = { type: 'question', requestId: 'q1', server: 'codex_settings', message: 'Update my settings?\n\nSubagent limit · 3 → 3',
  schema: { type: 'object', required: Object.keys(SETTINGS_FIELDS), properties: SETTINGS_FIELDS }, at: 2 };
const FORM_ASK = { type: 'question', requestId: 'q2', server: 'docs', message: 'docs: Which page should I open?',
  schema: { type: 'object', required: ['page'], properties: { page: { type: 'string', title: 'Page' } } }, at: 3 };
const start = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const itemOf = (events) => vm.reduceAll([{ type: 'turnStart', turnId: 't', at: 1 }, ...events], start(), 1000).items.find((it) => it.kind === 'question');

/* A page as chat.js lays one out for a question that waits: its card in the dock over Work locally and the message
   box, its place in the log a hidden q-slot; `back()` puts it back in the log as chat.js does once it is answered. */
function docked(item) {
  const log = el('main');
  log.id = 'log';
  const dock = el('div');
  dock.id = 'dock';
  dock.insertBefore = (k, ref) => { if (k.parent) k.remove(); k.parent = dock; dock.children.splice(dock.children.indexOf(ref), 0, k); };
  const entry = { el: parentOf(el('div', 'question docked')), heading: el('div', 'perm-title'), form: el('form', 'q-form'), actions: el('div', 'perm-actions'),
    submit: el('button', 'q-submit'), cancel: el('button', 'q-cancel'), item };
  entry.el.append(entry.heading, entry.form, entry.actions);
  entry.askSlot = parentOf(el('div', 'q-slot'));
  entry.askSlot.hidden = true;
  log.append(el('div', 'row'), entry.askSlot, el('div', 'row'));
  const where = el('div', 'cx-where');
  const box = el('form');
  box.id = 'composer';
  dock.append(where, entry.el, box);
  const back = () => {
    const i = log.children.indexOf(entry.askSlot);
    entry.el.remove();
    entry.askSlot.parent = null;
    entry.el.parent = log;
    log.children.splice(i, 1, entry.el);
    entry.el.classList.remove('docked');
  };
  return { log, dock, entry, back };
}
const label = (n) => (n ? n.textContent : undefined);

test("the settings card's text is word for word what Codex's page shows", () => {
  const at = TLJS.indexOf('const SETTINGS_WORDS = Object.freeze(');
  assert.ok(at > 0);
  const words = TLJS.slice(at, TLJS.indexOf('});', at) + 3);
  // eslint-disable-next-line no-new-func
  const got = new Function(`${words}\nreturn SETTINGS_WORDS;`)();
  assert.deepEqual({ ...got }, {
    title: 'Update settings for better results?', subtitle: 'ChatGPT suggested these changes based on your request.',
    effort: 'Reasoning effort', limit: 'Subagent limit', save: 'Make this my default', cancel: 'Cancel',
    session: 'Update for this session', defaults: 'Update my defaults',
  });
  const { entry } = docked(itemOf([SETTINGS_ASK]));
  const pg = CT.create({ el, icon, entries: () => [entry], head: () => null, now: () => 0, api: { postMessage() {} } });
  pg.paintRequest(entry, entry.item);
  assert.equal(label(findIn(entry.el, /\bcx-settings-sub\b/)), 'ChatGPT suggested these changes based on your request.');
  assert.equal(label(findIn(entry.el, /\bcx-settings-title\b/)), 'Update settings for better results?');
});

for (const c of [
  { name: 'the settings suggestion', ask: SETTINGS_ASK, line: 'codex_settings', asked: 'Update my settings?\n\nSubagent limit · 3 → 3' },
  { name: "an MCP server's form", ask: FORM_ASK, line: 'docs', asked: 'Which page should I open?' },
]) {
  test(`${c.name} has its line in the log: requests information while it waits, requested information once answered`, () => {
    const item = itemOf([c.ask]);
    const { log, entry, back } = docked(item);
    const pg = CT.create({ el, icon, entries: () => [entry], head: () => null, now: () => 0, api: { postMessage() {} } });
    pg.paintRequest(entry, item);
    /* Waiting: its grey line where it was asked, in the log, and no row of its own. */
    const slot = entry.askSlot;
    assert.equal(slot.hidden, false, 'its place in the log is shown');
    const wait = findIn(slot, /\bcx-form-wait\b/);
    assert.ok(wait, 'a line where it was asked');
    assert.equal(label(wait), `${c.line} requests information`);
    assert.equal(findIn(wait, /\bcodicon\b/), undefined, 'no icon');
    assert.ok(log.children.includes(slot));
    pg.paintRequest(entry, item);
    assert.equal(slot.children.length, 1, 'drawn again, one line');
    /* Answered: chat.js puts the card back in the log, where only its folded row shows, naming the server. */
    for (const [action, said] of [['decline', 'Declined'], ['accept', 'Accepted'], ['cancel', 'Cancelled']]) {
      const answered = itemOf([c.ask, { type: 'questionSettled', requestId: c.ask.requestId, action, ...(action === 'accept' ? { answer: { page: 'a' } } : {}) }]);
      const page = docked(item);
      const p2 = CT.create({ el, icon, entries: () => [page.entry], head: () => null, now: () => 0, api: { postMessage() {} } });
      p2.paintRequest(page.entry, item);
      page.back();
      page.entry.item = answered;
      p2.paintRequest(page.entry, answered);
      assert.equal(page.entry.el.hidden, false, `${action}: the row shows`);
      assert.ok(page.entry.el.classList.contains('cx-form-done'), `${action}: the card put away under it`);
      const row = findIn(page.entry.el, /\bcx-form-line\b/);
      assert.ok(row && !row.hidden, `${action}: its row`);
      assert.equal(label(findIn(row, /\bcx-line-label\b/)), `${c.line} requested information`);
      assert.equal(findIn(page.entry.el, /\bcx-form-wait\b/), undefined, `${action}: no waiting line left`);
      const qa = findIn(page.entry.el, /\bcx-form-line-qa\b/);
      assert.equal(qa.hidden, true, 'folded');
      row.click();
      assert.equal(qa.hidden, false, 'opened');
      assert.equal(row.getAttribute('aria-expanded'), 'true');
      assert.equal(label(findIn(qa, /\bcx-form-asked\b/)), c.asked);
      assert.equal(label(findIn(qa, /\bcx-form-answer\b/)), said);
      assert.ok(!page.log.children.includes(page.entry.askSlot), 'its waiting place gone with its line');
    }
    void back;
  });
}

test("under a waiting settings card the information and sound buttons and the context ring stay, and the rest of the box's contents is out of the page", () => {
  const pre = 'body.cx-tl #dock:has(> .question.cx-settings.cx-asking:not([hidden])) > #composer';
  /* The box itself stays on the page, with no edge or background. */
  const box = rule(TL, pre);
  assert.ok(box, 'a rule for the box under a waiting card');
  assert.notEqual(box.display, 'none');
  assert.deepEqual([box['--box-raised'], box['--box-at-rest'], box['--box-mode']], ['transparent', 'transparent', 'transparent'], 'no ground and no edge, focused or not');
  /* Everything but the tools row is out of the page, and in that row everything but those three. */
  const gone = selectorsWith(TL, 'display: none !important');
  assert.ok(gone.includes(`${pre} > :not(#tools)`));
  assert.ok(gone.includes(`${pre} > #tools > :not(#infoBtn, #sound, #ring)`));
  assert.ok(gone.includes(`${pre} > #tools::after`), "the line break of a wide row's second line too");
  /* At the card's left edge, in Codex's order, all three 20px high, each button 24px wide. */
  const row = rule(TL, `${pre} > #tools`);
  assert.deepEqual([row['justify-content'], row.height, row.padding, row['flex-wrap']], ['flex-start', '20px', '0', 'nowrap']);
  assert.deepEqual(['#infoBtn', '#sound', '#ring'].map((id) => rule(TL, `${pre} > #tools > ${id}`).order), ['1', '2', '3']);
  assert.equal(rule(TL, `${pre} > #tools > :is(#infoBtn, #sound)`).width, '24px');
  assert.equal(rule(TL, `${pre} > #tools > :is(#infoBtn, #sound, #ring)`).height, '20px');
  /* The card in the dock is as wide as the box and in the flow, unlike a request card in the log. */
  assert.deepEqual(rule(TL, 'body.cx-tl #dock > .question.cx-settings.docked'), { position: 'relative', bottom: 'auto', width: 'auto', 'max-width': 'none', margin: '0' });
  assert.equal(row['margin-left'], '-1px', "its first button's edge on the card's, past the box's edge");
  /* An answered form's row is not a timeline row: it has no dot or line and lines up with the replies' left edge. */
  assert.equal(rule(TL, 'body.cx-tl #log .question.cx-form-done')['padding-left'], '0');
  assert.ok(selectorsWith(TL, 'display: none').includes('body.cx-tl #log .question.cx-form-done::before'));
  /* No rule takes the whole box out any more. */
  assert.ok(!selectorsWith(TL, 'display: none').some((s) => s === pre));
});

test("chat.js leaves the settings card in the log; the card moves itself to the message box's place while it waits, and back once answered", () => {
  /* The page as chat.js leaves the settings card: its card in the log, the dock with Work locally and the box. */
  const log = el('main');
  log.id = 'log';
  const dock = el('div');
  dock.id = 'dock';
  dock.insertBefore = (k, ref) => { if (k.parent) k.remove(); k.parent = dock; dock.children.splice(dock.children.indexOf(ref), 0, k); };
  const where = el('div', 'cx-where');
  const box = el('form');
  box.id = 'composer';
  dock.append(where, box);
  const item = itemOf([SETTINGS_ASK]);
  const entry = { el: parentOf(el('div', 'question')), heading: el('div', 'perm-title'), form: el('form', 'q-form'), actions: el('div', 'perm-actions'),
    submit: el('button', 'q-submit'), cancel: el('button', 'q-cancel'), item };
  entry.el.append(entry.heading, entry.form, entry.actions);
  const before = el('div', 'row');
  const after = el('div', 'row');
  log.append(before, entry.el, after);
  const pg = CT.create({ el, icon, entries: () => [entry], head: () => null, now: () => 0, api: { postMessage() {} }, dock: () => dock });
  pg.paintRequest(entry, item);
  assert.deepEqual(dock.children, [where, entry.el, box], 'under Work locally, right over the message box');
  assert.ok(entry.el.classList.contains('docked'), 'marked as chat.js marks a card it docks, for the log drawn anew');
  assert.equal(log.children.length, 3);
  const slot = log.children[1];
  assert.ok(slot.classList.contains('q-slot') && !slot.hidden, 'its place in the log kept and shown');
  assert.equal(label(findIn(slot, /\bcx-form-wait\b/)), 'codex_settings requests information');
  pg.paintRequest(entry, item);
  assert.deepEqual(dock.children, [where, entry.el, box], 'drawn again, it stays');
  assert.equal(log.children.length, 3, 'one place kept');
  /* Answered: back in its place in the log, its row alone. */
  const answered = itemOf([SETTINGS_ASK, { type: 'questionSettled', requestId: 'q1', action: 'decline' }]);
  entry.item = answered;
  pg.paintRequest(entry, answered);
  assert.deepEqual(log.children, [before, entry.el, after], 'back where it was asked, the kept place gone');
  assert.deepEqual(dock.children, [where, box]);
  assert.ok(!entry.el.classList.contains('docked'));
  assert.equal(label(findIn(findIn(entry.el, /\bcx-form-line\b/), /\bcx-line-label\b/)), 'codex_settings requested information');
});
