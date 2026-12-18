// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's requests, which chat.js draws as the other agents' pages draw theirs, the Claude Code panel's
 * new look (media/codex-timeline.js adds what is Codex's own): the question in that panel's words, the card's rules on
 * every page, an MCP tool's risk and parameters, a file change's diff in the card, and the row an MCP tool's approval
 * leaves once answered.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const { el, icon, findIn, findAll, fire, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');

const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const itemsOf = (events, at = 1000) => vm.reduceAll(events, codex(), at).items;

const ALLOW_ONCE = { id: 'accept', label: 'Allow once' };
const FOR_SESSION = { id: 'acceptForSession', label: 'Allow this conversation' };
const SIMILAR = { id: 'acceptWithExecpolicyAmendment', label: 'Allow similar commands', title: 'Allow commands that start with npm test' };
const DENY = { id: 'decline', label: 'Deny' };
const STOP = { id: 'cancel', label: 'Deny and stop the turn' };
const ids = (list) => list.map((c) => c.id);

/* A permission request's card as chat.js draws it: its title (the kind and the question), the command or what it
   asks, a detail, a path, the change, its buttons; on a log the page's parts find it in. */
function card(request, { choices, decision = null, change = null, toolItem } = {}) {
  const log = el('div', 'log');
  log.root = true;
  const entry = { el: el('div', 'permission'), heading: el('div', 'perm-title'), what: el('div', 'perm-what'), desc: el('div', 'perm-desc'),
    detail: el('pre', 'perm-detail'), path: el('div', 'perm-path'), cardDiff: el('div', 'tool-diff perm-diff'), actions: el('div', 'perm-actions') };
  const label = el('span', 'perm-label', request.heading || 'Allow');
  const toolName = el('span', 'tool-name', request.title || '');
  entry.heading.append(label, toolName);
  entry.label = label;
  entry.toolName = toolName;
  if (request.command) { entry.what.textContent = request.command; entry.what.classList.add('mono'); } else entry.what.hidden = true;
  entry.detail.textContent = request.detail || '';
  entry.detail.hidden = !request.detail;
  entry.decide = (choices || request.choices || []).map((c) => { const b = el('button', '', c.label); b.dataset.decision = c.id; if (c.description || c.title) b.title = c.description || c.title; return b; });
  entry.actions.append(...entry.decide);
  entry.el.append(entry.heading, entry.what, entry.desc, entry.detail, entry.path, entry.cardDiff, entry.actions);
  log.append(entry.el);
  entry.item = { id: 'p1', kind: 'permission', requestId: 'r1', request, decision, ...(change ? { change } : {}), ...(toolItem ? { toolItem } : {}) };
  return { log, entry };
}
const page = (entries = [], more = {}) => CT.create({ el, icon, entries: () => entries, head: () => null, now: () => 0, ...more });

test("a Codex request asks in the Claude Code panel's words: Allow this command? over Codex's reason, Make this edit to its file, else Codex's own question", () => {
  assert.deepEqual(CT.askWords({ heading: 'Terminal', title: 'Run the test suite', command: 'npm test' }), { label: 'Allow this command?', tool: '', desc: 'Run the test suite' });
  assert.deepEqual(CT.askWords({ heading: 'Terminal', title: 'Allow Codex to run this command?', command: 'npm test' }).desc, '', "the engine's own question is no reason");
  assert.deepEqual(CT.askWords({ heading: 'Edit files', title: 'Allow Codex to edit the following file?', path: '/w/src/report.py' }), { label: 'Make this edit to', tool: 'report.py?' });
  assert.deepEqual(CT.askWords({ heading: 'Edit files', title: 'Allow Codex to edit the following files?', path: '/w/a.py' }), { label: 'Make these edits?', tool: '' });
  assert.deepEqual(CT.askWords({ heading: 'Internet access', title: 'Allow Codex to connect to example.com?' }), { label: 'Allow Codex to connect to example.com?', tool: '' });
  assert.equal(CT.askWords({ heading: 'Ledger' }), null);
  assert.match(PAGE, /const cxAsk = AGENT === 'Codex' && !decided && window\.CodexTimeline \? window\.CodexTimeline\.askWords\(req, item\.subagent\) : null;\n\s*if \(cxAsk\) Object\.assign\(lines, cxAsk\);\n[^\n]*\n\s*if \(cxAsk && cxAsk\.actor\) from\.hidden = true;/,
    'a subagent\'s request names it in its question, its tag hidden');
  /* A subagent's request in Codex's own words for one, which name it. */
  const sub = { childId: 'th-9', title: 'Test runner' };
  assert.deepEqual(CT.askWords({ heading: 'Terminal', title: 'Do you want Test runner to run this command?', command: 'npm test' }, sub),
    { label: 'Do you want Test runner to run this command?', tool: '', desc: '', actor: true });
  assert.deepEqual(CT.askWords({ heading: 'Terminal', title: 'Run the suite', command: 'npm test' }, sub),
    { label: 'Do you want Test runner to run this command?', tool: '', desc: 'Run the suite', actor: true }, "Codex's reason stays under it");
  assert.deepEqual(CT.askWords({ heading: 'Edit files', title: 'Allow Test runner to edit the following file?', path: '/w/src/report.py' }, sub),
    { label: 'Allow Test runner to edit', tool: 'report.py?', actor: true });
  assert.deepEqual(CT.askWords({ heading: 'Edit files', title: 'Allow Test runner to edit the following files?', path: '/w/a.py' }, sub),
    { label: 'Allow Test runner to edit the following files?', tool: '', actor: true });
  assert.deepEqual(CT.askWords({ heading: 'Internet access', title: 'Allow Test runner to connect to example.com?' }, sub),
    { label: 'Allow Test runner to connect to example.com?', tool: '', actor: true });
  assert.deepEqual(CT.askWords({ heading: 'Terminal', title: '', command: 'npm test' }, { childId: 'th-9', title: '' }),
    { label: 'Allow this command?', tool: '', desc: '' }, 'a subagent with no title keeps the words and its tag');
  /* Its answers are Codex's own, the card's numbered rows (chat.js paintChoices), the one that declines with Esc at its right. */
  const { entry } = card({ heading: 'Terminal', title: 'Run the test suite', command: 'npm test' }, { choices: [ALLOW_ONCE, FOR_SESSION, SIMILAR, DENY, STOP] });
  page([entry]).paintRequest(entry, entry.item);
  assert.deepEqual(entry.decide.map((b) => [b.dataset.decision, b.hidden]), ids([ALLOW_ONCE, FOR_SESSION, SIMILAR, DENY, STOP]).map((id) => [id, false]), 'every answer stays a row of the card');
  assert.equal(findIn(entry.el.parent, /\bcx-req-acts\b/), undefined, "no buttons of Codex's own page under it");
  assert.ok(entry.el.classList.contains('cx-asking'), 'marked open, for its keys');
});

test("a request's card on a Codex page is the other agents' card: its rules hold on every page, and none of Codex's own page's stands over it", () => {
  for (const rule of ['.permission:not(.settled),', '.permission:not(.settled) .perm-actions button[data-decision] {', '.perm-actions button[data-esc="Esc"]::after {', '.question.settled.tl > .meta {']) {
    assert.ok(CHAT_CSS.includes(`\nbody ${rule}`), rule);
  }
  assert.doesNotMatch(CHAT_CSS, /body:not\(\[data-agent="Codex"\]\) \.(?:permission|question|perm-)/, 'none kept from a Codex page');
  assert.doesNotMatch(CSS, /cx-request-open #composer/, 'the message box stays under it');
  for (const gone of ['cx-req-acts', 'cx-cmd-toggle', 'cx-path-chip', 'cx-req-files', 'cx-q-head', 'cx-asked-row', 'cx-form-row cx-form-wait']) assert.ok(!SRC.includes(`'${gone}'`), gone);
  assert.doesNotMatch(PAGE, /if \(entry && AGENT === 'Codex'\) return;/, 'the number keys answer it');
  assert.match(SRC, /const no = \(entry\.decide \|\| \[\]\)\.find\(\(b\) => b && b\.dataset && b\.dataset\.decision === 'decline' && !b\.hidden && !b\.disabled\);\n\s*if \(no\) \{ e\.preventDefault\(\); no\.click\(\); \}/, "Esc declines it, as Codex's own does");
});

test("an MCP tool's approval of elevated risk has Elevated Risk before its question, and its parameters are listed four at a time, long ones folded, as Codex's page lists them", () => {
  const params = [{ name: 'table', label: 'Table', value: 'rows' }, { name: 'ids', label: 'Ids', value: ['a', 'b', 'c', 'd', 'e'] },
    { name: 'filter', label: 'Filter', value: { where: 'amount > 100', order: 'desc', limit: 50, columns: ['id', 'amount'] } },
    { name: 'note', label: 'Note', value: 'one\ntwo\nthree\nfour\nfive' }, { name: 'dry', label: 'Dry', value: false }, { name: 'by', label: 'By', value: 'me' }];
  const req = { heading: 'Ledger', tool: 'mcp__ledger__delete_rows', title: 'Allow Ledger to run delete_rows tool?', toolName: 'delete_rows', riskLevel: 'high', params, detail: 'table: rows' };
  const shaped = CT.paramList(req);
  assert.deepEqual(shaped.map((p) => [p.label, p.kind, p.long]), [['Table', 'text', false], ['Ids', 'list', true], ['Filter', 'json', true], ['Note', 'text', true], ['Dry', 'text', false], ['By', 'text', false]]);
  assert.equal(shaped[2].text.length, 48, 'JSON cut at 47 characters and …');
  assert.ok(shaped[2].text.endsWith('…') && shaped[2].more.includes('\n  "where"'), 'laid out in full once open');
  assert.equal(CT.highRisk(req), true);
  assert.equal(CT.highRisk({ ...req, riskLevel: 'low' }), false);
  const { entry } = card(req, { choices: [ALLOW_ONCE, DENY] });
  const pg = page([entry]);
  pg.paintRequest(entry, entry.item);
  const mark = findIn(entry.label, /\bcx-risk-mark\b/);
  assert.deepEqual([entry.label.classList.contains('cx-risk'), mark && mark.textContent, findIn(mark, /codicon-/).className, entry.label.children[0] === mark], [true, 'Elevated Risk', 'codicon codicon-warning', true],
    'a warning and Elevated Risk before its question');
  const box = findIn(entry.el.parent, /\bcx-params\b/);
  assert.ok(box && entry.detail.hidden, "the parameters stand in the place of chat.js's lines");
  const rows = box.children.filter((c) => /(^|\s)cx-param(\s|$)/.test(c.className));
  assert.deepEqual(rows.map((r) => findIn(r, /cx-param-label/).textContent), ['Table', 'Ids', 'Filter', 'Note'], 'four at first');
  const more = box.children[box.children.length - 1];
  assert.equal(more.textContent, 'Show 2 more items');
  assert.deepEqual(findIn(rows[1], /cx-param-value/).children[0].children.map((n) => `${n.tagName} ${n.textContent}`), ['LI a', 'LI b', 'LI c', 'LI d'], 'a list of words, four of them folded');
  assert.equal(findIn(rows[3], /cx-param-more/).textContent, 'Expand', 'a long one has Expand');
  fire(findIn(rows[3], /cx-param-more/), 'click');
  const again = findIn(entry.el.parent, /\bcx-params\b/).children.filter((c) => /(^|\s)cx-param(\s|$)/.test(c.className));
  assert.equal(findIn(again[3], /cx-param-more/).textContent, 'Collapse');
  fire(findIn(entry.el.parent, /\bcx-params\b/).children.slice(-1)[0], 'click');
  assert.equal(findIn(entry.el.parent, /\bcx-params\b/).children.filter((c) => /(^|\s)cx-param(\s|$)/.test(c.className)).length, 6, 'all six once shown');
  assert.equal(findIn(entry.el.parent, /\bcx-params\b/).children.slice(-1)[0].textContent, 'Show fewer items');
  const calm = card({ ...req, riskLevel: 'low' }, { choices: [ALLOW_ONCE, DENY] });
  pg.paintRequest(calm.entry, calm.entry.item);
  assert.deepEqual([calm.entry.label.textContent, findIn(calm.entry.label, /\bcx-risk-mark\b/)], ['Ledger', undefined], 'otherwise its question alone');
});

test("an MCP tool's approval once answered leaves one row, Requested permission, opened its question and how it was answered, as Codex's page does", () => {
  const req = { heading: 'Ledger', tool: 'mcp__ledger__delete_rows', title: 'Allow Ledger to run delete_rows tool?' };
  assert.deepEqual(['allowOnce', 'allowSession', 'deny', 'cancelled'].map((decision) => CT.permissionAnswer({ decision })), ['Accepted', 'Accepted', 'Declined', 'Cancelled']);
  assert.equal(CT.permissionAnswer({ decision: 'deny', choice: 'cancel' }), 'Cancelled');
  for (const [decision, words] of [['allowOnce', 'Accepted'], ['deny', 'Declined']]) {
    const { entry } = card(req, { choices: [ALLOW_ONCE, DENY], decision });
    entry.el.hidden = decision === 'allowOnce';
    page([entry]).paintRequest(entry, entry.item);
    assert.equal(entry.el.hidden, false, 'it stays, allowed or not');
    assert.ok(entry.el.classList.contains('cx-perm-done'));
    const row = findIn(entry.el, /\bcx-perm-row\b/);
    assert.deepEqual([findIn(row, /cx-line-label/).textContent, row.getAttribute('aria-expanded')], [CT.REQUESTED_PERMISSION, 'false']);
    fire(row, 'click');
    const qa = findIn(entry.el, /\bcx-perm-qa\b/);
    assert.deepEqual([qa.hidden, findIn(qa, /cx-form-asked/).textContent, findIn(qa, /cx-form-answer/).textContent], [false, req.title, words]);
  }
  const cmd = card({ heading: 'Terminal', tool: 'shell', title: 'x?' }, { choices: [ALLOW_ONCE, DENY], decision: 'allowOnce' });
  cmd.entry.el.hidden = true;
  page([cmd.entry]).paintRequest(cmd.entry, cmd.entry.item);
  assert.equal(cmd.entry.el.hidden, true, "a command's request leaves no row of its own");
  assert.match(CSS, /body\.cx-tl #log \.permission\.cx-perm-done > :not\(\.cx-perm-row\):not\(\.cx-perm-qa\) \{\n  display: none !important;/);
});

test("a file change's request shows its change in the card, as the other agents' requests do, and none in the everyday detail mode", () => {
  const evs = [{ type: 'turnStart', turnId: 't', at: 1 }, { type: 'toolCall', id: 'p1', name: 'apply_patch', at: 2,
    input: { patchText: '*** Begin Patch\n*** Update File: src/report.py\n@@ -1,2 +1,2 @@\n-a\n+b\n c\n*** End Patch' } }];
  const change = itemsOf(evs).find((it) => it.kind === 'tool').change;
  const req = { heading: 'Edit files', title: 'Allow Codex to edit the following file?', path: 'src/report.py', files: [{ path: 'src/report.py', added: 1, removed: 1 }] };
  const { entry } = card(req, { choices: [ALLOW_ONCE, { id: 'acceptForSession', label: 'Allow all edits' }, DENY], change });
  entry.cardDiff.hidden = false;
  const pg = page([entry]);
  pg.paintRequest(entry, entry.item);
  assert.equal(entry.cardDiff.hidden, false, "chat.js's change stays in the card");
  assert.equal(findIn(entry.el.parent, /\bcx-req-files\b/), undefined, 'no list of files of its own');
  pg.setDetail('STEPS_PROSE');
  pg.paintRequest(entry, entry.item);
  assert.equal(entry.cardDiff.hidden, true, 'the everyday detail mode shows no diff');
});

