// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's requests as Codex's own page draws them in the message box's place (media/codex-timeline.js):
 * where each answer of an approval goes, the question's address, paths and tool name, a command's box, an MCP tool's
 * risk and parameters, a file change's files, and the row an MCP tool's approval leaves once answered.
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

test("an approval's answers go where Codex's page puts them: Deny, Allow once and its ⌄ of Allow once and the one answer of the request's kind, unnumbered", () => {
  const cmd = CT.requestButtons([ALLOW_ONCE, FOR_SESSION, SIMILAR, DENY, STOP], { heading: 'Terminal' });
  assert.deepEqual([cmd.allow.id, cmd.deny.id, cmd.lead], ['accept', 'decline', null]);
  assert.deepEqual(ids(cmd.menu), ['accept', 'acceptWithExecpolicyAmendment', 'cancel'], "a command's ⌄: Allow once, Allow similar commands, and Deny and stop the turn last");
  assert.ok(cmd.menu.every((c) => c.key === undefined), 'no numbers');
  const plain = CT.requestButtons([ALLOW_ONCE, FOR_SESSION, DENY, STOP], { heading: 'Terminal' });
  assert.deepEqual(ids(plain.menu), ['accept', 'cancel'], 'a command Codex proposes no rule for has no Allow this conversation');
  assert.deepEqual(ids(CT.requestButtons([ALLOW_ONCE, FOR_SESSION, DENY], { heading: 'Terminal' }).menu), [], 'nor any ⌄, when nothing stops the turn');
  const edit = CT.requestButtons([ALLOW_ONCE, { id: 'acceptForSession', label: 'Allow all edits' }, DENY, STOP], { heading: 'Edit files' });
  assert.deepEqual(edit.menu.map((c) => c.label), ['Allow once', 'Allow all edits', 'Deny and stop the turn']);
  const net = CT.requestButtons([ALLOW_ONCE, FOR_SESSION, { id: 'applyNetworkPolicyAmendment:allow:example.com', label: 'Always allow example.com' },
    { id: 'applyNetworkPolicyAmendment:allow:other.org', label: 'Always allow other.org' }, { id: 'applyNetworkPolicyAmendment:deny:bad.net', label: 'Always deny' }, DENY, STOP], { heading: 'Internet access' });
  assert.equal(net.lead.id, 'applyNetworkPolicyAmendment:allow:example.com', "an internet access's Always allow is its first rule that allows");
  assert.deepEqual(ids(net.menu), ['accept', 'acceptForSession', 'cancel'], 'its ⌄ Allow once and Allow this conversation; no rule in it, none that denies');
  const mcp = CT.requestButtons([ALLOW_ONCE, { id: 'session', label: 'Allow this conversation' }, { id: 'always', label: 'Always allow' }, DENY], { heading: 'Ledger' });
  assert.deepEqual([mcp.lead.id, ...ids(mcp.menu)], ['always', 'accept', 'session'], "an MCP tool's: Always allow apart, its ⌄ Allow once and Allow this conversation");
  const perms = [{ id: 'allowOnce', label: 'Allow once' }, { id: 'allowSession', label: 'Allow this conversation' }, { id: 'deny', label: 'Deny' }];
  assert.deepEqual(ids(CT.requestButtons(perms, { heading: 'Permissions' }).menu), ['allowOnce', 'allowSession']);
  assert.deepEqual(ids(CT.requestButtons(perms, { heading: 'Permissions', prose: true }).menu), [], 'a permissions request has no Allow this conversation in the everyday mode');

  /* The page: Always allow an outline button at the left, before Deny; the ⌄'s rows without numbers. */
  const { entry } = card({ heading: 'Internet access', title: 'Allow Codex to connect to https://example.com?' },
    { choices: [ALLOW_ONCE, FOR_SESSION, { id: 'applyNetworkPolicyAmendment:allow:example.com', label: 'Always allow' }, DENY, STOP] });
  page([entry]).paintRequest(entry, entry.item);
  const acts = findIn(entry.el.parent, /\bcx-req-acts\b/);
  const lead = findIn(acts, /\bcx-req-lead\b/);
  assert.ok(lead && !lead.hidden && acts.children.indexOf(lead) < acts.children.indexOf(findIn(acts, /\bcx-req-deny\b/)), 'Always allow first, at the left');
  assert.deepEqual([lead.textContent, lead.dataset.decision], ['Always allow', 'applyNetworkPolicyAmendment:allow:example.com']);
  const menu = findIn(acts, /\bcx-req-menu\b/);
  assert.deepEqual(menu.children.map((r) => r.textContent), ['Allow once', 'Allow this conversation', 'Deny and stop the turn']);
  assert.equal(findAll(menu, /\bcx-req-n\b/).length, 0, 'no number before them');
  assert.doesNotMatch(SRC, /cx-req-n\b/);
  assert.doesNotMatch(CSS, /\.cx-req-n\b/);
  assert.match(CSS, /\.cx-req-lead \{\n  margin-right: auto;\n  padding: 3px 10px;\n  border: 1px solid var\(--rule\);/, 'an outline button pushed to the left');
});

test("an internet access's address is a link in its question, a permissions request's paths are chips, an MCP tool's name is heavier, as Codex's page draws them", () => {
  assert.deepEqual(CT.titleParts({ heading: 'Internet access', title: 'Allow Codex to connect to https://example.com?' }),
    [{ text: 'Allow Codex to connect to ' }, { link: 'https://example.com' }, { text: '?' }], 'the address read from the question');
  assert.deepEqual(CT.titleParts({ heading: 'Internet access', title: 'Allow Codex to connect to example.com?' }), [{ text: 'Allow Codex to connect to example.com?' }], 'a host alone is no link');
  assert.deepEqual(CT.titleParts({ heading: 'Internet access', title: 'Allow Codex to connect to http://h:8080?', destinationUrl: 'http://h:8080' }).map((p) => p.link).filter(Boolean), ['http://h:8080'],
    'or the address the engine gives');
  const perm = { heading: 'Permissions', title: 'Allow Codex to view and edit the contents of /w/docs and /w/src/app.js?', paths: ['/w/docs', '/w/src/app.js'] };
  assert.deepEqual(CT.titleParts(perm), [{ text: 'Allow Codex to view and edit the contents of ' }, { path: '/w/docs' }, { text: ' and ' }, { path: '/w/src/app.js' }, { text: '?' }]);
  assert.deepEqual(['/w/docs', '/w/src/app.js', 'Makefile'].map(CT.folderPath), [true, false, true], "a last part without a dot is a folder, as Codex's page has it");
  assert.deepEqual(CT.titleParts({ heading: 'Ledger', tool: 'mcp__ledger__delete_rows', title: 'Allow Ledger to run delete_rows tool?', toolName: 'delete_rows' }),
    [{ text: 'Allow Ledger to run ' }, { bold: 'delete_rows' }, { text: ' tool?' }]);

  /* The page draws them in chat.js's words of the question. */
  const net = card({ heading: 'Internet access', title: 'Allow Codex to connect to https://example.com?' }, { choices: [ALLOW_ONCE, DENY] });
  page([net.entry]).paintRequest(net.entry, net.entry.item);
  const a = net.entry.toolName.children.find((c) => c.tagName === 'A');
  assert.ok(a, 'a link');
  assert.deepEqual([a.getAttribute('href'), a.textContent, net.entry.toolName.textContent], ['https://example.com', 'https://example.com', 'Allow Codex to connect to https://example.com?'],
    "which chat.js's click on the log opens");
  const p = card(perm, { choices: [{ id: 'allowOnce', label: 'Allow once' }, { id: 'deny', label: 'Deny' }] });
  page([p.entry]).paintRequest(p.entry, p.entry.item);
  const chips = findAll(p.entry.toolName, /\bcx-path-chip\b/);
  assert.deepEqual(chips.map((c) => [findIn(c, /codicon-/).className, findIn(c, /\bcx-path-name\b/).textContent, c.dataset.tip]),
    [['codicon codicon-folder', 'docs', '/w/docs'], ['codicon codicon-file', 'app.js', '/w/src/app.js']], 'its icon, its last part, the whole path in its tip');
  const t = card({ heading: 'Ledger', tool: 'mcp__ledger__delete_rows', title: 'Allow Ledger to run delete_rows tool?', toolName: 'delete_rows' }, { choices: [ALLOW_ONCE, DENY] });
  page([t.entry]).paintRequest(t.entry, t.entry.item);
  assert.equal(findIn(t.entry.toolName, /\bcx-req-tool\b/).textContent, 'delete_rows');
  assert.match(CSS, /\.cx-req-tool \{\n  font-weight: 500;/);
});

test("a command's box on its request is three lines while folded, with Expand for a longer one, as Codex's page draws it", () => {
  const long = card({ heading: 'Terminal', title: 'Allow Codex to run this command?', command: 'a\nb\nc\nd\ne' }, { choices: [ALLOW_ONCE, DENY] });
  const pg = page([long.entry]);
  pg.paintRequest(long.entry, long.entry.item);
  const box = findIn(long.entry.el, /\bcx-cmd\b/);
  assert.ok(box && box.children[0] === long.entry.what, "the command's box holds chat.js's command");
  const bar = findIn(box, /\bcx-cmd-bar\b/);
  const btn = findIn(box, /\bcx-cmd-toggle\b/);
  assert.deepEqual([box.classList.contains('cx-cmd-folded'), bar.hidden, btn.textContent], [true, false, 'Expand']);
  fire(btn, 'click');
  assert.deepEqual([box.classList.contains('cx-cmd-folded'), btn.textContent], [false, 'Collapse']);
  const short = card({ heading: 'Terminal', title: 'x?', command: 'touch a\necho b' }, { choices: [ALLOW_ONCE, DENY] });
  pg.paintRequest(short.entry, short.entry.item);
  assert.equal(findIn(short.entry.el, /\bcx-cmd-bar\b/).hidden, true, 'three lines or fewer: nothing to expand');
  assert.match(CSS, /\.cx-cmd\.cx-cmd-folded > \.perm-what\.mono \{\n  display: -webkit-box;\n  -webkit-box-orient: vertical;\n  -webkit-line-clamp: 3;/);
  assert.match(CSS, /body\.cx-tl \.permission\.cx-asking \.cx-cmd \{\n  display: flex;\n  flex-direction: column;\n  max-height: 320px;/);
});

test("an MCP tool's approval of elevated risk is headed Elevated Risk, and its parameters are listed four at a time, long ones folded, as Codex's page lists them", () => {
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
  assert.deepEqual([entry.label.textContent, entry.label.classList.contains('cx-risk'), findIn(entry.label, /codicon-/).className], ['Elevated Risk', true, 'codicon codicon-warning']);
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
  assert.deepEqual([calm.entry.label.textContent, findIn(calm.entry.label, /codicon-/).className], ['Ledger', 'codicon codicon-extensions'], "otherwise the server's name");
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

test("a file change's request lists each file as Codex's page does, its folder grey, its counts, Diff too large to preview, and its diff over the row once the pointer stays", (t) => {
  const evs = [{ type: 'turnStart', turnId: 't', at: 1 }, { type: 'toolCall', id: 'p1', name: 'apply_patch', at: 2,
    input: { patchText: '*** Begin Patch\n*** Update File: src/report.py\n@@ -1,2 +1,2 @@\n-a\n+b\n c\n*** Add File: notes.txt\n+x\n+y\n*** End Patch' } }];
  const change = itemsOf(evs).find((it) => it.kind === 'tool').change;
  assert.deepEqual(CT.requestFiles({}, change).map((f) => [f.dir, f.name, f.added, f.removed, f.tooLarge]), [['src', 'report.py', 1, 1, false], ['', 'notes.txt', 2, 0, false]], 'from the change it asks for');
  assert.deepEqual(CT.requestFiles({ files: [{ path: 'a/b.bin', added: 0, removed: 0, tooLarge: true }] }, change).map((f) => [f.name, f.tooLarge]), [['b.bin', true]], 'or the files the request names');
  const saved = global.document;
  global.document = fakeDocument();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { entry, log } = card({ heading: 'Edit files', title: 'Allow Codex to edit the following files?', files: [{ path: 'src/report.py', added: 1, removed: 1 }, { path: 'notes.txt', added: 2, removed: 0 }, { path: 'big.json', added: 9000, removed: 0, tooLarge: true }] },
      { choices: [ALLOW_ONCE, { id: 'acceptForSession', label: 'Allow all edits' }, DENY], change });
    global.document.body.append(log);
    page([entry]).paintRequest(entry, entry.item);
    assert.equal(entry.cardDiff.hidden, true, "chat.js's whole change is put away");
    const rows = findAll(findIn(entry.el.parent, /\bcx-req-files\b/), /\bcx-req-file\b/);
    assert.deepEqual(rows.map((r) => [findIn(r, /cx-req-dir/) ? findIn(r, /cx-req-dir/).textContent : '', findIn(r, /cx-req-base/).textContent, findIn(r, /n-add/).textContent, findIn(r, /n-del/).textContent]),
      [['src/', 'report.py', '+1', '-1'], ['', 'notes.txt', '+2', '-0'], ['', 'big.json', '+9000', '-0']]);
    assert.equal(rows[0].dataset.tip, 'src/report.py', 'the path in its tip');
    assert.equal(findIn(rows[2], /cx-req-big/).textContent, 'Diff too large to preview');
    fire(rows[0], 'mouseenter');
    t.mock.timers.tick(799);
    assert.equal(findIn(global.document.body, /\bcx-diff-preview\b/), undefined, 'not before 800 ms');
    t.mock.timers.tick(1);
    const box = findIn(global.document.body, /\bcx-diff-preview\b/);
    assert.ok(box && !box.hidden, 'then its diff over the page');
    assert.deepEqual(findAll(box, /\bcx-diff-name\b/).map((n) => n.textContent), ['report.py'], "that file's alone");
    fire(rows[0], 'mouseleave', { relatedTarget: null });
    assert.equal(box.hidden, true, 'gone once the pointer leaves');
    fire(rows[2], 'mouseenter');
    t.mock.timers.tick(900);
    assert.equal(box.hidden, true, 'none for a file too large to show');
  } finally { t.mock.timers.reset(); global.document = saved; }
  assert.match(CSS, /\.cx-req-files \{\n  display: flex;\n  flex-direction: column;\n  max-height: 200px;/);
});

test("a command run again after it was asked about is not a run of it, its request's mark of it standing once the request is answered, as on Codex's page", () => {
  const start = { type: 'turnStart', turnId: 't', at: 1 };
  const echo = (id, at) => ({ type: 'toolCall', id, name: 'shell', input: { command: "/bin/bash -lc 'echo same'", commandActions: [{ type: 'unknown', command: 'echo same' }] }, at });
  const ok = (id, at) => ({ type: 'toolResult', id, content: 'same', isError: false, display: { exitCode: 0 }, at });
  const evs = [start, echo('c1', 2), ok('c1', 3), echo('c2', 4), { type: 'permission', requestId: 'r1', toolId: 'c2', request: { tool: 'shell', heading: 'Terminal', title: 'x?' }, at: 5 },
    { type: 'permissionSettled', requestId: 'r1', decision: 'allowOnce' }, ok('c2', 6)];
  const items = itemsOf(evs);
  const second = items.find((it) => it.kind === 'tool' && it.toolId === 'c2');
  assert.equal(second.permissionItem, null, "answered, the call's own mark is gone");
  assert.ok(items.find((it) => it.kind === 'permission').toolItem === second.id, "the request's stays");
  assert.deepEqual(CT.repeatRuns(items), [], 'so the two are no run');
  const plain = itemsOf([start, echo('c1', 2), ok('c1', 3), echo('c2', 4), ok('c2', 6)]);
  assert.deepEqual(CT.repeatRuns(plain).map((r) => `${r.label} · ${r.count} ${r.unit}`), ['echo same · 2 runs'], 'two not asked about are');
});
