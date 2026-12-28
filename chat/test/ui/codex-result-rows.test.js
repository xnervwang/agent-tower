// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's results as Codex's own page draws them (media/codex-timeline.js): an MCP call's result by its
 * blocks, with its raw output in a dialog that keeps the focus as Codex's does, a file change's row with nothing to
 * show, a file's diff over the page,
 * a turn's change card's head, an automatic review's row and Codex's suggestion of settings.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const { el, icon, findIn, findAll, fire, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');
const COMPOSER = fs.readFileSync(path.join(ROOT, 'media', 'codex-composer.js'), 'utf8');

const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const itemsOf = (events, at = 1000) => vm.reduceAll(events, codex(), at).items;
const tools = (items) => items.filter((it) => it.kind === 'tool');
const start = { type: 'turnStart', turnId: 't', at: 1 };
const mcpCall = (id, args, more = {}, at = 2) => ({ type: 'toolCall', id, name: 'notes_list_pages', input: args, at,
  mcp: { server: 'notes', tool: 'list_pages', serverTitle: 'Notes', toolTitle: 'List pages', ...more } });
const ok = (id, at = 3, display) => ({ type: 'toolResult', id, content: 'ok', isError: false, at, ...(display ? { display } : {}) });
const page = (entries, more = {}) => CT.create({ el, icon, entries: () => entries, head: () => null, now: () => 0, ...more });

test("an MCP call's result is drawn by its blocks as Codex's page draws it: an image, Tool returned no content and its raw output", () => {
  const blocks = (content, extra = {}) => tools(itemsOf([start, mcpCall('m1', {}), ok('m1', 3, { mcp: { content, ...extra } })]))[0];
  const image = CT.mcpResult(blocks([{ type: 'image', data: 'AAAA', mimeType: 'image/png' }]));
  assert.deepEqual(image.blocks, [{ kind: 'image', src: 'data:image/png;base64,AAAA', alt: 'Image returned by tool', note: '' }]);
  assert.deepEqual(CT.mcpResult(blocks([])), { blocks: [], json: null, empty: true });
  assert.equal(CT.NO_CONTENT, 'Tool returned no content');
  const json = CT.mcpResult(blocks([{ type: 'text', text: '{"total":3}' }]));
  assert.deepEqual([json.blocks, json.json], [[], '{\n  "total": 3\n}'], 'one text block of JSON is laid out as JSON');
  const mixed = CT.mcpResult(blocks([{ type: 'text', text: 'Three pages', annotations: { audience: ['user'], priority: 0.5 } }, { type: 'resource_link', uri: 'notes://p/1', name: 'Page 1' },
    { type: 'resource', resource: { uri: 'notes://p/2', mimeType: 'text/plain', text: 'Body' } }, { type: 'audio', data: 'AA', mimeType: 'audio/wav' }], { structuredContent: { pages: 3 } }));
  assert.deepEqual(mixed.blocks.map((b) => [b.kind, b.text || b.uri]), [['text', 'Three pages\nAnnotations: audience=user; priority=0.5'], ['link', 'Read Page 1'], ['resource', 'notes://p/2'], ['audio', 'Audio unavailable']]);
  assert.equal(mixed.json, '{\n  "pages": 3\n}');
  assert.equal(CT.mcpResult(tools(itemsOf([start, mcpCall('m1', {}), ok('m1')]))[0]), null, "blocks the engine did not give: chat.js's output stands");
  const raw = CT.rawOutput({ ...blocks([{ type: 'text', text: 'hi' }]), input: '{"space":"docs"}' });
  assert.equal(raw.heading, 'Raw notes.list_pages tool call output');
  assert.deepEqual(JSON.parse(raw.json).invocation, { server: 'notes', tool: 'list_pages', arguments: { space: 'docs' } });

  /* The page: the blocks in place of chat.js's input and output, and the raw button. */
  const saved = global.document;
  global.document = fakeDocument();
  try {
    const it = blocks([{ type: 'image', data: 'AAAA', mimeType: 'image/png' }]);
    const row = { el: el('div', 'tool'), head: el('div', 'tool-head'), name: el('span', 'tool-name'), summary: el('span', 'tool-summary', 'List pages'), bodyBox: el('div', 'tool-body'),
      inBox: el('div', 'tool-in'), outBox: el('div', 'tool-out'), item: it };
    row.head.append(row.name, row.summary);
    row.bodyBox.append(row.inBox, row.outBox);
    row.el.append(row.head, row.bodyBox);
    global.document.body.append(row.el);
    const pg = page([row]);
    pg.paintTool(row, it);
    const out = findIn(row.bodyBox, /\bcx-mcp-out\b/);
    assert.ok(out && row.inBox.hidden && row.outBox.hidden, "in the place of chat.js's input and output");
    const img = out.children.find((c) => c.tagName === 'IMG');
    assert.deepEqual([img.getAttribute('alt'), img.getAttribute('src')], ['Image returned by tool', 'data:image/png;base64,AAAA']);
    const rawBtn = findIn(out, /\bcx-mcp-raw\b/);
    assert.equal(rawBtn.getAttribute('aria-label'), 'Show raw tool call output');
    fire(rawBtn, 'click');
    const box = findIn(global.document.body, /\bcx-raw\b/);
    assert.ok(box && !box.hidden && findIn(box, /cx-raw-title/).textContent === 'Raw notes.list_pages tool call output', 'its raw output over the page');
    const empty = blocks([]);
    row.item = empty;
    pg.paintTool(row, empty);
    assert.equal(findIn(findIn(row.bodyBox, /\bcx-mcp-out\b/), /cx-mcp-empty/).textContent, 'Tool returned no content');
    assert.equal(CT.mcpTimedOut, undefined, 'a call that ran out of time says so as any failed call does, nothing after its words');
  } finally { global.document = saved; }
  assert.match(CSS, /\.cx-mcp-img \{\n  max-width: 100%;\n  max-height: 192px;/);
});

test("an MCP call's raw output keeps the focus on its Close while it is open, as Codex's dialog does; Esc closes it wherever the focus is, and the focus goes back to the button that opened it", () => {
  const saved = global.document;
  const doc = Object.assign(fakeDocument(), { activeElement: null, listeners: {} });
  doc.addEventListener = (type, fn) => { (doc.listeners[type] = doc.listeners[type] || []).push(fn); };
  doc.removeEventListener = (type, fn) => { doc.listeners[type] = (doc.listeners[type] || []).filter((f) => f !== fn); };
  global.document = doc;
  /* Stand-in elements that fire the document's focusin listeners when focused and list their controls with
     querySelectorAll. */
  const mk = (tag, cls, text) => {
    const e = el(tag, cls, text);
    if (e.tagName === 'BUTTON') e.tabIndex = 0;
    e.focus = function focus() { doc.activeElement = this; for (const fn of [...(doc.listeners.focusin || [])]) fn({ type: 'focusin', target: this }); };
    e.querySelectorAll = function all() { const out = []; const walk = (n) => { for (const c of n.children) { if (['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT'].includes(c.tagName)) out.push(c); walk(c); } }; walk(this); return out; };
    return e;
  };
  const press = (key, shiftKey = false) => {
    const ev = { key, shiftKey, target: doc.activeElement, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} };
    for (const fn of [...(doc.listeners.keydown || [])]) fn(ev);
    return ev;
  };
  try {
    const it = tools(itemsOf([start, mcpCall('m1', {}), ok('m1', 3, { mcp: { content: [{ type: 'text', text: 'hi' }] } })]))[0];
    const row = { el: mk('div', 'tool'), head: mk('div', 'tool-head'), name: mk('span', 'tool-name'), summary: mk('span', 'tool-summary', 'List pages'), bodyBox: mk('div', 'tool-body'),
      inBox: mk('div', 'tool-in'), outBox: mk('div', 'tool-out'), item: it };
    row.head.append(row.name, row.summary);
    row.bodyBox.append(row.inBox, row.outBox);
    row.el.append(row.head, row.bodyBox);
    doc.body.append(row.el);
    page([row], { el: mk }).paintTool(row, it);
    const raw = findIn(row.bodyBox, /\bcx-mcp-raw\b/);
    const had = [(doc.listeners.keydown || []).length, (doc.listeners.focusin || []).length];
    raw.focus();
    fire(raw, 'click');
    const box = findIn(doc.body, /\bcx-raw\b/);
    const close = findIn(box, /cx-raw-close/);
    assert.equal(box.hidden, false, 'its raw output over the page');
    assert.equal(doc.activeElement, close, 'Close has the focus as it opens');
    const keys = [press('Tab'), press('Tab'), press('Tab', true), press('Tab', true)];
    assert.deepEqual(keys.map((ev) => [doc.activeElement === close, ev.defaultPrevented]), [[true, true], [true, true], [true, true], [true, true]],
      'Tab and Shift+Tab keep the focus on Close, its one control');
    raw.focus();
    assert.equal(doc.activeElement, close, 'focus moved outside it goes back to Close');
    doc.activeElement = doc.body;
    press('Escape');
    assert.equal(box.hidden, true, 'with the focus on the page\'s body, Esc still closes it');
    assert.equal(doc.activeElement, raw);
    assert.deepEqual([(doc.listeners.keydown || []).length, (doc.listeners.focusin || []).length], had, 'it lets go of the page\'s keys and focus');
    fire(raw, 'click');
    fire(findIn(box, /cx-raw-close/), 'click');
    assert.deepEqual([box.hidden, doc.activeElement === raw], [true, true], 'its × closes it the same way');
  } finally { global.document = saved; }
});

test("an MCP call's progress is on its row after its words while it runs, the newest in place of the one before, and goes once its result comes or its turn ends", () => {
  const prog = (id, message, at) => ({ type: 'toolProgress', id, message, at });
  const one = (events) => tools(itemsOf([start, mcpCall('m1', {}), ...events]))[0];
  const running = one([prog('m1', 'Queued', 3), prog('m1', 'Scanning 12 of 30 partitions', 4)]);
  assert.deepEqual([running.state, running.progress], ['running', 'Scanning 12 of 30 partitions'], 'the call keeps the newest status');
  assert.equal(one([prog('m1', 'Queued', 3), ok('m1', 5)]).progress || null, null, 'its result takes it away');
  assert.equal(one([ok('m1', 5), prog('m1', 'Late', 6)]).progress || null, null, 'one after its result is not kept');
  assert.equal(one([prog('m1', 'Working', 3), { type: 'turnEnd', turnId: 't', reason: 'aborted', at: 4 }]).progress || null, null,
    'nor is one of a call its turn ended without a result');
  assert.equal(one([prog('nobody', 'Working', 3)]).progress || null, null, 'one for a call the page does not have changes nothing');

  const saved = global.document;
  global.document = fakeDocument();
  try {
    const row = { el: el('div', 'tool'), head: el('div', 'tool-head'), name: el('span', 'tool-name', 'Notes'), summary: el('span', 'tool-summary', 'List pages'),
      state: el('span', 'tool-state'), bodyBox: el('div', 'tool-body'), inBox: el('div', 'tool-in'), outBox: el('div', 'tool-out'), item: running };
    row.head.append(row.name, row.summary, row.state);
    row.bodyBox.append(row.inBox, row.outBox);
    row.el.append(row.head, row.bodyBox);
    global.document.body.append(row.el);
    const pg = page([row]);
    pg.paintTool(row, running);
    const shown = () => findAll(row.head, /\bcx-mcp-progress\b/).filter((n) => !n.hidden);
    assert.deepEqual(shown().map((n) => [n.textContent, n.title, n.nextElementSibling === row.state]), [['Scanning 12 of 30 partitions', 'Scanning 12 of 30 partitions', true]],
      'on the row, after its words and before its state, with the whole status as its hover');
    const next = one([prog('m1', 'Scanning 29 of 30 partitions', 5)]);
    pg.paintTool(row, next);
    assert.deepEqual(shown().map((n) => n.textContent), ['Scanning 29 of 30 partitions'], 'a newer one takes its place');
    const done = tools(itemsOf([start, mcpCall('m1', {}), prog('m1', 'Scanning', 3), ok('m1', 5, { mcp: { content: [{ type: 'text', text: 'ok' }] } })]))[0];
    pg.paintTool(row, done);
    assert.deepEqual(shown(), [], 'and the row has none once the call is done');
  } finally { global.document = saved; }
  assert.match(CSS, /\.cx-mcp-progress \{[^}]*white-space: nowrap;[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;/, 'one line, cut short where the row has no room');
});

test("a file change's row with no lines says Contents deleted or No changes under it, and one with no diff to show Diff too large to preview, as Codex's page writes them", () => {
  assert.deepEqual(CT.DIFF_EMPTY, { tooLarge: 'Diff too large to preview', deleted: 'Contents deleted', none: 'No changes' });
  const saved = global.document;
  global.document = fakeDocument();
  try {
    const pg = page([]);
    const row = (patch) => {
      const it = tools(itemsOf([start, { type: 'toolCall', id: 'p1', name: 'apply_patch', input: { patchText: patch }, at: 2 }, ok('p1')]))[0];
      const r = { el: el('div', 'tool'), head: el('div', 'tool-head'), name: el('span', 'tool-name'), summary: el('span', 'tool-summary'), diffBox: el('div', 'tool-diff'), item: it, open: true };
      r.head.append(r.name, r.summary);
      r.el.append(r.head, r.diffBox);
      pg.paintTool(r, it);
      return r;
    };
    const del = row('*** Begin Patch\n*** Delete File: old.txt\n*** End Patch');
    assert.ok(del.item.change, 'a deletion has its change');
    assert.equal(findIn(del.diffBox, /\bcx-diff-empty\b/).textContent, 'Contents deleted');
    assert.ok(!del.diffBox.classList.contains('cx-diff'), "the row's diff is chat.js's, the note under it");
    pg.paintTool(del, del.item);
    assert.equal(findAll(del.diffBox, /\bcx-diff-empty\b/).length, 1, 'once');
    const none = row('*** Begin Patch\n*** Update File: same.txt\n*** End Patch');
    assert.equal(findIn(none.diffBox, /\bcx-diff-empty\b/).textContent, 'No changes');
    const lost = { ...del.item, change: undefined };
    const r = { el: el('div', 'tool'), head: el('div', 'tool-head'), name: el('span', 'tool-name'), summary: el('span', 'tool-summary'), diffBox: el('div', 'tool-diff'), item: lost };
    r.head.append(r.name, r.summary);
    r.el.append(r.head, r.diffBox);
    r.diffBox.hidden = true;
    pg.paintTool(r, lost);
    assert.deepEqual([r.diffBox.hidden, findIn(r.diffBox, /\bcx-diff-empty\b/).textContent], [false, 'Diff too large to preview']);
    const cut = { rows: [{ k: 'f', t: 'Update a.txt' }, { k: '+', t: 'x' }], more: 900 };
    assert.equal(CT.fileChange(cut, { path: 'b.txt' }, 5), null, "a file past the change's cut has none");
  } finally { global.document = saved; }
});

test("a turn's change card has its whole head open the changes, View changes in place of its counts under the pointer, and each file's diff over the page, as Codex's page draws it", (t) => {
  const saved = global.document;
  global.document = fakeDocument();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const diff = 'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-a\n+b\ndiff --git a/b.txt b/b.txt\n--- a/b.txt\n+++ b/b.txt\n@@ -1 +1 @@\n-c\n+d\n';
    const item = itemsOf([start, { type: 'other', kind: 'turn/diff/updated', id: 'd1', title: 'Changes', text: diff, detail: { files: [{ path: 'a.txt', added: 1, removed: 1 }, { path: 'b.txt', added: 1, removed: 1 }] }, at: 3 }])
      .find((it) => it.kind === 'other');
    const entry = { changes: true, el: el('div', 'changes-card tl'), viewBtn: el('button', 'changes-view secondary', 'View changes'), counts: el('span', 'changes-counts', '+2 -2'), files: el('div', 'changes-files'), item };
    const head = el('div', 'changes-head');
    const words = el('div', 'changes-words');
    words.append(el('span', 'changes-title', '2 files changed'), entry.counts);
    head.append(el('span', 'changes-icon'), words, entry.viewBtn);
    for (const f of ['a.txt', 'b.txt']) { const r = el('button', 'changes-file'); r.dataset.path = f; entry.files.append(r); }
    entry.el.append(head, entry.files);
    global.document.body.append(entry.el);
    const posted = [];
    const pg = page([entry], { api: { postMessage: (m) => posted.push(m) } });
    pg.paintTimeline();
    const hit = findIn(head, /\bcx-changes-hit\b/);
    assert.ok(hit && head.children[0] === hit, 'a button over the whole head');
    assert.equal(hit.getAttribute('aria-label'), 'View changed files');
    fire(hit, 'click');
    assert.deepEqual(posted.filter((m) => m.type === 'openChanges'), [{ type: 'openChanges', itemId: item.id }], 'a click on the head opens the changes');
    const hover = findIn(head, /\bcx-changes-hover\b/);
    assert.ok(hover && entry.counts.nextElementSibling === hover && findIn(hover, /codicon-link-external/), 'View changes with an arrow out, after the counts');
    assert.match(CSS, /body\.cx-tl #log \.changes-card \.cx-changes-head:hover \.changes-counts,\nbody\.cx-tl #log \.changes-card \.cx-changes-head:focus-within \.changes-counts \{\n  display: none;/);
    assert.match(CSS, /body\.cx-tl #log \.changes-card \.cx-changes-head:hover \.cx-changes-hover,\nbody\.cx-tl #log \.changes-card \.cx-changes-head:focus-within \.cx-changes-hover \{\n  display: inline-flex;/);
    /* A file's row: its diff over the page 800 ms on. */
    const second = entry.files.children[1];
    fire(second, 'mouseenter');
    t.mock.timers.tick(800);
    const box = findIn(global.document.body, /\bcx-diff-preview\b/);
    assert.ok(box && !box.hidden);
    assert.deepEqual(findAll(box, /\bcx-diff-name\b/).map((n) => n.textContent), ['b.txt'], "that file's diff");
    fire(second, 'mouseleave', { relatedTarget: null });
    assert.equal(box.hidden, true);
  } finally { t.mock.timers.reset(); global.document = saved; }
});

test("an automatic review's row says the action, its verdict under it opening on why, and a command denied needs explicit authorization, as Codex's page draws it", () => {
  const review = (title, text, detail, status = 'done') => itemsOf([start, { type: 'other', kind: 'item/autoApprovalReview/completed', id: 'autoReview:r1', title, text, detail, status, at: 3 }])
    .find((it) => it.kind === 'other');
  const approved = review('Auto-review approved', 'rm -rf build\nOnly a build folder', { action: { type: 'command', command: 'rm -rf build' }, review: { status: 'approved' } });
  assert.deepEqual(CT.reviewView(approved), { action: 'rm -rf build', sub: 'Auto-review approved', warn: false, running: false, explain: 'Only a build folder', command: 'rm -rf build', denied: false });
  const high = review('Command declined by auto-review: rm -rf /', 'Why it was denied\nIt wipes the disk', { action: { type: 'command', command: 'rm -rf /' }, review: { status: 'denied', riskLevel: 'high' } }, 'failed');
  assert.deepEqual([CT.reviewView(high).action, CT.reviewView(high).sub, CT.reviewView(high).explain], ['rm -rf /', 'Requires explicit authorization because this action is considered high risk', 'Why it was denied\nIt wipes the disk']);
  const low = review('File change declined by auto-review: a.py', 'Why it was denied\nNo denial reason was provided', { action: { type: 'applyPatch', files: ['a.py'] }, review: { status: 'denied' } }, 'failed');
  assert.deepEqual([CT.reviewView(low).action, CT.reviewView(low).sub, CT.reviewView(low).command], ['a.py', 'Requires explicit authorization', '']);
  const net = review('Auto-review denied high risk', 'Network access to evil.test\nNot allowed', { action: { type: 'networkAccess', target: 'evil.test' }, review: { status: 'denied', riskLevel: 'high' } }, 'failed');
  assert.equal(CT.reviewView(net).warn, true, 'a high risk denied in the warning colour');
  const running = review('Auto-reviewing', 'rm -rf build\nChecking whether this action can proceed', null, 'running');
  assert.equal(CT.reviewView(running).running, true);
  /* The page. */
  const entry = { el: el('div', 'tool other tl'), head: el('div', 'tool-head'), name: el('span', 'tool-name', 'Auto-review approved'), summary: el('span', 'tool-summary'), item: approved };
  entry.head.append(entry.name, entry.summary);
  entry.el.append(entry.head);
  page([entry]).paintOther(entry, approved);
  assert.equal(entry.name.textContent, 'rm -rf build', 'the action');
  const box = findIn(entry.el, /\bcx-review-box\b/);
  const sub = findIn(box, /\bcx-review-sub\b/);
  assert.equal(findIn(sub, /cx-review-words/).textContent, 'Auto-review approved', 'the verdict under it');
  assert.equal(findIn(box, /cx-review-explain/).hidden, true);
  fire(sub, 'click');
  assert.deepEqual([findIn(box, /cx-review-explain/).hidden, findIn(box, /cx-review-explain/).textContent], [false, 'Only a build folder'], 'which opens on why');
  assert.equal(findIn(box, /cx-review-cmd/).textContent, 'rm -rf build', 'the command in its box');
  assert.match(CSS, /body\.cx-tl #log \.tool\.other\.cx-review > \.tool-body,/);
  assert.match(COMPOSER, /const DENIED_TITLE = \/\^\(Command\|File change\) declined by auto-review\\b\|\^Auto-review denied\\b\/;/, "a denial is still told by the engine's titles");
});

test("Codex's suggestion of settings is a card of its own, the settings it would change from what they are, Make this my default and its buttons, as Codex's page draws it", () => {
  const schema = (fields) => ({ type: 'object', required: Object.keys(fields), properties: fields });
  const scope = (save) => ({ type: 'string', title: 'Scope', oneOf: [{ const: 'now', title: 'Now' }, ...(save ? [{ const: 'save', title: 'Save' }] : []), { const: 'no', title: 'No' }] });
  const ask = (message, fields) => itemsOf([start, { type: 'question', requestId: 'q1', server: 'codex_settings', message, schema: schema(fields), at: 2 }]).find((it) => it.kind === 'question');
  const full = ask('Update my settings?\n\nReasoning effort · medium → high\nSubagent limit · 2 → 6', {
    scope: scope(true), reasoning_effort: { type: 'string', title: 'Reasoning effort', enum: ['low', 'medium', 'high'], default: 'high' },
    max_concurrent_subagents: { type: 'integer', title: 'Subagent limit', default: 6, minimum: 3, maximum: 12 } });
  const s = CT.settingsRequest(full);
  assert.deepEqual([s.canSave, s.effort.previous, s.effort.options.map((o) => o.value), s.limit.previous, s.limit.minimum, s.values],
    [true, 'medium', ['low', 'medium', 'high'], '2', 3, { scope: 'now', reasoning_effort: 'high', max_concurrent_subagents: 6 }]);
  assert.equal(CT.settingsRequest(ask('Update my settings?\n\nReasoning effort · medium → high', { scope: scope(false), reasoning_effort: { type: 'string', title: 'Reasoning effort', enum: ['low', 'high'], default: 'high' }, other: { type: 'string' } })), null,
    'a field of any other kind: an MCP form as any');
  assert.equal(CT.settingsRequest({ ...full, server: 'ledger' }), null);
  assert.deepEqual(CT.settingsRequest({ ...full, message: `codex_settings: ${full.message}` }), s, "the server's name in front of its words, as the engine puts it before a form's");
  const legacy = CT.settingsRequest(ask('Update my settings?\n\nUse a faster model for this task.', { scope: scope(false) }));
  assert.deepEqual([legacy.canSave, legacy.legacySummary, legacy.effort, legacy.limit], [false, 'Use a faster model for this task.', null, null]);
  assert.deepEqual([CT.settingsTooLow(s, 2), CT.settingsTooLow(s, 3), CT.settingsTooLow(s, '')], [true, false, false]);
  /* The page. */
  const card = (item) => {
    const entry = { el: el('div', 'question'), heading: el('div', 'perm-title'), form: el('form', 'q-form'), actions: el('div', 'perm-actions'), submit: el('button', 'q-submit'), cancel: el('button', 'q-cancel'), item };
    entry.el.append(entry.heading, entry.form, entry.actions);
    return entry;
  };
  const posted = [];
  const entry = card(full);
  const pg = page([entry], { api: { postMessage: (m) => posted.push(m) } });
  pg.paintRequest(entry, full);
  const box = findIn(entry.el, /\bcx-settings-card\b/);
  assert.ok(box && entry.el.classList.contains('cx-settings'), 'a card of its own');
  assert.deepEqual([findIn(box, /cx-settings-title/).textContent, findIn(box, /cx-settings-sub/).textContent], ['Update settings for better results?', 'ChatGPT suggested these changes based on your request.']);
  assert.deepEqual(findAll(box, /\bcx-settings-row\b/).map((r) => [findIn(r, /cx-settings-name/).textContent, findIn(r, /cx-settings-was/).textContent]), [['Reasoning effort', 'medium'], ['Subagent limit', '2']]);
  const update = findIn(box, /\bcx-settings-update\b/);
  assert.equal(update.textContent, 'Update for this session');
  const save = findIn(box, /\bcx-settings-save\b/);
  save.checked = true;
  fire(save, 'change');
  assert.equal(update.textContent, 'Update my defaults', 'ticked, it keeps them');
  const limit = findIn(box, /\bcx-settings-limit\b/);
  limit.value = '2';
  fire(limit, 'input');
  assert.equal(findIn(box, /cx-settings-error/).textContent, 'Enter 3 or more to cover the subagents already loaded or starting.');
  limit.value = '4';
  fire(limit, 'input');
  fire(update, 'click');
  assert.deepEqual(posted.filter((m) => m.type === 'question'), [{ type: 'question', requestId: 'q1', action: 'accept', values: { scope: 'save', reasoning_effort: 'high', max_concurrent_subagents: '4' } }]);
  /* Cancel: a decline, or for where to keep them alone, its answer no. */
  const sent = [];
  const two = card(full);
  page([two], { api: { postMessage: (m) => sent.push(m) } }).paintRequest(two, full);
  fire(findIn(two.el, /\bcx-settings-cancel\b/), 'click');
  const old = ask('Update my settings?\n\nUse a faster model for this task.', { scope: scope(false) });
  const three = card(old);
  page([three], { api: { postMessage: (m) => sent.push(m) } }).paintRequest(three, old);
  assert.equal(findIn(three.el, /cx-settings-summary/).textContent, 'Use a faster model for this task.');
  fire(findIn(three.el, /\bcx-settings-cancel\b/), 'click');
  assert.deepEqual(sent.filter((m) => m.type === 'question').map((m) => [m.action, m.values]), [['decline', {}], ['accept', { scope: 'no' }]]);
  assert.match(CSS, /body\.cx-tl \.question\.cx-settings > :not\(\.cx-settings-card\) \{\n  display: none !important;/);
});
