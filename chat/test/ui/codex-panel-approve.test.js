// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things a Codex conversation shares with a Claude Code one, drawn as the Claude Code panel draws them: an MCP
 * server asking the user to open a link (src/engines/codex/approvals.js urlRequestOf, media/codex-timeline.js), and an
 * action automatic review allows, which that panel's auto mode allows without a row of its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const approvals = require('../../../src/engines/codex/approvals.js');
const { el, icon, findIn, findAll, fire, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');

const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const itemsOf = (events, at = 1000) => vm.reduceAll(events, codex(), at).items;
const start = { type: 'turnStart', turnId: 't', at: 1 };

const LINK = { mode: 'url', serverName: 'importer', message: 'Sign in to the bank portal to allow the import.', url: 'https://example.com/bank/sign-in?from=importer' };

test('an MCP server asking to open a link is asked as the Claude Code panel asks it: its title, Open in browser, I’m done, continue and Decline', () => {
  const r = approvals.urlRequestOf(LINK);
  assert.equal(r.request.title, 'MCP server “importer” asks you to open a link');
  assert.deepEqual(r.request.choices.map((c) => [c.id, c.label]), [['open', 'Open in browser'], ['accept', 'I’m done, continue'], ['decline', 'Decline']]);
  assert.deepEqual([r.request.url, r.request.message], [LINK.url, LINK.message], 'the page lays out the address and the words itself');
  assert.equal(r.request.heading, undefined, 'no heading of its own');
  assert.equal(r.request.summary, undefined, 'nor who asked it under the title');
  assert.equal(r.request.detail, undefined, 'nor the address as a line of text');
  assert.equal(r.answerFor('accept').action, 'accept');
  assert.equal(r.answerFor('decline').action, 'decline');
  assert.equal(r.answerFor('allowOnce').action, 'accept', 'an answer that allows is I’m done, continue');
  assert.equal(r.answerFor('cancel').action, 'cancel');
  assert.deepEqual([r.tool, r.waitKind], ['', 'choice'], 'it asks the user to choose, and names no tool');
  assert.equal(approvals.urlRequestOf({ ...LINK, serverName: 'Docs Hub' }).request.title, 'MCP server “Docs Hub” asks you to open a link', "the server's name as it is");
});

/* A permission request's card as chat.js makes it for a Codex page, with the answers the request lists (paintChoices). */
function card(item) {
  const entry = { el: el('div', 'permission'), heading: el('div', 'perm-title'), fold: el('button', 'perm-fold'), what: el('div', 'perm-what'), desc: el('div', 'perm-desc'),
    reason: el('div', 'perm-reason'), detail: el('pre', 'perm-detail'), path: el('div', 'perm-path'), actions: el('div', 'perm-actions'), hint: el('div', 'prompt-hint', 'Press 1 to 3 to answer'),
    result: el('div', 'perm-result'), item };
  entry.decide = item.request.choices.map((c, i) => {
    const b = el('button', i === 0 ? 'primary' : '', c.label);
    b.dataset.decision = c.id;
    b.dataset.key = String(i + 1);
    return b;
  });
  const no = entry.decide.find((b) => b.dataset.decision === 'decline');
  if (no) no.dataset.esc = 'Esc';
  entry.heading.append(el('span', 'perm-label', item.request.title), el('span', 'tool-name', ''), el('span', 'perm-summary', item.request.summary || ''), entry.fold);
  entry.detail.textContent = item.request.detail || '';
  entry.actions.append(...entry.decide);
  entry.el.append(entry.heading, entry.what, entry.desc, entry.reason, entry.detail, entry.path, entry.actions, entry.hint, entry.result);
  return entry;
}
const linkItem = (p = LINK) => itemsOf([start, { type: 'permission', requestId: 'p1', request: approvals.urlRequestOf(p).request, at: 2 }]).find((it) => it.kind === 'permission');
/* The words a reader sees in `node`: those of the elements not hidden. */
const seen = (node) => (node.hidden ? '' : node._text + node.children.map(seen).join(''));

test('the page draws the link as the Claude Code panel does: the address with its host in strong type, the words, and three buttons in a row', () => {
  const saved = global.document;
  global.document = fakeDocument();
  try {
    const item = linkItem();
    const entry = card(item);
    const posted = [];
    const page = CT.create({ el, icon, api: { postMessage: (m) => posted.push(m) }, entries: () => [entry], head: () => null, now: () => 0 });
    page.paintRequest(entry, item);
    assert.ok(entry.el.classList.contains('cx-link'));
    assert.equal(seen(entry.heading).trim(), 'MCP server “importer” asks you to open a link', 'its title alone');
    const addr = findIn(entry.el, /\bcx-link-address\b/);
    assert.ok(addr, 'the address');
    assert.equal(addr.textContent, 'https://example.com/bank/sign-in?from=importer');
    assert.equal(addr.children.find((c) => c.tagName === 'STRONG').textContent, 'example.com', 'its host in strong type');
    assert.equal(findIn(entry.el, /\bcx-link-message\b/).textContent, LINK.message, "the server's words under it");
    assert.equal(findIn(entry.el, /\bcx-link-imitates\b/), undefined, 'no warning for a plain host name');
    assert.doesNotMatch(seen(entry.el), /Requested by|URL https|Action required/, 'none of the other card');
    assert.deepEqual(entry.decide.map((b) => [b.textContent, b.dataset.key, !!b.hidden]), [['Open in browser', undefined, false], ['I’m done, continue', undefined, false], ['Decline', undefined, false]],
      'the three, not numbered');
    assert.equal(entry.hint.hidden, true, 'no keys to press under them');
    assert.equal(entry.decide[2].dataset.esc, '', 'nor Esc on Decline');
    assert.equal(entry.fold.hidden, true, 'nor a fold');
    /* Open in browser opens the page and answers nothing; it stays what it is. */
    const open = entry.decide[0];
    assert.equal(open.dataset.decision, undefined, 'chat.js does not answer with it');
    const ev = fire(open, 'click');
    assert.ok(ev.stopped);
    fire(open, 'click');
    assert.deepEqual(posted.filter((m) => m.type !== 'cxTimelineReady'), [{ type: 'codexOpenUrl', url: LINK.url }, { type: 'codexOpenUrl', url: LINK.url }],
      'each press opens the page, and answers nothing');
    assert.equal(open.textContent, 'Open in browser');
    assert.deepEqual(entry.decide.slice(1).map((b) => b.dataset.decision), ['accept', 'decline'], 'the other two answer');
    /* Answered, it leaves no row of its own. */
    const answered = { ...item, decision: 'deny', choice: 'decline' };
    entry.item = answered;
    page.paintRequest(entry, answered);
    assert.equal(entry.el.hidden, true, 'no row once answered');
    /* A host with an internationalised name may imitate another site's. */
    const odd = linkItem({ ...LINK, url: 'https://xn--exmple-cua.com/sign-in' });
    const e2 = card(odd);
    page.paintRequest(e2, odd);
    assert.equal(findIn(e2.el, /\bcx-link-imitates\b/).textContent, 'This site’s name may imitate another site.');
    /* An address that is not https is not opened: its button says so. */
    const plain = linkItem({ ...LINK, url: 'http://example.com/a' });
    const e3 = card(plain);
    page.paintRequest(e3, plain);
    assert.equal(e3.decide[0].disabled, true);
  } finally { global.document = saved; }
  assert.match(CSS, /\.permission\.cx-link:not\(\.settled\) \.perm-actions \{\n  flex-direction: row;/, 'the buttons in a row');
});

const review = (title, status, text = 'touch a.txt\nThe user asked for it') => itemsOf([start,
  { type: 'other', kind: status === 'running' ? 'item/autoApprovalReview/started' : 'item/autoApprovalReview/completed', id: 'autoReview:r1', title, text, status, at: 3,
    detail: { action: { type: 'command', command: 'touch a.txt' }, review: { status: title === 'Auto-review approved' ? 'approved' : 'denied' } } }]).find((it) => it.kind === 'other');

test('an action automatic review allows has no row, as the Claude Code panel draws none for what its auto mode allows; one it denies keeps its row', () => {
  assert.equal(CT.unshown(review('Auto-review approved', 'done')), true, 'approved');
  assert.equal(CT.unshown(review('Auto-reviewing', 'running', 'touch a.txt\nChecking whether this action can proceed')), true, 'while it is reviewed');
  assert.equal(CT.unshown(review('Command declined by auto-review: touch a.txt', 'failed', 'Why it was denied\nNot asked for')), false, 'denied');
  assert.equal(CT.unshown(review('Auto-review timed out', 'failed')), false, 'without a decision');
  /* The page. */
  const log = el('div', 'log');
  log.root = true;
  const rows = [review('Auto-review approved', 'done'), review('Command declined by auto-review: touch a.txt', 'failed', 'Why it was denied\nNot asked for')].map((it, n) => {
    const r = { el: el('div', 'tool other tl'), head: el('div', 'tool-head'), name: el('span', 'tool-name', it.title), summary: el('span', 'tool-summary'), item: { ...it, id: `autoReview:r${n}` } };
    r.head.append(r.name, r.summary);
    r.el.append(r.head);
    log.append(r.el);
    return r;
  });
  const page = CT.create({ el, icon, entries: () => rows, head: () => null, now: () => 0 });
  for (const r of rows) page.paintOther(r, r.item);
  page.paintTimeline();
  assert.ok(rows[0].el.classList.contains('cx-unshown'), 'the approval is not drawn');
  assert.ok(!rows[1].el.classList.contains('cx-unshown'), 'the denial is');
  assert.equal(findAll(log, /\bcx-review-words\b/).filter((w) => !w.closest('.cx-unshown')).map((w) => w.textContent).join(), 'Requires explicit authorization');
  /* chat.js draws a row again with its classes written anew (fillOther), without the log being drawn again: a review
     that reached its verdict while its turn runs. */
  const refill = (r, it) => { r.item = it; r.el.className = `tool other tl state-${it.state}`; page.paintOther(r, it); };
  refill(rows[0], { ...review('Auto-review approved', 'done'), id: 'autoReview:r0' });
  assert.ok(rows[0].el.classList.contains('cx-unshown'), 'an approval drawn again is still not drawn');
  const late = { r: { el: el('div', 'tool other tl'), head: el('div', 'tool-head'), name: el('span', 'tool-name'), summary: el('span', 'tool-summary') } };
  late.r.head.append(late.r.name, late.r.summary);
  late.r.el.append(late.r.head);
  log.append(late.r.el);
  rows.push(late.r);
  refill(late.r, { ...review('Auto-reviewing', 'running', 'touch a.txt\nChecking whether this action can proceed'), id: 'autoReview:r2' });
  page.paintTimeline();
  assert.ok(late.r.el.classList.contains('cx-unshown'), 'nor one still deciding');
  refill(late.r, { ...review('Command declined by auto-review: touch a.txt', 'failed', 'Why it was denied\nNot asked for'), id: 'autoReview:r2' });
  assert.ok(!late.r.el.classList.contains('cx-unshown'), 'one that then denies its action is drawn at once');
});
